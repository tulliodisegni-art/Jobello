// Coach+ : la candidature faite par le Chrome de la personne (26/12/2026). Les grands sites refusent les adresses des
// centres de données (403, Cloudflare) : le serveur essaie d'abord ; s'il est refusé, la fiche attend « navigateur »
// (envoi.statut = bloquee, envoi.action = navigateur) et l'extension Jobolino la fait quand Chrome est ouvert.
//
//   POST /chrome/prendre  → au plus UNE candidature de CETTE personne (coachplus.prendre_chrome : verrou dans la base)
//   POST /chrome/pas      → la page que voit l'extension → les actions de Claude (mêmes outils, même consigne), ou la fin
// Les mêmes routes servent au téléphone (appli ouverte à l'écran, corps.client = "telephone", telephone.js).
//
// Ce que l'extension envoie n'est jamais cru sur parole : les garde-fous (site d'annonces, captcha, mot de passe, carte,
// nombre d'étapes, durée, confirmation d'envoi) sont vérifiés ici, à chaque pas.

import Anthropic from "@anthropic-ai/sdk";
import { MODELE, MODELE_RAPIDE, MAX_ETAPES, MAX_MINUTES, SYSTEME_CHROME, decrirePage, tacheDe, appelAgent, compter, cout, RAISON_INSCRIPTION, RAISON_COMPTE, boutonInscription, pdfManquants, rappelPdf, pasSurAnnonces, boutonEnvoi, clicPeutEnvoyer, boutonPostuler, boutonEtape, jugerPostuler, reperes, noterFait, noterEnvoi, oublierEnvoi, envoiRepete, depuisClic, suivreEnvois, noterSaisies, REFUS_REPETE } from "./agent.mjs";
import { siteDAnnonces, nomSiteDAnnonces, siteSansRobot, adresseInterne, lancerChromium } from "./navigateur.mjs";
import { fichiersAJour } from "./pdf.mjs";
import { controlerAvantEnvoi, offreDe, patchAutreOffre, telecharger as telechargerPdf, directeur, today, plusJours, misEnPause } from "./controles.mjs";
import { proprietaire, lireCorps } from "./main.mjs";
import { lireArret, lireProfil, lireEnvoi, travailCoupe } from "./arret.mjs";
import { noterClicEnvoi, finirSur } from "./clic.mjs";
import { RAISON_DEJA } from "./doublon.mjs";
import { dejaPostule, preuveEnvoi, confirmationApresClic, phraseArret, ficheArret, RAISON_SANS_PREUVE } from "./preuve.mjs";
import { consignesPerso } from "./chercheur.mjs";
import { gardeOffre, RAISON_NON_VERIFIEE } from "./bonne-offre.mjs";
import { lienSansPartenaire, pagesConnues } from "./site-employeur.mjs";

// Extensions acceptées : EXTENSION_IDS (liste séparée par des virgules), plus l'ancienne EXTENSION_ID si elle est mise.
export function idsExtension(env = process.env) {
  const L = [...String(env.EXTENSION_IDS || "").split(","), env.EXTENSION_ID || ""].map((x) => x.trim()).filter(Boolean);
  return L.length ? [...new Set(L)] : ["ddoahnegfdahekkbjlfjdfnbaljgdmge"];
}
export const EXTENSION_IDS = idsExtension();
const SESSION_MS = 20 * 60e3;
// Les pages de l'appli des stores (Capacitor) : iPhone, puis Android. Le jeton du compte reste exigé.
export const ORIGINES_APPLI = ["capacitor://localhost", "https://localhost"];
// Le navigateur de la personne est connecté à ses comptes : jamais d'action sur sa messagerie, sa banque, ses impôts…
const SITES_PERSONNELS = /(^|\.)(mail\.google\.com|accounts\.google\.com|drive\.google\.com|myaccount\.google\.com|outlook\.(live|office|office365)\.com|mail\.yahoo\.com|messagerie\.orange\.fr|paypal\.com|impots\.gouv\.fr|ameli\.fr|franceconnect\.gouv\.fr)$/i;

const hote = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/\.+$/, ""); } catch { return ""; } };
const urlSure = (u) => /^https:\/\//i.test(u || "") && !adresseInterne(u);

