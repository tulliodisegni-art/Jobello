// « Prendre la main » (30/12/2026) : la page nette avec ses champs, ce qu'on tape arrive dans le site, le mot de passe ne revient
// jamais, le CV et la lettre se joignent, l'agent donne sa page quand on la demande, et reprend ou s'arrête. Faux site local.
process.env.AGENTS_ESSAI_LOCAL = "1";
import http from "node:http";
import assert from "node:assert/strict";
import { ouvrirNavigateur } from "../src/navigateur.mjs";
import { envoyerCandidature } from "../src/agent.mjs";
import { ouvrirMain, routeMain, suivreTravail, demandeMain, mainsOuvertes } from "../src/main.mjs";

const recu = [];
const H = (h) => `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><style>body{font:16px system-ui;margin:16px}input,select,textarea{display:block;margin:6px 0 14px;padding:8px;width:90%}</style>` + h;
const PAGES = {
  "/connexion": `<h1>Connexion</h1><form method=post action=/connexion><label>E-mail <input type=email name=mail></label><label>Mot de passe <input type=password name=mdp></label><button>Se connecter</button></form>`,
  "/form": `<h1>Votre candidature</h1><form method=post action=/envoyer enctype=multipart/form-data><label>Prénom <input name=prenom value="Ma"></label><label>Contrat <select name=contrat><option>Choisir<option>CDI<option>CDD</select></label>
    <label>CV <input type=file name=cv></label><button type=button id=dep onclick="const i=document.createElement('input');i.type='file';i.onchange=()=>this.textContent=i.files[0].name;i.click()">Parcourir</button><label>Message <textarea name=msg></textarea></label><button>Envoyer ma candidature</button></form><div style="height:1500px"></div><p>Bas</p>`,
};
const site = http.createServer((q, r) => {
  if (q.method === "POST") { const b = []; q.on("data", (d) => b.push(d)); q.on("end", () => { recu.push([q.url, Buffer.concat(b).toString("latin1")]); q.url === "/connexion" ? r.writeHead(303, { location: "/form" }).end() : r.end(H("<h1>Merci, votre candidature a bien été reçue.</h1>")); }); return; }
  r.end(H(PAGES[q.url] || "<h1>Offre</h1>"));
}).listen(0);
const base = `http://127.0.0.1:${site.address().port}`;
const sb = { auth: { getUser: async (j) => ({ data: { user: j === "jeton-marie" ? { id: "marie" } : j === "jeton-paul" ? { id: "paul" } : null }, error: null }) } };
const srv = http.createServer(async (q, r) => { if (!(await routeMain(sb, q, r))) r.writeHead(404).end(); }).listen(0);
const S = `http://127.0.0.1:${srv.address().port}/main`;
const appel = async (chemin, corps, jeton = "jeton-marie") => { const r = await fetch(S + chemin, { method: corps ? "POST" : "GET", body: corps && JSON.stringify(corps), headers: { authorization: "Bearer " + jeton } }); return { code: r.status, ...(await r.json()) }; };
const pdf = (nom) => ({ nom, buffer: Buffer.from("%PDF-1.4\n% " + nom + "\n") }), fichiers = { cv: pdf("CV Marie.pdf"), lettre: pdf("Lettre Marie.pdf") };
const de = (v, re) => v.champs.find((c) => re.test(c.nom));

