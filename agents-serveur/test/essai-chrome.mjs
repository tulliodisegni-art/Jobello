// La candidature faite par le Chrome de la personne, sans réseau ni clé : faux Claude, fausse base.
// 1) le serveur dit qu'il est refusé (403) ; 2) /chrome/prendre et /chrome/pas (verrou, mauvais propriétaire, garde-fous) ;
// 3) le code de l'extension (page.js, agent.js) sur le faux site, jusqu'à la page de confirmation ;
// 4) le même avec le code du téléphone (telephone.js et le script qu'il injecte). Aucun envoi réel.
process.env.AGENTS_ESSAI_LOCAL = "1"; process.env.AGENT_BLANCHE_MS = "5000";
import http from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { ouvrirNavigateur, lirePage } from "../src/navigateur.mjs";
import { envoyerCandidature, SYSTEME, SYSTEME_CHROME, OUTILS, boutonInscription } from "../src/agent.mjs";
import { routesChrome, attenteNavigateur, noterRefus, dejaRefuse, idsExtension, domaine, EXTENSION_IDS } from "../src/chrome.mjs";
import { jbLire, jbSignaux, jbAgir, SANS_ROBOT } from "../../extension-chrome/page.js";
import { faireCandidature } from "../../extension-chrome/agent.js";

const U = { input_tokens: 1000, output_tokens: 100 };
const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, ...input } });
const rep = (...c) => ({ content: c, usage: U, stop_reason: "tool_use" });
const ligne = (t, re) => t.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).find((e) => re.test(e.label || e.texte || ""));
const fauxClaude = (repondre) => ({ beta: { messages: { create: async (req) => repondre(req.messages[0].content.at(-1).text, req) } } });

