// Tour 2 du 30/12/2026 : « Postuler » qui envoie en un clic (profil déjà rempli sur le site), hors réseau, vrai Chromium, faux Claude.
process.env.AGENTS_ESSAI_LOCAL = "1";
import assert from "node:assert/strict";
import http from "node:http";
const { envoyerCandidature, jugerPostuler, boutonPostuler } = await import("../src/agent.mjs");
const { ouvrirNavigateur } = await import("../src/navigateur.mjs");
const recu = {};
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, "http://x"), c = u.searchParams.get("c"), b = u.searchParams.get("b"), fin = u.searchParams.get("fin");
  const html = (h) => { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end("<!doctype html><meta charset=utf-8>" + h); };
  if (u.pathname === "/envoi") { recu[c] = (recu[c] || 0) + 1; return html("<h1>Chef de projet</h1><p>" + (fin === "clair" ? "Votre candidature a bien été envoyée. Merci pour votre candidature." : "C'est fait ! Le recruteur revient vers vous bientôt.") + "</p>"); }
  if (u.pathname === "/formulaire") return html("<h1>Vos informations</h1><form><label>Nom <input name=nom></label><label>CV <input type=file></label><button>Envoyer</button></form>");
  if (u.pathname === "/choix") return html("<h1>Comment postuler ?</h1><button>Postuler avec mon CV</button>");
  const vers = fin === "formulaire" ? `method=get action="/formulaire"` : fin === "choix" ? `method=post action="/choix?c=${c}"` : `method=post action="/envoi?c=${c}&fin=${fin}"`;
  html(`<h1>Chef de projet</h1><p>Acme, Lyon, CDI. Bonjour Marie, votre profil est prêt.</p><form ${vers}><button>${b}</button></form>`);
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const SITE = "http://127.0.0.1:" + srv.address().port;
const elements = (t) => t.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e?.ref);
const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, etape: 2, ...input } });
let n = 0;
const nav = await ouvrirNavigateur(null);
async function un(b, fin, annuler) {
  const c = "c" + ++n; let notes = 0, clics = 0; const page = await nav.context.newPage();
  const client = { beta: { messages: { create: async (req) => {
    const bouton = elements(req.messages[0].content.at(-1).text).find((e) => e.tag === "button");
    return { content: [bouton && !clics++ ? tu("cliquer", { ref: bouton.ref }) : tu("terminer", { resultat: "bloquee", action: "site", raison: "Je ne sais pas." })], usage: {}, stop_reason: "tool_use" };
  } } } };
  const res = await envoyerCandidature({ consigne: "Marie", lien: `${SITE}/offre?c=${c}&fin=${fin}&b=${encodeURIComponent(b)}`, entreprise: "Acme", poste: "Chef de projet", fichiers: {}, noterClic: async () => (notes++, true), ...(annuler ? { annule: async () => !!recu[c] } : {}) }, { ...nav, page }, async () => {}, client);
  await page.close();
  return [recu[c] || 0, notes, res.resultat, res.etat];
}
try {
  for (const b of ["Postuler", "Je postule", "Candidater"]) assert.deepEqual(await un(b, "flou"), [1, 1, "bloquee", "pas_sur"], b);
  console.log("✓ 1. envoi en un clic sans confirmation : jamais « pas partie », clic noté en base");
  assert.deepEqual(await un("Je postule", "clair", true), [1, 1, "envoyee", "parti"]);
  assert.deepEqual(await un("Postuler", "flou", true), [1, 1, "annulee", "pas_sur"]);
  console.log("✓ 2. annulée juste après le clic : la page dit si c'est parti");
  assert.deepEqual(await un("Postuler", "formulaire"), [0, 1, "bloquee", "pas_parti"]);
  assert.deepEqual(await un("Postuler", "choix"), [0, 1, "bloquee", "pas_parti"]);
  console.log("✓ 3. « Postuler » qui ouvre un formulaire ou un choix : rien n'est parti");
  // Chrome de la personne : pas de trace réseau, seule la page compte ; un formulaire arrivé plus tard lève le doute
  const L = (...elements) => ({ cadres: [{ titres: [], texte: "", elements }] }), s = { postule: { avant: "" } };
  jugerPostuler(s, "https://x.fr", "Chargement", L()); assert.equal(s.clicEnvoi, true);
  jugerPostuler(s, "https://x.fr", "Vos informations", L({ ref: "a", tag: "input", type: "file" })); assert.deepEqual([s.clicEnvoi, s.postule], [false, null]);
  assert.ok(!boutonPostuler(L({ ref: "a", tag: "a", lien: "x", texte: "Politique de confidentialité des candidats" }), "a"));
  console.log("✓ 4. Chrome : même règle, sans le réseau");
} finally { await nav.browser.close(); srv.close(); }