// Le navigateur de la personne ne va que chez l'employeur : le domaine de départ, son site carrière connu, ou un hébergeur
// de candidatures. « Domaine » = les deux derniers morceaux du nom (trois pour « co.uk », « gouv.fr »…).
export function domaine(u) {
  const L = hote(u).split(".");
  const n = L.at(-1).length === 2 && /^(co|com|org|net|gov|edu|ac|gouv|asso|nom|tm|or|ne)$/.test(L.at(-2) || "") ? 3 : 2;
  return /^[0-9.]+$/.test(hote(u)) ? hote(u) : L.slice(-n).join(".");
}
const HEBERGEURS = new Set(("myworkdayjobs.com workday.com greenhouse.io lever.co smartrecruiters.com taleo.net successfactors.com successfactors.eu sapsf.com sapsf.eu "
  + "icims.com teamtailor.com workable.com recruitee.com personio.de personio.com jobvite.com oraclecloud.com softgarden.io welcomekit.co flatchr.io cornerstoneondemand.com csod.com taleez.com "
  // 30/12/2026 (essai MBDA) : logiciels de recrutement courants en France, refusés à tort comme « un autre site »
  + "gestmax.fr talent-soft.com digitalrecruiters.com beetween.com jobaffinity.fr softy.pro nicoka.com profils.org avature.net ashbyhq.com bamboohr.com").split(" "));

/** Le serveur a été refusé et rien n'a pu partir : la candidature peut attendre le Chrome de la personne. Sinon null. */
export function attenteNavigateur(res, lien) {
  if (!res || res.resultat !== "bloquee" || res.action !== "site" || !res.refuse || res.risque || (res.etat && res.etat !== "pas_parti")) return null;
  if (!urlSure(lien) || siteDAnnonces(lien)) return null;
  return { statut: "bloquee", action: "navigateur", parToi: false, raison: "Ce site refuse notre serveur.", par: "" };
}

/* 30/12/2026 (Tullio, Safran) : un site qui a refusé notre serveur le refusera encore. Le refus est noté sur la fiche pour ce site
   (envoi.refusServeur = { hote, le }) : une semaine sans y retourner avec le serveur, même après un passage de son Chrome. */
const REFUS_MS = 7 * 864e5;
export const noterRefus = (lien) => ({ refusServeur: { hote: domaine(lien), le: new Date().toISOString() } });
export function dejaRefuse(e, lien) {
  const r = e && e.refusServeur;
  return !!(r && r.hote && domaine(lien || "") === r.hote && Date.now() - Date.parse(r.le) < REFUS_MS);
}

// La page envoyée par l'extension : remise à la forme de lirePage (navigateur.mjs), tailles bornées, jamais un mot de passe.
const texte = (v, n) => String(v ?? "").slice(0, n);
const liste = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
function element(e) {
  const o = {};
  for (const k of ["ref", "tag", "type", "label", "texte", "lien", "valeur", "accepte"]) if (e?.[k] != null) o[k] = texte(e[k], 160);
  for (const k of ["obligatoire", "desactive", "coche"]) if (typeof e?.[k] === "boolean") o[k] = e[k];
  if (e?.options) o.options = liste(e.options, 40).map((x) => texte(x, 50));
  if (e?.fichiers) o.fichiers = liste(e.fichiers, 5).map((x) => texte(x, 80));
  if (o.type === "password") delete o.valeur;
  return o;
}
const texteLu = (p) => p.cadres.map((c) => [...c.titres, c.complet || c.texte].join("\n")).join("\n");
export function nettoyerPage(p) {
  return {
    url: texte(p?.url, 2000), titre: texte(p?.titre, 200),
    cadres: liste(p?.cadres, 12).map((c) => ({ url: texte(c?.url, 500), titres: liste(c?.titres, 30).map((t) => texte(t, 120)), texte: texte(c?.texte, 2500), ...(c?.complet ? { complet: texte(c.complet, 40000) } : {}), elements: liste(c?.elements, 220).map(element) })),
  };
}

