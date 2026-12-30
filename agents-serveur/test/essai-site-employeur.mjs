// Sites qui interdisent les robots, sans réseau ni clé Claude (web_search et fetch simulés) : l'offre est cherchée chez
// l'employeur, envoi seulement si la correspondance est sûre, sinon « à envoyer par toi » ; jamais de formulaire rempli.
process.env.AGENTS_ESSAI_LOCAL = "1";
import http from "node:http";
import assert from "node:assert/strict";
import { trouverSiteEmployeur, similarite, memeSociete, memeLieu, annonceAnonyme, referenceDe, adresseDeLEmployeur, cacheDocs, lienSansPartenaire, marquerAnnonce } from "../src/site-employeur.mjs";
import { creerLecteur } from "../src/veille-sources.mjs";
import { chercherPour } from "../src/chercheur.mjs";
import { envoyerCandidature } from "../src/agent.mjs";
import { ouvrirNavigateur, siteSansRobot, siteDAnnonces, creerGarde, lirePage, agir } from "../src/navigateur.mjs";

/* ---------- Les règles ---------- */
for (const u of ["https://fr.indeed.com/viewjob?jk=1", "https://www.indeed.fr/x", "https://www.hellowork.com/x", "https://www.apec.fr/x", "https://www.cadremploi.fr/x", "https://www.welcometothejungle.com/x",
  "https://fr.linkedin.com/jobs/view/1", "https://www.meteojob.com/x", "https://www.glassdoor.fr/x", "https://www.jobteaser.com/x", "https://www.monster.fr/x", "https://www.apec.fr./x"]) assert.ok(siteSansRobot(u), u);
for (const u of ["https://ag.wd3.myworkdayjobs.com/Airbus", "https://monindeed.com/", "https://indeed.exemple.fr/"]) assert.ok(!siteSansRobot(u), u);
assert.equal(similarite("Ingénieur conception mécanique H/F", "Ingénieur(e) Conception Mécanique (f/h) - Toulouse", "Toulouse"), 1);
assert.ok(similarite("Ingénieur conception mécanique", "Stage ingénieur conception mécanique") < 0.8);
// 30/12/2026 (Dematic) : le même poste en anglais chez l'employeur n'est plus pris pour une autre offre, sans confondre deux postes
assert.ok(similarite("Ingénieur d'Études Mécaniques H/F", "Mechanical Design Engineer", "Bussy-Saint-Georges (77)") >= 0.2);
assert.ok(similarite("Ingénieur d'études mécaniques", "Ingénieur conception mécanique") < 0.8); assert.ok(similarite("Ingénieur d'études mécaniques", "Software Quality Manager") < 0.2);
assert.ok(!memeSociete("Airbus", "Airbus Defence and Space")); assert.ok(memeSociete("Airbus", "AIRBUS SAS")); assert.ok(!memeSociete("Air France", "Air Liquide"));
assert.ok(memeSociete("Safran (moteurs, Moissy-Cramayel)", "Safran"));
assert.ok(!memeSociete("Airbus (Toulouse)", "Airbus Defence and Space")); assert.ok(!memeSociete("Orange (Paris)", "orangebleue")); assert.ok(!memeSociete("Sage (éditeur)", "Sagemcom"));
assert.ok(!memeSociete("(confidentiel)", "(anonyme)"));
assert.ok(adresseDeLEmployeur("https://www.safran-group.com/fr/offres", "Safran (moteurs, Moissy-Cramayel)"));
assert.ok(await memeLieu("Toulouse (31)", "Blagnac, France", async (v) => (v === "blagnac" ? "31" : "")));
assert.ok(!(await memeLieu("Toulouse", "Hambourg", async (v) => (v === "toulouse" ? "31" : ""))));
assert.ok(!(await memeLieu("Saint-Denis (93)", "Saint-Denis 97400", async () => "")), "homonymes de départements différents");
assert.ok(!(await memeLieu("", "Toulouse", async () => "31")), "lieu inconnu : non");
assert.ok(annonceAnonyme({ entreprise: "Entreprise confidentielle" })); assert.ok(annonceAnonyme({ entreprise: "Michael Page" }));
assert.ok(annonceAnonyme({ entreprise: "Talentia", description: "Cabinet de recrutement, nous cherchons un profil" }));
assert.ok(!annonceAnonyme({ entreprise: "Airbus", description: "Vous accompagnez nos clients" }));
assert.equal(referenceDe({ description: "Référence : JR10312345" }), "JR10312345");
assert.ok(adresseDeLEmployeur("https://ag.wd3.myworkdayjobs.com/en-US/Airbus", "Airbus"));
assert.ok(adresseDeLEmployeur("https://www.safran-group.com/fr/offres", "Safran"));
assert.ok(!adresseDeLEmployeur("https://emploi-aero.exemple/airbus", "Airbus"), "un agrégateur n'est pas l'employeur");
assert.ok(!adresseDeLEmployeur("https://fr.indeed.com/cmp/Airbus", "Airbus"));

