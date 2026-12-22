// Essai sans réseau : bouton « Créer le dossier de compétences » chez un testeur Coach+ (dossier.mjs + envoi validé dans gmail.mjs).
// Faux Claude, faux agent, fausse base en mémoire.
import assert from "node:assert/strict";
import crypto from "node:crypto";
process.env.COACHPLUS_CLE = "cle-essai";
process.env.SESSIONS_CLE = crypto.randomBytes(32).toString("base64");
const { dossiersPour } = await import("../src/dossier.mjs");
const G = await import("../src/gmail.mjs");

// ---------- fausse base ----------
const tables = { docs: [], push_queue: [], gmail: [], envois: [] };
const cles = { docs: ["owner", "path"], push_queue: ["user_id", "app", "key"], gmail: ["owner"] };
function q(nom) {
  const t = tables[nom]; let filtres = [], action = "select", val = null, opts = {};
  const garde = (r) => filtres.every((f) => f(r));
  const champ = (r, k) => k.split("->").reduce((o, x) => (o == null ? o : o[x.replace(/^>/, "")]), r);
  const b = {
    select() { return b; }, eq(k, v) { filtres.push((r) => champ(r, k) === v); return b; }, is(k, v) { filtres.push((r) => (r[k] ?? null) === v); return b; },
    or() { return b; },
    upsert(v, o = {}) { action = "upsert"; val = v; opts = o; return b; }, update(v) { action = "update"; val = v; return b; },
    insert(v) { action = "insert"; val = v; return b; }, delete() { action = "delete"; return b; },
    maybeSingle() { return Promise.resolve({ data: t.filter(garde)[0] || null, error: null }); },
    then(ok, ko) {
      let data = null;
      if (action === "select") data = t.filter(garde);
      if (action === "insert") t.push(...[].concat(val));
      if (action === "update") t.filter(garde).forEach((r) => Object.assign(r, val));
      if (action === "delete") for (let i = t.length - 1; i >= 0; i--) if (garde(t[i])) t.splice(i, 1);
      if (action === "upsert") for (const v of [].concat(val)) {
        const i = t.findIndex((r) => cles[nom].every((k) => r[k] === v[k]));
        if (i < 0) t.push({ ...v }); else if (!opts.ignoreDuplicates) t[i] = { ...t[i], ...v };
      }
      return Promise.resolve({ data, error: null }).then(ok, ko);
    },
  };
  return b;
}
const sb = { from: q }, cp = { from: q, rpc: async () => ({ data: true, error: null }) };
const OWNER = "11111111-2222-3333-4444-555555555555";
const LIEN = "https://app.clustor.io/dossier-partage/abc123";
tables.docs.push({ owner: OWNER, path: "profil/main", col: "profil", data: { nom: "Marie DUPONT", telephone: "06 11 22 33 44", titre: "Ingénieure conception mécanique" } });
const cand = (id, extra) => tables.docs.push({ owner: OWNER, path: "candidatures/" + id, col: "candidatures", data: { entreprise: "Alten", poste: "Ingénieur conception", historique: [], ...extra } });
cand("sansmail", { dossierCompetences: { statut: "a_chercher", demandeLe: "x" } });
cand("avecmail", { dossierCompetences: { statut: "a_chercher", demandeLe: "y" }, mails: [
  { date: "2026-12-20", de: "Julie Martin", email: "julie.martin@alten.com", messageId: "<m1@alten>", mailId: "f1", texte: "Bonjour, merci de compléter votre dossier de compétences : " + LIEN + " Mettez en avant la CAO." }] });
cand("annule", { dossierCompetences: { statut: "annule" } });
const lire = (id) => tables.docs.find((d) => d.path === "candidatures/" + id).data;

// faux Claude : répond selon l'outil imposé
const appels = [];
const client = { messages: { create: async (r) => {
  const nom = r.tool_choice.name; appels.push(nom);
  const input = nom === "dossier_trouve"
    ? { trouve: true, mail: 1, lien: LIEN, plateforme: "Clustor", piece_jointe: false, aMettreEnAvant: "La CAO", langue: "fr" }
    : { texte: "Bonjour Madame MARTIN,\n\nJ'ai complété mon dossier de compétences sur Clustor.\n\nBien cordialement,\nMarie DUPONT\n06 11 22 33 44", resume: "Tout est rempli." };
  return { content: [{ type: "tool_use", name: nom, input }], usage: { input_tokens: 10, output_tokens: 5 } };
} } };
const agents = [], notifs = [];
const outils = {
  pousser: async (key, title) => notifs.push(key),
  fichierCv: async () => ({ nom: "CV.pdf", buffer: Buffer.from("%PDF-") }),
  lancerAgent: async (t) => { agents.push(t); assert.match(t.consigne, /Marie DUPONT/); return { res: { resultat: "envoyee", jetons: {} }, journal: ["Dossier enregistré"] }; },
};

const bilan = await dossiersPour(sb, cp, OWNER, outils, client);
assert.equal(lire("sansmail").dossierCompetences.statut, "introuvable", "sans mail : introuvable");
assert.match(lire("sansmail").dossierCompetences.raison, /colle le lien/);
const d = lire("avecmail").dossierCompetences;
assert.equal(d.statut, "reponse_a_valider", "rempli : réponse à valider");
assert.equal(d.lien, LIEN); assert.equal(d.a, "julie.martin@alten.com"); assert.equal(d.messageId, "<m1@alten>");
assert.equal(agents.length, 1, "un seul agent lancé"); assert.equal(agents[0].lien, LIEN);
assert.equal(lire("annule").dossierCompetences.statut, "annule", "annulé : pas touché");
assert.ok(notifs.some((k) => k.startsWith("dossier-a-valider:avecmail")));
console.log("✓ Bouton : mail retrouvé sur la fiche, dossier rempli, réponse à valider ; sans mail : « colle le lien »", JSON.stringify(bilan));

// lien inventé par Claude : refusé
cand("invente", { dossierCompetences: { statut: "a_chercher" }, mails: [{ email: "a@b.fr", texte: "Merci de remplir votre dossier de compétences sur notre plateforme." }] });
await dossiersPour(sb, cp, OWNER, outils, client);
assert.equal(lire("invente").dossierCompetences.statut, "introuvable", "un lien absent des mails n'est jamais ouvert");
console.log("✓ Un lien qui n'est pas dans les mails n'est jamais ouvert");

// rien ne part sans validation
const envoyes = [];
const gm = { envoyer: async (brut, fil) => { envoyes.push(brut); return { id: "s1" }; }, chercher: async () => ({ messages: [] }) };
const g = { owner: OWNER };
await G.envoyerValides(sb, cp, g, gm);
assert.equal(envoyes.length, 0, "pas validé : rien ne part");
Object.assign(lire("avecmail").dossierCompetences, { statut: "reponse_validee", valide: true, reponse: "Bonjour Madame MARTIN,\n\nC'est fait.\n\nMarie DUPONT", valideLe: "z" });
await G.envoyerValides(sb, cp, g, gm);
assert.equal(envoyes.length, 1, "validé : part une fois");
assert.match(envoyes[0], /To: julie\.martin@alten\.com/); assert.match(envoyes[0], /In-Reply-To: <m1@alten>/);
assert.equal(lire("avecmail").dossierCompetences.statut, "fait");
await G.envoyerValides(sb, cp, g, gm);
assert.equal(envoyes.length, 1, "jamais deux fois");
console.log("✓ La réponse part seulement après « Valider et envoyer », texte exact, une seule fois");
console.log("✓ Dossier de compétences : tous les essais sont passés");
