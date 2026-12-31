// « Jamais deux fois, jamais un faux statut » (passe du 30/12/2026). Hors réseau : faux sites, faux Claude, fausse base, faux Gmail.
// Chaque essai dit ce que le code DOIT faire. Un ✗ est un trou du code. Tous les essais tournent, puis code 1 s'il y en a.
process.env.AGENTS_ESSAI_LOCAL = "1"; process.env.AGENT_BLANCHE_MS = "3000";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
const { envoyerCandidature } = await import("../src/agent.mjs");
const { ouvrirNavigateur } = await import("../src/navigateur.mjs");
const { routesChrome, attenteNavigateur } = await import("../src/chrome.mjs");
const { controlerAvantEnvoi } = await import("../src/controles.mjs");
const { preuveEnvoi } = await import("../src/preuve.mjs");
const G = await import("../src/gmail.mjs");
const R = await import("../src/reponses.mjs");

const trous = [];
async function essai(titre, f) {
  try { await f(); console.log("✓ " + titre); }
  catch (e) { trous.push(titre); console.log("✗ TROU : " + titre + "\n    " + String(e.message).split("\n").slice(0, 4).join(" | ").slice(0, 300)); }
}
const src = (f) => readFileSync(new URL("../src/" + f, import.meta.url), "utf8");
const sql = (f) => readFileSync(new URL("../../supabase/" + f, import.meta.url), "utf8");

// ---------- faux site ----------
const recu = {};
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, "http://x"), c = u.searchParams.get("c"), m = u.searchParams.get("m") || "", b = u.searchParams.get("b") || "Envoyer ma candidature";
  const html = (h, code = 200) => { r.writeHead(code, { "content-type": "text/html; charset=utf-8" }); r.end("<!doctype html><meta charset=utf-8>" + h); };
  if (u.pathname === "/envoi") {
    recu[c] = (recu[c] || 0) + 1;
    if (m === "voisines") return html('<h1>C\'est fait ! Le recruteur a votre profil.</h1><h2>Offres similaires</h2><p>Data analyst, Lyon <a href="/autre">Postuler</a></p>');
    if (m === "500") return html("<h1>Erreur</h1><p>Un problème est survenu.</p><form method=post action='/envoi?c=" + c + "&m=500'><button>Réessayer</button></form>", 500);
    if (m === "500form") return html("<h1>Chef de projet</h1><form method=post action='/envoi?c=" + c + "&m=500form'><button>Envoyer ma candidature</button></form>", 500);
    if (m === "403") return html("<h1>Sorry, you have been blocked</h1>", 403);
    return html("<h1>Votre candidature a bien été envoyée</h1><p>Merci pour votre candidature.</p>");
  }
  html(`<h1>Chef de projet</h1><p>Acme, Lyon, CDI. Votre profil est prêt.</p><form method=post action="/envoi?c=${c}&m=${m}"><button>${b}</button></form>`);
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const SITE = "http://127.0.0.1:" + srv.address().port;
const elements = (t) => t.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e?.ref);
const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, etape: 2, ...input } });
const fauxClaude = (f) => ({ beta: { messages: { create: async (req) => ({ content: [f(elements(req.messages[0].content.at(-1).text))], usage: {}, stop_reason: "tool_use" }) } } });
const fin = () => tu("terminer", { resultat: "bloquee", action: "site", raison: "Je ne sais pas." });
const nav = await ouvrirNavigateur(null);
async function agent(c, { b, m = "", etape = 2, claude, apres, main } = {}) {
  let notes = 0, clics = 0; const page = await nav.context.newPage(), suivi = {};
  apres?.(page);
  claude ||= fauxClaude((E) => { const x = E.find((e) => e.tag === "button"); return x && !clics++ ? tu("cliquer", { ref: x.ref, etape }) : fin(); });
  let res, erreur;
  try { res = await envoyerCandidature({ suivi, main: main && (() => main(page)), consigne: "Marie", lien: `${SITE}/offre?c=${c}&m=${m}&b=${encodeURIComponent(b || "")}`, entreprise: "Acme", poste: "Chef de projet", fichiers: {}, noterClic: async () => (notes++, true) }, { page, context: nav.context }, async () => {}, claude); }
  catch (e) { erreur = e; }
  await page.close().catch(() => {});
  return { res, erreur, notes, suivi, recu: recu[c] || 0 };
}

await essai("1. Serveur arrêté après le clic : tout clic jugé « peut envoyer » est d'abord noté en base (bouton « Je confirme », étape 7)", async () => {
  const x = await agent("a1", { b: "Je confirme", etape: 7 });
  assert.equal(x.recu, 1); assert.equal(x.suivi.clicEnvoi, true);
  assert.equal(x.notes, 1, "envoi parti sans envoi.clic : coachplus.prendre la remet « valide » après 45 min");
});
await essai("2. Site qui répond « bloqué » juste après le clic d'envoi : jamais confiée au Chrome de la personne", async () => {
  const x = await agent("a2", { b: "Je confirme", m: "403", etape: 7 });
  assert.equal(x.recu, 1);
  assert.equal(attenteNavigateur(x.res, "https://employeur.fr/offre"), null, "action=" + x.res.action + " etat=" + x.res.etat + " : le 2e navigateur la renverrait");
});
await essai("3. « Prendre la main » : la personne envoie elle-même puis ferme (ou dépasse les 25 min) : jamais « pas partie »", async () => {
  const claude = fauxClaude(() => tu("terminer", { resultat: "bloquee", action: "captcha", raison: "Robot ?" }));
  const x = await agent("a3", { claude, main: async (page) => { await page.click("button"); await page.waitForLoadState(); return { ok: false }; } });
  assert.equal(x.recu, 1);
  assert.notEqual(x.res.etat, "pas_parti", "la page affiche « candidature envoyée » et la fiche dit « pas partie »");
});
await essai("4. La page se ferme juste après un « Postuler » en un clic : jamais « pas partie »", async () => {
  const x = await agent("a4", { b: "Postuler", apres: (p) => p.on("framenavigated", () => { if (p.url().includes("/envoi")) p.close().catch(() => {}); }) });
  assert.equal(x.recu, 1); assert.ok(x.suivi.clicEnvoi || x.res?.etat !== "pas_parti");
});
await essai("4 bis. « Postuler » en un clic, page suivante sans phrase connue mais avec « Postuler » sur une offre voisine : jamais « pas partie »", async () => {
  const x = await agent("a5", { b: "Postuler", m: "voisines" });
  assert.equal(x.recu, 1);
  assert.notEqual(x.res.etat, "pas_parti", "le bouton d'une AUTRE offre est pris pour « la suite du formulaire »");
});
await essai("5. Page qui dit « Merci de votre intérêt » ou « toute candidature envoyée… » sans aucun clic : pas une preuve", async () => {
  for (const t of ["Merci de votre intérêt pour Acme. Cette offre n'est plus ouverte.", "Toute candidature envoyée sera étudiée sous trois semaines.", "Once your application has been submitted, we will review it."])
    assert.equal(preuveEnvoi(SITE + "/offre", t), false, t);
});

