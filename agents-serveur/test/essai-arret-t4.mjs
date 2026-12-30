// 25/12/2026 4e passe, tour 4 : réponse automatique, dossiers, envois en file et temps partiel. Sans clé ni réseau : faux Claude, faux Gmail,
// fausse base en mémoire ; pour index.mjs, un faux Supabase en HTTP sur 127.0.0.1.
import http from "node:http";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chercherPour } from "../src/chercheur.mjs";
import * as R from "../src/reponses.mjs";
import * as G from "../src/gmail.mjs";

const O = "33333333-3333-3333-3333-333333333333";
const clone = (x) => structuredClone(x);
const chemin = (r, k) => k.split(/->>?/).reduce((o, x) => (o == null ? o : o[x]), r);
function base(docs) {
  const t = { docs, vues: [], envois: [], push_queue: [], gmail: [], abonnes: [] };
  const cles = { docs: ["owner", "path"], vues: ["owner", "cle"], push_queue: ["user_id", "app", "key"] };
  const from = (nom) => {
    const f = []; let act = "select", val;
    const garde = (r) => f.every((x) => x(r));
    const faire = () => {
      const T = t[nom];
      if (act === "insert") T.push(...clone([].concat(val)));
      let touchees = null;
      if (act === "update") { const L = T.filter(garde); L.forEach((r) => Object.assign(r, clone(val))); touchees = L.map((r) => ({ path: r.path })); }
      if (act === "upsert") for (const v of clone([].concat(val))) { const i = T.findIndex((r) => cles[nom].every((k) => r[k] === v[k])); if (i < 0) T.push(v); else T[i] = { ...T[i], ...v }; }
      return { data: act === "select" ? clone(T.filter(garde)) : touchees, error: null };
    };
    const b = {
      select: () => b, in: () => b, eq: (k, v) => { f.push((r) => { const x = chemin(r, k); return (k.includes("->>") && x != null ? String(x) : x) === v; }); return b; }, is: (k, v) => (f.push((r) => (chemin(r, k) ?? null) === v), b),
      // or() : seulement les formes « path.eq.x » et « col.eq.y » sont filtrées
      or: (s) => { const p = s.split(","); if (p.every((x) => /^(path|col)\.eq\./.test(x))) f.push((r) => p.some((x) => { const [k, , ...v] = x.split("."); return r[k] === v.join("."); })); return b; },
      insert: (v) => ((act = "insert"), (val = v), b), update: (v) => ((act = "update"), (val = v), b), upsert: (v) => ((act = "upsert"), (val = v), b),
      maybeSingle: async () => ({ data: faire().data?.[0] || null, error: null }),
      then: (ok, ko) => Promise.resolve(faire()).then(ok, ko),
    };
    return b;
  };
  const storage = { from: () => ({ upload: async () => ({ error: null }), createSignedUrl: async (c) => ({ data: { signedUrl: "https://stockage/" + c }, error: null }), download: async () => ({ data: null, error: { message: "-" } }) }) };
  return { t, sb: { from, storage, schema: () => ({ from }) }, cp: { from } };
}
const ligne = (path, data) => ({ owner: O, path, col: path.split("/")[0], data });
const lire = (B, path) => B.t.docs.find((d) => d.path === path)?.data;


import { dossiersPour, dossierCoupe } from "../src/dossier.mjs";
import { texteProfil, consignesPerso, tempsPleinSeul } from "../src/chercheur.mjs";
const u = { input_tokens: 1, output_tokens: 1 };
const futur = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);

// ---------- réponse automatique : fiche en pause ou close, veille douce, « œil » ----------
const CAS = [["témoin", {}, {}], ["fiche « J'arrête »", { decision: "stop" }, {}], ["fiche « En pause »", { decision: "pause" }, {}], ["abandonnée", { statut: "abandon" }, {}],
  ["refusée", { statut: "refus" }, {}], ["archivée", { archive: true }, {}], ["veille douce", {}, { recherche: { mode: "douce" } }], ["œil", {}, { recherche: { mode: "oeil" } }], ["pause", {}, { recherche: { mode: "pause" } }]];
