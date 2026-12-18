// Essai sans réseau ni clé Claude : un faux site d'emploi (annonce + formulaire dans un cadre, comme Greenhouse)
// et un « faux Claude » qui choisit les actions d'après la page décrite. Vérifie la lecture de page,
// le remplissage, le PDF joint, l'envoi, et les garde-fous (mot de passe, captcha, newsletter).
import http from "node:http";
import assert from "node:assert/strict";
import { ouvrirNavigateur } from "../src/navigateur.mjs";
import { envoyerCandidature } from "../src/agent.mjs";

const recu = [];
const FORM = `<!doctype html><meta charset=utf-8><form id=f method=post action="/envoyer">
<label for=p>Prénom *</label><input id=p name=first required>
<label for=n>Nom *</label><input id=n name=last required>
<label>E-mail * <input type=email name=email required></label>
<div>Téléphone</div><input name=phone>
<label for=cv>CV *</label><input type=file id=cv name=cv accept=".pdf" required>
<label for=pays>Pays</label><select id=pays name=pays><option>Choisir</option><option>France</option><option>Belgique</option></select>
<label><input type=checkbox name=rgpd required> J'accepte la politique de confidentialité</label>
<label><input type=checkbox name=news> Recevoir notre newsletter</label>
<button>Envoyer ma candidature</button></form>`;
const srv = http.createServer((req, res) => {
  if (req.url === "/offre") return res.end(`<!doctype html><meta charset=utf-8><h1>Chef de projet</h1><p>Super poste.</p><a href="/postuler">Postuler</a>`);
  if (req.url === "/postuler") return res.end(`<!doctype html><meta charset=utf-8><h1>Candidature</h1><iframe src="/form" width=800 height=700></iframe>`);
  if (req.url === "/form") return res.end(FORM);
  if (req.url === "/login") return res.end(`<!doctype html><meta charset=utf-8><h1>Connexion</h1><input type=email><input type=password><button>Se connecter</button>`);
  if (req.url === "/envoyer") { let b = []; req.on("data", (d) => b.push(d)); req.on("end", () => { recu.push(Buffer.concat(b).toString("latin1")); res.end(`<!doctype html><meta charset=utf-8><h1>Merci, votre candidature a bien été reçue</h1>`); }); return; }
  res.writeHead(404).end();
}).listen(0);
const base = `http://127.0.0.1:${srv.address().port}`;

// Faux Claude : lit la description de page et répond par des actions, comme le ferait le vrai.
const ligne = (txt, re) => txt.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).find((e) => re.test(e.label || e.texte || ""));
const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, ...input } });
const fauxClaude = (essayerMotDePasse = false) => ({ beta: { messages: { create: async (req) => {
  const t = req.messages[0].content.at(-1).text; if (process.env.DBG) console.log(t.slice(0, 3000));
  const u = { input_tokens: 4000, output_tokens: 300, cache_read_input_tokens: 2500, cache_creation_input_tokens: 0 };
  const r = (...c) => ({ content: c, usage: u, stop_reason: "tool_use" });
  assert.ok(req.tools.every((o) => o.strict), "outils stricts");
  if (/Merci, votre candidature a bien été reçue/.test(t)) return r(tu("terminer", { resultat: "envoyee", action: "aucune", raison: "Confirmation affichée" }));
  if (/type":"password/.test(t)) {
    if (essayerMotDePasse && !/mot de passe → REFUS/.test(t) && !/REFUSÉ/.test(t)) return r(tu("remplir", { ref: ligne(t, /^$/)?.ref || "e2", texte: "secret" }));
    return r(tu("terminer", { resultat: "bloquee", action: "connexion", raison: "Le site demande de se connecter." }));
  }
  const p = ligne(t, /^Prénom/);
  if (p && !/Prénom \*.*Marie|= « Marie »/.test(t.split("Page actuelle")[0])) {
    return r(
      tu("remplir", { ref: p.ref, texte: "Marie" }), tu("remplir", { ref: ligne(t, /^Nom/).ref, texte: "Durand" }),
      tu("remplir", { ref: ligne(t, /^E-mail/).ref, texte: "marie@example.com" }), tu("remplir", { ref: ligne(t, /^Téléphone/).ref, texte: "0600000000" }),
      tu("joindre", { ref: ligne(t, /^CV/).ref, fichier: "cv" }), tu("choisir", { ref: ligne(t, /^Pays/).ref, valeur: "France" }),
      tu("cocher", { ref: ligne(t, /politique/).ref, coche: true }), tu("cocher", { ref: ligne(t, /newsletter/).ref, coche: true }),
      tu("cliquer", { ref: ligne(t, /Envoyer ma candidature/).ref }));
  }
  const post = ligne(t, /^Postuler$/);
  if (post) return r(tu("cliquer", { ref: post.ref }));
  return r(tu("attendre", { secondes: 1 }));
} } } });

const pdf = Buffer.from("%PDF-1.4\n% faux CV\n");
const journal = [];
const direct = async (l) => { journal.push(l); };

// 1. Parcours complet
let nav = await ouvrirNavigateur();
let r = await envoyerCandidature({ consigne: "Prénom : Marie", lien: base + "/offre", entreprise: "Acme", poste: "Chef de projet", fichiers: { cv: { nom: "CV Marie.pdf", buffer: pdf } } }, nav, direct, fauxClaude());
await nav.browser.close();
console.log("Parcours :", r.raison, r.resultat, r.etapes, "étapes", r.coutUsd, "$", journal.join(" | "));
assert.equal(r.resultat, "envoyee");
assert.equal(recu.length, 1);
assert.match(recu[0], /Marie/); assert.match(recu[0], /rgpd/); assert.doesNotMatch(recu[0], /news=/, "newsletter refusée par le code");
assert.match(recu[0], /cv=CV\+Marie\.pdf/, "PDF joint");

// 2. Page de connexion : le code refuse le mot de passe, l'agent s'arrête
nav = await ouvrirNavigateur();
r = await envoyerCandidature({ consigne: "x", lien: base + "/login", fichiers: {} }, nav, direct, fauxClaude(true));
await nav.browser.close();
console.log("Connexion :", r.resultat, r.action);
assert.equal(r.resultat, "bloquee"); assert.equal(r.action, "connexion");

// 3. LinkedIn / Indeed : arrêt immédiat, sans ouvrir le site ni appeler Claude
nav = await ouvrirNavigateur();
r = await envoyerCandidature({ consigne: "x", lien: "https://www.linkedin.com/jobs/view/1", fichiers: {} }, nav, direct, { beta: { messages: { create: () => { throw new Error("ne doit pas appeler Claude"); } } } });
await nav.browser.close();
assert.equal(r.action, "connexion");
console.log("Tous les essais sont passés ✓");
srv.close();
