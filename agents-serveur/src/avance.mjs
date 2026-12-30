// 30/12/2026 (Tullio : « pourquoi il attend d'ouvrir le site ? c'est inutile ») : dès le swipe, l'appli écrit le CV et la lettre, et ICI
// l'agent ouvre le site en même temps. Il avance jusqu'aux documents, puis attend sans appeler Claude (agent.mjs, t.avance).
// Quand la candidature est confiée (coachplus.prendre), traiterUne la contrôle comme toujours, puis reprend cette page.
// Rien n'est noté en base : pas de candidature, pas d'envoi compté. Si le serveur s'arrête, l'agent repart de zéro comme avant.
// Aucun envoi possible d'ici : le code refuse tout clic qui pourrait envoyer tant que `reprendre` n'a pas donné le dossier.
import { envoyerCandidature, NOTE_AVANCE, MODELE } from "./agent.mjs";
import { ouvrirNavigateur } from "./navigateur.mjs";
import { lireSession } from "./sessions.mjs";
import { proprietaireMain, CORS, lireCorps } from "./main.mjs";
import { lireArret, lireProfil, veilleDiscrete } from "./arret.mjs";
import { estDemo } from "./demo.mjs";
import { societeExclue } from "./exclusions.mjs";
import { horsFiche } from "./fiche.mjs";
import { dejaPartie, raisonDoublon } from "./doublon.mjs";
import { offreDe } from "./controles.mjs";
import { pageDe } from "./bonne-offre.mjs";