export function routesChrome({ sb, cp, client, telecharger = telechargerPdf, actif = () => {}, apresEnvoi = () => {}, ids = EXTENSION_IDS, outilsOffre }) {
  const sessions = new Map(); // envoi_id → la candidature en cours dans le Chrome de la personne
  const claude = () => client || (client = new Anthropic());
  const origines = [...ids.map((id) => "chrome-extension://" + id), ...ORIGINES_APPLI];
  const entetesDe = (origine) => ({ "Access-Control-Allow-Origin": origine || origines[0], "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "600", vary: "origin" });
  const perimer = () => { for (const [id, s] of sessions) if (Date.now() - s.vu > SESSION_MS) sessions.delete(id); };

  /** Fin : la fiche, l'écran « En direct » et le coût (coachplus.envois), comme le serveur. */
  async function finir(s, resultat, action, raison, { page } = {}) {
    // arrêtée alors que la page n'a pas encore été relue après « Postuler » : elle a pu partir
    if (s.suivi.postule) { s.risque = s.suivi.clicEnvoi = true; s.suivi.avant ??= s.suivi.postule.avant; s.suivi.postule = null; }
    // clic d'envoi puis confirmation vue : c'est parti, quoi qu'il arrive ensuite
    if (resultat !== "envoyee" && action !== "doublon" && s.suivi.confirme) [resultat, action, raison] = ["envoyee", "aucune", "La page confirme l'envoi."];
    sessions.delete(s.id);
    /* 31/12/2026 (tour 9) : un vieil onglet fermé après coup écrasait la fiche reprise (ou finie, « à vérifier ») par un autre appareil, et
       elle repartait. Si la fiche n'est plus à CETTE prise, seul un envoi confirmé s'y écrit. */
    let autre = false, ailleurs = false;
    if (resultat !== "envoyee") {
      const { data, error } = await lireEnvoi(sb, s.owner, s.path);
      autre = !error && !!data?.debut && !!s.c.envoi.debut && data.debut !== s.c.envoi.debut; ailleurs = autre && data.fiche === "a_envoyer" && ["valide", "en_cours", "bloquee"].includes(data.statut);
      if (!error && resultat !== "annulee" && travailCoupe(data, s.c.envoi.debut)) { [resultat, action, raison] = ["annulee", "aucune", "La candidature a été reprise ou arrêtée ailleurs."]; s.encoreEnCours = !autre && data?.statut === "en_cours"; }
    }
    const maintenant = new Date().toISOString(), d = today(), ok = resultat === "envoyee", ou = page || s.page || s.lien;
    let patch, histo = "";
    // annulée : une fiche que la personne a déjà mise en pause ou close reste telle quelle ; encore « en cours » (agent arrêté,
    // accord retiré) : elle passe en pause, comme pour le serveur
    let etat = ok ? "parti" : s.suivi.clicEnvoi || s.suivi.sansPreuve ? "pas_sur" : "pas_parti";
    if (resultat === "annulee") patch = s.encoreEnCours ? misEnPause(maintenant, "valide") : {};
    else if (resultat === "attente") patch = { envoi: { statut: "bloquee", action: "navigateur", raison: phraseArret("Ce site refuse notre serveur.", s.suivi, etat), fin: maintenant, par: "" } };
    /* 30/12/2026 : compte à créer sur un logiciel de recrutement : le serveur reprend cette page, il sait la garder ouverte pour la
       personne sur son téléphone (« Prends la main »). Une seule fois (relaisLe) : s'il est refusé là aussi, on s'arrête ici. */
    else if (resultat === "relais") {
      patch = { lienOrigine: s.c.lienOrigine || s.c.lienPostuler || s.c.lien || "", lienPostuler: ou, envoi: { statut: "valide", relaisLe: maintenant, relanceLe: maintenant, action: "", raison: "", page: ou, reprise: ou, parToi: false, par: "", ...(s.garde?.vue ? { offreOk: ou } : {}) } };
      histo = s.c.envoi.dejaCompte ? "Connexion demandée par le site : ton agent garde la page ouverte pour toi" : "Compte à créer sur le site : ton agent préremplit la page et la garde ouverte pour toi";
    }
    else if (ok) {
      patch = { statut: "envoyee", dateEnvoi: d, prochaineRelance: plusJours(d, 7), envoi: { statut: "envoyee", fin: maintenant, via: "Agent Coach+ (" + s.ou + ")", par: "" } };
      histo = "Candidature envoyée par ton agent Coach+ depuis " + s.ou;
    } else {
      if (s.risque && ["site", "toi"].includes(action)) { etat = "pas_sur"; action = "site"; raison = "À vérifier par toi : l'agent a cliqué, ta candidature est peut-être déjà partie. " + raison; }
      raison = phraseArret(raison, s.suivi, etat);
      const parToi = action === "toi";
      if (action === "offre") patch = patchAutreOffre(s.c, { hors: s.hors, raison, page: ou }, maintenant);
      else patch = { envoi: { statut: "bloquee", fin: maintenant, action: { connexion: "connexion", compte: "compte", inscription: "inscription" }[action] || "main", parToi, raison, page: ou, reprise: parToi ? "" : ou, offreRefusee: "", ...(s.garde?.vue ? { offreOk: s.lien } : {}), par: "" } };
      histo = parToi ? "À envoyer par toi : " + raison : "Ton agent Coach+ s'est arrêté : " + raison;
    }
    // elle n'est ici que parce que le site a refusé le serveur : c'est retenu (sauf si le serveur prend le relais ailleurs)
    if (patch.envoi && !ok && resultat !== "relais" && s.c.envoi.action === "navigateur") patch.envoi = { ...patch.envoi, ...(s.c.envoi.refusServeur ? {} : noterRefus(s.lien)) };
    if (patch.envoi && s.note && !s.risque) patch.envoi = { ...patch.envoi, clic: "" }; // « Postuler » noté avant le clic, mais rien n'est parti
    // reprise ailleurs, mais CET onglet avait cliqué pour envoyer : l'autre s'arrête, la personne vérifie
    if (autre) patch = s.suivi.clicEnvoi && ailleurs ? { envoi: { statut: "bloquee", fin: maintenant, action: "main", raison: phraseArret("À vérifier par toi : ta candidature est peut-être déjà partie depuis " + s.ou + ".", s.suivi, "pas_sur"), ...ficheArret(s.suivi, "pas_sur", s.vu_texte) } } : {};
    else if (patch.envoi || s.suivi.clicEnvoi) patch = { ...patch, envoi: { ...patch.envoi, ...ficheArret(s.suivi, etat, s.vu_texte) } };
    const jetons = Object.values(s.parModele).reduce((t, j) => ({ e: t.e + j.e, s: t.s + j.s, cl: t.cl + j.cl, ce: t.ce + j.ce }), { e: 0, s: 0, cl: 0, ce: 0 });
    const usd = +Object.entries(s.parModele).reduce((n, [m, j]) => n + cout(j, m), 0).toFixed(4);
    const { error } = await finirSur(cp, { p_envoi_id: s.id, p_patch: patch, p_histo: histo ? [{ date: d, texte: histo }] : [], p_suivi: { resultat: ["attente", "relais"].includes(resultat) ? "annulee" : resultat, action, raison, etapes: s.etapes, modele: s.monte ? MODELE_RAPIDE + "+" + MODELE : s.modele, jetons: { ...jetons, parModele: s.parModele, chrome: true, ...(s.tel ? { telephone: true } : {}) }, cout_usd: usd } });
    if (error) console.error(`[${s.id}] chrome finir :`, error.message);
    if (!["envoyee", "annulee", "attente", "relais"].includes(resultat)) await s.dir.ligne("Arrêt : " + raison);
    if (ok) { await s.dir.ligne("Candidature envoyée ✓"); apresEnvoi(s.owner); }
    await s.dir.fin();
    console.log(`[${s.id}] chrome ${resultat} (${action}) en ${s.etapes} étapes, ${usd} $`);
    return { fin: { resultat: ["attente", "relais"].includes(resultat) ? "annulee" : resultat, action, raison } };
  }
  // compte à créer : la personne appuie elle-même, sur la page que le serveur garde ouverte ; sinon elle finit dans cet onglet
  const inscrire = (s, url, action, raison) => s.c.envoi.dejaCompte && action !== "connexion" ? inscrire(s, url, "connexion", RAISON_COMPTE) : !s.risque && !s.c.envoi.relaisLe && HEBERGEURS.has(domaine(url)) && urlSure(url)
    ? finir(s, "relais", action, "Compte à créer : le serveur prend le relais.", { page: url }) : finir(s, "bloquee", action, raison);

  async function prendre(owner, tel) {
    perimer();
    if ([...sessions.values()].some((s) => s.owner === owner && Date.now() - s.vu < 2 * 60e3)) return { rien: true };
    // « Mes automatismes » : agent dans Chrome éteint (ou profil illisible) : on ne prend rien
    const profil = await lireProfil(sb, owner);
    if (profil === null || profil.coachplus?.chrome === false) return { rien: true };
    const { data: job, error } = await cp.rpc("prendre_chrome", { p_owner: owner });
    if (error) throw new Error("prendre_chrome : " + error.message);
    if (!job) return { rien: true };
    if (job.owner !== owner) throw new Error("prendre_chrome : propriétaire inattendu");
    const { envoi_id, path, data: c } = job, candId = path.split("/")[1];
    const dir = directeur(sb, owner, candId, c);
    const s = { suivi: {}, tel, ou: tel ? "ton téléphone" : "ton Chrome", id: envoi_id, owner, path, candId, c, dir, debut: Date.now(), vu: Date.now(), etapes: 0, parModele: {}, fait: [], attente: [], modele: MODELE_RAPIDE, monte: MODELE_RAPIDE === MODELE, echecs: 0, vides: 0, rempli: false, risque: false, refusConfirmation: 0, enCours: false, lien: "", page: "" };
    const controle = await controlerAvantEnvoi({ sb, cp, envoi_id, owner, path, c, dir });
    if (!controle) return { rien: true };
    const arreter = async (action, raison, page) => { await finir(s, "bloquee", action, raison, { page }); return { rien: true }; };
    if (controle.demo) return arreter("main", "Compte de démonstration : rien n'est envoyé.");
    const cibles = ((await sb.from("docs").select("data").eq("owner", owner).eq("col", "cibles")).data || []).map((x) => x.data || {});
    const lien = lienSansPartenaire(c, cibles);
    s.lien = lien;
    s.domaines = new Set([lien, ...pagesConnues(c.entreprise, cibles)].map(domaine).filter(Boolean));
    if (siteDAnnonces(lien)) return arreter("toi", pasSurAnnonces(c, nomSiteDAnnonces(lien), "L'offre est sur un site d'annonces."), lien);
    if (!urlSure(lien)) return arreter("main", "Le lien de l'offre n'est pas une adresse sûre.", lien);
    const fichiers = {};
    try { for (const f of await fichiersAJour({ sb, owner, candId, c, lancer: lancerChromium })) if (f.url && (f.type === "cv" || f.type === "lettre")) fichiers[f.type] = await telecharger(f, owner); }
    catch (e) { console.error(`[${envoi_id}] chrome :`, e.message); return arreter("main", "Je n'arrive plus à lire ton CV ou ta lettre : relance l'envoi depuis la fiche.", lien); }
    s.fichiers = fichiers;
    const offre = offreDe(c, lien, controle.reglages.profil);
    s.garde = gardeOffre(offre, outilsOffre);
    s.tache = tacheDe({ offre, dejaCompte: !!c.envoi.dejaCompte, poste: c.poste, entreprise: c.entreprise, fichiers, consigne: [c.envoi.consigne, consignesPerso(controle.reglages.profil)].filter(Boolean).join("\n\n") }, lien);
    sessions.set(envoi_id, s);
    await dir.ligne("J'ouvre l'offre " + (tel ? "sur ton téléphone" : "dans ton Chrome"), 1);
    console.log(`[${envoi_id}] ${tel ? "téléphone" : "chrome"} : ${c.entreprise} · ${c.poste}`);
    return { envoiId: envoi_id, url: lien, entreprise: c.entreprise || "", poste: c.poste || "" };
  }

  // Ce que l'extension a fait des actions demandées au pas précédent : noté dans le journal que Claude relit
  function noterResultats(s, resultats) {
    s.attente.forEach((a, i) => {
      const r = texte(resultats?.[i] ?? "pas faite", 200);
      const resume = a.nom === "remplir" ? `${a.entree.ref} = « ${String(a.entree.texte).slice(0, 60)} »` : JSON.stringify({ ...a.entree, journal: undefined, etape: undefined });
      s.fait.push(`- ${a.nom} ${resume} → ${r}`);
      if (!/^(ÉCHEC|REFUS|pas faite)/.test(r)) noterFait(s.suivi, a.nom, a.entree, a.element);
      if (a.nom === "cliquer" && /^(ÉCHEC|REFUS|pas faite)/.test(r)) oublierEnvoi(s.suivi); // le clic n'a pas eu lieu
      if (/^ÉCHEC/.test(r) && ++s.echecs >= 2) monter(s, "Plusieurs actions ont échoué");
    });
    s.attente = [];
  }
  function monter(s, pourquoi) {
    if (s.monte) return false;
    s.monte = true; s.modele = MODELE; s.fait.push(`(${pourquoi} : un agent plus fort reprend la suite.)`);
    return true;
  }

  // La personne a pris la main, ou a fermé l'onglet (la page sur téléphone, ou quitté l'appli). Sinon null.
  function fermeture(s, corps) {
    if (corps.clic === false) s.suivi.postule = null; // le navigateur dit que ce clic n'a pas été fait
    // prise en main : jamais remise à un autre navigateur, c'est la personne qui finit (ou relance)
    if (corps.main) return finir(s, "bloquee", "site", "Tu as pris la main sur le site : finis toi-même, ou relance l'agent.");
    // fermé : la candidature retourne attendre (sauf si un clic a pu l'envoyer)
    const quoi = s.tel ? "La page" : "L'onglet";
    if (corps.abandon) {
      const doute = s.risque || !!s.suivi.postule || !!s.suivi.clicEnvoi;
      return finir(s, doute ? "bloquee" : "attente", doute ? "site" : "navigateur", doute ? quoi + " a été fermé" + (s.tel ? "e." : ".") : "Fermé.");
    }
    return null;
  }

  async function pas(s, corps) {
    noterResultats(s, corps.resultats);
    const arret = fermeture(s, corps);
    if (arret) return arret;
    if (corps.erreur) return finir(s, "bloquee", "site", "La page ne s'ouvre pas " + (s.tel ? "sur ton téléphone." : "dans ton Chrome."));
    // 30/12/2026 (tour 2) : d'abord « est-elle partie ? », avant tous les arrêts. Une confirmation qui propose de créer un compte
    // (mot de passe, autre domaine…) devenait « connexion » et « pas partie ».
    const autorise = (u) => { const d = domaine(u); return s.domaines.has(d) || HEBERGEURS.has(d); };
    if (corps.page) {
      const p = nettoyerPage(corps.page); p.cadres = p.cadres.filter((c, i) => !i || (autorise(c.url) && !siteSansRobot(c.url)));
      const lu = texteLu(p); s.vu_texte = lu;
      suivreEnvois(s.suivi, p);
      if (s.suivi.postule) { const avant = s.suivi.clicEnvoi; jugerPostuler(s.suivi, p.url, lu, p); if (s.suivi.clicEnvoi) s.risque = true; else if (avant) s.risque = false; }
      if (s.suivi.clicEnvoi && confirmationApresClic(p.url, lu, s.suivi.avant)) s.suivi.confirme = true;
      if (s.suivi.confirme) { if (/^https?:/i.test(p.url)) { s.page = p.url; s.dir.adresse(p.url); } return finir(s, "envoyee", "aucune", "La page confirme l'envoi."); }
    }
    const { data, error } = await lireEnvoi(sb, s.owner, s.path);
    if ((await lireArret(sb, s.owner)) || (!error && travailCoupe(data, s.c.envoi.debut))) { s.encoreEnCours = data?.statut === "en_cours" && (!data.debut || !s.c.envoi.debut || data.debut === s.c.envoi.debut); return finir(s, "annulee", "aucune", "Envoi annulé par la personne."); }

    const page = nettoyerPage(corps.page), signaux = corps.signaux || {};
    if (/^https?:/i.test(page.url)) { s.page = page.url; s.dir.adresse(page.url); }
    // 30/12/2026 (essai Air Liquide) : seule la page compte. Le cadre du bouton « Postuler avec LinkedIn », posé sur les pages
    // Workday, arrêtait l'agent à tort : ce cadre est retiré plus bas, jamais lu ni touché.
    const annonce = siteDAnnonces(page.url) ? page.url : "";
    if (annonce) return finir(s, "bloquee", "toi", pasSurAnnonces(s.c, nomSiteDAnnonces(annonce), "La candidature renvoie vers " + nomSiteDAnnonces(annonce) + "."), { page: s.lien });
    if (!urlSure(page.url)) return finir(s, "bloquee", "site", "La page n'est pas une adresse sûre.", { page: s.lien });
    if (SITES_PERSONNELS.test(hote(page.url))) return finir(s, "bloquee", "site", "La page mène à un de tes comptes personnels : l'agent n'y touche pas.", { page: s.lien });
    if (!autorise(page.url)) return finir(s, "bloquee", "toi", "La candidature mène à un autre site (" + hote(page.url) + ") : l'agent n'y va pas, à toi de finir.", { page: s.lien });
    // un cadre venu d'un autre domaine n'est ni lu par Claude ni rempli
    page.cadres = page.cadres.filter((c, i) => !i || (autorise(c.url) && !siteSansRobot(c.url)));
    if (signaux.captcha) return finir(s, "bloquee", "captcha", "Le site demande de prouver que tu n'es pas un robot : à toi de finir.");
    const champs = signaux.champsSensibles || {};
    if (champs.carte) return finir(s, "bloquee", "site", "Le site demande un moyen de paiement : l'agent ne paie jamais.");
    // « Déjà inscrit ? » à côté d'un dépôt de CV (Gestmax) : un seul mot de passe et un champ fichier, l'agent passe par le CV.
    // Il ne remplit jamais le mot de passe (page.js le refuse). Deux mots de passe = création de compte : à la personne.
    const E = page.cadres.flatMap((c) => c.elements), mdp = E.filter((e) => e.type === "password").length;
    if (mdp > 1 && !s.risque && !s.c.envoi.relaisLe && HEBERGEURS.has(domaine(page.url))) return inscrire(s, page.url, "compte", "");
    const parLeCv = mdp === 1 && E.some((e) => e.type === "file" && !e.desactive);
    if ((champs.motDePasse || mdp) && !parLeCv) return finir(s, "bloquee", "connexion", "Le site demande de se connecter ou de créer un compte : à toi de finir.");
    if (champs.code) return finir(s, "bloquee", "connexion", "Le site demande un code reçu par e-mail ou SMS : à toi de finir.");
    if (Date.now() - s.debut > MAX_MINUTES * 60e3) return finir(s, "bloquee", "site", "Le site est trop lent : l'agent s'est arrêté.");

    const vu = texteLu(page), neuf = s.suivi.clicEnvoi ? depuisClic(vu, s.suivi.avant) : "";
    for (let essai = 0; essai < 3; essai++) {
      if (s.etapes >= MAX_ETAPES + (s.monte ? 10 : 0)) return finir(s, "bloquee", "site", "L'agent a atteint son nombre maximum d'étapes sans finir.");
      s.etapes++;
      let r;
      try {
        r = await appelAgent(claude(), { modele: s.modele, systeme: SYSTEME_CHROME, tache: s.tache, texte: `Actions déjà faites :\n${s.fait.length ? s.fait.slice(-40).join("\n") : "aucune"}\n\nPage actuelle (étape ${s.etapes}/${MAX_ETAPES}) :\n${neuf}${decrirePage(page.cadres.length ? page : { ...page, cadres: [{ url: page.url, titres: [], texte: "", elements: [] }] })}` });
      } catch (e) { s.fait.push(`(erreur passagère de Claude : ${String(e.message || e).slice(0, 80)})`); return { actions: [] }; }
      compter(s.parModele, s.modele, r.usage);
      // arrêt arrivé pendant que Claude réfléchissait : plus aucune action, aucun clic noté
      if (s.stop) return fermeture(s, s.stop);
      if (r.stop_reason === "refusal") { if (monter(s, "Page refusée par le petit agent")) continue; return finir(s, "bloquee", "site", "L'agent n'a pas pu traiter cette page."); }
      const demandes = r.content.filter((b) => b.type === "tool_use");
      if (!demandes.length) { s.fait.push("(aucune action proposée : choisis une action ou termine)"); if (++s.vides >= 2) monter(s, "Le petit agent ne sait pas quoi faire"); return { actions: [] }; }

      const actions = [];
      let recommencer = false;
      for (const a of demandes) {
        if (a.name === "terminer") {
          if (actions.length) break; // d'abord faire les actions, puis relire la page
          const x = a.input;
          if (x.action === "doublon" && x.resultat === "bloquee" || dejaPostule(page.url, vu)) return finir(s, "bloquee", "doublon", RAISON_DEJA);
          if (x.resultat === "envoyee") {
            // « envoyée » seulement si un clic a pu envoyer ET que la page le confirme
            if (s.risque && (preuveEnvoi(page.url, vu) || s.suivi.confirme)) return finir(s, "envoyee", "aucune", x.raison);
            s.suivi.sansPreuve = true;
            if (++s.refusConfirmation >= 2) return finir(s, "bloquee", "site", RAISON_SANS_PREUVE);
            s.fait.push("(la page ne confirme pas l'envoi : relis-la, ne termine « envoyee » que sur un message de confirmation)");
            return { actions: [] };
          }
          if (["site", "question", "case"].includes(x.action) && monter(s, "Le petit agent s'est arrêté (" + x.raison + ")")) { recommencer = true; break; }
          if (["inscription", "compte"].includes(x.action) || (x.action === "connexion" && s.c.envoi.dejaCompte)) {
            const manque = s.c.envoi.dejaCompte ? [] : pdfManquants(page, s.fait, s.fichiers);
            if (manque.length && (s.rappels = (s.rappels || 0) + 1) <= 2) { s.fait.push(rappelPdf(manque)); return { actions: [] }; }
            return inscrire(s, page.url, x.action, x.action === "inscription" ? RAISON_INSCRIPTION : x.raison);
          }
          return finir(s, "bloquee", x.action, x.raison);
        }
        const entree = a.input || {};
        if (entree.journal) await s.dir.ligne(entree.journal, entree.etape);
        if (a.name === "verifier_offre") {
          if (s.suivi.clicEnvoi) { s.fait.push("- verifier_offre → trop tard, l'envoi est déjà demandé : regarde si la page le confirme"); continue; }
          const j = await s.garde.noter(entree, page.url);
          if (!j.action) { s.fait.push("- verifier_offre → c'est bien l'offre choisie, continue"); continue; }
          if (j.doute && monter(s, "Offre à vérifier")) { recommencer = true; break; }
          s.hors = !!j.hors;
          return finir(s, "bloquee", j.action, j.raison);
        }
        const rappel = s.garde.avant(a.name, page.url, a.name === "cliquer" && clicPeutEnvoyer(page, entree.ref, s.rempli, entree.etape));
        if (rappel === null) return finir(s, "bloquee", "offre", RAISON_NON_VERIFIEE);
        if (rappel) { s.fait.push(rappel); break; } // les actions déjà permises partent, puis on relit la page
        if (a.name === "joindre" && !s.fichiers[entree.fichier]) { s.fait.push(`- joindre → REFUSÉ : pas de fichier « ${entree.fichier} » pour cette candidature.`); continue; }
        if (a.name === "cliquer" && boutonInscription(page, entree.ref, s.rempli)) {
          if (actions.length) break; // d'abord les PDF et les champs, puis on relit la page
          const manque = s.c.envoi.dejaCompte ? [] : pdfManquants(page, s.fait, s.fichiers);
          if (manque.length && (s.rappels = (s.rappels || 0) + 1) <= 2) { s.fait.push(rappelPdf(manque)); return { actions: [] }; }
          return inscrire(s, page.url, "inscription", RAISON_INSCRIPTION);
        }
        if (a.name === "cliquer" && clicPeutEnvoyer(page, entree.ref, s.rempli, entree.etape) && envoiRepete(s.suivi, page, entree.ref, page.url, vu)) {
          if (actions.length) break; // les corrections partent d'abord, puis on relit la page
          if ((s.suivi.refusRepete = (s.suivi.refusRepete || 0) + 1) >= 3) return finir(s, "bloquee", "site", RAISON_SANS_PREUVE);
          s.fait.push(REFUS_REPETE); return { actions: [] };
        }
        const postule = a.name === "cliquer" && !s.suivi.clicEnvoi && !clicPeutEnvoyer(page, entree.ref, s.rempli, entree.etape) && boutonPostuler(page, entree.ref);
        if (a.name === "cliquer" && (s.rempli || postule || clicPeutEnvoyer(page, entree.ref, s.rempli, entree.etape))) {
          // noté dans la fiche AVANT le clic : si Chrome se ferme, elle n'est jamais renvoyée d'office
          if (!(await noterClicEnvoi(sb, s.owner, s.path, s.id).catch(() => false))) return finir(s, "bloquee", "site", "Problème technique passager : relance l'envoi dans quelques minutes.");
          s.note = true;
          if (!postule) s.risque = true;
        }
        if (a.name === "cliquer" && clicPeutEnvoyer(page, entree.ref, s.rempli, entree.etape)) { noterSaisies(s.suivi, actions); noterEnvoi(s.suivi, page, entree.ref, page.url, vu); s.suivi.clicEnvoi = true; s.suivi.avant = vu; s.suivi.postule = null; }
        if (postule) s.suivi.postule = { ...reperes(page, vu), etape: boutonEtape(page, entree.ref) }; // l'étape suivante dit s'il a ouvert un formulaire ou envoyé (jugerPostuler)
        if (["remplir", "choisir", "cocher", "joindre"].includes(a.name)) s.rempli = true;
        actions.push({ nom: a.name, entree, element: page.cadres.flatMap((c) => c.elements).find((e) => e.ref === entree.ref) });
        if (a.name === "cliquer") break; // la page a pu changer : on relit avant d'agir encore
      }
      if (recommencer) continue;
      s.attente = actions;
      const fichiers = {};
      for (const a of actions) if (a.nom === "joindre") { const f = s.fichiers[a.entree.fichier]; fichiers[a.entree.fichier] = { nom: f.nom, base64: f.buffer.toString("base64") }; }
      return { actions: actions.map(({ element: _e, ...x }) => x), fichiers };
    }
    return { actions: [] };
  }

  async function route(req, res) {
    const origine = req.headers.origin;
    if (origine && !origines.includes(origine)) { res.writeHead(403).end(); return; }
    const entetes = entetesDe(origine);
    const json = (r, code, o) => r.writeHead(code, { ...entetes, "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(o));
    if (req.method === "OPTIONS") { res.writeHead(204, entetes).end(); return; }
    if (req.method !== "POST" || !["/chrome/prendre", "/chrome/pas"].includes(req.url)) { res.writeHead(404, entetes).end(); return; }
    const owner = await proprietaire(sb, req);
    if (!owner) return json(res, 403, { ok: false });
    actif();
    let corps;
    try { corps = await lireCorps(req, 700_000); } catch { return json(res, 400, { ok: false }); }
    if (req.url === "/chrome/prendre") return json(res, 200, await prendre(owner, corps.client === "telephone"));
    const s = sessions.get(corps.envoiId);
    if (!s) return json(res, 410, { ok: false });
    if (s.owner !== owner) return json(res, 403, { ok: false });
    if (s.enCours) {
      // « j'arrête » pendant un pas : retenu, appliqué dès que ce pas revient
      if (!corps.abandon && !corps.main) return json(res, 409, { ok: false });
      s.stop ||= { abandon: corps.abandon, main: corps.main };
      return json(res, 200, { ok: true });
    }
    s.enCours = true; s.vu = Date.now();
    try {
      let r = await pas(s, corps);
      if (s.stop && sessions.has(s.id)) r = await fermeture(s, s.stop);
      return json(res, 200, r);
    }
    finally { s.enCours = false; s.vu = Date.now(); actif(); }
  }

  // le serveur ne s'éteint pas au milieu d'une candidature
  const enCours = () => [...sessions.values()].some((s) => s.enCours || Date.now() - s.vu < 2 * 60e3);
  return { route, enCours };
}