for (const [nom, fx, px] of CAS) {
  const c = { id: "c1", entreprise: "Acme", poste: "Ing", statut: "envoyee", email: "rh@acme.fr", historique: [], reponseMail: { type: "entretien", a: "rh@acme.fr", aSure: true, texte: "ok", dateProp: futur, heureProp: "10:00" }, ...fx };
  const profil = { nom: "Marie", coachplus: { reponsesAuto: true }, ...px };
  // le mail a déjà passé la fiche en « entretien » : c'est l'état d'AVANT qui compte
  const lu = { ...clone(c), statut: "entretien" };
  assert.equal(R.validerSeul(lu, profil, [lu], clone(c)), nom === "témoin", "validerSeul : " + nom);
  // réessai : réponse validée toute seule au passage précédent, pas encore partie
  const { id, ...data } = { ...c, reponseMail: { ...c.reponseMail, objet: "o", draft: "Bonjour", valide: true, envoyeAuto: true, valideLe: "x", seulLe: "x" } };
  const B = base([ligne("profil/main", profil), ligne("candidatures/c1", data)]);
  let partis = 0;
  await G.envoyerValides(B.sb, B.cp, { owner: O }, { envoyer: async () => partis++, chercher: async () => ({ messages: [] }) });
  assert.equal(partis, nom === "témoin" ? 1 : 0, "envoyerValides : " + nom);
  if (nom !== "témoin") assert.equal(lire(B, "candidatures/c1").reponseMail.valide, false, "reste à valider : " + nom);
}
console.log("✓ Réponse automatique : jamais sur une fiche en pause ou close, ni en veille ; elle reste à valider");

// ---------- dossier de compétences ----------
async function dossier(fx, pendant) {
  const B = base([ligne("profil/main", { nom: "Marie" }), ligne("candidatures/c1", { entreprise: "Alten", poste: "Ing", statut: "envoyee", historique: [], dossierCompetences: { statut: "a_remplir", lien: "https://x.fr/d", plateforme: "Clustor" }, ...fx })]);
  const vu = { agents: 0, coupe: null, pousses: [] };
  const outils = { pousser: async (k) => vu.pousses.push(k), fichierCv: async () => null, lancerAgent: async () => {
    vu.agents++; const d = lire(B, "candidatures/c1");
    assert.equal(await dossierCoupe(B.sb, O, "c1"), false, "rien ne coupe au départ");
    if (pendant === "annule") d.dossierCompetences = { ...d.dossierCompetences, statut: "annule" };
    if (pendant === "abandon") Object.assign(d, { statut: "abandon", decision: "stop" });
    vu.coupe = await dossierCoupe(B.sb, O, "c1");
    return { res: { resultat: vu.coupe ? "annulee" : "envoyee", jetons: {} }, journal: [] };
  } };
  const cl = { messages: { create: async (r) => ({ content: [{ type: "tool_use", name: r.tool_choice?.name, input: { texte: "Bonjour, fait.", resume: "r" } }], usage: u }) } };
  await dossiersPour(B.sb, { ...B.cp, rpc: async () => ({ data: true }) }, O, outils, cl);
  return { ...vu, statut: lire(B, "candidatures/c1").dossierCompetences.statut };
}
assert.equal((await dossier({})).statut, "reponse_a_valider");
for (const fx of [{ decision: "stop" }, { decision: "pause" }, { statut: "abandon" }, { statut: "refus" }]) assert.equal((await dossier(fx)).agents, 0, "agent pas lancé : " + JSON.stringify(fx));
for (const [pendant, fin] of [["annule", "annule"], ["abandon", "a_remplir"]]) {
  const r = await dossier({}, pendant);
  assert.deepEqual([r.coupe, r.statut, r.pousses.length], [true, fin, 0], "coupé pendant le remplissage : " + pendant);
}
console.log("✓ Dossier : jamais pour une fiche en pause ou close ; « Annuler » et « J'arrête » arrêtent le remplissage");

// ---------- temps partiel, stages et jobs, interruption ----------
const fiche = { tempsPartiel: true, interruption: "Deux ans auprès d'un proche", jobs: [{ quoi: "Vendeuse", ou: "Fnac", quand: "2024" }] };
for (const t of [texteProfil({ fiche }), consignesPerso({ fiche })]) assert.match(t, /cherche un temps partiel[\s\S]*Vendeuse · Fnac · 2024[\s\S]*ne rien inventer\) : Deux ans/);
assert.equal(consignesPerso({ fiche: {} }), "");
assert.ok(tempsPleinSeul({ description: "CDI, temps plein" }) && tempsPleinSeul({ type: "CDI 35h" }) && tempsPleinSeul({ description: "35 heures par semaine" }));
assert.ok(!tempsPleinSeul({ description: "Temps plein ou temps partiel" }) && !tempsPleinSeul({ description: "135 heures de formation" }) && !tempsPleinSeul({ description: "CATIA" }));
{
  const offres = [1, 2].map((n) => ({ url: "https://a.fr/" + n, titre: "Vendeur " + n, entreprise: "Soc" + n, description: n === 1 ? "Poste à temps plein" : "Temps partiel 24 h", score: 60 }));
  for (const [partiel, attendu] of [[true, 1], [false, 2]]) {
    const B = base([ligne("profil/main", { nom: "Marie", fiche: { cvDocId: "cv", tempsPartiel: partiel } }), ligne("documents/cv", { type: "cv", nom: "Mon CV", contenu: "Vendeuse. ".repeat(30) }), ligne("alertes/jour", { offres: offres.map((o) => ({ ...o, description: (o.description || "") + " Mission du poste.".repeat(20) })) })]);
    const cl = { messages: { create: async () => ({ usage: u, content: [{ type: "tool_use", name: "noter", input: { score: 10, metier_compatible: true, prestataire: false, raison: "" } }] }) } };
    assert.equal((await chercherPour(B.sb, O, { reste: 200, joursRestants: 30 }, cl)).notees, attendu);
  }
}
console.log("✓ Temps partiel : offres à temps plein écartées ; partiel, stages, jobs et interruption dans les consignes");