const VIE_MS = 15 * 60e3;          // au-delà, la page est fermée : l'appli a été quittée, ou le dossier n'est jamais arrivé
const PAR_HEURE = 15;              // ouvertures par personne et par heure
const PAR_PERSONNE = 2;            // une qui attend d'être confiée, une pour le dossier suivant
const GARDES = ["offre_fermee", "offre", "toi", "doublon", "exclue"]; // arrêts sûrs : inutile de rouvrir le site pour redire la même chose
const texte = (v, n) => String(v ?? "").slice(0, n);
const lien = (u) => { const s = texte(u, 3000); return /^https?:\/\//i.test(s) ? s : ""; };

export function creerAvances({ sb, cp, places, lienDe, chercheurDe, actif = () => {}, ouvrir = ouvrirNavigateur, client }) {
  const A = new Map(), quand = new Map(), enOuverture = new Map();
  const cle = (owner, url) => owner + "|" + url;

  // coût d'une page ouverte pour rien : compté dans le budget du mois (coachplus.cout_mois), jamais dans le nombre d'envois
  const noterCout = async (a) => {
    const r = a.res; if (a.repris || a.compte || !(r?.coutUsd > 0)) return;
    a.compte = true;
    const { error } = await cp.from("envois").insert({ owner: a.owner, cand_id: "avance", debut: a.le, fin: new Date().toISOString(), resultat: "annulee", action: r.action || "", raison: "site ouvert dès le swipe, sans suite", etapes: r.etapes, modele: r.modele || MODELE, jetons: r.jetons, cout_usd: r.coutUsd });
    if (error) console.error("avance, coût :", error.message);
  };
  const retirer = (a) => { clearTimeout(a.fin); if (A.get(a.cle) === a) A.delete(a.cle); };
  async function fermer(a) {
    if (a.repris || a.ferme) return;
    a.ferme = true; a.annule = true; retirer(a); a.reveiller();
    try { await a.nav?.browser.close(); } catch {}
    await a.promesse; await noterCout(a);
  }

  /** "" si le site peut s'ouvrir maintenant, sinon la raison. Les mêmes refus que controlerAvantEnvoi, qui repasse de toute façon avant l'envoi. */
  async function refus(owner, c) {
    const { data: peut, error } = await cp.rpc("peut_envoyer", { p_owner: owner });
    if (error || !peut) return "compte";
    if ((await estDemo(sb, owner)) !== false) return "demo";
    if ((await lireArret(sb, owner)) !== "") return "arret";
    const profil = await lireProfil(sb, owner);
    if (!profil || veilleDiscrete(profil) || profil.coachplus?.envoisAuto === false || profil.coachplus?.monClaude === true) return "reglages";
    const { data: ok, error: e2 } = await sb.from("docs").select("data").eq("owner", owner).eq("path", "demandes/envois").maybeSingle();
    if (e2 || ok?.data?.valider) return "reglages";
    if (societeExclue(profil, { entreprise: c.entreprise, titre: c.poste, url: c.lienPostuler || c.lien })) return "exclue";
    if (await horsFiche(profil, c).catch(() => "")) return "fiche";
    if ((await dejaPartie(sb, owner, "", [c.lienPostuler, c.lien, c.lienOrigine], c)) !== false) return "doublon";
    c.profil = profil;
    return "";
  }

  const reutilisable = (r) => GARDES.includes(r.action) || !!r.refuse; // sinon (étapes épuisées, erreur…) : on refera avec le dossier
  async function demarrer(owner, corps) {
    const o = corps.offre || {}, url = lien(corps.url), consigne = texte(corps.consigne, 60000);
    if (!url || !consigne) return { ok: false, raison: "demande" };
    const k = cle(owner, url), deja = A.get(k);
    // déjà ouverte ; ou le site vient de refuser notre serveur (429 de Workday…) : l'appli relit ce résultat, on n'y retourne pas
    if (deja && (!deja.res || deja.res.refuse)) return { ok: true };
    if (enOuverture.has(k)) return { ok: true };
    const recentes = (quand.get(owner) || []).filter((t) => Date.now() - t < 3600e3);
    if (recentes.length >= PAR_HEURE) return { ok: false, raison: "trop" };
    const plein = () => places() - [...A.values()].filter((a) => !a.repris && !a.res).length - enOuverture.size <= 0;
    if (plein() || [...A.values()].filter((a) => a.owner === owner && !a.res).length >= PAR_PERSONNE) return { ok: false, raison: "occupe" };
    let ouverte; enOuverture.set(k, new Promise((ok) => { ouverte = ok; })); quand.set(owner, [...recentes, Date.now()]);
    try {
      const c = { lien: url, lienPostuler: lien(o.lienPostuler), lienOrigine: lien(o.lienOrigine), poste: texte(o.poste, 200), entreprise: texte(o.entreprise, 120), ville: texte(o.ville, 120), contrat: texte(o.contrat, 60), salaire: texte(o.salaire, 80), mode: texte(o.mode, 40), source: texte(o.source, 120), description: texte(o.description, 8000), envoi: {} };
      const non = await refus(owner, c); if (non) return { ok: false, raison: non };
      if (deja) await clore(deja);
      const vu = await lienDe(owner, c), session = await lireSession(cp, owner).catch(() => null);
      const nav = await ouvrir(session);
      nav.context.sitesConnus = new Set([...(session?.cookies || []).map((x) => String(x.domain || "").replace(/^\./, "")), ...(session?.origins || []).map((x) => { try { return new URL(x.origin).hostname; } catch { return ""; } })].filter(Boolean));
      const a = { cle: k, owner, url, c, lien: vu, nav, suivi: {}, journal: [], dir: null, le: new Date().toISOString(), res: null, adresseVue: "" };
      a.arrive = new Promise((ok) => { a.reveiller = ok; });
      let luLe = 0, arrete = false;
      const annule = async () => {
        if (a.annule) return true;
        if (Date.now() - luLe > 3000) { luLe = Date.now(); const x = await lireArret(sb, owner); arrete = !!x; }
        return arrete;
      };
      a.tache = { avance: a, consigne: consigne + NOTE_AVANCE, lien: vu, offre: offreDe(c, vu, c.profil), entreprise: c.entreprise, poste: c.poste, source: c.source, lienOrigine: c.lienOrigine, fichiers: {}, suivi: a.suivi, annule,
        chercherEmployeur: chercheurDe(owner, c), exclue: (societe) => societeExclue(c.profil, { entreprise: societe }),
        dejaEnvoyee: async (u) => { const d = await dejaPartie(sb, owner, "", [u], { ...c, lienPostuler: u }); return d === "offre" || d === "route" ? raisonDoublon(d) : d !== false; },
        adresse: (u) => { a.adresseVue = u; return a.dir?.adresse(u); }, main: async () => ({ ok: false }) };
      const ligne = async (t, n) => { if (a.dir) return a.dir.ligne(t, n); a.journal.push({ le: new Date().toISOString(), qui: "postuleur", n: Number.isInteger(n) ? n : a.journal.at(-1)?.n || 0, t: texte(t, 120) }); };
      A.set(k, a); actif();
      a.fin = setTimeout(() => clore(a).catch(() => {}), VIE_MS); a.fin.unref?.();
      a.promesse = envoyerCandidature(a.tache, nav, ligne, ...(client ? [client] : [])).catch((e) => { a.erreur = e; return { resultat: "bloquee", action: "site", raison: "", page: "", etapes: 0, jetons: {}, coutUsd: 0, erreur: true }; })
        .then(async (r) => {
          a.res = r; actif();
          // arrêtée avant d'être reprise : le navigateur ne sert plus, le résultat reste lisible par l'appli
          if (!a.repris) { try { await nav.browser.close(); } catch {} if (!reutilisable(r)) await noterCout(a); }
          return r;
        });
      console.log(`avance : ${c.entreprise} · ${c.poste}`);
      return { ok: true };
    } finally { enOuverture.delete(k); ouverte(); }
  }

  // plus de suite pour cette offre : la page se ferme, son coût est noté
  const clore = async (a) => { if (!a) return; if (a.res) { if (a.ferme || a.repris) return; a.ferme = true; retirer(a); await noterCout(a); } else await fermer(a); };

  // confiée ou arrêtée pendant que le navigateur s'ouvre encore : on attend qu'il soit là, pour ne pas l'oublier à côté
  const trouver = async (owner, url) => { const k = cle(owner, url); await enOuverture.get(k); return A.get(k); };

  return {
    abandonner: (owner, url) => trouver(owner, url).then(clore).catch((e) => console.error("avance :", e.message)),
    ouvertes: () => enOuverture.size + [...A.values()].filter((a) => !a.res || (!a.compte && a.res.coutUsd > 0)).length, // finie mais pas reprise : son coût reste à noter
    /** La page ouverte pour cette candidature, ou null (rien d'ouvert, ou à refaire de zéro). À appeler APRÈS controlerAvantEnvoi. */
    async reprendre(owner, c) {
      const a = await trouver(owner, c.lien); if (!a) return null;
      const memeLien = pageDe(await lienDe(owner, c)) === pageDe(a.lien);
      if (a.annule || a.expire || !memeLien || c.envoi?.dejaCompte || c.envoi?.offreConfirmee || (a.res ? !reutilisable(a.res) : a.nav.page.context().pages().length === 0 || !a.nav.browser.isConnected())) {
        await clore(a); return null;
      }
      a.repris = true; retirer(a);
      const dit = a.journal.length;
      return {
        nav: a.nav, suivi: a.suivi, journal: a.journal, adresse: () => a.adresseVue,
        /** Donne le dossier à l'agent, qui continue sur la même page. */
        continuer(tache, dir) {
          a.dir = dir; a.journal.slice(dit).forEach((l) => dir.ligne(l.t, l.n)); // écrites entre-temps
          const { lien: _l, suivi: _s, ...reste } = tache;
          if (!a.res) { a.recu = reste; a.reveiller(); }
          return a.promesse;
        },
      };
    },
    async route(req, res) {
      const json = (code, o) => res.writeHead(code, { ...CORS, "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(o));
      if (req.method === "OPTIONS") return res.writeHead(204, CORS).end();
      if (req.method !== "POST") return json(405, { ok: false });
      const owner = await proprietaireMain(sb, req).catch(() => null);
      if (!owner) return json(403, { ok: false });
      let corps; try { corps = await lireCorps(req, 200_000); } catch { return json(400, { ok: false }); }
      if (corps?.action === "ouvrir") return json(200, await demarrer(owner, corps));
      const a = A.get(cle(owner, lien(corps?.url)));
      if (corps?.action === "fin") { await clore(await trouver(owner, lien(corps?.url))); return json(200, { ok: true }); }
      if (corps?.action !== "etat") return json(400, { ok: false });
      if (!a) return json(200, { ok: true, etat: "aucune", lignes: [], arret: null });
      const arret = a.res && !["annulee"].includes(a.res.resultat) ? { action: a.res.action, raison: a.res.raison } : null;
      return json(200, { ok: true, etat: a.res ? "fini" : a.attend ? "attend" : "travaille", lignes: a.journal.slice(-30).map(({ le, n, t }) => ({ le, n, t })), arret });
    },
  };
}
