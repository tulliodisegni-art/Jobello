// 26/12/2026 : « déjà postulé » n'est pas un envoi (Thales), et la même offre n'est ni renvoyée ni reproposée.
import assert from "node:assert/strict";
import http from "node:http";
process.env.AGENTS_ESSAI_LOCAL = "1";
const P = await import("../src/preuve.mjs");
const D = await import("../src/doublon.mjs");
const { trier } = await import("../src/veille.mjs");
const { envoyerCandidature } = await import("../src/agent.mjs");
const { ouvrirNavigateur } = await import("../src/navigateur.mjs");

// ---------- A. La preuve ----------
for (const t of ["Vous avez déjà postulé à cette offre", "Candidature déjà envoyée", "Votre candidature a déjà été reçue", "You have already applied for this job", "You’ve already applied", "Application already submitted"]) {
  assert.ok(P.dejaPostule("https://x.fr/", t), t); assert.ok(!P.preuveEnvoi("https://x.fr/applythankyou", t), t);
}
for (const t of ["Already applied? Sign in to follow your application.", "Si vous avez déjà postulé, connectez-vous.", "Merci pour votre candidature"]) assert.ok(!P.dejaPostule("https://x.fr/", t), t);
assert.ok(P.preuveEnvoi("https://x.fr/applythankyou?status=success", ""));
assert.ok(!P.preuveEnvoi("https://x.fr/offre", "Postuler"));
console.log("✓ A. « déjà postulé » reconnu, confirmation exigée");

// ---------- B. L'agent du serveur (Claude simulé) ----------
const srv = http.createServer((q, s) => {
  s.setHeader("content-type", "text/html; charset=utf-8");
  s.end(q.url.startsWith("/applythankyou") ? "<h1>Thank you for applying</h1>" : q.url === "/merci" ? "<h1>Merci, votre candidature a bien été reçue</h1>" : "<h1>Offre</h1>");
}).listen(0);
const nav = await ouvrirNavigateur();
let appels = 0;
const claude = { beta: { messages: { create: async () => { appels++; return { usage: {}, content: [{ type: "tool_use", id: "t", name: "terminer", input: { resultat: "envoyee", action: "aucune", raison: "Thales affiche « Thank you for applying »", journal: "x" } }] }; } } } };
const essai = (chemin) => envoyerCandidature({ consigne: "x", lien: `http://127.0.0.1:${srv.address().port}${chemin}`, fichiers: {} }, nav, async () => {}, claude);
let r = await essai("/applythankyou?status=alreadyApplied&jobApplicationId=undefined");
assert.deepEqual([r.resultat, r.action, r.raison], ["bloquee", "doublon", D.RAISON_DEJA]);
appels = 0; r = await essai("/offre");
assert.deepEqual([r.resultat, r.action, r.raison, appels], ["bloquee", "site", P.RAISON_SANS_PREUVE, 2]);
r = await essai("/merci");
assert.equal(r.resultat, "envoyee");
await nav.browser.close(); srv.close();
console.log("✓ B. alreadyApplied : pas « envoyée » ; sans confirmation : à vérifier ; vraie confirmation : envoyée");

// ---------- C. La fiche d'octobre ----------
const octobre = { entreprise: "Thales", poste: "Ingénieur Conception Mécanique H/F", statut: "refus", dateEnvoi: "2026-10-10" };
const sb = (fiches) => ({ from: () => { const b = { select: () => b, eq: () => b, then: (ok) => Promise.resolve({ data: fiches.map((data, i) => ({ path: "candidatures/" + i, data })), error: null }).then(ok) }; return b; } });
const nouvelle = { entreprise: "THALES", poste: "Ingénieur conception mécanique (F/H)", statut: "a_envoyer", lien: "https://careers.thalesgroup.com/fr/fr/job/R0299999/x" };
const le = Date.parse("2026-12-26");
const deja = (fiches, c = nouvelle) => D.dejaPartie(sb(fiches), "u", "neuve", D.liensDe(c), c, le);
assert.equal(await deja([octobre]), "proche", "même intitulé : bloquée, la personne peut dire que c'est une autre offre");
assert.equal(await deja([{ ...octobre, poste: "Autre intitulé", lien: "https://thales.wd3.myworkdayjobs.com/x/job/Velizy/y_R0299999-1" }]), "offre", "même référence");
assert.equal(await deja([{ ...octobre, dateEnvoi: "2026-03-01" }]), false, "plus de 6 mois");
assert.equal(await deja([{ ...octobre, statut: "a_envoyer", dateEnvoi: "" }]), false, "jamais partie");
assert.equal(await deja([{ ...octobre, entreprise: "Safran" }]), false);
const offre = { url: "https://e.fr/1", titre: nouvelle.poste, entreprise: "Thales", ville: "Paris", type: "", description: "", siteCarriere: true };
const tri = (cands) => trier([offre], { profil: {}, postes: ["ingénieur conception mécanique"], alertes: {}, cands, maintenant: new Date(le) });
assert.equal(tri([]).length, 1); assert.equal(tri([octobre]).length, 0, "pas reproposée");
console.log("✓ C. la candidature d'octobre bloque l'envoi et la proposition");

// ---------- D. Avant de postuler : controlerAvantEnvoi ----------
{
  const { controlerAvantEnvoi } = await import("../src/controles.mjs");
  const finis = [];
  const docs = [{ owner: "u", path: "profil/main", data: { nom: "L", accordIA: { ok: true } } }, { owner: "u", path: "candidatures/oct", col: "candidatures", data: octobre }];
  const base = { from: (nom) => { const f = []; const L = () => (nom === "docs" ? docs : []).filter((d) => f.every(([k, v]) => d[k] === v)); const b = { select: () => b, eq: (k, v) => (f.push([k, v]), b), maybeSingle: async () => ({ data: L()[0] || null, error: null }), then: (ok) => Promise.resolve({ data: L(), error: null }).then(ok) }; return b; } };
  const cp = { from: base.from, rpc: async (n, a) => (finis.push(a), { error: null }) };
  base.schema = () => cp;
  const res = await controlerAvantEnvoi({ sb: base, cp, envoi_id: 1, owner: "u", path: "candidatures/neuve", c: { ...nouvelle, envoi: {} }, dir: { fin: async () => {} } });
  assert.equal(res, null);
  assert.equal(finis.at(-1).p_patch.envoi.raison, D.RAISON_PROCHE); assert.equal(finis.at(-1).p_suivi.raison, "doublon");
  console.log("✓ D. doublon d'octobre : rien ne part");
}
