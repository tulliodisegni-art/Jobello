// Essai sans réseau : demandes/langue, demandes/cv, demandes/dossiers (demandes.mjs) et « Envoie-le pour moi » (gmail.mjs).
import assert from "node:assert/strict";
import crypto from "node:crypto";
process.env.COACHPLUS_CLE = "cle-essai";
process.env.SESSIONS_CLE = crypto.randomBytes(32).toString("base64");
const { demandesPour } = await import("../src/demandes.mjs");
const G = await import("../src/gmail.mjs");

const tables = { docs: [], push_queue: [], envois: [], abonnes: [], config: [{ id: 1, plafond_mois_usd: 50 }] };
const cles = { docs: ["owner", "path"], push_queue: ["user_id", "app", "key"] };
function q(nom) {
  const t = tables[nom]; let filtres = [], action = "select", val = null, opts = {};
  const garde = (r) => filtres.every((f) => f(r));
  const champ = (r, k) => k.split("->").reduce((o, x) => (o == null ? o : o[x.replace(/^>/, "")]), r);
  const b = {
    select() { return b; }, eq(k, v) { filtres.push((r) => { const x = champ(r, k); return (k.includes("->>") && x != null ? String(x) : x) === v; }); return b; }, is(k, v) { filtres.push((r) => (champ(r, k) ?? null) === v); return b; },
    or() { return b; }, gte() { return b; },
    upsert(v, o = {}) { action = "upsert"; val = v; opts = o; return b; }, update(v) { action = "update"; val = v; return b; }, insert(v) { action = "insert"; val = v; return b; },
    maybeSingle() { return Promise.resolve({ data: structuredClone(t.filter(garde)[0] || null), error: null }); },
    then(ok, ko) {
      let data = null;
      if (action === "select") data = structuredClone(t.filter(garde));
      if (action === "insert") t.push(...[].concat(val));
      if (action === "update") { const L = t.filter(garde); L.forEach((r) => Object.assign(r, structuredClone(val))); data = L.map((r) => ({ path: r.path })); }
      if (action === "upsert") for (const v of [].concat(val)) {
        const i = t.findIndex((r) => cles[nom].every((k) => r[k] === v[k]));
        if (i < 0) t.push(structuredClone(v)); else if (!opts.ignoreDuplicates) t[i] = { ...t[i], ...structuredClone(v) };
      }
      return Promise.resolve({ data, error: null }).then(ok, ko);
    },
  };
  return b;
}
let depense = 0;
const rpc = async (f) => ({ data: f === "cout_mois" ? depense : f === "budget_mois" ? 30 : true, error: null });
const sb = { from: q }, cp = { from: q, rpc };
const O = "11111111-2222-3333-4444-555555555555";
const poser = (path, data) => { const i = tables.docs.findIndex((d) => d.path === path), r = { owner: O, path, col: path.split("/")[0], data }; if (i < 0) tables.docs.push(r); else tables.docs[i] = r; };
const doc = (path) => tables.docs.find((d) => d.path === path)?.data;
const col = (c) => tables.docs.filter((d) => d.col === c).map((d) => d.data);

const appels = [];
const reponse = async (r) => {
  const nom = r.tools[0].name; appels.push(nom);
  const input = nom === "traductions" ? { t: JSON.parse(r.messages[0].content.slice(r.messages[0].content.indexOf("\n\n") + 2)).map((x) => "EN " + x) }
    : nom === "cv" ? { texte: "Marie DUPONT\nIngénieure\n" + "PROFIL\nConception mécanique.\n".repeat(8) }
    : nom === "dossier" ? { langue: "fr", domaine: "mécanique", lettre: "Madame, Monsieur, …", cv: "Marie DUPONT", messageCandidature: "Bonjour,", inviteRecruteur: "Bonjour", resume: "r", motsCles: ["CAO"], score: 72, verdict: "fonce", analyseResume: "ok", ats: "ok", competences: [] }
    : { cv: "CV EN", lettre: "Dear", message: "Hello", invite: "Hi" };
  return { content: [{ type: "tool_use", name: nom, input }], usage: { input_tokens: 10, output_tokens: 5 } };
};
const client = { messages: { create: reponse }, beta: { messages: { create: reponse } } };