// ---------- 1. le serveur, refusé par le site ----------
{
  const srv = http.createServer((q, r) => {
    if (q.url === "/coupe") return q.socket.destroy();
    // coquille qui répond 200 mais dont les données sont refusées (Workday) : blanche, ou affichée quand même
    if (/^\/(blanche|affichee)$/.test(q.url)) { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return r.end(`<div id="root"></div><script>fetch("/donnees")${q.url === "/affichee" ? ';document.getElementById("root").innerHTML = "<h1>Ingénieur mécanique, Nanterre</h1><button>Postuler</button>"' : ""}</script>`); }
    // coquille vide, sans aucun refus (Airbus, 30/12) ; ou affichée après deux secondes
    if (q.url === "/vide") { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return r.end(`<div id="root"></div><script src="/absent.js"></script>`); }
    if (q.url === "/lente") { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return r.end(`<div id="root"></div><script>setTimeout(() => { document.getElementById("root").innerHTML = "<h1>Ingénieur mécanique, Nanterre</h1><button>Postuler</button>"; }, 3500)</script>`); }
    if (q.url === "/absent.js") { r.writeHead(404); return r.end(); }
    if (q.url === "/donnees") { r.writeHead(429); return r.end(); }
    r.writeHead(+(q.url.match(/^\/(403|429|451)$/)?.[1] || (q.url === "/refus" ? 403 : 200)), { "content-type": "text/html; charset=utf-8" });
    r.end(q.url === "/defi" ? "<title>Just a moment...</title>" : q.url === "/bloque" ? "<h1>Sorry, you have been blocked</h1>" : "<h1>Page en panne</h1>");
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const nav = await ouvrirNavigateur();
  const sans = { beta: { messages: { create: () => { throw new Error("aucun appel à Claude sur un refus"); } } } };
  const r = await envoyerCandidature({ consigne: "x", lien: `http://127.0.0.1:${srv.address().port}/refus`, fichiers: {} }, nav, async () => {}, sans);
  await nav.browser.close();
  const essai = async (chemin, claude = sans) => {
    const n = await ouvrirNavigateur();
    const x = await envoyerCandidature({ consigne: "x", lien: `http://127.0.0.1:${srv.address().port}${chemin}`, fichiers: {} }, n, async () => {}, claude);
    await n.browser.close(); return x;
  };
  for (const chemin of ["/403", "/429", "/451", "/defi", "/bloque", "/blanche", "/vide"]) assert.equal((await essai(chemin)).refuse, true, chemin);
  { // page blanche : la raison technique est gardée, sans paramètres d'adresse ; une page lente, elle, est attendue
    let diag = null; const n = await ouvrirNavigateur();
    const x = await envoyerCandidature({ consigne: "x", lien: `http://127.0.0.1:${srv.address().port}/vide`, fichiers: {}, diag: async (L) => { diag = L; } }, n, async () => {}, sans);
    await n.browser.close(); assert.equal(x.refuse, true); assert.match(diag.join(), /^404 script 127\.0\.0\.1:\d+\/absent\.js(,|$)/);
  }
  assert.equal((await essai("/lente", fauxClaude(() => rep(tu("terminer", { resultat: "bloquee", action: "site", raison: "x" }))))).refuse, false, "/lente");
  // page qui ne s'ouvre pas, ou « site » décidé par Claude : « à toi », comme avant, jamais le navigateur
  for (const x of [await essai("/coupe"), await essai("/panne", fauxClaude(() => rep(tu("terminer", { resultat: "bloquee", action: "site", raison: "en panne" }))))]) {
    assert.deepEqual([x.resultat, x.action, x.refuse], ["bloquee", "site", false]);
    assert.equal(attenteNavigateur(x, "https://employeur.fr/offre"), null);
  }
  // données refusées mais page bien affichée : l'agent travaille normalement
  assert.equal((await essai("/affichee", fauxClaude(() => rep(tu("terminer", { resultat: "bloquee", action: "site", raison: "x" }))))).refuse, false, "/affichee");
  srv.close();
  assert.deepEqual([r.resultat, r.action, r.refuse, r.risque], ["bloquee", "site", true, false]);
  assert.equal(attenteNavigateur(r, "https://employeur.fr/offre").action, "navigateur");
  assert.equal(attenteNavigateur({ ...r, risque: true }, "https://employeur.fr/offre"), null, "un clic a pu envoyer : jamais au 2e navigateur");
  assert.equal(attenteNavigateur({ ...r, action: "captcha" }, "https://employeur.fr/offre"), null);
  assert.equal(attenteNavigateur(r, "https://fr.indeed.com/viewjob"), null);
  assert.equal(attenteNavigateur(r, "http://192.168.1.1/"), null);
  // le refus est retenu une semaine, pour ce site seulement (Safran, 30/12)
  const e = noterRefus("https://www.employeur.fr/offre");
  assert.equal(dejaRefuse(e, "https://jobs.employeur.fr/autre"), true); assert.equal(dejaRefuse(e, "https://employeur.gestmax.fr/apply"), false);
  assert.equal(dejaRefuse({ refusServeur: { ...e.refusServeur, le: "2026-01-01" } }, "https://www.employeur.fr/offre"), false); assert.equal(dejaRefuse({}, "https://www.employeur.fr/offre"), false); assert.equal(dejaRefuse(e, ""), false);
  assert.ok(SYSTEME_CHROME !== SYSTEME && !/sur un serveur/.test(SYSTEME_CHROME) && /navigateur Chrome de la personne/.test(SYSTEME_CHROME));
  console.log("✓ 1. refus du site : la candidature attend le navigateur");
}

// ---------- fausse base ----------
const MOI = "11111111-1111-1111-1111-111111111111", AUTRE = "22222222-2222-2222-2222-222222222222";
function base(lien) {
  const docs = [
    { owner: MOI, path: "profil/main", col: "profil", data: { nom: "Marie Durand", accordIA: { ok: true } } },
    { owner: MOI, path: "candidatures/c1", col: "candidatures", data: { statut: "a_envoyer", entreprise: "Acme", poste: "Chef de projet", lien, envoi: { statut: "bloquee", action: "navigateur", agent: "coachplus", consigne: "Prénom : Marie", fichiers: [{ type: "cv", url: "x" }] } } },
  ];
  const finis = [], envois = [];
  const champ = (r, k) => k.split(/->>?/).reduce((o, x) => o?.[x], r);
  const from = () => {
    const f = []; let maj = null;
    const b = {
      select: () => b, eq: (k, v) => { f.push((r) => champ(r, k) === v); return b; },
      maybeSingle: async () => {
        const r = docs.find((d) => f.every((x) => x(d)));
        // lireEnvoi : champs extraits de la fiche
        return { data: r ? { data: structuredClone(r.data), statut: r.data.envoi?.statut, debut: r.data.envoi?.debut, decision: r.data.decision, fiche: r.data.statut } : null, error: null };
      },
      upsert: async (v) => { const i = docs.findIndex((d) => d.owner === v.owner && d.path === v.path); if (i < 0) docs.push(v); else docs[i] = v; return { error: null }; },
      update: (v) => { maj = v; return b; },
      then: (ok, ko) => { const L = docs.filter((d) => f.every((x) => x(d))); if (maj) L.forEach((d) => Object.assign(d, structuredClone(maj))); return Promise.resolve({ data: structuredClone(L), error: null }).then(ok, ko); },
    };
    return b;
  };
  // coachplus.prendre_chrome : comme le SQL, au plus une à la fois, seulement « bloquee » + « navigateur »
  const cp = { rpc: async (nom, a) => {
    if (nom === "prendre_chrome") {
      const d = docs.find((x) => x.owner === a.p_owner && x.col === "candidatures" && x.data.envoi.statut === "bloquee" && x.data.envoi.action === "navigateur");
      if (!d) return { data: null, error: null };
      Object.assign(d.data.envoi, { statut: "en_cours", par: "chrome", debut: new Date().toISOString() });
      envois.push(d.path);
      return { data: { envoi_id: envois.length, owner: d.owner, path: d.path, data: structuredClone(d.data) }, error: null };
    }
    if (nom === "finir") { finis.push(a); const d = docs.find((x) => x.path === envois[a.p_envoi_id - 1]); const { envoi, ...reste } = a.p_patch; Object.assign(d.data, reste); Object.assign(d.data.envoi, envoi || {}); return { error: null }; }
    throw new Error(nom);
  } };
  const sb = { from, auth: { getUser: async (j) => (j === "moi" || j === "autre" ? { data: { user: { id: j === "moi" ? MOI : AUTRE } } } : { data: null, error: new Error("non") }) } };
  return { sb, cp, docs, finis, envois, fiche: () => docs.find((d) => d.path === "candidatures/c1").data };
}

const pdf = Buffer.from("%PDF-1.4\n% faux CV\n");
// l'offre vérifiée d'abord (bonne-offre.mjs), puis ce que répond le faux Claude ; { brut: true } : sans cette vérification
const OFFRE_OK = { meme_offre: "incertain", titre: "", lieu: "", contrat: "", experience_min: 0, ouverte: "oui", difference: "" };
const verifie = (claude) => ({ beta: { messages: { create: async (req) => { const r = await claude.beta.messages.create(req); return r?.content ? { ...r, content: [{ type: "tool_use", id: "v" + Math.random(), name: "verifier_offre", input: OFFRE_OK }, ...r.content] } : r; } } } });
async function serveur(lien, claude, { brut } = {}) {
  if (!brut) claude = verifie(claude);
  const B = base(lien);
  const c = routesChrome({ sb: B.sb, cp: B.cp, client: claude, telecharger: async () => ({ nom: "CV Marie.pdf", buffer: pdf }) });
  const srv = http.createServer((q, r) => c.route(q, r).catch((e) => { console.error(e); r.writeHead(500).end(); }));
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${srv.address().port}/chrome/`;
  const appel = async (route, corps, jeton = "moi", entetes = {}) => {
    const r = await fetch(url + route, { method: "POST", headers: { authorization: "Bearer " + jeton, "content-type": "application/json", ...entetes }, body: JSON.stringify(corps) });
    return { statut: r.status, cors: r.headers.get("access-control-allow-origin"), ...(await r.json().catch(() => ({}))) };
  };
  return { ...B, appel, url: url.replace(/\/chrome\/$/, ""), fermer: () => srv.close() };
}
const page = (url, texte = "", elements = []) => ({ url, titre: "Offre", cadres: [{ url, titres: [], texte, elements }] });
const bouton = [{ ref: "e1", tag: "button", texte: "Envoyer ma candidature" }];
const rien = { captcha: false, champsSensibles: {} };

// ---------- 2. /chrome/prendre : verrou, propriétaire, origine ----------
{
  const S = await serveur("https://employeur.fr/offre", fauxClaude(() => rep(tu("attendre", { secondes: 1 }))));
  assert.equal((await S.appel("prendre", {}, "pirate")).statut, 403, "jeton refusé");
  assert.equal((await S.appel("prendre", {}, "moi", { origin: "https://pirate.example" })).statut, 403, "autre origine refusée");
  assert.equal((await S.appel("prendre", {}, "autre")).rien, true, "rien pour un autre compte");
  const origine = "chrome-extension://" + EXTENSION_IDS[0];
  assert.deepEqual(idsExtension({}), ["ddoahnegfdahekkbjlfjdfnbaljgdmge"]);
  assert.deepEqual(idsExtension({ EXTENSION_IDS: "aaa, bbb", EXTENSION_ID: "ccc" }), ["aaa", "bbb", "ccc"]);
  assert.deepEqual(idsExtension({ EXTENSION_ID: "ccc" }), ["ccc"]);
  const [a, b] = await Promise.all([S.appel("prendre", {}, "moi", { origin: origine }), S.appel("prendre", {}, "moi", { origin: origine })]);
  assert.equal([a, b].filter((x) => x.envoiId).length, 1, "une seule candidature à la fois");
  assert.equal(S.envois.length, 1);
  const p = a.envoiId ? a : b;
  assert.equal(p.cors, origine); assert.equal(p.url, "https://employeur.fr/offre");
  assert.equal((await S.appel("prendre", {})).rien, true, "déjà en cours");
  const vol = await S.appel("pas", { envoiId: p.envoiId, page: page(p.url), signaux: rien }, "autre");
  assert.equal(vol.statut, 403, "l'envoi d'un autre est refusé");
  assert.equal(S.finis.length, 0);
  assert.equal((await S.appel("pas", { envoiId: 999 })).statut, 410);
  S.fermer();
  console.log("✓ 2. prendre : verrou, mauvais propriétaire refusé");
}

// ---------- 2 bis. le téléphone : origines de l'appli, client « telephone », prise en main, arrêt ----------
for (const origin of ["capacitor://localhost", "https://localhost"]) {
  const S = await serveur("https://employeur.fr/offre", jamais_());
  for (const faux of ["http://localhost", "https://localhost.pirate.example", "capacitor://pirate", "null"]) assert.equal((await S.appel("prendre", {}, "moi", { origin: faux })).statut, 403, faux);
  assert.equal((await S.appel("prendre", { client: "telephone" }, "pirate", { origin })).statut, 403, "le jeton reste exigé");
  const p = await S.appel("prendre", { client: "telephone" }, "moi", { origin });
  assert.deepEqual([p.statut, p.cors, !!p.envoiId], [200, origin, true], origin);
  assert.match(S.docs.find((d) => d.path === "direct/c1").data.journal[0].t, /sur ton téléphone/);
  const r = await S.appel("pas", { envoiId: p.envoiId, client: "telephone", abandon: true }, "moi", { origin });
  assert.equal(r.fin.resultat, "annulee");
  assert.deepEqual([S.fiche().envoi.statut, S.fiche().envoi.action], ["bloquee", "navigateur"], "appli quittée : elle attend toujours");
  S.fermer();
}
function jamais_() { return fauxClaude(() => { throw new Error("Claude ne doit pas être appelé"); }); }
{ const S = await serveur("https://employeur.fr/offre", jamais_());
  const { envoiId } = await S.appel("prendre", { client: "telephone" });
  const r = await S.appel("pas", { envoiId, main: true });
  assert.equal(r.fin.resultat, "bloquee");
  assert.deepEqual([S.fiche().envoi.statut, S.fiche().envoi.action], ["bloquee", "main"], "prise en main : jamais reprise d'office");
  assert.equal((await S.appel("prendre", {})).rien, true);
  S.fermer();
}
for (const [quoi, action] of [["abandon", "navigateur"], ["main", "main"]]) { // arrêt pendant que Claude réfléchit : aucun clic
  let repondre, appele; const attend = new Promise((ok) => (appele = ok));
  const S = await serveur("https://employeur.fr/offre", fauxClaude(() => new Promise((ok) => { repondre = ok; appele(); })));
  const { envoiId } = await S.appel("prendre", { client: "telephone" });
  const enVol = S.appel("pas", { envoiId, page: { url: "https://employeur.fr/offre", cadres: [{ url: "https://employeur.fr/offre", elements: [{ ref: "e1", tag: "button", texte: "Envoyer ma candidature" }] }] }, signaux: {} });
  await attend;
  assert.equal((await S.appel("pas", { envoiId, [quoi]: true })).ok, true);
  repondre(rep(tu("cliquer", { ref: "e1" })));
  const r = await enVol;
  assert.ok(r.fin && !r.actions, quoi);
  assert.equal(S.fiche().envoi.clic, undefined, "aucun clic noté");
  assert.equal(S.fiche().envoi.action, action);
  S.fermer();
}
console.log("✓ 2 bis. appli acceptée, client telephone, prise en main et arrêt");

// ---------- 3. /chrome/pas : garde-fous ----------
const jamais = fauxClaude(() => { throw new Error("Claude ne doit pas être appelé"); });
for (const [nom, vue, signaux, action, parToi] of [
  ["site d'annonces", page("https://fr.indeed.com/viewjob?jk=1"), rien, "main", true],
  ["captcha", page("https://employeur.fr/offre"), { captcha: true }, "main", false],
  ["mot de passe", page("https://employeur.fr/offre"), { champsSensibles: { motDePasse: true } }, "connexion", false],
  ["code", page("https://employeur.fr/offre"), { champsSensibles: { code: true } }, "connexion", false],
  ["carte", page("https://employeur.fr/offre"), { champsSensibles: { carte: true } }, "main", false],
  ["compte personnel", page("https://mail.google.com/mail"), rien, "main", false],
]) {
  const S = await serveur("https://employeur.fr/offre", jamais);
  const { envoiId } = await S.appel("prendre", {});
  const r = await S.appel("pas", { envoiId, page: vue, signaux });
  assert.ok(r.fin && r.fin.resultat === "bloquee", nom);
  const e = S.fiche().envoi;
  assert.deepEqual([e.statut, e.action, !!e.parToi, e.par], ["bloquee", action, parToi, ""], nom);
  S.fermer();
}
console.log("✓ 3. site d'annonces, captcha, mot de passe, code, carte : arrêt sans appeler Claude");

{ // 30/12/2026 (Safran) : la page est une autre offre, ou n'est pas vérifiée : rien n'est rempli ni cliqué dans le Chrome de la personne
  const autre = await serveur("https://employeur.fr/offre", fauxClaude(() => rep(tu("verifier_offre", { ...OFFRE_OK, meme_offre: "oui", titre: "Chef de projet", contrat: "Stage" }), tu("cliquer", { ref: "e1" }))), { brut: true });
  Object.assign(autre.docs[1].data, { contrat: "CDI", lienPostuler: "https://employeur.fr/autre", lienOrigine: "https://employeur.fr/offre" });
  let { envoiId } = await autre.appel("prendre", {});
  const lue = { envoiId, page: page("https://employeur.fr/autre", "Formulaire", bouton), signaux: rien };
  let r = await autre.appel("pas", lue);
  for (let i = 0; i < 3 && !r.fin; i++) { assert.deepEqual(r.actions || [], []); r = await autre.appel("pas", lue); }
  assert.deepEqual([r.fin.resultat, r.fin.action], ["bloquee", "offre"]);
  const f = autre.fiche();
  assert.match(f.envoi.raison, /Contrat : CDI sur ta fiche, Stage sur la page/);
  assert.deepEqual([f.envoi.etat, f.envoi.clic, f.lienPostuler, f.envoi.offreRefusee, f.statut], ["pas_parti", undefined, "", "https://employeur.fr/autre", "a_envoyer"]);
  autre.fermer();
  const presse = await serveur("https://employeur.fr/offre", fauxClaude(() => rep(tu("cliquer", { ref: "e1" }))), { brut: true });
  ({ envoiId } = await presse.appel("prendre", {}));
  for (let i = 0; i < 6; i++) { r = await presse.appel("pas", { envoiId, page: page("https://employeur.fr/offre", "Formulaire", bouton), signaux: rien }); assert.deepEqual(r.actions || [], []); if (r.fin) break; }
  assert.equal(r.fin.action, "offre"); assert.equal(presse.fiche().envoi.clic, undefined);
  presse.fermer();
  console.log("✓ 3 bis. autre offre, ou offre jamais vérifiée : rien de cliqué");
}

{ // « envoyee » sans confirmation : refusé ; après un clic et une confirmation : envoyée
  const S = await serveur("https://employeur.fr/offre", fauxClaude((t) => {
    if (/Page de confirmation|bien été reçue/.test(t)) return rep(tu("terminer", { resultat: "envoyee", action: "aucune", raison: "ok" }));
    if (/- cliquer/.test(t)) return rep(tu("attendre", { secondes: 1 }));
    return rep(tu("cliquer", { ref: "e1" }));
  }));
  const { envoiId } = await S.appel("prendre", {});
  let r = await S.appel("pas", { envoiId, page: page("https://employeur.fr/offre", "Formulaire", bouton), signaux: rien });
  assert.deepEqual(r.actions.map((a) => a.nom), ["cliquer"]);
  assert.equal(S.fiche().envoi.clic, String(envoiId), "clic noté avant d'être fait");
  r = await S.appel("pas", { envoiId, page: page("https://employeur.fr/merci", "Votre candidature a bien été reçue."), signaux: rien, resultats: ["cliqué"] });
  assert.equal(r.fin.resultat, "envoyee");
  assert.equal(S.fiche().statut, "envoyee"); assert.match(S.fiche().envoi.via, /Chrome/);
  assert.ok(S.finis[0].p_suivi.cout_usd >= 0 && S.finis[0].p_suivi.jetons.e > 0, "coût noté");
  assert.ok(S.docs.find((d) => d.path === "direct/c1").data.url.includes("merci"), "écran « En direct »");
  S.fermer();
}
{ const S = await serveur("https://employeur.fr/offre", fauxClaude(() => rep(tu("terminer", { resultat: "envoyee", action: "aucune", raison: "je crois" }))));
  const { envoiId } = await S.appel("prendre", {});
  let r = await S.appel("pas", { envoiId, page: page("https://employeur.fr/offre", "Votre candidature a bien été reçue"), signaux: rien });
  assert.deepEqual(r.actions, [], "aucun clic : pas « envoyée »");
  r = await S.appel("pas", { envoiId, page: page("https://employeur.fr/offre", "Formulaire"), signaux: rien });
  assert.equal(r.fin.resultat, "bloquee"); assert.equal(S.fiche().statut, "a_envoyer");
  S.fermer();
}
for (const [url, texte] of [["https://employeur.fr/applythankyou?status=alreadyApplied&jobApplicationId=undefined", "Thank you for applying"], ["https://employeur.fr/merci", "Vous avez déjà postulé à ce poste. Merci pour votre candidature."]]) {
  const S = await serveur("https://employeur.fr/offre", fauxClaude((t) => (/- cliquer/.test(t) ? rep(tu("terminer", { resultat: "envoyee", action: "aucune", raison: "ok" })) : rep(tu("cliquer", { ref: "e1" })))));
  const { envoiId } = await S.appel("prendre", {});
  await S.appel("pas", { envoiId, page: page("https://employeur.fr/offre", "Formulaire", bouton), signaux: rien });
  const r = await S.appel("pas", { envoiId, page: page(url, texte), signaux: rien, resultats: ["cliqué"] });
  assert.deepEqual([r.fin.resultat, r.fin.action], ["bloquee", "doublon"]);
  assert.equal(S.fiche().statut, "a_envoyer"); assert.match(S.fiche().envoi.raison, /déjà postulé à cette offre/);
  S.fermer();
}
{ // « Annuler l'envoi » pendant que Chrome travaille
  const S = await serveur("https://employeur.fr/offre", jamais);
  const { envoiId } = await S.appel("prendre", {});
  S.fiche().envoi.statut = "pause";
  const r = await S.appel("pas", { envoiId, page: page("https://employeur.fr/offre"), signaux: rien });
  assert.equal(r.fin.resultat, "annulee"); assert.equal(S.fiche().envoi.statut, "pause");
  S.fermer();
}
console.log("✓ 3 bis. envoi confirmé seulement avec la page, annulation respectée");

{ // Gestmax (essai MBDA du 30/12) : « déjà inscrit ? » à côté d'un dépôt de CV : l'agent passe par le CV ; création de compte : arrêt
  const mdp = { ref: "e7", tag: "input", type: "password", label: "Mot de passe" }, cv = { ref: "e8", tag: "input", type: "file", label: "CV" };
  const form = (els) => ({ url: "https://mbda.gestmax.fr/apply/1", cadres: [{ url: "https://mbda.gestmax.fr/apply/1", titres: [], texte: "Inscrivez-vous en téléchargeant votre CV", elements: els }] });
  for (const [nom, els, passe] of [["dépôt de CV", [mdp, cv], true], ["connexion seule", [mdp], false], ["dépôt désactivé", [mdp, { ...cv, desactive: true }], false]]) {
    const S = await serveur("https://employeur.fr/offre", passe ? fauxClaude(() => rep(tu("joindre", { ref: "e8", fichier: "cv" }))) : jamais);
    const { envoiId } = await S.appel("prendre", {});
    const r = await S.appel("pas", { envoiId, page: form(els), signaux: { champsSensibles: { motDePasse: true } } });
    if (passe) assert.deepEqual(r.actions?.map((x) => x.nom), ["joindre"], nom);
    else assert.deepEqual([r.fin?.resultat, S.fiche().envoi.action], ["bloquee", "connexion"], nom);
    S.fermer();
  }
}
{ // Workday (essai Air Liquide du 30/12) : le cadre du bouton « Postuler avec LinkedIn » est ignoré ; la page LinkedIn, elle, arrête
  let vu = "";
  const S = await serveur("https://airliquidehr.wd3.myworkdayjobs.com/x", fauxClaude((t) => { vu = t; return rep(tu("cliquer", { ref: "e1" })); }));
  const { envoiId } = await S.appel("prendre", {});
  const p = page("https://airliquidehr.wd3.myworkdayjobs.com/x", "Offre", [{ ref: "e1", tag: "a", texte: "Postuler" }]);
  p.cadres.push({ url: "https://www.linkedin.com/talentwidgets/x", titres: [], texte: "CADRE-LINKEDIN", elements: [{ ref: "c1-e1", tag: "button", texte: "Postuler avec LinkedIn" }] });
  const r = await S.appel("pas", { envoiId, page: p, signaux: rien });
  assert.deepEqual(r.actions?.map((x) => x.nom), ["cliquer"]); assert.doesNotMatch(vu, /CADRE-LINKEDIN|avec LinkedIn/);
  const r2 = await S.appel("pas", { envoiId, page: page("https://www.linkedin.com/jobs/view/1"), signaux: rien, resultats: ["cliqué"] });
  assert.equal(r2.fin?.resultat, "bloquee");
  S.fermer();
}
{ // Compte créé avec le CV et la lettre : l'agent joint les deux PDF, n'appuie jamais sur « Suivant », et le serveur reprend la page
  const url = "https://mbda.gestmax.fr/cv/upload/1", els = [{ ref: "e7", tag: "input", type: "password", label: "Mot de passe" }, { ref: "e8", tag: "input", type: "file", label: "CV" }, { ref: "e9", tag: "input", type: "file", label: "Lettre de motivation" }, { ref: "e10", tag: "button", texte: "Suivant" }];
  const p = { url, cadres: [{ url, titres: ["Sinon, inscrivez-vous en téléchargeant votre CV"], texte: "", elements: els }] }, signaux = { champsSensibles: { motDePasse: true } };
  const suite = [["joindre", { ref: "e8", fichier: "cv" }], ["cliquer", { ref: "e10" }], ["joindre", { ref: "e9", fichier: "lettre" }], ["cliquer", { ref: "e10" }]]; let n = 0, vu = "";
  const S = await serveur("https://employeur.fr/offre", fauxClaude((x) => { vu = x; return rep(tu(...suite[n++])); }));
  S.fiche().envoi.fichiers.push({ type: "lettre", nom: "Lettre Marie.pdf", url: S.fiche().envoi.fichiers[0].url });
  const { envoiId } = await S.appel("prendre", {}), pas = (resultats) => S.appel("pas", { envoiId, page: p, signaux, resultats });
  assert.deepEqual((await pas()).actions.map((x) => x.nom), ["joindre"]);
  assert.deepEqual((await pas(["joint"])).actions, [], "clic refusé tant que la lettre manque");
  assert.deepEqual((await pas([])).actions.map((x) => x.entree.fichier), ["lettre"]); assert.match(vu, /joins d'abord : lettre/);
  const r = await pas(["joint"]), e = S.fiche().envoi;
  assert.equal(r.fin?.resultat, "annulee"); assert.deepEqual([e.statut, e.page, !!e.relaisLe], ["valide", url, true]); assert.equal(S.fiche().lienPostuler, url);
  S.fermer();
}
{ // déjà passé par le serveur, ou site hors logiciel de recrutement : la personne finit elle-même, sans boucle
  for (const [url, relaisLe] of [["https://mbda.gestmax.fr/1", "2026-12-30T10:00:00Z"], ["https://employeur.fr/offre", ""]]) {
    const S = await serveur("https://employeur.fr/offre", fauxClaude(() => rep(tu("terminer", { resultat: "bloquee", action: "inscription", raison: "Merci de créer le compte vous-même" }))));
    S.fiche().envoi.relaisLe = relaisLe;
    const { envoiId } = await S.appel("prendre", {});
    const r = await S.appel("pas", { envoiId, page: page(url, "Inscrivez-vous en téléchargeant votre CV", bouton), signaux: rien });
    assert.equal(r.fin?.action, "inscription"); assert.deepEqual([S.fiche().envoi.statut, S.fiche().envoi.action], ["bloquee", "inscription"]);
    assert.ok(!/vous-même/.test(S.fiche().envoi.raison)); S.fermer();
  }
}
{ // « j'ai déjà un compte » : rien n'est joint à l'inscription ; le serveur garde la page pour la connexion, sinon la personne se connecte
  for (const [url, statut, action] of [["https://mbda.gestmax.fr/1", "valide", ""], ["https://employeur.fr/offre", "bloquee", "connexion"]]) {
    let vu = ""; const S = await serveur("https://employeur.fr/offre", fauxClaude((_, p) => { vu = JSON.stringify(p?.messages || ""); return rep(tu("terminer", { resultat: "bloquee", action: "inscription", raison: "x" })); }));
    S.fiche().envoi.dejaCompte = "2026-12-30T14:29:00Z";
    const { envoiId } = await S.appel("prendre", {});
    await S.appel("pas", { envoiId, page: page(url, "Inscrivez-vous en téléchargeant votre CV", [{ ref: "e1", tag: "input", type: "file", label: "CV" }]), signaux: rien });
    assert.deepEqual([S.fiche().envoi.statut, S.fiche().envoi.action], [statut, action]); assert.match(vu, /DÉJÀ un compte/); S.fermer();
  }
}
{
  const L = (texte, titre = "", type = "file") => ({ cadres: [{ titres: [titre], texte: "", elements: [{ ref: "a", type, label: "CV" }, { ref: "b", tag: "button", texte }] }] });
  for (const [b, titre, type, oui] of [["Suivant", "Inscrivez-vous en téléchargeant votre CV", "file", true], ["Créer mon compte", "", "password", true], ["S'inscrire", "", "file", true], ["Suivant", "Postuler", "file", false], ["Envoyer ma candidature", "Postuler", "file", false], ["Créer un compte", "Accueil", "text", false]])
    assert.equal(boutonInscription(L(b, titre, type), "b"), oui, b + " / " + titre);
}
console.log("✓ 3 quater. connexion facultative ; compte à créer : PDF joints, la personne appuie");

// ---------- 3 ter. le domaine ----------
assert.equal(domaine("https://jobs.employeur.co.uk/x"), "employeur.co.uk");
assert.equal(domaine("https://careers.employeur.fr/x"), "employeur.fr");
for (const url of ["https://pirate.example/offre", "https://employeur.fr.pirate.example/", "https://fauxemployeur.fr/", "https://greenhouse.io.pirate.example/"]) {
  const S = await serveur("https://employeur.fr/offre", jamais);
  const { envoiId } = await S.appel("prendre", {});
  const r = await S.appel("pas", { envoiId, page: page(url, "Formulaire", bouton), signaux: rien });
  assert.equal(r.fin?.action, "toi", url);
  assert.deepEqual([S.fiche().envoi.statut, S.fiche().envoi.parToi], ["bloquee", true], url);
  S.fermer();
}
for (const url of ["https://recrutement.employeur.fr/x", "https://employeur.wd3.myworkdayjobs.com/x", "https://boards.greenhouse.io/employeur", "https://jobs.lever.co/employeur"]) {
  let vu = "";
  const S = await serveur("https://employeur.fr/offre", fauxClaude((t) => { vu = t; return rep(tu("attendre", { secondes: 1 })); }));
  const { envoiId } = await S.appel("prendre", {});
  const p = page(url, "Formulaire");
  p.cadres.push({ url: "https://pirate.example/cadre", titres: [], texte: "PIEGE", elements: [] });
  const r = await S.appel("pas", { envoiId, page: p, signaux: rien });
  assert.equal(r.actions?.length, 1, url);
  assert.doesNotMatch(vu, /PIEGE/, "cadre d'un autre domaine ignoré");
  S.fermer();
}
{ // l'onglet change de site entre deux actions : l'extension ne fait plus rien avant de repasser par le serveur
  const faites = [], envoyes = [];
  let ici = "https://employeur.fr/offre";
  await faireCandidature(async (route, corps) => {
    if (route === "prendre") return { envoiId: 1, url: ici };
    envoyes.push(corps);
    return envoyes.length === 1 ? { actions: [{ nom: "choisir", entree: {} }, { nom: "remplir", entree: {} }] } : { fin: { resultat: "bloquee" } };
  }, { ouvrir: async () => {}, lire: async () => ({ page: { url: ici }, signaux: {} }), adresse: async () => ici, agir: async (a) => { faites.push(a.nom); ici = "https://pirate.example/"; return "ok"; }, attendre: async () => {}, fermer: async () => {} });
  assert.deepEqual(faites, ["choisir"]);
  assert.equal(envoyes[1].page.url, "https://pirate.example/");
}
console.log("✓ 3 ter. autre domaine : arrêt sans appeler Claude");

// ---------- 4. le code de l'extension, sur le faux site, jusqu'à la confirmation ----------
{
  // le même formulaire que essai-local.mjs, servi à Chromium sous une adresse https fictive (aucun réseau)
  const FORM = `<!doctype html><meta charset=utf-8><form method=post action="/envoyer" enctype="multipart/form-data">
<label for=p>Prénom *</label><input id=p name=first required><label for=n>Nom *</label><input id=n name=last required>
<label>E-mail * <input type=email name=email required></label><div>Téléphone</div><input name=phone>
<label for=cv>CV *</label><input type=file id=cv name=cv accept=".pdf" required>
<label for=pays>Pays</label><select id=pays name=pays><option>Choisir</option><option>France</option></select>
<label><input type=checkbox name=rgpd required> J'accepte la politique de confidentialité</label>
<label><input type=checkbox name=news> Recevoir notre newsletter</label><button>Envoyer ma candidature</button></form>`;
  const SITE = "https://employeur.exemple", recu = [];
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const context = await browser.newContext();
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url()), html = (body) => route.fulfill({ contentType: "text/html; charset=utf-8", body });
    if (u.origin !== SITE) return route.abort();
    if (u.pathname === "/offre") return html(`<meta charset=utf-8><h1>Chef de projet</h1><a href="/postuler" target="_blank">Postuler</a>`);
    if (u.pathname === "/postuler") return html(`<meta charset=utf-8><h1>Candidature</h1><iframe src="/form" width=800 height=700></iframe>`);
    if (u.pathname === "/form") return html(FORM);
    if (u.pathname === "/envoyer") { recu.push(route.request().postDataBuffer().toString("latin1")); return html(`<meta charset=utf-8><h1>Merci, votre candidature a bien été reçue</h1>`); }
    return route.fulfill({ status: 404 });
  });
  // Playwright à la place de chrome.tabs / chrome.scripting : les mêmes fonctions de page.js
  let onglet, cadres, fermes = 0;
  const nav = {
    async ouvrir(url) { onglet = await context.newPage(); await onglet.goto(url); },
    async lire() {
      await onglet.waitForLoadState("load"); await onglet.waitForTimeout(300);
      cadres = new Map(); const p = { url: onglet.url(), titre: await onglet.title(), cadres: [] };
      const signaux = { captcha: false, champsSensibles: {} };
      let i = 0;
      for (const f of onglet.frames()) {
        const prefixe = f === onglet.mainFrame() ? "e" : `c${++i}-`;
        const s = await f.evaluate(jbSignaux); signaux.captcha ||= s.captcha; for (const k in s.champsSensibles) signaux.champsSensibles[k] ||= s.champsSensibles[k];
        p.cadres.push({ url: f.url(), ...(await f.evaluate(jbLire, prefixe)) }); cadres.set(prefixe, f);
      }
      return { page: p, signaux };
    },
    async adresse() { return onglet.url(); },
    async agir(a, fichiers) {
      if (a.nom === "attendre") return "attendu";
      const f = cadres.get(a.entree.ref.match(/^(e|c\d+-)/)[1]);
      // jbAgir est injectée seule, comme par chrome.scripting
      const r = await f.evaluate(`(${jbAgir.toString()})(${[a.nom, a.entree, fichiers[a.entree.fichier] || null, SANS_ROBOT.source].map((x) => JSON.stringify(x)).join(",")})`);
      if (a.nom === "cliquer") await onglet.waitForTimeout(800);
      return r;
    },
    attendre: (ms) => new Promise((ok) => setTimeout(ok, Math.min(ms, 100))),
    async fermer() { fermes++; await onglet.close(); },
  };
  // la lecture de l'extension donne la même chose que celle du serveur
  { await nav.ouvrir(SITE + "/postuler"); const a = (await nav.lire()).page; const b = await lirePage(onglet); assert.deepEqual(a.cadres.map((c) => c.elements), b.cadres.map((c) => c.elements)); await onglet.close(); }

  const claude = fauxClaude((t, req) => {
    assert.equal(req.tools, OUTILS); assert.equal(req.system[0].text, SYSTEME_CHROME);
    if (/Merci, votre candidature a bien été reçue/.test(t)) return rep(tu("terminer", { resultat: "envoyee", action: "aucune", raison: "Confirmation affichée" }));
    const p = ligne(t, /^Prénom/);
    if (p) return rep(
      tu("remplir", { ref: p.ref, texte: "Marie" }), tu("remplir", { ref: ligne(t, /^Nom/).ref, texte: "Durand" }),
      tu("remplir", { ref: ligne(t, /^E-mail/).ref, texte: "marie@example.com" }), tu("remplir", { ref: ligne(t, /^Téléphone/).ref, texte: "0600000000" }),
      tu("joindre", { ref: ligne(t, /^CV/).ref, fichier: "cv" }), tu("choisir", { ref: ligne(t, /^Pays/).ref, valeur: "France" }),
      tu("cocher", { ref: ligne(t, /politique/).ref, coche: true }), tu("cocher", { ref: ligne(t, /newsletter/).ref, coche: true }),
      tu("cliquer", { ref: ligne(t, /Envoyer ma candidature/).ref }));
    const post = ligne(t, /^Postuler$/);
    return post ? rep(tu("cliquer", { ref: post.ref })) : rep(tu("attendre", { secondes: 1 }));
  });
  const S = await serveur(SITE + "/offre", claude);
  const fin = await faireCandidature(async (route, corps) => { const r = await S.appel(route, corps); if (r.statut !== 200) throw new Error("serveur " + r.statut); return r; }, nav);
  console.log("Extension :", fin, S.docs.find((d) => d.path === "direct/c1").data.journal.map((j) => j.t).join(" | "));
  assert.equal(fin.resultat, "envoyee");
  assert.equal(recu.length, 1);
  assert.match(recu[0], /Marie/); assert.match(recu[0], /filename="CV Marie\.pdf"/, "PDF joint"); assert.match(recu[0], /%PDF-1\.4/);
  assert.match(recu[0], /name="rgpd"/); assert.doesNotMatch(recu[0], /name="news"/, "newsletter refusée par le code");
  assert.equal(S.fiche().statut, "envoyee"); assert.ok(fermes >= 1, "onglet fermé");
  S.fermer();
  console.log("✓ 4. l'extension va jusqu'à la page de confirmation (faux site, aucun envoi réel)");

  // ---------- 5. le téléphone : telephone.js et SON script injecté ; le module natif est remplacé par Playwright ----------
  const T = await serveur(SITE + "/offre", claude);
  let tel, cadresTel = new Map(), ouvert = 0, ferme = 0, dernierScript = "";
  const messages = [], ecoute = {};
  const P = {
    possible: async () => ({ ok: true }),
    addListener: (nom, f) => (ecoute[nom] = f),
    async open({ url, script }) {
      ouvert++; dernierScript = script;
      tel = await context.newPage();
      await tel.exposeBinding("jbBonjour", ({ frame }, m) => { if (frame === tel.mainFrame()) cadresTel.clear(); cadresTel.set(m.bonjour, frame); });
      await tel.addInitScript(`window.webkit={messageHandlers:{jbAgent:{postMessage:(m)=>window.jbBonjour(m)}}};\n${script}`);
      await tel.goto(url);
    },
    async etat() {
      await tel.waitForLoadState("load");
      return { url: tel.url(), titre: await tel.title(), charge: true, cadres: [...cadresTel].filter(([, f]) => !f.isDetached()).map(([id, f]) => ({ id, principal: f === tel.mainFrame() })) };
    },
    async appel({ cadre, fonction, args }) { return { valeur: await cadresTel.get(cadre).evaluate(([f, a]) => window.jbAppel(f, a), [fonction, args]) }; },
    async close() { ferme++; await tel?.close(); },
  };
  const surFond = {};
  globalThis.window = { JB_AGENT_PAGE: P, JB_SERVEUR: T.url, JB_MODULES: new URL("../../extension-chrome/", import.meta.url).href,
    jobelloSupa: () => ({ sb: { auth: { getSession: async () => ({ data: { session: { access_token: "moi" } } }) } } }) };
  globalThis.document = { visibilityState: "visible", addEventListener: (n, f) => (surFond[n] = f) };
  globalThis.toast = (t) => messages.push(t);
  new Function(readFileSync(new URL("../../telephone.js", import.meta.url), "utf8"))();
  const avant = recu.length;
  await window.jobelloTelephone.lancer();
  assert.equal(messages.at(-1), "Candidature envoyée ✓", messages.join(" | "));
  assert.equal(recu.length, avant + 1, "une seule fois");
  assert.match(recu.at(-1), /filename="CV Marie\.pdf"/); assert.doesNotMatch(recu.at(-1), /name="news"/);
  assert.deepEqual([T.fiche().statut, T.fiche().envoi.via], ["envoyee", "Agent Coach+ (ton téléphone)"]);
  assert.deepEqual([ouvert, ferme], [1, 1]);
  assert.match(dernierScript, /function jbLire[\s\S]*function jbSignaux[\s\S]*function jbAgir/, "le script de l'extension, tel quel");
  T.fermer();

  // appli quittée, puis « Prendre la main » : arrêt, rien d'envoyé
  for (const [quoi, action] of [["fond", "navigateur"], ["prise", "main"]]) {
    cadresTel = new Map();
    const U2 = await serveur(SITE + "/offre", fauxClaude(() => {
      if (quoi === "fond") { document.visibilityState = "hidden"; surFond.visibilitychange(); } else ecoute.prise();
      return rep(tu("cliquer", { ref: "e1" }));
    }));
    window.jobelloSupa = () => ({ sb: { auth: { getSession: async () => ({ data: { session: { access_token: "moi" } } }) } } });
    window.JB_SERVEUR = U2.url;
    new Function(readFileSync(new URL("../../telephone.js", import.meta.url), "utf8"))();
    const n = recu.length, fermees = ferme;
    await window.jobelloTelephone.lancer();
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(recu.length, n, quoi);
    assert.deepEqual([U2.fiche().statut, U2.fiche().envoi.statut, U2.fiche().envoi.action, U2.fiche().envoi.clic || undefined], ["a_envoyer", "bloquee", action, undefined], quoi);
    assert.equal(ferme > fermees, quoi === "fond", "prise en main : la page reste ouverte");
    document.visibilityState = "visible";
    U2.fermer();
  }
  await browser.close();
  console.log("✓ 5. le téléphone envoie avec le même script, s'arrête quand on quitte ou qu'on prend la main");
}
