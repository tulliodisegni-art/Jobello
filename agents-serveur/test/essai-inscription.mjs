// 30/12/2026 (Tullio, MBDA) : le site crée le compte à partir du CV et de la lettre. L'agent joint les deux PDF et préremplit,
// n'appuie jamais sur le bouton qui crée le compte, rend la page à la personne, puis termine la candidature. Faux site local.
process.env.AGENTS_ESSAI_LOCAL = "1";
import http from "node:http";
import assert from "node:assert/strict";
import { ouvrirNavigateur } from "../src/navigateur.mjs";
import { envoyerCandidature, RAISON_INSCRIPTION, RAISON_COMPTE } from "../src/agent.mjs";

const recu = [];
const H = (h) => "<!doctype html><meta charset=utf-8>" + h;
const srv = http.createServer((q, r) => {
  if (q.method === "POST") { const b = []; q.on("data", (d) => b.push(d)); q.on("end", () => { recu.push([q.url, Buffer.concat(b).toString("latin1")]); r.end(H(q.url === "/compte" ? `<h1>Votre candidature</h1><form method=post action=/envoyer><button>Envoyer ma candidature</button></form>` : `<h1>Merci, votre candidature a bien été reçue.</h1>`)); }); return; }
  r.end(H(`<h1>Déjà inscrit ?</h1><label>Mot de passe <input type=password name=mdp></label><h2>Sinon, inscrivez-vous en téléchargeant votre CV</h2>
    <form method=post action=/compte enctype=multipart/form-data><label>Prénom <input name=prenom></label><label>CV <input type=file name=cv></label>
    <label>Lettre de motivation <input type=file name=lettre></label><button>Suivant</button></form>`));
}).listen(0);
const lien = `http://127.0.0.1:${srv.address().port}/`;
const pdf = (nom) => ({ nom, buffer: Buffer.from("%PDF-1.4\n% " + nom + "\n") }), fichiers = { cv: pdf("CV Marie.pdf"), lettre: pdf("Lettre Marie.pdf") };
const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, ...input } });
/** Un Claude trop pressé : il remplit le prénom, puis veut appuyer tout de suite ; il ne joint que ce qu'on lui rappelle. */
const claude = () => ({ beta: { messages: { create: async (req) => {
  const t = req.messages[0].content.at(-1).text, [avant, page] = t.split("Page actuelle"), els = page.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const e = (re) => els.find((x) => re.test(x.label || x.texte || ""))?.ref;
  const r = (...content) => ({ content, usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "tool_use" });
  if (/a bien été reçue/.test(page)) return r(tu("terminer", { resultat: "envoyee", action: "aucune", raison: "Confirmation affichée" }));
  if (e(/^Envoyer ma candidature/)) return r(tu("cliquer", { ref: e(/^Envoyer ma candidature/) }));
  if (/joins d'abord/.test(avant) && !/- joindre/.test(avant)) return r(tu("joindre", { ref: e(/^CV/), fichier: "cv" }), tu("joindre", { ref: e(/^Lettre/), fichier: "lettre" }));
  if (!/Marie/.test(avant)) return r(tu("remplir", { ref: e(/^Prénom/), texte: "Marie" }));
  return r(tu("cliquer", { ref: e(/^Suivant/) }));
} } } });
const lancer = async (main, plus = {}, faux = claude()) => { const nav = await ouvrirNavigateur(); try { return await envoyerCandidature({ consigne: "Prénom : Marie", lien, entreprise: "Acme", poste: "Ingénieur", fichiers, main, ...plus }, nav, async () => {}, faux); } finally { await nav.browser.close(); } };

{ // la personne appuie elle-même, avec les deux PDF déjà joints, puis l'agent envoie
  let mains = 0;
  const r = await lancer(async ({ action, raison, page }) => {
    mains++; assert.equal(action, "valider"); assert.equal(raison, RAISON_INSCRIPTION); assert.equal(recu.length, 0, "aucun compte créé par l'agent");
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("input[type=file]")].map((x) => x.files[0]?.name)), ["CV Marie.pdf", "Lettre Marie.pdf"]);
    assert.equal(await page.inputValue("[name=prenom]"), "Marie"); assert.equal(await page.inputValue("[name=mdp]"), "", "mot de passe jamais touché");
    await page.click("text=Suivant"); return { ok: true };
  });
  assert.equal(mains, 1); assert.equal(r.resultat, "envoyee", r.raison); assert.deepEqual(recu.map((x) => x[0]), ["/compte", "/envoyer"]);
  assert.match(recu[0][1], /CV Marie\.pdf[\s\S]*Lettre Marie\.pdf/);
  console.log("✓ 1. PDF joints, la personne crée le compte, l'agent termine");
}
{ // la personne n'est pas là (ou pas de « Prends la main ») : arrêt, rien n'est créé
  recu.length = 0;
  for (const main of [undefined, async () => ({ ok: false })]) { const r = await lancer(main); assert.deepEqual([r.resultat, r.action, r.raison, recu.length], ["bloquee", "inscription", RAISON_INSCRIPTION, 0]); }
  console.log("✓ 2. personne absente : arrêt, aucun compte créé");
}
{ // « j'ai déjà un compte » : jamais d'inscription, la personne se connecte, puis l'agent vérifie ses candidatures
  for (const dedans of [false, true]) {
    recu.length = 0; let actions = [], vus = "";
    const base = claude(), faux = { beta: { messages: { create: async (req) => {
      const t = JSON.stringify(req.messages[0].content); vus += t;
      const r = (x) => ({ content: [tu("terminer", x)], usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "tool_use" });
      if (/Mes candidatures : Ingénieur/.test(t)) return r({ resultat: "bloquee", action: "doublon", raison: "Déjà dans ses candidatures" });
      if (!/a pris la main/.test(t)) return r({ resultat: "bloquee", action: "inscription", raison: "Inscription" });
      return base.beta.messages.create(req);
    } } } };
    const r = await lancer(async ({ action, raison, page }) => {
      actions.push([action, raison]); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("input[type=file]")].map((x) => x.files.length)), [0, 0], "rien joint à l'inscription");
      await page.setContent(dedans ? "<h1>Mon espace</h1><p>Mes candidatures : Ingénieur, envoyée le 30/12</p>" : `<h1>Votre candidature</h1><form method=post action="${lien}envoyer"><button>Envoyer ma candidature</button></form>`);
      return { ok: true };
    }, { dejaCompte: true }, faux);
    assert.deepEqual(actions, [["connexion", RAISON_COMPTE]]); assert.match(vus, /DÉJÀ un compte/); assert.match(vus, /liste de ses candidatures/);
    assert.deepEqual([r.resultat, r.action], dedans ? ["bloquee", "doublon"] : ["envoyee", "aucune"], r.raison);
    assert.deepEqual(recu.map((x) => x[0]), dedans ? [] : ["/envoyer"], "aucun compte créé, aucun double envoi");
  }
  // un Claude qui appuie quand même sur « Suivant » : le code l'arrête à la connexion
  recu.length = 0; const r = await lancer(undefined, { dejaCompte: true }); assert.deepEqual([r.action, recu.length], ["connexion", 0]);
  console.log("✓ 3. déjà un compte : connexion, candidatures vérifiées, aucun double envoi");
}
srv.close();