// ---------- fausse base ----------
const O = "11111111-1111-1111-1111-111111111111";
function base(docs) {
  const tables = { docs, push_queue: [], envois: [], gmail: [], abonnes: [], config: [{ id: 1 }] };
  const champ = (r, k) => k.split(/->>?/).reduce((o, x) => o?.[x], r);
  let refuse = () => false;
  const from = (nom) => {
    const t = (tables[nom] ||= []), f = []; let action = "select", val = null;
    const garde = (r) => f.every((x) => x(r));
    const b = {
      select: () => b, or: () => b, gte: () => b, in: () => b,
      eq: (k, v) => { f.push((r) => { const x = champ(r, k); return (k.includes("->>") && x != null ? String(x) : x) === v; }); return b; }, is: (k, v) => { f.push((r) => (champ(r, k) ?? null) === v); return b; },
      insert: (v) => { action = "insert"; val = v; return b; }, update: (v) => { action = "update"; val = v; return b; }, upsert: (v) => { action = "upsert"; val = v; return b; },
      maybeSingle: async () => { const r = t.filter(garde)[0]; return { data: r ? structuredClone({ ...r, statut: r.data?.envoi?.statut, debut: r.data?.envoi?.debut, decision: r.data?.decision, fiche: r.data?.statut }) : null, error: null }; },
      then: (ok, ko) => {
        let data = null, error = null;
        if (action === "select") data = structuredClone(t.filter(garde));
        else if (refuse(action, val)) error = new Error("base refusée");
        else if (action === "insert") t.push(...structuredClone([val].flat()));
        else if (action === "update") { const L = t.filter(garde); L.forEach((r) => Object.assign(r, structuredClone(val))); data = L.map((r) => ({ path: r.path })); }
        else for (const v of [val].flat()) { const i = t.findIndex((r) => r.owner === v.owner && r.path === v.path); if (i < 0) t.push(structuredClone(v)); else t[i] = structuredClone(v); }
        return Promise.resolve({ data, error }).then(ok, ko);
      },
    };
    return b;
  };
  const finis = [];
  const cp = { from, rpc: async (n, a) => {
    if (n === "finir") { finis.push(a); const d = docs.find((x) => x.data.envoi?.n === a.p_envoi_id); if (d) { const { envoi, ...reste } = a.p_patch; Object.assign(d.data, reste); Object.assign(d.data.envoi, envoi || {}); } return { error: null }; }
    if (n === "prendre_chrome") { const d = docs.find((x) => x.data.envoi?.action === "navigateur" && x.data.envoi.statut === "bloquee"); if (!d) return { data: null }; Object.assign(d.data.envoi, { statut: "en_cours", par: "chrome", n: 1, debut: new Date().toISOString() }); return { data: { envoi_id: 1, owner: O, path: d.path, data: structuredClone(d.data) } }; }
    return { data: true, error: null };
  } };
  return { sb: { from, auth: { getUser: async () => ({ data: { user: { id: O } } }) } }, cp, docs, finis, fiche: (id) => docs.find((d) => d.path === "candidatures/" + id).data, refuser: (f) => (refuse = f) };
}
const doc = (id, data) => ({ owner: O, path: "candidatures/" + id, col: "candidatures", data });
const profil = () => ({ owner: O, path: "profil/main", col: "profil", data: { nom: "Marie", accordIA: { ok: true } } });
const envoi = (x = {}) => ({ statut: "bloquee", action: "navigateur", agent: "coachplus", consigne: "Marie", fichiers: [], ...x });

// ---------- Chrome de la personne ----------
async function chrome(repondre, pages) {
  const B = base([profil(), doc("c1", { statut: "a_envoyer", entreprise: "Acme", poste: "Chef de projet", lien: "https://employeur.fr/offre", envoi: envoi() })]);
  const OFFRE = tu("verifier_offre", { meme_offre: "oui", titre: "Chef de projet", lieu: "", contrat: "", experience_min: 0, ouverte: "oui", difference: "" });
  let vu = false;
  const client = { beta: { messages: { create: async (req) => { const x = repondre(elements(req.messages[0].content.at(-1).text)); const c = vu ? [x] : [OFFRE, x]; vu = true; return { content: c, usage: {}, stop_reason: "tool_use" }; } } } };
  const R2 = routesChrome({ sb: B.sb, cp: B.cp, client, telecharger: async () => ({ nom: "CV.pdf", buffer: Buffer.from("%PDF") }) });
  const s = http.createServer((q, r) => R2.route(q, r).catch((e) => { console.error(e.message); r.writeHead(500).end(); }));
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  const appel = async (route, corps) => (await fetch(`http://127.0.0.1:${s.address().port}/chrome/${route}`, { method: "POST", headers: { authorization: "Bearer x" + Math.random(), "content-type": "application/json" }, body: JSON.stringify(corps) })).json();
  const p = await appel("prendre", {}); assert.ok(p.envoiId, "pas prise : " + JSON.stringify(B.fiche("c1").envoi));
  for (const corps of pages) await appel("pas", { envoiId: p.envoiId, signaux: {}, ...corps });
  s.close(); return B.fiche("c1");
}
const page = (texte, elements = [], url = "https://employeur.fr/offre") => ({ url, titre: "Offre", cadres: [{ url, titres: [], texte, elements }] });
const bouton = (t) => [{ ref: "e1", tag: "button", texte: t }];
const clic = (etape = 2) => (E) => (E.length ? tu("cliquer", { ref: "e1", etape }) : fin());
const MERCI = "Votre candidature a bien été envoyée. Créez un mot de passe pour la suivre.";
const mdp = [{ ref: "m", tag: "input", type: "password", label: "Mot de passe" }];

await essai("6. Chrome : « Postuler » en un clic, la confirmation propose de créer un compte : jamais « pas partie »", async () => {
  const f = await chrome(clic(), [{ page: page("Votre profil est prêt", bouton("Postuler")) }, { resultats: ["ok"], page: page(MERCI, mdp) }]);
  assert.ok(f.statut === "envoyee" || f.envoi.etat !== "pas_parti", `${f.envoi.statut}/${f.envoi.action}/${f.envoi.etat}`);
});
await essai("7. Chrome : « Envoyer » puis confirmation avec « créez un compte » : notée envoyée", async () => {
  const f = await chrome(clic(7), [{ page: page("Votre profil est prêt", bouton("Envoyer ma candidature")) }, { resultats: ["ok"], page: page(MERCI, mdp) }]);
  assert.equal(f.statut, "envoyee", `${f.envoi.statut}/${f.envoi.action}/${f.envoi.etat}`);
});
await essai("8. Chrome fermé après un clic « Je confirme » (étape 7) : la fiche ne retourne pas attendre un navigateur", async () => {
  const f = await chrome(clic(7), [{ page: page("Votre profil est prêt", bouton("Je confirme")) }, { abandon: true }]);
  assert.notEqual(f.envoi.action, "navigateur", "prendre_chrome la reprendrait et recliquerait (etat=" + f.envoi.etat + ")");
});
await essai("9. Chrome : « Prendre la main » juste après un « Postuler » en un clic : jamais « pas partie »", async () => {
  const f = await chrome(clic(), [{ page: page("Votre profil est prêt", bouton("Postuler")) }, { resultats: ["ok"], main: true }]);
  assert.notEqual(f.envoi.etat, "pas_parti");
});

// ---------- deux fiches, deux chemins ----------
const dir = { fin: async () => {} };
const enCours = (n) => ({ statut: "en_cours", agent: "coachplus", consigne: "Marie", n, fichiers: [] });
const controle = (B, id) => controlerAvantEnvoi({ sb: B.sb, cp: B.cp, envoi_id: B.fiche(id).envoi.n, owner: O, path: "candidatures/" + id, c: structuredClone(B.fiche(id)), dir });
const jumelle = (lien, e) => ({ statut: "a_envoyer", entreprise: "Acme", poste: "Chef de projet", lien, envoi: e });

await essai("10. Deux fiches de la même offre prises en même temps (2 places par machine) : une seule part", async () => {
  const B = base([profil(), doc("c1", jumelle("https://a.fr/1", enCours(1))), doc("c2", jumelle("https://b.fr/2", enCours(2)))]);
  const L = await Promise.all([controle(B, "c1"), controle(B, "c2")]);
  assert.equal(L.filter(Boolean).length, 1, L.filter(Boolean).length + " envois autorisés");
});
await essai("11. Jumelle « pas sûr qu'elle soit partie » : l'autre fiche de la même offre ne part pas seule", async () => {
  const B = base([profil(), doc("c1", jumelle("https://a.fr/1", { statut: "bloquee", etat: "pas_sur" })), doc("c2", jumelle("https://b.fr/2", enCours(2)))]);
  assert.equal(await controle(B, "c2"), null);
});