// ---------- envoi déjà « valide » pris par le serveur (le vrai index.mjs, faux Supabase ; compte de démonstration : rien ne sort) ----------
const RETENU = [
  ["témoin", {}, {}, {}, "demo"],
  ["veille douce", { recherche: { mode: "douce" } }, {}, {}, "pause"],
  ["œil", { recherche: { mode: "oeil" } }, {}, {}, "pause"],
  ["veille douce, demandé à la main", { recherche: { mode: "douce" } }, {}, { parMain: true }, "demo"],
  ["dernier OK coché après", {}, { valider: true }, {}, "a_valider"],
  ["dernier OK, « Envoyer »", {}, { valider: true }, { parMain: true }, "demo"],
  ["dernier OK, relancé à la main", {}, { valider: true }, { relanceLe: "2026-12-25T10:00:00Z" }, "demo"],
];
for (const [nom, profil, envois, marque, attendu] of RETENU) {
  const finis = [];
  let pris = false, fini;
  const rendu = new Promise((ok) => (fini = ok));
  const faux = http.createServer((req, res) => {
    let corps = ""; req.on("data", (d) => (corps += d));
    req.on("end", () => {
      const url = new URL(req.url, "http://x"), rep = (x) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(x)); };
      if (url.pathname.endsWith("/rpc/cles_serveur")) return rep({});
      if (url.pathname.endsWith("/rpc/prendre")) { if (pris) return rep(null); pris = true; return rep({ envoi_id: 7, owner: O, path: "candidatures/c1", data: { entreprise: "Acme", poste: "X", envoi: { statut: "en_cours", consigne: "c", fichiers: [], ...marque } } }); }
      if (url.pathname.endsWith("/rpc/finir")) { finis.push(JSON.parse(corps)); rep(null); return fini(); }
      if (url.pathname.startsWith("/auth/")) return rep({ id: O, email: "marie@exemple.fr" });
      const chemin = url.searchParams.get("path");
      if (chemin === "eq.profil/main") return rep([{ data: profil }]);
      if (chemin === "eq.demandes/envois") return rep([{ data: envois }]);
      rep([]);
    });
  }).listen(0, "127.0.0.1");
  await new Promise((ok) => faux.on("listening", ok));
  const port = () => String(20000 + Math.floor(Math.random() * 20000));
  const fils = spawn(process.execPath, [new URL("../src/index.mjs", import.meta.url).pathname], { env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${faux.address().port}`, SUPABASE_SECRET_KEY: "faux", ANTHROPIC_API_KEY: "faux", COACHPLUS_DEMO_EMAILS: "marie@exemple.fr", PORT: port(), SMTP_PORT: port(), NO_PROXY: "127.0.0.1" }, stdio: "ignore" });
  const limite = setTimeout(() => { fils.kill(); throw new Error("index.mjs n'a rien rendu"); }, 20000);
  await rendu; clearTimeout(limite); fils.kill(); faux.close();
  assert.equal(attendu === "demo" ? finis[0].p_suivi.resultat : finis[0].p_patch.envoi.statut, attendu, "serveur : " + nom);
  console.log(`✓ Serveur, ${nom} : ${attendu === "demo" ? "l'envoi suit son cours" : "rien ne part (" + attendu + ")"}`);
}
// ---------- tour 7 : fiche plus « à envoyer » pendant que l'agent remplit ----------
{
  const { lireEnvoi, travailCoupe } = await import("../src/arret.mjs");
  // fausse base qui applique les alias du select (« nom:data->a->>b »), comme la vraie
  const sbAlias = (row) => ({ from: () => { let cols; const b = { select: (s) => ((cols = s), b), eq: () => b, maybeSingle: async () => ({ error: null, data: Object.fromEntries(cols.split(",").map((c) => { const [a, k] = c.trim().split(/:(?!:)/); return [a, chemin(row, k) ?? null]; })) }) }; return b; } });
  for (const [statut, coupe] of [["a_envoyer", false], ["abandon", true], ["envoyee", true], ["entretien", true], ["refus", true]]) {
    const { data } = await lireEnvoi(sbAlias({ data: { statut, envoi: { statut: "en_cours", debut: "d1" } } }), O, "candidatures/c1");
    assert.equal(travailCoupe(data, "d1"), coupe, "travail coupé : " + statut);
  }
  console.log("✓ Agent au travail : il s'arrête dès que la candidature n'est plus « à envoyer »");
}
console.log("✓ Arrêt, tour 4 : tous les essais sont passés");
process.exit(0);
