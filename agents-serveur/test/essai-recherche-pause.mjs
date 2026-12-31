// Vrai index.mjs, fausse base, faux Claude, faux site : « Mettre ma recherche en pause » pendant que l'agent travaille (31/12/2026, tour 6).
import assert from "node:assert/strict";
import { register } from "node:module";
import http from "node:http";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("./essai-jamais-deux-fois.mjs", import.meta.url), "utf8");
const O = "11111111-1111-1111-1111-111111111111";
eval(src.slice(src.indexOf("function base(docs)"), src.indexOf("const doc = (id")).replace("function base", "globalThis.mk = function"));
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s,c,n){ if(s==="@supabase/supabase-js") return {url:"data:text/javascript,export const createClient=()=>globalThis.__sb",shortCircuit:true}; return n(s,c); }`));
let posts = 0;
const site = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); if (q.method === "POST") posts++; r.end('<!doctype html><meta charset=utf-8><h1>Chef de projet</h1><p>Acme, Lyon, CDI.</p><form method=post action=/envoi><label>Nom <input name=nom></label><button>Envoyer ma candidature</button></form>'); });
await new Promise((ok) => site.listen(0, "127.0.0.1", ok));
const lien = "http://127.0.0.1:" + site.address().port + "/offre";
const B = mk([{ owner: O, path: "profil/main", col: "profil", data: { nom: "Marie", accordIA: { ok: true } } },
  { owner: O, path: "candidatures/c1", col: "candidatures", data: { statut: "a_envoyer", entreprise: "Acme", poste: "Chef de projet", lien, envoi: { statut: "valide", agent: "coachplus", consigne: "Marie", fichiers: [], parMain: true } } }]);
let pris = 0; const rpc0 = B.cp.rpc;
B.cp.rpc = async (n, a) => {
  if (n === "prendre") { const d = B.docs.find((x) => x.data.envoi?.statut === "valide"); if (!d) return { data: null }; Object.assign(d.data.envoi, { statut: "en_cours", debut: new Date().toISOString(), n: 1 }); pris++; return { data: { envoi_id: 1, owner: O, path: d.path, data: structuredClone(d.data) } }; }
  if (n === "cles_serveur") return { data: {} };
  return rpc0(n, a);
};
globalThis.__sb = { ...B.sb, schema: () => B.cp, auth: { ...B.sb.auth, admin: { getUserById: async () => ({ data: { user: { id: O, email: "marie@ex.fr" } } }) } }, storage: { from: () => ({ list: async () => ({ data: [] }), remove: async () => ({}), upload: async () => ({}) }) } };
const SCEN = "pause";
let appels = 0;
const claude = http.createServer((q, r) => { let c = ""; q.on("data", (d) => (c += d)); q.on("end", async () => {
  const req = JSON.parse(c), t = req.messages[0].content.at(-1).text; appels++;
  if (appels === 2) { // la personne agit pendant que l'agent travaille
    const p = B.docs[0].data;
    if (SCEN === "pause") p.recherche = { mode: "pause" };
  }
  await new Promise((ok) => setTimeout(ok, 3500));
  const E = t.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e?.ref);
  const champ = E.find((e) => e.tag === "input"), bouton = E.find((e) => e.tag === "button");
  const u = (name, input) => ({ type: "tool_use", id: "t" + appels + name, name, input: { journal: name, etape: 3, ...input } });
  const x = appels === 1 ? u("verifier_offre", { meme_offre: "oui", titre: "Chef de projet", lieu: "", contrat: "", experience_min: 0, ouverte: "oui", difference: "" }) : appels < 4 ? u("remplir", { ref: champ.ref, texte: "Marie" + appels }) : u("cliquer", { ref: bouton.ref });
  r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ id: "m", type: "message", role: "assistant", model: req.model, content: [x], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } }));
}); });
await new Promise((ok) => claude.listen(0, "127.0.0.1", ok));
Object.assign(process.env, { ANTHROPIC_BASE_URL: "http://127.0.0.1:" + claude.address().port, ANTHROPIC_API_KEY: "faux", SUPABASE_URL: "http://127.0.0.1:1", SUPABASE_SECRET_KEY: "faux", PORT: "18457", COACHPLUS_CLE: "k", AGENTS_ESSAI_LOCAL: "1" });
if (SCEN === "pause") B.docs[0].data.recherche = undefined;
await import("../src/index.mjs");
await new Promise((ok) => setTimeout(ok, 3000));
if (SCEN === "pause") setTimeout(() => (B.docs[0].data.recherche = { mode: "pause" }), 1000); // profil/main = docs[0] : « Mettre ma recherche en pause », candidatures gardées
for (let i = 0; i < 80 && !B.finis.length; i++) await new Promise((ok) => setTimeout(ok, 500));
const f = B.fiche("c1"), fin = B.finis[0];
assert.ok(fin, "l'agent n'a jamais rendu la fiche");
assert.equal(posts, 0, "rien n'est envoyé"); assert.equal(f.statut, "a_envoyer");
assert.deepEqual([f.envoi.statut, f.envoi.parArret, f.envoi.etat], ["pause", true, "pas_parti"], "la fiche ne reste pas « en cours »");
assert.match(JSON.stringify(fin), /ta recherche est en pause/); assert.doesNotMatch(JSON.stringify(fin.p_histo), /tu as annulé/);
console.log("Recherche mise en pause pendant le travail : la fiche passe en pause, rien ne part");
process.exit(0);