const gmail = (vus = []) => { const envois = []; return { envois, gm: { envoyer: async (b) => envois.push(b), chercher: async (q) => ({ messages: vus.filter((m) => (!/subject:"([^"]*)"/.test(q) || m.objet === /subject:"([^"]*)"/.exec(q)[1]) && (!/after:(\d+)/.test(q) || Date.parse(m.le) / 1000 >= +/after:(\d+)/.exec(q)[1])) }) } }; };
const mail = (x = {}) => ({ statut: "valide", valide: true, a: "rh@acme.fr", texte: "Bonjour", objet: "Candidature", ...x });
const pieces = [{ type: "cv", url: "https://x/cv.pdf" }, { type: "lettre", url: "https://x/l.pdf" }];
const vieux = () => new Date(Date.now() - 3600e3).toISOString();
const envoyer = (B, g) => G.envoyerValides(B.sb, B.cp, { owner: O }, g.gm, { abonne: true });

await essai("12. Agent sur le formulaire (envoi en cours ou « pas sûr ») : l'e-mail de candidature ne part pas en plus", async () => {
  const vrai = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u).includes("127.0.0.1") ? vrai(u, o) : new Response("%PDF-1.4"));
  process.env.SUPABASE_URL ||= "https://x";
  try {
    for (const e of [{ statut: "en_cours", clic: "7", agent: "coachplus" }, { statut: "bloquee", etat: "pas_sur" }]) {
      const B = base([profil(), doc("c1", { statut: "a_envoyer", entreprise: "Acme", poste: "Chef de projet", envoi: { ...e, fichiers: pieces }, mailCandidature: mail() })]), g = gmail();
      // le code s'arrête au téléchargement des PDF (adresse fausse) : il suffit qu'il ait réservé l'envoi
      await envoyer(B, g);
      assert.ok(["valide", "erreur"].includes(B.fiche("c1").mailCandidature.statut) && !B.fiche("c1").mailCandidature.enCoursLe, "envoi « " + e.statut + " » : le mail a quand même été pris (" + B.fiche("c1").mailCandidature.statut + ")");
    }
  } finally { globalThis.fetch = vrai; }
});
await essai("13. E-mail de candidature en route (ou déjà au statut « envoyé ») : l'agent ne prend pas aussi le formulaire", async () => {
  for (const s of ["envoi_en_cours", "envoye"]) {
    const B = base([profil(), doc("c1", { ...jumelle("https://a.fr/1", enCours(1)), mailCandidature: mail({ statut: s, enCoursLe: new Date().toISOString() }) })]);
    assert.equal(await controle(B, "c1"), null, "mailCandidature « " + s + " » ignoré avant l'envoi");
  }
});
await essai("14. Coupure après l'envoi du mail, retrouvé dans les envoyés : la fiche passe « envoyée »", async () => {
  const B = base([profil(), doc("c1", { statut: "a_envoyer", entreprise: "Acme", mailCandidature: mail({ statut: "envoi_en_cours", enCoursLe: vieux() }) })]);
  await envoyer(B, gmail([{ id: "1", objet: "Candidature", le: new Date().toISOString() }]));
  assert.equal(B.fiche("c1").statut, "envoyee", "mail noté « envoye » mais fiche « " + B.fiche("c1").statut + " » : l'agent peut encore postuler par le formulaire");
});
await essai("15. Deux offres d'une même société à la même adresse : un vieux mail ne prouve pas l'envoi de la 2e", async () => {
  const B = base([profil(), doc("c0", { statut: "envoyee", entreprise: "Acme", mailCandidature: mail({ statut: "envoye", envoyeLe: vieux() }) }), doc("c1", { statut: "a_envoyer", entreprise: "Acme", mailCandidature: mail({ statut: "envoi_en_cours", enCoursLe: vieux(), objet: "Candidature Data" }) })]);
  await envoyer(B, gmail([{ id: "le mail de c0", objet: "Candidature Dev", le: vieux() }]));
  assert.notEqual(B.fiche("c1").mailCandidature.statut, "envoye", "notée envoyée alors que rien n'est parti pour cette offre");
});
await essai("16. Deux machines relèvent le courrier en même temps : une seule relance", async () => {
  const B = base([doc("c1", { statut: "envoyee", entreprise: "Acme", poste: "Chef", dateEnvoi: R.plusJours(R.today(), -8), prochaineRelance: R.today(), recruteur: { email: "rh@acme.fr" }, historique: [] })]);
  const g = gmail();
  const lire = () => structuredClone({ ...B.fiche("c1"), id: "c1" });
  const un = () => R.relancer({ sb: B.sb, owner: O, gm: g.gm, mime: (x) => x, profil: { nom: "Marie" }, lireCands: async () => [lire()], relire: async () => lire(), ecrire: async (c) => { const { id, ...d } = c; B.docs[0].data = d; }, reserver: (c) => G.reserverRelance(B.sb, O, c), pousser: async () => {} });
  await Promise.all([un(), un()]);
  assert.equal(g.envois.length, 1, g.envois.length + " relances parties");
});