poser("profil/main", { nom: "Marie DUPONT" });
poser("documents/cv1", { type: "cv", nom: "Mon CV actuel", contenu: "Marie DUPONT, conception mécanique" });
poser("demandes/langue", { langue: "English", statut: "en_attente", demandeLe: "a", manquants: ["Offres", "Moi"] });
poser("demandes/cv", { statut: "en_attente", demandeLe: "b", regle: "N'invente rien." });
poser("demandes/dossiers", { liste: [
  { url: "https://ex.fr/1", cle: "k1", statut: "en_attente", demandeLe: "c", offre: { titre: "Ingénieur conception", entreprise: "Acme", description: "CAO" } },
  { url: "https://ex.fr/2", cle: "k2", statut: "en_attente", auto: true, demandeLe: "d", offre: {} }] });

await demandesPour(sb, cp, O, client);
assert.deepEqual(doc("langue/ui").dict, { Offres: "EN Offres", Moi: "EN Moi" });
assert.equal(doc("demandes/langue").statut, "fait");
assert.equal(doc("demandes/cv").statut, "fait");
assert.ok(col("documents").some((d) => d.nom === "CV refait"));
const [d1, d2] = doc("demandes/dossiers").liste;
assert.equal(d1.statut, "fait");
const fiche = doc("candidatures/" + d1.candidature);
assert.equal(fiche.statut, "a_envoyer"); assert.equal(fiche.envoi, undefined, "rien ne part tout seul");
assert.equal(d2.statut, "en_attente", "offre swipée : pas prise");
assert.equal(tables.envois.length, 1); assert.ok(tables.envois[0].cout_usd > 0, "coût compté");
const n = appels.length;
await demandesPour(sb, cp, O, client);
assert.equal(appels.length, n, "jamais deux fois");
console.log("✓ Langue, CV et dossier traités une seule fois, au format attendu par l'appli");

poser("demandes/dossiers", { liste: [{ url: "cand:x:en", candidature: d1.candidature, traduire: "en", statut: "en_attente", demandeLe: "e" }] });
await demandesPour(sb, cp, O, client);
const t = doc("candidatures/" + d1.candidature);
assert.equal(t.langueDocs, "en"); assert.equal(t.versions.fr.lettre, fiche.lettre); assert.equal(t.messageCandidature, "Hello");
console.log("✓ Traduction d'un dossier, version française gardée");

depense = 1000;
poser("demandes/cv", { statut: "en_attente", demandeLe: "f" });
const avant = appels.length;
await demandesPour(sb, cp, O, client);
assert.equal(appels.length, avant, "plafond atteint : aucun appel");
assert.equal(doc("demandes/cv").statut, "erreur");
depense = 0;
tables.abonnes.push({ owner: O, source: "manuel", jusqu_au: null });
poser("demandes/cv", { statut: "en_attente", demandeLe: "g" });
await demandesPour(sb, cp, O, client);
assert.equal(doc("demandes/cv").statut, "en_attente", "compte qui garde ses tâches : pas touché");
console.log("✓ Plafond IA existant respecté, compte à tâches laissé");

// « Envoie-le pour moi »
tables.docs = [];
const envoyes = [], gm = { envoyer: async (b) => envoyes.push(b), chercher: async () => ({ messages: [] }) };
const rel = (id, a, extra = {}) => poser("candidatures/" + id, { entreprise: "Acme", statut: "envoyee", historique: [], relanceMail: { statut: "a_envoyer", a, objet: "Ma candidature", texte: "Bonjour, où en est le recrutement ?", demandeLe: new Date().toISOString(), ...extra } });
rel("ok", "julie@acme.fr"); rel("relais", "noreply@indeed.com"); rel("devine", "p.n@autre.fr", { nonSure: true });
await G.envoyerValides(sb, cp, { owner: O }, gm);
await G.envoyerValides(sb, cp, { owner: O }, gm);
assert.equal(envoyes.length, 1); assert.match(envoyes[0], /To: julie@acme\.fr/);
assert.equal(doc("candidatures/ok").relanceMail.statut, "envoye"); assert.equal(doc("candidatures/ok").statut, "relancee");
assert.equal(doc("candidatures/relais").relanceMail.statut, "erreur"); assert.equal(doc("candidatures/devine").relanceMail.statut, "erreur");
console.log("✓ Relance demandée : part une fois, jamais à un relais ni à une adresse devinée");