const nav = await ouvrirNavigateur(), page = nav.page;
{ // 1. connexion : la page à la taille de l'écran, on écrit dedans, le mot de passe ne revient pas, l'étape passée est reconnue
  await page.goto(base + "/connexion");
  let id; const fin = ouvrirMain({ owner: "marie", action: "connexion", raison: "Connecte-toi.", candId: "c1", page, fichiers, prevenir: async (m) => { id = m.id; } });
  while (!id) await new Promise((ok) => setTimeout(ok, 20));
  assert.equal((await appel(`/${id}/vue`, null, "jeton-paul")).code, 403, "un autre compte ne voit rien");
  assert.equal((await appel(`/${id}/geste`, { type: "fini" }, "jeton-paul")).code, 403);
  let v = await appel(`/${id}/geste`, { type: "taille", largeur: 390, hauteur: 600, dpr: 3 });
  assert.deepEqual([v.largeur, v.hauteur], [390, 600]); assert.match(v.image, /^data:image\/jpeg/);
  const mail = de(v, /E-mail/), mdp = de(v, /Mot de passe/); assert.ok(mail && mdp); assert.equal(mdp.t, "password");
  v = await appel(`/${id}/geste`, { type: "ecrire", r: mail.r, texte: "marie@exemple.fr" }); assert.equal(de(v, /E-mail/).v, "marie@exemple.fr");
  v = await appel(`/${id}/geste`, { type: "ecrire", r: mdp.r, texte: "Secret!42" });
  assert.equal(de(v, /Mot de passe/).plein, true); assert.ok(!JSON.stringify({ ...v, image: "" }).includes("Secret"), "le mot de passe ne revient jamais"); assert.equal(v.passe, false);
  assert.equal(await page.inputValue("[name=mdp]"), "Secret!42");
  const attend = appel(`/${id}/vue?depuis=${v.version}`);
  v = await appel(`/${id}/geste`, { type: "touche", touche: "Enter" });
  const w = await attend; assert.ok(w.pareil || w.version > 0);
  for (let i = 0; i < 20 && !v.passe; i++) { const n = await appel(`/${id}/vue?depuis=${v.version}`); if (n.image) v = n; }
  assert.equal(v.passe, true, "connectée : étape passée"); assert.match(recu[0][1], /mdp=Secret/);
  // 2. le formulaire : suite d'un mot, liste, fichiers (champ et bouton « Parcourir »), défilement
  v = await appel(`/${id}/geste`, { type: "ecrire", r: de(v, /Prénom/).r, texte: "Marie" }); assert.equal(await page.inputValue("[name=prenom]"), "Marie");
  v = await appel(`/${id}/geste`, { type: "ecrire", r: de(v, /Prénom/).r, texte: "Zoé" }); assert.equal(await page.inputValue("[name=prenom]"), "Zoé", "corrigé en entier");
  v = await appel(`/${id}/geste`, { type: "choisir", r: de(v, /Contrat/).r, index: 1 }); assert.equal(de(v, /Contrat/).v, 1);
  assert.deepEqual(v.prets, ["cv", "lettre"]); assert.deepEqual(v.joints, []);
  v = await appel(`/${id}/geste`, { type: "joindre", r: de(v, /^CV/).r, fichier: "cv" }); assert.deepEqual(v.joints, ["cv"]); assert.deepEqual(de(v, /^CV/).fichiers, ["CV Marie.pdf"]);
  assert.equal((await appel(`/${id}/geste`, { type: "joindre", fichier: "lettre" })).ok, false, "aucun choix de fichier ouvert");
  const b = await page.locator("#dep").boundingBox();
  v = await appel(`/${id}/geste`, { type: "toucher", x: (b.x + b.width / 2) / 390, y: (b.y + b.height / 2) / 600 }); assert.equal(v.choix, true, "le site demande un fichier");
  v = await appel(`/${id}/geste`, { type: "joindre", fichier: "lettre" }); assert.equal(v.ok, true); assert.equal(v.choix, false); assert.equal(await page.textContent("#dep"), "Lettre Marie.pdf");
  await appel(`/${id}/geste`, { type: "defiler", x: 0.5, y: 0.5, dy: 400, rapide: true }); assert.ok(await page.evaluate(() => scrollY) > 300);
  assert.equal((await appel(`/${id}/geste`, { type: "eval", texte: "1" })).code, 400);
  assert.equal((await appel("/demander", { cand: "c1" })).main.id, id, "déjà ouverte : la même page"); assert.equal((await appel("/demander", { cand: "c1" }, "jeton-paul")).main, null);
  await appel(`/${id}/geste`, { type: "fini" }); const r = await fin; assert.deepEqual([r.ok, r.envoyee], [true, false]);
  assert.equal((await appel(`/${id}/vue`)).code, 410); assert.equal(mainsOuvertes(), 0); assert.equal(page.viewportSize().width, 1280, "la fenêtre de l'agent revient");
  console.log("✓ 1. page nette, champs, mot de passe jamais renvoyé, étape passée, CV et lettre joints");
}
{ // 2. demander la page : une fois, périmée si on referme, gardée sur la fiche si l'agent redémarre
  assert.equal(demandeMain("marie", "c2"), false);
  assert.equal((await appel("/demander", { cand: "c2", voir: true })).enCours, false); assert.equal(demandeMain("marie", "c2"), false, "« voir » ne demande rien");
  await appel("/demander", { cand: "c2" }); assert.equal(demandeMain("paul", "c2"), false); assert.equal(demandeMain("marie", "c2"), true); assert.equal(demandeMain("marie", "c2"), false);
  assert.equal(demandeMain("marie", "c2", new Date().toISOString()), true); assert.equal(demandeMain("marie", "c2", "2026-01-01"), false);
  await appel("/demander", { cand: "c2", annuler: true }); assert.equal(demandeMain("marie", "c2", new Date().toISOString()), false, "refermée avant la fin");
  const f = suivreTravail("marie", "c2"); assert.equal((await appel("/demander", { cand: "c2" })).enCours, true); f(); assert.equal(demandeMain("marie", "c2"), false);
  assert.equal((await fetch(S + "/demander", { method: "POST", body: "{}" })).status, 403);
  console.log("✓ 2. demande de la page");
}
{ // 3. l'agent travaille : la personne prend la main, envoie elle-même : l'agent n'y touche plus
  for (const [fin, attendu, appels] of [[{ ok: true, envoyee: true }, "envoyee", 0], [{ ok: false }, "bloquee", 0]]) {
    let n = 0, demande = true;
    const claude = { beta: { messages: { create: async () => { n++; throw new Error("l'agent ne doit plus rien faire"); } } } };
    const r = await envoyerCandidature({ consigne: "Prénom : Marie", lien: base + "/form", entreprise: "Acme", poste: "Ingénieur", fichiers, demandeMain: () => demande && !(demande = false), main: async ({ action, page: p }) => { assert.equal(action, "demande"); return { ...fin, page: p }; } }, nav, async () => {}, claude);
    assert.equal(r.resultat, attendu, r.raison); assert.equal(!!r.parPersonne, attendu === "envoyee"); assert.equal(n, appels);
  }
  console.log("✓ 3. envoyée par la personne : l'agent s'arrête là");
}
await nav.browser.close(); srv.closeAllConnections(); srv.close(); site.closeAllConnections(); site.close();