// ---------- protections lues dans le SQL et le code (lecture du texte, pas d'exécution) ----------
await essai("17. [lu, SQL] Deux passages en même temps : une fiche n'est prise qu'une fois (verrou de ligne, verrou par personne pour Chrome)", async () => {
  assert.match(sql("correctifs-tour-11-2026-12-25.sql"), /for update skip locked/);
  assert.match(sql("agent-chrome.sql"), /pg_advisory_xact_lock[\s\S]*for update skip locked/);
});
await essai("18. [lu, SQL] Arrêt net après un clic noté : « à vérifier », jamais remise en file (serveur 45 min, Chrome 15 min)", async () => {
  const s = sql("correctifs-tour-11-2026-12-25.sql");
  assert.ok(s.indexOf("->>'clic' = e.id::text") > 0 && s.indexOf("->>'clic' = e.id::text") < s.indexOf("'\"valide\"'"));
  assert.match(sql("agent-chrome.sql"), /'clic' = e\.id::text then jsonb_build_object\('statut', 'bloquee', 'action', 'main'/);
});
await essai("19. Accusé de réception reçu alors que la fiche dit « pas partie » : elle passe « envoyée », plus rien ne la reprend", async () => {
  const c = G.appliquer({ statut: "a_envoyer", envoi: { statut: "bloquee", action: "navigateur", etat: "pas_parti" } }, { type: "accuse", dateMail: R.today(), resume: "", expediteur: "RH", emailExpediteur: "", reponse: "" }, { id: "m", adresse: "rh@acme.fr", nom: "RH", objet: "Accusé", texte: "bien reçu" });
  assert.equal(c.statut, "envoyee");
  assert.match(sql("agent-chrome.sql"), /x\.data->>'statut' = 'a_envoyer'/);
});
await essai("20. La base refuse le résultat après le clic : nouvel essai d'écriture (sinon « à vérifier » alors qu'on a vu la confirmation)", async () => {
  assert.doesNotMatch(src("index.mjs"), /if \(e2\) console\.error\(`\[\$\{envoi_id\}\] finir :`, e2\.message\);/, "index.mjs : finir raté = simple ligne de journal [lu]");
});
await essai("22. Envoyée puis supprimée du carnet : l'agent n'y repostule pas tout seul, seulement si la personne le demande", async () => {
  const c = (plus) => ({ statut: "a_envoyer", entreprise: "Acme", poste: "Chef de projet", ville: "Lyon", lien: "https://autre.fr/9", envoi: { ...enCours("7"), ...plus } });
  const regl = doc("x", {}); regl.path = "demandes/envois"; regl.col = "demandes"; regl.data = { parties: [{ entreprise: "Acme", poste: "Chef de projet", ville: "Lyon", lien: "https://acme.fr/1", le: R.today() }] };
  const B1 = base([profil(), regl, doc("c1", c())]); assert.equal(await controle(B1, "c1"), null); assert.equal(B1.fiche("c1").envoi.etat, "pas_parti");
  const B2 = base([profil(), regl, doc("c1", c({ parMain: true }))]); assert.ok(await controle(B2, "c1"), "« Confier » après l'avertissement : c'est son choix");
});
await essai("23. Même poste chez la même entreprise, autre lien : bloquée une fois, puis envoyée si la personne dit que c'est une autre offre", async () => {
  const deja = doc("c0", { statut: "envoyee", entreprise: "Acme", poste: "Chef de projet", ville: "Lyon", lien: "https://a.fr/1", dateEnvoi: R.today() });
  const c = (plus, lien = "https://a.fr/2") => ({ statut: "a_envoyer", entreprise: "Acme", poste: "Chef de projet", ville: "Lyon", lien, envoi: { ...enCours("7"), relanceLe: R.today(), ...plus } });
  const B1 = base([profil(), deja, doc("c1", c())]); assert.equal(await controle(B1, "c1"), null); assert.match(B1.fiche("c1").envoi.raison, /même poste chez cette entreprise/);
  assert.ok(await controle(base([profil(), deja, doc("c1", c({ autreOffre: true }))]), "c1"));
  assert.equal(await controle(base([profil(), deja, doc("c1", c({ autreOffre: true }, "https://a.fr/1"))]), "c1"), null, "même adresse : jamais, quoi qu'on dise");
});
{
  const { jugerPostuler, reperes } = await import("../src/agent.mjs");
  const L = (els) => ({ cadres: [{ url: "https://acme.fr/x", titres: [], texte: "", elements: els }] }), b = (texte) => ({ ref: "1", tag: "button", type: "button", texte });
  const juge = (avant, els, apres, els2, plus) => { const s = { postule: { ...reperes(L(els), avant), ...plus } }; jugerPostuler(s, "https://acme.fr/x", apres, L(els2)); return !!s.clicEnvoi; };
  await essai("24. « Postuler » ouvre une 1re étape à choix (« Suivant ») : pas « peut-être partie »", async () => {
    const els = [{ ref: "2", tag: "select", label: "Niveau d'études" }, { ref: "3", tag: "input", type: "radio", label: "Oui" }, b("Suivant")];
    for (const plus of [{ poste: true }, {}]) assert.equal(juge("Offre", [b("Postuler")], "Étape 1 sur 4", els, plus), false);
    // offres voisines avec leurs filtres : toujours « pas sûr »
    assert.equal(juge("Offre", [b("Postuler")], "Offres similaires", [{ ref: "2", tag: "select", label: "Filtrer par contrat" }, b("Suivant")], { poste: true }), true);
  });
  await essai("26. « Étape suivante », « Valider et continuer »… : une étape de plus n'est pas « peut-être partie », une page inconnue le reste", async () => {
    const { clicPeutEnvoyer, boutonPostuler, boutonEtape } = await import("../src/agent.mjs");
    for (const t of ["Étape suivante", "Poursuivre", "Enregistrer et continuer", "Valider et continuer", "Passer à l'étape suivante", "Save and continue"]) {
      assert.equal(clicPeutEnvoyer(L([b(t)]), "1", true, 3), false, t); assert.ok(boutonPostuler(L([b(t)]), "1") && boutonEtape(L([b(t)]), "1"), t);
      assert.equal(juge("Étape 1", [{ ref: "2", tag: "input", type: "text", label: "Nom" }, b(t)], "Étape 2", [{ ref: "2", tag: "input", type: "text", label: "Salaire" }, b(t)], { poste: true, etape: true }), false, t);
      assert.equal(juge("Étape 3", [b(t)], "Offres similaires", [b("Mes alertes")], { poste: true, etape: true }), true, t);
    }
    assert.equal(clicPeutEnvoyer(L([b("Valider")]), "1", true, 3), true); assert.equal(clicPeutEnvoyer(L([b("Envoyer et continuer")]), "1", true, 3), true);
  });
  await essai("25. Compte créé ou connexion faite par la personne, puis fenêtre fermée : pas « peut-être partie »", async () => {
    const mdp = [{ ref: "2", tag: "input", type: "password", label: "Mot de passe" }], main = { poste: true, main: true, compte: true };
    assert.equal(juge("Créer un compte", mdp, "Un e-mail d'activation de votre compte vient de vous être envoyé.", [], main), false);
    assert.equal(juge("Connectez-vous", mdp, "Offre comptable", [b("Postuler")], main), false);
    assert.equal(juge("Connectez-vous", mdp, "Bienvenue", [b("Mes alertes")], main), true, "rien ne le dit : on ne sait pas, elle a pu l'envoyer elle-même");
  });
}

await essai("27. Mail de candidature validé, puis candidature abandonnée, en pause, refusée ou déjà en entretien : il ne part plus", async () => {
  for (const [p, attendu] of [[{ statut: "abandon", decision: "stop" }, "annule"], [{ statut: "a_envoyer", decision: "pause" }, "a_valider"], [{ statut: "refus" }, "annule"], [{ statut: "entretien" }, "annule"]]) {
    const B = base([profil(), doc("c1", { entreprise: "Acme", poste: "Chef", ...p, envoi: { statut: "bloquee", action: "mail", fichiers: pieces }, mailCandidature: mail({ valideLe: vieux() }) })]), g = gmail();
    await envoyer(B, g); const x = B.fiche("c1");
    assert.deepEqual([g.envois.length, x.statut, x.mailCandidature.statut, x.mailCandidature.valide], [0, p.statut, attendu, false], JSON.stringify(p));
  }
});
await essai("28. Réponse validée vers une adresse qui ne reçoit pas : la fiche le dit, elle n'attend pas pour rien", async () => {
  for (const a of ["julie.martin@francetravail.fr", "noreply@acme.fr", "pas une adresse"]) {
    const B = base([profil(), doc("c1", { statut: "entretien", entreprise: "Acme", reponseMail: { valide: true, valideLe: vieux(), a, draft: "Bonjour, je confirme.", objet: "Entretien" } })]), g = gmail();
    await envoyer(B, g); const r = B.fiche("c1").reponseMail;
    assert.equal(g.envois.length, 0); assert.equal(r.valide, false, a); assert.match(r.erreur || "", /ne reçoit pas de réponse/);
  }
});
await essai("29. « Votre profil a été transmis », suivi de préférences : « pas sûr », jamais « pas partie » ; une vraie étape reste une étape", async () => {
  const { jugerPostuler, reperes, ditTransmis } = await import("../src/agent.mjs");
  const L = (els) => ({ cadres: [{ url: "https://acme.fr/x", titres: [], texte: "", elements: els }] }), b = (texte) => ({ ref: "1", tag: "button", type: "button", texte });
  const juge = (apres, els, plus) => { const s = { postule: { ...reperes(L([b("Postuler")]), "Offre"), ...plus } }; jugerPostuler(s, "https://acme.fr/x", apres, L(els)); return !!s.clicEnvoi; };
  const suite = [{ ref: "2", tag: "select", label: "Mobilité" }, { ref: "3", tag: "input", type: "tel", label: "Téléphone" }, b("Continuer")];
  for (const plus of [{ poste: true }, {}]) assert.equal(juge("C'est fait ! Votre profil a été transmis au recruteur. Précisez vos préférences.", suite, plus), true);
  for (const t of ["Étape 1 sur 4", "Votre candidature sera transmise au recruteur à la fin.", "Un code vous a été envoyé par e-mail.", "Votre candidature n'est pas encore envoyée."]) for (const plus of [{ poste: true }, {}]) assert.equal(juge(t, suite, plus), false, t);
  assert.equal(ditTransmis("Votre CV a été reçu", "Votre CV a été reçu"), false, "déjà écrit avant le clic");
});
await essai("30. « Votre candidature n'a pas été envoyée » : pas une preuve d'envoi", async () => {
  for (const t of ["Votre candidature n'a pas été envoyée.", "Votre candidature n’a pas pu être envoyée", "Your application was not submitted.", "Candidature non envoyée"]) assert.equal(preuveEnvoi(SITE + "/offre", t), false, t);
  for (const t of ["Votre candidature a bien été envoyée.", "Your application has been submitted."]) assert.equal(preuveEnvoi(SITE + "/offre", t), true, t);
});

await essai("31. Le site répond mal après « Envoyer » et l'agent insiste : un seul envoi, « pas sûr »", async () => {
  const insiste = () => { let n = 0; return fauxClaude((E) => { const x = E.find((e) => e.tag === "button"); return x && n++ < 4 ? tu("cliquer", { ref: x.ref, etape: 7 }) : fin(); }); };
  for (const m of ["500", "500form"]) { const x = await agent("b" + m, { m, claude: insiste() }); assert.equal(x.recu, 1, m + " : " + x.recu + " envois"); assert.equal(x.res.etat, "pas_sur"); }
});
await essai("32. Reclic permis après une correction, une nouvelle étape ou une demande nouvelle du site ; refusé sinon, même après un autre bouton", async () => {
  const { noterEnvoi, oublierEnvoi, envoiRepete, noterFait } = await import("../src/agent.mjs");
  const L = (els) => ({ cadres: [{ url: "https://acme.fr/x", titres: [], texte: "", elements: els }] }), b = (ref, texte) => ({ ref, tag: "button", type: "submit", texte }), nom = { ref: "9", tag: "input", type: "text", label: "Nom" };
  const p = L([nom, b("1", "Valider"), b("5", "Transmettre")]), u = "https://acme.fr/x", neuf = (serveur) => { const s = { clicEnvoi: true }; noterEnvoi(s, p, "1", u, "Formulaire", serveur); return s; };
  const non = (s, l = p, ref = "1", url = u, vu = "Formulaire") => envoiRepete(s, l, ref, url, vu);
  assert.equal(envoiRepete({ clicEnvoi: false }, p, "1", u), false); assert.equal(non(neuf()), true); assert.equal(non(neuf(), p, "1", u + "?ok=1"), true, "même formulaire, paramètre en plus");
  const ERR = "Ce champ est obligatoire", RE = "Une erreur est survenue, réessayez", remplit = (s) => noterFait(s, "remplir", { texte: "x" }, { label: "Nom" });
  let s = neuf(); remplit(s); assert.equal(non(s), true, "champs vidés par le site sans rien dire : pas une correction"); assert.equal(non(s, p, "1", u + "/9"), true, "ni à une autre adresse");
  assert.equal(non(s, p, "1", u, "Merci ! Veuillez vérifier vos mails"), true, "le site remercie");
  assert.equal(non(s, p, "1", u, ERR), false, "corrigé"); noterEnvoi(s, p, "1", u, ""); remplit(s); assert.equal(non(s, p, "1", u, ERR), false, "corrigé 2 fois"); noterEnvoi(s, p, "1", u, ""); remplit(s); assert.equal(non(s, p, "1", u, ERR), true, "pas 3");
  s = neuf(); remplit(s); assert.equal(non(s, p, "1", u, RE), false); noterEnvoi(s, p, "1", u, ""); remplit(s); assert.equal(non(s, p, "1", u, RE), true, "« réessayez » : une fois");
  s = neuf(); assert.equal(non(s, p, "1", u, "Vérifiez puis confirmez"), false); noterEnvoi(s, p, "1", u, ""); assert.equal(non(s, p, "1", u, "Vérifiez puis confirmez"), true, "la demande ne vaut qu'une fois");
  assert.equal(non(neuf(), p, "1", u, "C'est dans la boîte !"), true); assert.equal(non(neuf(), p, "1", u, "Votre candidature a été transmise. Vérifiez vos mails"), true);
  for (const t of ["Nous avons bien reçu vos informations", "Informations reçues", "Candidature validée", "Votre dossier est complet", "Vos informations ont été enregistrées avec succès", "Informations saisies : Marie Durand", "Application completed", "Votre candidature a bien été enregistrée, sans erreur"]) assert.equal(non(neuf(), p, "1", u, t), true, "2e envoi après « " + t + " »");
  for (const t of ["Veuillez saisir un e-mail valide", "Format du téléphone incorrect", "Ce champ est vide", "Merci de compléter les champs", "Le CV est obligatoire"]) { s = neuf(); s.envois.forEach((m) => (m.corrige = true)); assert.equal(non(s, p, "1", u, t), false, t); }
  s = neuf(); noterEnvoi(s, p, "5", u, ""); assert.equal(non(s), true, "un autre clic d'envoi n'efface pas le premier");
  assert.equal(non(neuf(), L([b("1", "Valider")]), "1", u + "/2"), false, "autre page");
  assert.equal(non(neuf(), L([{ ...nom, label: "Salaire" }, b("1", "Valider")])), false, "étape suivante"); assert.equal(non(neuf(), L([nom, { ...nom, ref: "8", label: "Parcours" }, b("1", "Valider")])), false, "section de plus");
  assert.equal(non(neuf(), L([nom, b("1", "Valider"), b("2", "Valider")]), "2"), false, "fenêtre de confirmation");
  s = neuf(true); assert.equal(non(s), false, "rien n'est parti"); s.dernierEnvoi.requete = true; assert.equal(non(s), true); oublierEnvoi(s); assert.equal(non(s), false, "clic pas fait");
  s = neuf(true); s.dernierEnvoi.erreur = s.dernierEnvoi.corrige = true; assert.equal(non(s, L([b("3", "Réessayer")]), "3", u + "/2"), true, "erreur du site");
});
await essai("33. Refus reçu après la validation d'un remerciement : il est retenu. Pass terminé : le mail de candidature le dit", async () => {
  const c = G.appliquer({ statut: "envoyee", mailAuto: { statut: "a_envoyer", valide: true, a: "rh@acme.fr", texteVoulu: "Merci" }, dossierCompetences: { statut: "reponse_validee", valide: true } }, { type: "refus", dateMail: R.today(), resume: "", expediteur: "RH", emailExpediteur: "", reponse: "" }, { id: "m", adresse: "rh@acme.fr", nom: "RH", objet: "Refus", texte: "non" });
  assert.deepEqual([c.statut, c.mailAuto.statut, c.mailAuto.valide, c.dossierCompetences.statut], ["refus", "a_valider", false, "reponse_a_valider"]);
  const B = base([profil(), doc("c1", { statut: "a_envoyer", entreprise: "Acme", mailCandidature: mail({ valideLe: vieux() }) })]), g = gmail();
  await G.envoyerValides(B.sb, B.cp, { owner: O }, g.gm, { abonne: false });
  assert.equal(g.envois.length, 0); assert.equal(B.fiche("c1").mailCandidature.statut, "erreur"); assert.match(B.fiche("c1").mailCandidature.raison, /pass Coach\+ est terminé/);
});

await essai("34. Page muette (script sans fin) : la lecture rend la main au lieu de bloquer l'agent", async () => {
  const { borne } = await import("../src/navigateur.mjs");
  await assert.rejects(borne(new Promise(() => {}), 50), /muette/); assert.equal(await borne(Promise.resolve(3), 50), 3);
});

await essai("35. Mail de candidature validé vers « rh@acme.fr. » : la fiche le dit", async () => {
  const B = base([profil(), doc("c1", { statut: "a_envoyer", entreprise: "Acme", envoi: { statut: "bloquee", action: "mail", fichiers: pieces }, mailCandidature: mail({ a: "rh@acme.fr.", valideLe: vieux() }) })]), g = gmail();
  await envoyer(B, g); assert.equal(g.envois.length, 0); assert.equal(B.fiche("c1").mailCandidature.statut, "erreur"); assert.match(B.fiche("c1").mailCandidature.raison, /adresse/);
});

/* ---------- Tour 9 (31/12/2026) ---------- */
for (const panne of ["tri", "lecture", "base"]) await essai("36. Réponse d'un recruteur arrivée pendant une panne (" + panne + ") : jamais perdue, et pas de relance derrière", async () => {
  const { demarrerReception } = await import("../src/reception.mjs");
  const B = base([profil(), doc("c1", { statut: "envoyee", entreprise: "Acme", poste: "Chef de projet", dateEnvoi: "2026-01-02", prochaineRelance: "2026-01-09", contact: "rh@acme.fr", historique: [], envoi: {} })]);
  await B.cp.from("gmail").insert({ owner: O, email: "marie@ex.fr", traites: [], transfert: {} });
  let n = 0; const client = { messages: { create: async () => { if (panne === "tri" || n++) throw new Error("529"); return { content: [{ type: "tool_use", input: { recrutement: ["m1"] } }], usage: {} }; } } };
  let muette = panne === "base"; const sb = { ...B.sb, from: (t) => { if (muette) throw new Error("base muette"); return B.sb.from(t); } };
  const { serveur, enAttente, vider, aRevoir, reprendre } = demarrerReception({ sb, cp: B.cp, port: 0, client });
  const lot = { mails: [{ id: "m1", thread: "", boite: "marie@ex.fr", de: "RH <rh@acme.fr>", adresse: "rh@acme.fr", nom: "RH", objet: "Votre candidature : entretien", date: new Date().toUTCString(), messageId: "<1@acme>", texte: "Nous souhaitons vous rencontrer mardi.", html: "" }] };
  enAttente.set(O, lot); await vider(O);
  const traites = async () => (await B.cp.from("gmail").select("*").eq("owner", O).maybeSingle()).data.traites;
  if (panne === "base") { assert.deepEqual(await traites(), []); assert.equal(aRevoir.size, 1, "remis en attente"); muette = false; await reprendre([...aRevoir.keys()][0]); }
  serveur.close(); assert.equal(B.fiche("c1").mails?.length, 1, "le mail n'est pas sur la fiche"); assert.deepEqual(await traites(), ["m1"]); assert.ok(!enAttente.get(O));
  const g = gmail(), lire = async () => [{ ...structuredClone(B.fiche("c1")), id: "c1" }];
  await R.relancer({ sb: B.sb, owner: O, mime: G._pourEssais.mime, profil: { nom: "Marie" }, lireCands: lire, relire: async () => (await lire())[0], ecrire: async () => {}, pousser: async () => {}, gm: { ...g.gm, chercher: async () => ({ messages: [] }) } });
  assert.equal(g.envois.length, 0, "relance envoyée au recruteur qui vient de répondre");
});
await essai("37. Vieil onglet Chrome fermé après que le téléphone a repris et envoyé : la fiche ne change pas, rien ne repart", async () => {
  const B = base([profil(), doc("c1", { statut: "a_envoyer", entreprise: "Acme", poste: "Chef de projet", lien: "https://acme.example/offre", envoi: { statut: "bloquee", action: "navigateur", agent: "coachplus", consigne: "Marie", fichiers: [], parMain: true } })]);
  const f = () => B.fiche("c1"), avant = B.cp.rpc; let n = 0, dec = 0; const vrai = Date.now; Date.now = () => vrai() + dec;
  try {
    B.cp.rpc = async (nom, a) => {
      if (nom === "prendre_chrome") { // agent-chrome.sql : reprise après 15 min sans clic noté
        const e = f().envoi; if (e.statut === "en_cours" && Date.now() - Date.parse(e.debut) > 15 * 60e3 && e.clic !== String(n)) Object.assign(e, { statut: "bloquee", action: "navigateur" });
        if (!(f().statut === "a_envoyer" && e.statut === "bloquee" && e.action === "navigateur")) return { data: null };
        Object.assign(e, { statut: "en_cours", par: "chrome", debut: new Date(Date.now()).toISOString() });
        return { data: { envoi_id: ++n, owner: O, path: "candidatures/c1", data: structuredClone(f()) } };
      }
      if (nom === "finir") { const { envoi, ...r } = a.p_patch; Object.assign(f(), r); Object.assign(f().envoi, envoi || {}); return {}; }
      return avant(nom, a);
    };
    const u = (name, input) => ({ content: [{ type: "tool_use", id: name, name, input }], usage: {}, stop_reason: "tool_use" });
    const client = { beta: { messages: { create: async (req) => { const t = req.messages[0].content.at(-1).text, b = elements(t).find((e) => e.tag === "button");
      return !/verifier_offre/.test(t) ? u("verifier_offre", { meme_offre: "oui", titre: "Chef de projet", lieu: "", contrat: "", experience_min: 0, ouverte: "oui", difference: "" }) : b ? u("cliquer", { ref: b.ref, etape: 4 }) : u("terminer", { resultat: "bloquee", action: "site", raison: "Pas de confirmation." }); } } } };
    const ch = routesChrome({ sb: B.sb, cp: B.cp, client }), s = http.createServer((q, r) => ch.route(q, r)); await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
    const appel = async (route, corps = {}) => (await fetch(`http://127.0.0.1:${s.address().port}/chrome/${route}`, { method: "POST", headers: { authorization: "Bearer x" }, body: JSON.stringify(corps) })).json();
    const page = (h, b) => ({ page: { url: "https://acme.example/offre", titre: "Offre", cadres: [{ url: "https://acme.example/offre", titres: ["Chef de projet"], texte: h, elements: b ? [{ ref: "e1", tag: "button", texte: "Envoyer ma candidature" }] : [] }] }, signaux: {} });
    const a = await appel("prendre"); dec = 16 * 60e3; const b = await appel("prendre", { client: "telephone" }); assert.ok(a.envoiId && b.envoiId);
    let r = await appel("pas", { envoiId: b.envoiId, ...page("Chef de projet chez Acme", true) });
    for (let i = 0; i < 8 && !r.fin; i++) r = await appel("pas", { envoiId: b.envoiId, resultats: ["fait"], ...page(i ? "Traitement en cours" : "Chef de projet chez Acme", !i) });
    const fini = structuredClone(f().envoi); assert.equal(fini.etat, "pas_sur");
    await appel("pas", { envoiId: a.envoiId, abandon: true, resultats: [] });
    assert.deepEqual(f().envoi, fini); assert.ok(!(await appel("prendre")).envoiId, "reprise : 2e envoi"); s.close(); s.closeAllConnections();
  } finally { Date.now = vrai; }
});

/* ---------- Tour 10 (31/12/2026) ---------- */
const mailDe = (id, adresse, objet, texte) => ({ id, thread: "", boite: "marie@ex.fr", de: adresse, adresse, nom: "", objet, date: new Date().toUTCString(), messageId: "<" + id + "@x>", texte, html: "" });
await essai("38. Panne, deux candidatures chez Acme et des pubs qui arrivent : le mail du recruteur attend sa reprise, personne n'est relancé", async () => {
  const { demarrerReception } = await import("../src/reception.mjs");
  const c = (poste) => ({ statut: "envoyee", entreprise: "Acme", poste, dateEnvoi: "2026-01-02", prochaineRelance: "2026-01-09", contact: "rh@acme.fr", historique: [], envoi: {} });
  const B = base([profil(), doc("c1", c("Chef de projet")), doc("c2", c("Ingénieur"))]);
  await B.cp.from("gmail").insert({ owner: O, email: "marie@ex.fr", traites: [], transfert: {} });
  let panne = true; const client = { messages: { create: async () => { if (panne) throw new Error("529"); return { content: [{ type: "tool_use", input: { recrutement: ["m1"], type: "entretien", match: "c2", entreprise: "Acme", resume: "Entretien mardi" } }], usage: {} }; } } };
  const { serveur, enAttente, vider, aRevoir, reprendre } = demarrerReception({ sb: B.sb, cp: B.cp, port: 0, client });
  enAttente.set(O, { mails: [mailDe("m1", "rh@acme.fr", "Votre candidature", "Nous souhaitons vous rencontrer mardi.")] }); await vider(O);
  for (let i = 0; i < 6; i++) { enAttente.set(O, { mails: [mailDe("p" + i, "promo@boutique.fr", "Soldes", "Tout à -50 %")] }); await vider(O); }
  const m1 = [...aRevoir.keys()].find((m) => m.id === "m1"); assert.equal(m1?.essais, 1, "ses reprises ont été consommées par les pubs");
  for (const id of ["c1", "c2"]) assert.ok(B.fiche(id).prochaineRelance > R.today(), "relancée alors qu'Acme vient d'écrire");
  panne = false; await reprendre(m1); assert.equal(B.fiche("c2").mails?.length, 1); assert.equal(B.fiche("c2").statut, "entretien"); assert.ok(!B.fiche("c1").mails);
  for (const m of [...aRevoir.keys()]) await reprendre(m); assert.equal(aRevoir.size, 0); serveur.close();
});
await essai("39. Base muette au moment où le mail arrive (boîte, abonnement ou candidatures) : le mail est gardé, jamais de 2e fiche", async () => {
  const { demarrerReception } = await import("../src/reception.mjs");
  for (const quoi of ["gmail", "abonne", "candidatures"]) {
    const B = base([profil(), doc("c1", { statut: "envoyee", entreprise: "Acme", poste: "Chef de projet", contact: "rh@acme.fr", historique: [], envoi: {} })]);
    await B.cp.from("gmail").insert({ owner: O, email: "marie@ex.fr", traites: [], transfert: {} });
    let muet = true; const non = { data: null, error: new Error("base muette") }, sourd = { select: () => sourd, eq: () => sourd, maybeSingle: async () => non, then: (ok) => Promise.resolve(non).then(ok) };
    const cp = { ...B.cp, from: (t) => (muet && quoi === "gmail" && t === "gmail" ? sourd : B.cp.from(t)), rpc: async (n, a) => (muet && quoi === "abonne" && n === "abonne_actif" ? non : B.cp.rpc(n, a)) };
    const sb = { ...B.sb, from: (t) => { const b = B.sb.from(t); if (!(muet && quoi === "candidatures" && t === "docs")) return b; const eq = b.eq; b.eq = (k, v) => (v === "candidatures" ? sourd : (eq(k, v), b)); return b; } };
    const client = { messages: { create: async () => ({ content: [{ type: "tool_use", input: { recrutement: ["m1"], type: "demande", match: "", entreprise: "Acme", resume: "Une question" } }], usage: {} }) } };
    const { serveur, enAttente, vider, aRevoir, reprendre } = demarrerReception({ sb, cp, port: 0, client });
    enAttente.set(O, { mails: [mailDe("m1", "rh@acme.fr", "Votre candidature", "Une question ?")] }); await vider(O); assert.equal(aRevoir.size, 1, quoi + " : mail perdu");
    muet = false; await reprendre([...aRevoir.keys()][0]); serveur.close();
    assert.equal(B.docs.filter((d) => d.col === "candidatures").length, 1, quoi); assert.equal(B.fiche("c1").mails?.length, 1, quoi);
  }
});
await essai("40. « Prendre la main » : envoyée dans l'onglet ouvert par le site, puis fermée sans « J'ai fini » : c'est parti", async () => {
  const claude = fauxClaude(() => tu("terminer", { resultat: "bloquee", action: "captcha", raison: "Robot ?" }));
  const x = await agent("a40", { claude, main: async (page) => { const [pop] = await Promise.all([page.context().waitForEvent("page"), page.evaluate((u) => { window.open(u); }, SITE + "/offre?c=a40")]); await pop.waitForLoadState(); await pop.click("button"); await pop.waitForLoadState(); return { ok: false, page: pop }; } });
  assert.equal(x.recu, 1); assert.equal(x.res.etat, "parti", x.res.raison); assert.match(src("main.mjs"), /\{ ok: false, page: p \}/);
});

/* ---------- Tour 11 (31/12/2026) ---------- */
await essai("41. Champ oublié puis corrigé : l'agent peut renvoyer, une seule fois ; jamais après un remerciement", async () => {
  const A = await import("../src/agent.mjs"), u = "https://ex.fr/postuler", avant = "Postuler\nTéléphone";
  const L = (valeur, plus = {}) => ({ cadres: [{ elements: [{ ref: "t", tag: "input", type: "tel", label: "Téléphone", valeur, ...plus }, { ref: "b", tag: "button", type: "submit", label: "Envoyer ma candidature", texte: "Envoyer ma candidature" }] }] });
  const refuse = (vu, { plus = {}, corrige = true, serveur = false, rempli = "" } = {}) => { const s = { clicEnvoi: true }; A.noterEnvoi(s, L(rempli, plus), "b", u, avant, serveur); if (serveur) s.dernierEnvoi.requete = true; if (corrige) A.noterFait(s, "remplir", { ref: "t", texte: "06" }, L("").cadres[0].elements[0]); return [A.envoiRepete(s, L("06", plus), "b", u, avant + "\n" + vu), s]; };
  for (const serveur of [true, false]) {
    for (const t of ["Merci d'indiquer votre téléphone", "Merci d’ajouter votre CV", "Merci d'accepter les conditions", "Veuillez indiquer votre numéro", "Veuillez joindre votre CV", "Please fill out this field", "Please enter your phone number", "Ce champ est nécessaire"]) assert.equal(refuse(t, { serveur })[0], false, t);
    for (const t of ["Merci d'avoir postulé, indiquez-nous vos amis", "Merci pour votre candidature", "Merci ! Veuillez consulter vos mails", "Please check your inbox", "Veuillez patienter", ""]) assert.equal(refuse(t, { serveur })[0], true, "2e envoi après « " + t + " »");
  }
  const o = { plus: { obligatoire: true } }; assert.equal(refuse("", o)[0], false, "bulle du navigateur"); assert.equal(refuse("", { ...o, corrige: false })[0], true); assert.equal(refuse("", { ...o, rempli: "06" })[0], true, "formulaire complet, vidé par le site");
  assert.equal(refuse("Votre candidature a été transmise", o)[0], true);
  const [, s] = refuse("", o); A.noterEnvoi(s, L("06", o.plus), "b", u, avant); A.noterFait(s, "remplir", { ref: "t", texte: "07" }, L("").cadres[0].elements[0]); assert.equal(A.envoiRepete(s, L("07", o.plus), "b", u, avant), true, "3e clic");
});

/* ---------- Tour 12 (31/12/2026) : ce que fait le formulaire compte plus que les mots ---------- */
await essai("42. Formulaire vidé par le site après le clic : jamais renvoyé, quoi qu'il y ait d'autre dans la page ; gardé et corrigé : une fois de plus", async () => {
  const A = await import("../src/agent.mjs"), u = "https://ex.fr/postuler", avant = "Postuler";
  const ch = (label, valeur, plus = {}) => ({ ref: label, tag: "input", type: "text", label, valeur, ...plus }), L = (...c) => ({ cadres: [{ elements: [...c, { ref: "b", tag: "button", type: "submit", texte: "Envoyer ma candidature" }] }] });
  const lettre = ch("Recevoir les offres", "", { obligatoire: true });
  const joue = (avantClic, apres, corrige, vu) => { const s = { clicEnvoi: true }; A.noterEnvoi(s, avantClic, "b", u, avant); A.noterFait(s, "cliquer", {}, { texte: "Envoyer ma candidature" }); A.suivreEnvois(s, apres); for (const c of corrige) A.noterFait(s, "remplir", { texte: "x" }, c); return A.envoiRepete(s, L(...apres.cadres[0].elements.slice(0, -1).map((e) => (corrige.some((c) => c.label === e.label) ? { ...e, valeur: "x" } : e))), "b", u, avant + "\n" + vu); };
  const plein = L(ch("Nom", "Roy"), ch("Mail", "a@b.fr"), lettre), videe = L(ch("Nom", ""), ch("Mail", ""), lettre), re = [ch("Nom", ""), ch("Mail", "")];
  assert.equal(joue(plein, videe, re, ""), true, "inscription aux offres en pied de page");
  assert.equal(joue(plein, videe, re, "Vérifiez votre boîte mail."), true); assert.equal(joue(plein, videe, re, "Candidature prise en compte. Vérifiez vos informations"), true);
  assert.equal(joue(plein, L(ch("Nom", ""), ch("Mail", ""), lettre, ch("Comment nous avez-vous connu ?", "")), re, "Comment nous avez-vous connu ?"), true, "champ apparu après le succès");
  assert.equal(joue(plein, videe, re, "Ce champ est obligatoire"), true, "« obligatoire » sous les champs que le site vient de vider");
  const cv = ch("CV", "", { type: "file" }); assert.equal(joue(L(...plein.cadres[0].elements.slice(0, 3), cv), L(...videe.cadres[0].elements.slice(0, 3), cv), [...re, cv], "Le CV est obligatoire"), false, "le site vide tout mais dit pourquoi");
  assert.equal(joue(plein, videe, re, "Mail incorrect"), false);
  const f2 = (v, f) => L(ch("Nom", "Roy"), ch("Tel", v), ch("CV", "", { type: "file", fichiers: f }), ch("Lettre", "", { type: "file", fichiers: f }), ch("RGPD", undefined, { type: "checkbox", coche: !!f.length }));
  assert.equal(joue(f2("06 1", ["a.pdf"]), f2("06 1", []), [ch("Tel", "")], "Veuillez saisir un numéro de téléphone valide"), false, "fichiers et case perdus au rechargement : pas un formulaire vidé");
  const tel = ch("Téléphone *", ""), garde = L(ch("Nom", "Roy"), ch("Mail", "a@b.fr"), tel);
  // tour 16 : champ facultatif resté vide, succès dans des mots inconnus : le remplir n'est pas corriger
  const fac = L(ch("Nom", "Roy"), ch("Mail", "a@b.fr"), ch("Numéro de téléphone", ""));
  for (const t of ["Your profile is on its way. A numéro de téléphone helps recruiters", "Et voilà ! À très vite. Un numéro de téléphone aide les recruteurs à vous joindre.", "Votre profil part chez nos équipes. Un numéro de téléphone aide les recruteurs à vous joindre."]) assert.equal(joue(fac, fac, [ch("Numéro de téléphone", "")], t), true, t);
  // tour 16 : question ajoutée sous le même formulaire après « merci », même bouton
  assert.equal(joue(fac, L(...fac.cadres[0].elements.slice(0, 3), ch("Comment nous avez-vous connu ?", "", { obligatoire: true })), [ch("Comment nous avez-vous connu ?", "")], "C'est noté, merci ! Une dernière question avant de partir."), true, "question après le succès");
  assert.equal(joue(fac, L(...fac.cadres[0].elements.slice(0, 3), ch("Téléphone *", "", { obligatoire: true })), [ch("Téléphone *", "")], "Merci Marie ! Il nous manque votre numéro de téléphone."), false, "champ réclamé en remerciant");
  for (const t of ["Téléphone doit être rempli(e)", "Téléphone : dix chiffres", "Phone can't be blank", "Message est trop long"]) assert.equal(joue(garde, garde, [tel], t), false, t);
  assert.equal(joue(garde, garde, [tel], ""), true, "aucun mot du site");
  const gcv = L(ch("Nom", "Roy"), ch("CV", "", { type: "file", fichiers: ["a.pdf"] }));
  for (const t of ["Votre CV dépasse la taille autorisée.", "Ce type de fichier n'est pas pris en charge.", "La taille du fichier dépasse la limite autorisée.", "Fichier refusé par notre antivirus", "Oups, 2 Mo maximum"]) assert.equal(joue(gcv, gcv, [ch("CV", "", { type: "file" })], t), false, t);
  for (const t of ["C'est envoyé !", "Votre dossier nous est parvenu, nous reviendrons vers vous", "Merci"]) assert.equal(joue(gcv, gcv, [ch("Nom", "")], t), true, t); assert.equal(joue(garde, garde, [], "Bonne journée"), true);
  // Chrome : champs remplis dans la même série que le clic, la page lue avant les montre vides
  const s = { clicEnvoi: true }, ob = { obligatoire: true }, neuve = L(ch("Nom", "", ob), ch("Mail", "", ob)); A.noterSaisies(s, [{ nom: "remplir", element: ch("Nom", "") }, { nom: "remplir", element: ch("Mail", "") }]); A.noterEnvoi(s, neuve, "b", u, avant);
  for (const c of ["Nom", "Mail"]) A.noterFait(s, "remplir", { texte: "x" }, ch(c, "")); A.noterFait(s, "cliquer", {}, {}); A.suivreEnvois(s, neuve); for (const c of ["Nom", "Mail"]) A.noterFait(s, "remplir", { texte: "x" }, ch(c, ""));
  assert.equal(A.envoiRepete(s, L(ch("Nom", "x", ob), ch("Mail", "x", ob)), "b", u, avant), true, "Chrome : formulaire vidé");
});

await essai("44. Refus poli (« Merci pour votre candidature. Malheureusement… ») : jamais « envoyée » ; un vrai merci : si", async () => {
  const { confirmationApresClic: c, preuveEnvoi: p } = await import("../src/preuve.mjs"), u = "https://ex.fr/postuler";
  for (const t of ["Merci pour votre candidature. Malheureusement, cette offre est expirée : elle n'a pas été transmise à l'employeur.", "Thank you for your application. Unfortunately, this position is no longer accepting applications.", "Merci de votre candidature ! Vous avez atteint le quota de 5 candidatures par jour : celle-ci n'est pas prise en compte.", "Merci pour votre candidature. Ce poste est déjà pourvu.", "Thank you for applying.\nYour application could not be submitted.", "Merci pour votre candidature. Elle n'a pas pu être enregistrée.", "Merci pour votre candidature. Cette offre n'est malheureusement plus disponible.", "Merci pour votre candidature. La période de candidature est terminée.", "Merci pour votre candidature. Les candidatures pour ce poste sont closes.", "Thank you for applying. Applications for this role are now closed.", "Merci pour votre candidature. L'envoi a échoué.", "Thank you for applying. We were unable to submit it.", "Thank you for applying. Your application hasn’t been submitted yet.", "Merci pour votre candidature. Votre CV a été refusé.", "Merci pour votre candidature. Vous avez déjà atteint le nombre maximal de candidatures."]) { assert.equal(c(u, t, ""), false, t); assert.equal(p(u, t), false, t); }
  for (const t of ["Merci pour votre candidature. Malheureusement, nous ne pouvons pas répondre à toutes les candidatures.", "Votre candidature a bien été envoyée. Sans réponse sous 3 semaines, considérez que votre candidature n'est pas acceptée.", "Thank you for applying. If your application is not accepted, we will keep it.", "Votre candidature a bien été transmise. Si le poste est pourvu, nous vous préviendrons.", "Thank you for applying. Incomplete applications will not be considered.", "Thank you for applying. Replies to this email will not be processed.", "Votre candidature a bien été envoyée. Tout dossier incomplet ne sera pas pris en compte.", "Votre candidature a bien été envoyée. Ceci est un message automatique, votre réponse ne sera pas prise en compte.", "Your application has been submitted. This position is no longer accepting applications from agencies."]) { assert.equal(c(u, t, ""), true, t); assert.equal(p(u, t), true, t); }
});
await essai("43. Brouillon ou dernière étape : jamais « envoyée » ; un message bref et chaleureux : si", async () => {
  const { confirmationApresClic: ok } = await import("../src/preuve.mjs"), u = "https://ex.fr/f";
  for (const t of ["Votre candidature a bien été enregistrée en brouillon.\nDernière étape : relisez puis envoyez-la.", "Votre candidature a été enregistrée. Il reste une dernière étape pour l'envoyer.", "Votre candidature a bien été enregistrée. Finalisez votre dossier", "Your application has been received as a draft"]) { assert.equal(ok(u, t, "Offre"), false, t); assert.equal(preuveEnvoi(u, t), false, t); }
  for (const t of ["Candidature envoyée, merci !", "Votre candidature a bien été enregistrée.\nOffres similaires\nIl reste 3 jours pour postuler", "Votre candidature a été envoyée. Il vous reste à confirmer votre e-mail", "Votre candidature a bien été reçue. Nous vous répondrons"]) assert.equal(ok(u, t, "Offre"), true, t);
});

await nav.browser.close(); srv.close(); srv.closeAllConnections?.();
console.log(trous.length ? `\n${trous.length} trou(s)` : "\nAucun trou");
process.exit(trous.length ? 1 : 0);