// sites d'annonces : repérage seulement ; les logiciels de recrutement et les employeurs n'en sont pas
for (const u of ["https://fr.jooble.org/desc/1", "https://jooble.org/x", "https://candidat.francetravail.fr/x", "https://fr.indeed.com/x", "https://www.linkedin.com/x", "https://www.hellowork.com/x", "https://www.apec.fr/x",
  "https://fr.talent.com/view?id=1", "https://www.jobijoba.com/x", "https://www.optioncarriere.com/x", "https://choisirleservicepublic.gouv.fr/nos-offres/x", "https://fr.jobrapido.com/x"]) assert.ok(siteDAnnonces(u), u);
for (const u of ["https://ag.wd3.myworkdayjobs.com/Airbus", "https://boards.greenhouse.io/x", "https://jobs.lever.co/a", "https://www.safran-group.com/fr/offres", "https://www.adecco.com/fr-fr/x", "https://monjooble.org.exemple.fr/"]) assert.ok(!siteDAnnonces(u), u);

/* ---------- Faux Workday (Airbus) et faux web_search ---------- */
const appels = [];
const rep = (status, texte) => new Response(texte, { status });
const OFFRE = { title: "Ingénieur conception mécanique (H/F)", externalPath: "/job/Toulouse/Ingenieur_JR10312345", locationsText: "Toulouse Area" };
const faux = async (url, init = {}) => {
  appels.push(url);
  assert.ok(!siteSansRobot(url), "jamais de lecture d'un site interdit : " + url);
  if (url.endsWith("/robots.txt")) return rep(404, "");
  if (url.endsWith("/wday/cxs/ag/Airbus/jobs")) return rep(200, JSON.stringify({ jobPostings: [OFFRE] }));
  if (url.includes("/wday/cxs/ag/Airbus/job/")) return rep(200, JSON.stringify({ jobPostingInfo: { jobDescription: "<p>Conception</p>", location: "Toulouse Area", country: { descriptor: "France" } } }));
  return rep(404, "");
};
const lire = () => creerLecteur({ fetch: faux, interne: async () => false, attendre: async () => {}, intervalle: 0 });
const departement = async (v) => (v === "toulouse" || v === "blagnac" ? "31" : "");
const fauxWeb = () => {
  const c = { n: 0, req: null };
  c.messages = { create: async (req) => {
    c.n++; c.req = req;
    return { stop_reason: "tool_use", usage: { input_tokens: 20000, output_tokens: 300, server_tool_use: { web_search_requests: 2 } }, content: [
      { type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://ag.wd3.myworkdayjobs.com/en-US/Airbus/job/Toulouse/Ingenieur_JR10312345" }] },
      { type: "tool_use", name: "page_carriere", input: { url: "https://ag.wd3.myworkdayjobs.com/en-US/Airbus" } }] };
  } };
  return c;
};
const indeed = { url: "https://fr.indeed.com/viewjob?jk=abc", titre: "Ingénieur conception mécanique H/F", entreprise: "Airbus", ville: "Toulouse (31)", description: "" };
const EMPLOYEUR = "https://ag.wd3.myworkdayjobs.com/Airbus/job/Toulouse/Ingenieur_JR10312345";
const opts = (client, cache, extra = {}) => ({ client, cache, lire: lire(), catalogue: [], departement, journal: () => {}, ...extra });
const memoire = () => { const m = new Map(); return { lire: async (k) => m.get(k), ecrire: async (k, v) => { m.set(k, v); } }; };

// recherche web puis Workday ; la 2e fois, le cache évite de repayer
let web = fauxWeb(); const cache = memoire();
let r = await trouverSiteEmployeur(indeed, opts(web, cache));
assert.equal(r.trouve, true, r.raison); assert.equal(r.url, EMPLOYEUR); assert.equal(r.recherches, 2); assert.equal(r.usage.e, 20000);
assert.equal(web.req.model, "claude-haiku-5-5"); assert.equal(web.req.tools[0].max_uses, 3); assert.ok(web.req.tools[0].blocked_domains.includes("indeed.com"));
r = await trouverSiteEmployeur(indeed, opts(web, cache));
assert.equal(r.url, EMPLOYEUR); assert.equal(web.n, 1); assert.equal(r.recherches, 0, "cache");
// société connue (cible ou catalogue) : aucune recherche payante
web = fauxWeb();
r = await trouverSiteEmployeur(indeed, opts(web, memoire(), { cibles: [{ nom: "Airbus", carriere: "https://ag.wd3.myworkdayjobs.com/en-US/Airbus" }] }));
assert.equal(r.url, EMPLOYEUR); assert.equal(web.n, 0);
// intitulé différent, ville différente, anonyme : pas d'envoi
r = await trouverSiteEmployeur({ ...indeed, titre: "Responsable qualité fournisseurs" }, opts(fauxWeb(), memoire()));
assert.equal(r.trouve, false); assert.equal(r.raison, "different");
r = await trouverSiteEmployeur({ ...indeed, ville: "Nantes" }, opts(fauxWeb(), memoire()));
assert.equal(r.trouve, false);
web = fauxWeb();
r = await trouverSiteEmployeur({ ...indeed, entreprise: "Entreprise confidentielle" }, opts(web, memoire()));
assert.equal(r.raison, "anonyme"); assert.equal(web.n, 0);
// adresse que la recherche n'a pas montrée : ignorée
web = { messages: { create: async () => ({ usage: {}, content: [{ type: "tool_use", name: "page_carriere", input: { url: "https://ag.wd3.myworkdayjobs.com/Airbus" } }] }) } };
assert.equal((await trouverSiteEmployeur(indeed, opts(web, memoire()))).raison, "introuvable");
console.log("✓ site de l'employeur : trouvé, cache, refus");

// avant le swipe (veille) : étapes gratuites seulement
const jooble = { url: "https://fr.jooble.org/desc/123", titre: "Ingénieur conception mécanique H/F", entreprise: "Airbus", ville: "Toulouse (31)", description: "", aVerifier: true };
web = fauxWeb();
let m = await marquerAnnonce(jooble, opts(web, memoire(), { cibles: [{ nom: "Airbus", carriere: "https://ag.wd3.myworkdayjobs.com/en-US/Airbus" }] }));
assert.equal(m.lienPostuler, EMPLOYEUR); assert.equal(m.lienOrigine, jooble.url); assert.equal(m.url, jooble.url); assert.equal(m.aToi, undefined); assert.equal(m.aVerifier, undefined);
m = await marquerAnnonce({ ...jooble, lienPostuler: "https://un-partenaire.example/o" }, opts(web, memoire()));
assert.equal(m.aToi, true); assert.equal(m.lienPostuler, undefined); assert.equal(m.carriere, undefined);
m = await marquerAnnonce(jooble, opts(web, memoire(), { catalogue: [{ nom: "Airbus", carriere: "https://www.airbus.com/careers", ats: "non_lu" }] }));
assert.equal(m.aToi, true); assert.equal(m.carriere, "https://www.airbus.com/careers");
assert.equal(web.n, 0, "jamais de recherche web payante avant le swipe");
const directe = { ...jooble, url: EMPLOYEUR };
assert.equal(await marquerAnnonce(directe, opts(web, memoire())), directe);
console.log("✓ découverte : lien employeur, sinon à envoyer par toi");

/* ---------- Le chercheur ---------- */
function fausseBase(depart) {
  const docs = new Map(depart.map((d) => [d.path, structuredClone(d)])), envois = [], pousses = [];
  const table = (nom) => {
    const f = [];
    const lignes = () => nom !== "docs" ? [] : [...docs.values()].filter((d) => f.every(([k, v]) => d[k] === v));
    const q = {
      select: () => q, or: () => q, eq: (k, v) => { if (k === "path") f.push([k, v]); return q; },
      maybeSingle: async () => ({ data: lignes()[0] || null, error: null }),
      then: (ok, ko) => Promise.resolve({ data: lignes(), error: null }).then(ok, ko),
      insert: async (l) => { for (const x of [l].flat()) nom === "docs" ? docs.set(x.path, structuredClone(x)) : envois.push(x); return { error: null }; },
      upsert: async (l) => { for (const x of [l].flat()) { if (nom === "docs") docs.set(x.path, structuredClone(x)); if (nom === "push_queue") pousses.push(x); } return { error: null }; },
      update: (p) => { const u = { eq: (k, v) => { if (k === "path") Object.assign(docs.get(v), structuredClone(p)); return u; }, then: (ok) => Promise.resolve({ error: null }).then(ok) }; return u; },
    };
    return q;
  };
  return { docs, envois, pousses, from: table, schema: () => ({ from: table }) };
}
const depart = [
  { path: "profil/main", col: "profil", data: { nom: "Marie Durand", postes: ["Ingénieur conception mécanique"], accordIA: { ok: true }, fiche: { faite: true } } },
  { path: "documents/cv1", col: "documents", data: { type: "cv", nom: "Mon CV", contenu: "Ingénieure mécanique, CATIA. ".repeat(20) } },
  { path: "alertes/jour", col: "alertes", data: { offres: [
    { ...indeed, score: 90 },
    { url: "https://www.apec.fr/offre/2", titre: "Ingénieur essais", entreprise: "Entreprise confidentielle", ville: "Toulouse", score: 80 },
  ].map((o) => ({ ...o, description: (o.description || "") + " Mission du poste.".repeat(20) })) } },
];
const claude = () => {
  const c = fauxWeb(), web = c.messages.create;
  c.messages.create = async (req) => (req.tools.some((t) => t.name === "noter")
    ? { usage: { input_tokens: 100, output_tokens: 20 }, content: [{ type: "tool_use", name: "noter", input: { score: 80, metier_compatible: true, prestataire: false, raison: "ok" } }] }
    : web(req));
  c.beta = { messages: { create: async () => ({ usage: { input_tokens: 100, output_tokens: 100 }, content: [{ type: "tool_use", name: "dossier", input: { langue: "fr", domaine: "méca", lettre: "Madame, Monsieur,", cv: "Marie", messageCandidature: "Bonjour,", inviteRecruteur: "", resume: "", motsCles: [], score: 80, verdict: "fonce", analyseResume: "", ats: "", competences: [] } }] }) } };
  return c;
};
const sb = fausseBase(depart);
const bilan = await chercherPour(sb, "u1", { reste: 40, joursRestants: 2 }, claude(), null, { lire: lire(), catalogue: [], departement, journal: () => {} });
assert.equal(bilan.preparees, 2);
const fiches = [...sb.docs.values()].filter((d) => d.col === "candidatures").map((d) => d.data);
const a = fiches.find((c) => c.entreprise === "Airbus"), anon = fiches.find((c) => c.entreprise !== "Airbus");
assert.equal(a.lienPostuler, EMPLOYEUR); assert.equal(a.lienOrigine, indeed.url); assert.equal(a.lien, indeed.url); assert.equal(a.envoi, undefined, "l'agent pourra postuler");
assert.ok(a.historique.some((h) => h.texte === "Offre retrouvée sur le site de Airbus"));
assert.equal(anon.envoi.statut, "bloquee"); assert.equal(anon.envoi.parToi, true); assert.equal(anon.envoi.page, "https://www.apec.fr/offre/2");
assert.match(anon.envoi.raison, /cabinet ou entreprise confidentielle.*c'est toi qui envoies/);
assert.ok(anon.lettre && anon.cvAdapte, "dossier prêt");
assert.match(sb.pousses.at(-1).body, /1 à envoyer par toi/);
assert.ok(bilan.coutUsd >= 0.02, "recherches web comptées"); assert.match(sb.envois[0].raison, /2 recherches web/);
assert.ok(sb.docs.get("cache/sitesEmployeur"), "cache gardé entre deux passages");
assert.ok(await cacheDocs(sb, "u1").lire("airbus|conception ingenieur mecanique"));
console.log("✓ chercheur : lien employeur, sinon à envoyer par toi");

// offre France Travail : lien de l'employeur si trouvé ; sinon la fiche reste comme avant (jamais « à envoyer par toi »)
const FT = "https://candidat.francetravail.fr/offres/recherche/detail/0055534";
for (const [ville, trouvee] of [["Toulouse (31)", true], ["Nantes", false]]) {
  const base = fausseBase([...depart.slice(0, 2), { path: "alertes/jour", col: "alertes", data: { offres: [{ ...indeed, url: FT, ville, score: 90 }].map((o) => ({ ...o, description: (o.description || "") + " Mission du poste.".repeat(20) })) } }]);
  const b = await chercherPour(base, "u1", { reste: 40, joursRestants: 2 }, claude(), null, { lire: lire(), catalogue: [], departement, journal: () => {} });
  assert.equal(b.preparees, 1);
  const c = [...base.docs.values()].find((d) => d.col === "candidatures").data;
  assert.equal(c.lien, FT); assert.equal(c.envoi, undefined);
  assert.equal(c.lienPostuler, trouvee ? EMPLOYEUR : "");
  assert.equal(c.lienOrigine, trouvee ? FT : undefined);
  assert.match(base.envois[0].raison, /2 recherches web/);
}
console.log("✓ chercheur : France Travail, lien employeur sinon inchangé");

/* ---------- L'agent ---------- */
const interdit = { beta: { messages: { create: async () => { throw new Error("ne doit pas appeler Claude"); } } } };
const direct = async () => {};
const form = `<!doctype html><meta charset=utf-8><h1>Postuler</h1><form><label for=p>Prénom</label><input id=p name=first><button>Envoyer</button></form>`;
const srv = http.createServer((q, s) => { s.setHeader("content-type", "text/html; charset=utf-8"); s.end(q.url === "/login" ? `<h1>Connexion</h1><input type=password name=p>` : form + (q.url === "/offre" ? "<p>Merci pour votre candidature</p>" : "")); }).listen(0);
let nav = await ouvrirNavigateur();
let demandes = 0;
await nav.context.route("https://fr.indeed.fr/**", (route) => { demandes++; route.fulfill({ status: 200, contentType: "text/html", body: form }); });

// lien indeed.fr : ni ouvert ni rempli, même avec « Prends la main » ; page = l'offre d'origine
let res = await envoyerCandidature({ consigne: "x", lien: "https://fr.indeed.fr/apply/1", fichiers: {}, main: async () => ({ ok: true }) }, nav, direct, interdit);
assert.equal(res.action, "toi"); assert.equal(res.page, "https://fr.indeed.fr/apply/1"); assert.equal(demandes, 0);
// … et quand l'employeur est introuvable
res = await envoyerCandidature({ consigne: "x", lien: indeed.url, fichiers: {}, chercherEmployeur: async () => ({ trouve: false, raison: "different", usage: { e: 1000, s: 10, cl: 0, ce: 0 }, recherches: 1 }) }, nav, direct, interdit);
assert.equal(res.action, "toi"); assert.match(res.raison, /intitulé ou lieu différent/); assert.ok(res.coutUsd >= 0.01);

// pendant « Prends la main », la page passe sur indeed.fr : à la reprise, l'agent ne remplit rien
let vuParClaude = 0;
res = await envoyerCandidature({ consigne: "x", lien: `http://127.0.0.1:${srv.address().port}/login`, fichiers: {},
  main: async ({ page }) => { await page.goto("https://fr.indeed.fr/apply/2"); return { ok: true }; } }, nav, direct,
  { beta: { messages: { create: async () => { vuParClaude++; return { usage: {}, content: [{ type: "tool_use", id: "t", name: "terminer", input: { resultat: "bloquee", action: "connexion", raison: "Connexion", journal: "x" } }] }; } } } });
assert.equal(res.action, "toi"); assert.equal(vuParClaude, 1, "Claude ne voit jamais la page indeed.fr");

// même une action décidée sur ce site est refusée par le code
const lu = await lirePage(nav.page);
const champ = lu.cadres[0].elements.find((e) => /Prénom/.test(e.label || ""));
await assert.rejects(agir(nav.page, { nom: "remplir", entree: { ref: champ.ref, texte: "Marie" } }, {}), /REFUSÉ/);
assert.equal(await nav.page.inputValue("#p"), "");

// employeur trouvé : l'agent postule chez lui, le lien d'origine est gardé
res = await envoyerCandidature({ consigne: "x", lien: indeed.url, fichiers: {}, chercherEmployeur: async () => ({ trouve: true, url: `http://127.0.0.1:${srv.address().port}/offre`, societe: "Airbus", usage: { e: 0, s: 0, cl: 0, ce: 0 }, recherches: 0 }) }, nav, direct,
  { beta: { messages: { create: async (req) => { assert.match(req.messages[0].content[0].text, /127\.0\.0\.1/); return { usage: {}, content: [{ type: "tool_use", id: "t", name: "terminer", input: { resultat: "envoyee", action: "aucune", raison: "ok", journal: "x" } }] }; } } } });
assert.equal(res.resultat, "envoyee"); assert.equal(res.employeur.lienOrigine, indeed.url); assert.match(res.employeur.lienPostuler, /\/offre$/);
// France Travail : retrouvée chez l'employeur, l'agent y postule sans ouvrir France Travail
let ouvertesFT = 0;
await nav.context.route("https://candidat.francetravail.fr/**", (route) => { ouvertesFT++; route.fulfill({ status: 200, contentType: "text/html", body: form }); });
const usage = { e: 1000, s: 10, cl: 0, ce: 0 };
const chezEux = async () => ({ trouve: true, url: `http://127.0.0.1:${srv.address().port}/offre`, societe: "Safran", usage, recherches: 1 });
const introuvable = async () => ({ trouve: false, raison: "introuvable", usage, recherches: 1 });
const fini = { beta: { messages: { create: async () => ({ usage: {}, content: [{ type: "tool_use", id: "t", name: "terminer", input: { resultat: "envoyee", action: "aucune", raison: "ok", journal: "x" } }] }) } } };
res = await envoyerCandidature({ consigne: "x", lien: FT, fichiers: {}, chercherEmployeur: chezEux }, nav, direct, fini);
assert.equal(res.resultat, "envoyee"); assert.equal(res.employeur.lienOrigine, FT); assert.match(res.employeur.lienPostuler, /\/offre$/); assert.match(res.page, /\/offre$/); assert.equal(ouvertesFT, 0);
// déjà partie par ce lien employeur : pas de second envoi
res = await envoyerCandidature({ consigne: "x", lien: FT, fichiers: {}, chercherEmployeur: chezEux, dejaEnvoyee: async () => true }, nav, direct, interdit);
assert.equal(res.action, "doublon");
// introuvable : jamais France Travail, même avec « Prends la main » ; la personne va sur le site de l'employeur
const CARRIERE = "https://www.safran-group.com/fr/offres";
const offreFT = { consigne: "x", lien: FT, fichiers: {}, entreprise: "Safran", poste: "Ingénieur essais" };
for (const main of [undefined, async () => ({ ok: true })]) {
  res = await envoyerCandidature({ ...offreFT, main, chercherEmployeur: async () => ({ ...(await introuvable()), carriere: CARRIERE }) }, nav, direct, interdit);
  assert.equal(res.action, "toi"); assert.equal(res.page, CARRIERE); assert.equal(res.employeur, undefined); assert.ok(res.coutUsd >= 0.01);
  assert.match(res.raison, /site de Safran.*Je ne postule pas sur France Travail\. Ouvre le site de Safran, cherche « Ingénieur essais »/);
}
// site de l'employeur inconnu : le lien France Travail reste, le message dit de chercher chez l'employeur
res = await envoyerCandidature({ ...offreFT, chercherEmployeur: introuvable, main: async () => ({ ok: true }) }, nav, direct, interdit);
assert.equal(res.page, FT); assert.match(res.raison, /pas sur France Travail/); assert.equal(ouvertesFT, 0);
// France Travail atteint en route : rien n'y est rempli ; la page de l'agent est signalée pour « En direct »
const vues = [];
res = await envoyerCandidature({ consigne: "x", lien: `http://127.0.0.1:${srv.address().port}/login`, fichiers: {}, adresse: (u) => vues.push(u),
  main: async ({ page }) => { await page.goto(FT); return { ok: true }; } }, nav, direct,
  { beta: { messages: { create: async () => ({ usage: {}, content: [{ type: "tool_use", id: "t", name: "terminer", input: { resultat: "bloquee", action: "connexion", raison: "Connexion", journal: "x" } }] }) } } });
assert.equal(res.action, "toi"); assert.match(res.raison, /renvoie vers France Travail/); assert.match(vues[0], /\/login$/); assert.equal(vues.at(-1), FT);

// Jooble : jamais ouvert. Introuvable chez l'employeur : « toi », avec la société, l'intitulé et la page carrière
let ouvertesJooble = 0;
await nav.context.route("https://fr.jooble.org/**", (route) => { ouvertesJooble++; route.fulfill({ status: 200, contentType: "text/html", body: form }); });
const JOOBLE = "https://fr.jooble.org/desc/123";
const offreJ = { consigne: "x", lien: JOOBLE, fichiers: {}, entreprise: "Clearsy", poste: "Ingénieur sûreté", main: async () => ({ ok: true }) };
res = await envoyerCandidature({ ...offreJ, chercherEmployeur: async () => ({ ...(await introuvable()), carriere: "https://www.clearsy.com/recrutement" }) }, nav, direct, interdit);
assert.equal(res.action, "toi"); assert.equal(res.page, "https://www.clearsy.com/recrutement");
assert.match(res.raison, /Je ne postule pas sur Jooble\. Ouvre le site de Clearsy, cherche « Ingénieur sûreté »/);
res = await envoyerCandidature(offreJ, nav, direct, interdit);
assert.equal(res.action, "toi"); assert.equal(res.page, JOOBLE); assert.match(res.raison, /pas sur Jooble/);
// retrouvé chez l'employeur : l'agent postule là-bas
res = await envoyerCandidature({ ...offreJ, chercherEmployeur: chezEux }, nav, direct, fini);
assert.equal(res.resultat, "envoyee"); assert.equal(res.employeur.lienOrigine, JOOBLE); assert.match(res.page, /\/offre$/); assert.equal(ouvertesJooble, 0);
// Jooble atteint en route : rien n'y est rempli
res = await envoyerCandidature({ consigne: "x", lien: `http://127.0.0.1:${srv.address().port}/login`, fichiers: {}, main: async ({ page }) => { await page.goto(JOOBLE); return { ok: true }; } }, nav, direct,
  { beta: { messages: { create: async () => ({ usage: {}, content: [{ type: "tool_use", id: "t", name: "terminer", input: { resultat: "bloquee", action: "connexion", raison: "Connexion", journal: "x" } }] }) } } });
assert.equal(res.action, "toi"); assert.match(res.raison, /renvoie vers Jooble/);

// lien pour postuler d'une offre France Travail : un partenaire n'est jamais suivi
const postule = (lienPostuler, extra) => lienSansPartenaire({ lien: FT, lienPostuler, entreprise: "Safran", ...extra });
assert.equal(postule("https://www.un-partenaire-handicap.fr/offre/1"), FT);
assert.equal(postule(CARRIERE + "/x"), CARRIERE + "/x");
assert.equal(postule("https://autre.example/o", { lienOrigine: FT }), "https://autre.example/o", "retrouvé par nous ou collé par la personne");
assert.equal(lienSansPartenaire({ lien: "https://exemple.fr/a", lienPostuler: "https://autre.example/o", entreprise: "Safran" }), "https://autre.example/o");
// introuvable : la recherche donne la page carrière connue (jamais un site d'emploi)
const s = await trouverSiteEmployeur({ url: FT, titre: "Ingénieur essais", entreprise: "Safran", ville: "Massy" },
  { lire: async () => { throw new Error("403"); }, catalogue: [{ nom: "Safran", carriere: CARRIERE, ats: "non_lu" }], cache: { lire: async () => null, ecrire: async () => {} }, departement, journal: () => {} });
assert.equal(s.trouve, false); assert.equal(s.carriere, CARRIERE);
await nav.browser.close();

// la garde réseau : aucune page n'est demandée au site interdit
nav = await ouvrirNavigateur();
await nav.context.route("**/*", creerGarde(async () => false));
await nav.page.goto("https://fr.indeed.fr/apply/3");
assert.match(await nav.page.innerText("body"), /interdit les robots/);
await nav.browser.close(); srv.close();
console.log("✓ agent : jamais de formulaire sur un site interdit");
