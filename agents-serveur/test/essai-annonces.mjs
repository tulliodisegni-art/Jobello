// 30/12/2026 : l'extension lit d'avance, dans le Chrome de la personne, les annonces dont Jobolino n'a que le titre.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { aLire, lireAnnonces } from "../../extension-chrome/annonces.js";
import { jbAnnonce, jbLire, jbAgir, SANS_ROBOT } from "../../extension-chrome/page.js";
import { lirePage as lireServeur, agir as agirServeur } from "../src/navigateur.mjs";
import { lireOffrePour } from "../src/lire-offre.mjs";

const long = "Vous concevez des pièces mécaniques sous CATIA V5. ".repeat(12), U = "https://soc.wd3.myworkdayjobs.com/S/job/Paris/", J = Date.now();
const offres = [{ url: U + "1" }, { url: U + "2", description: "Extrait court" }, { url: U + "3", description: long }, { url: "https://fr.indeed.com/viewjob?jk=1" }, { url: "http://a.fr/x" }, { url: U + "4" }, { url: U + "5" }];
assert.deepEqual(aLire(offres, [], SANS_ROBOT).map((o) => o.url.slice(-1)), ["1", "2", "4", "5"], "ni déjà lue, ni site interdit, ni http");
assert.deepEqual(aLire(offres, [{ url: U + "1", description: long }, { url: U + "2", le: new Date(J - 3600e3).toISOString() }, { url: U + "4", le: new Date(J - 25 * 3600e3).toISOString() }], SANS_ROBOT, J).map((o) => o.url.slice(-1)), ["4", "5"], "échec : réessayé le lendemain");

// un tour : 2 annonces au plus, rangées à part, les offres disparues oubliées
const base = { "alertes/jour": { offres }, "alertes/textes": { liste: [{ url: "https://vieille.fr/1", description: long }] } }; let ecrit = 0;
const rest = async (chemin, o) => { if (!o) return Object.entries(base).map(([path, data]) => ({ path, data })); const c = JSON.parse(o.body); assert.deepEqual([c.owner, c.path, c.col], ["moi", "alertes/textes", "alertes"]); base[c.path] = c.data; ecrit++; };
const lirePage = async (u) => { if (u.endsWith("2")) throw new Error("onglet fermé"); return { description: long, ville: "Paris" }; };
assert.equal(await lireAnnonces({ rest, moi: "moi", lirePage, interdit: SANS_ROBOT }), 2);
assert.deepEqual(base["alertes/textes"].liste.map((t) => [t.url.slice(-1), !!t.description]), [["1", true], ["2", false]]);
await lireAnnonces({ rest, moi: "moi", lirePage, interdit: SANS_ROBOT });
assert.equal(await lireAnnonces({ rest, moi: "moi", lirePage, interdit: SANS_ROBOT }), 0); assert.equal(ecrit, 2, "plus rien à lire : rien d'écrit");
assert.equal(base["alertes/jour"].offres, offres, "la liste des offres n'est pas touchée");

// une offre gardée (swipe) qui attend son annonce passe devant, même sortie de la liste du jour, et est réessayée après 30 minutes
{
  const b = { "alertes/jour": { offres }, "alertes/textes": { liste: [{ url: U + "g1", le: new Date(J - 40 * 60e3).toISOString() }, { url: U + "g2", le: new Date(J - 10 * 60e3).toISOString() }] },
    "demandes/gardees": { liste: [{ url: U + "g1", le: new Date(J).toISOString(), offre: { titre: "A" } }, { url: U + "g2", le: new Date(J).toISOString() }, { url: U + "g3", le: new Date(J).toISOString(), abandon: "arret" }, { url: U + "g4", le: new Date(J).toISOString(), cand: "c1" }] } }, lues = [];
  const r2 = async (c, o) => { if (!o) return Object.entries(b).map(([path, data]) => ({ path, data })); const x = JSON.parse(o.body); b[x.path] = x.data; };
  await lireAnnonces({ rest: r2, moi: "moi", lirePage: async (u) => { lues.push(u.slice(U.length)); return { description: long }; }, interdit: SANS_ROBOT });
  assert.deepEqual(lues, ["g1", "1"]); assert.ok(b["alertes/textes"].liste.find((x) => x.url === U + "g1").description);
}

// le serveur prend ce texte au lieu d'ouvrir la page ; une offre hors de la liste reste refusée
const sb = { from: () => { let p; const q = { select: () => q, eq: (k, v) => { if (k === "path") p = v; return q; }, maybeSingle: async () => ({ data: base[p] ? { data: base[p] } : null }) }; return q; } };
const non = async () => { throw new Error("site qui refuse"); };
assert.match((await lireOffrePour(sb, "a", U + "1", { lire: non })).description, /CATIA V5/);
assert.equal((await lireOffrePour(sb, "a", U + "2", { lire: non })).raison, "illisible");
assert.equal((await lireOffrePour(sb, "a", "https://ailleurs.fr/1", { lire: non })).raison, "inconnue");
base["demandes/gardees"] = { liste: [{ url: "https://gardee.fr/1", offre: { titre: "A" } }, { url: "https://gardee.fr/2", abandon: "arret" }] };
assert.equal((await lireOffrePour(sb, "a", "https://gardee.fr/1", { lire: non })).raison, "illisible", "gardée : lue même hors de la liste du jour");
assert.equal((await lireOffrePour(sb, "a", "https://gardee.fr/2", { lire: non })).raison, "inconnue");

// dans une vraie page
const nav = await chromium.launch(), page = await nav.newPage(), voir = async (h) => { await page.setContent(h); return page.evaluate(jbAnnonce); };
let r = await voir(`<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", description: "&lt;p&gt;" + long + "&lt;/p&gt;&lt;p&gt;Fin.&lt;/p&gt;", jobLocation: { address: { addressLocality: "Nanterre" } } })}</script><body>x</body>`);
assert.match(r.description, /^Vous concevez/); assert.doesNotMatch(r.description, /<|&lt;/); assert.equal(r.ville, "Nanterre");
r = await voir(`<nav>Menu</nav><main><h1>Ingénieur</h1><p>Missions : ${long}</p></main>`); assert.match(r.description, /^Ingénieur Missions/); assert.doesNotMatch(r.description, /Menu/);
assert.equal(await voir("<div id=root></div>"), null, "page blanche"); assert.equal(await voir(`<div>${long} missions</div>`), null, "jamais tout le body");

// formulaire Workday : case transparente sous un dessin, liste déroulante faite d'un bouton (vus chez Arabelle Solutions)
{
  const p = await nav.newPage(); await p.route("https://form.test/", (r) => r.fulfill({ contentType: "text/html", body: "<body></body>" })); await p.goto("https://form.test/"); await p.setContent(`<label for="t">J'accepte les conditions</label><input id="t" type="checkbox" required style="opacity:0;width:24px;height:24px"><input name="piege" style="opacity:0">
    <button id="b" aria-haspopup="listbox" aria-required="true" aria-label="Êtes-vous lié par une clause de non-concurrence ? Sélectionnez-en une" onclick="this.nextElementSibling.hidden=false">Sélectionnez-en une</button><ul hidden><li role="option" onclick="b.textContent='Non'">Non</li></ul>`);
  for (const [lire, agir] of [[() => p.evaluate(jbLire, "e"), (n, e) => p.evaluate(([src, n, e, r]) => (0, eval)("(" + src + ")")(n, e, null, r), [String(jbAgir), n, e, SANS_ROBOT.source])], [async () => (await lireServeur(p)).cadres[0], (n, e) => agirServeur(p, { nom: n, entree: e }, {})]]) {
    await p.evaluate(() => { t.checked = false; b.textContent = "Sélectionnez-en une"; b.nextElementSibling.hidden = true; });
    const E = (await lire()).elements, c = E.find((x) => x.type === "checkbox"), l = E.find((x) => x.liste);
    assert.match(c.label, /conditions/); assert.equal(c.obligatoire, true); assert.match(l.label, /non-concurrence/); assert.ok(!E.some((x) => x.label === "piege"), "champ piège toujours ignoré");
    await agir("cocher", { ref: c.ref, coche: true }); await agir("choisir", { ref: l.ref, valeur: "Non" });
    assert.deepEqual(await p.evaluate(() => [t.checked, b.textContent]), [true, "Non"]);
  }
}

// le téléphone (telephone.js) : la page s'ouvre dans son navigateur, le texte est lu, la page se referme ; fermée par la personne : pas rouverte
const racine = new URL("../../", import.meta.url), tel = await nav.newPage();
await tel.route("https://appli.test/**", async (r) => { const p = new URL(r.request().url()).pathname; return p === "/" ? r.fulfill({ contentType: "text/html", body: "<body></body>" }) : r.fulfill({ contentType: "text/javascript", body: await readFile(new URL("." + p, racine), "utf8") }); });
await tel.goto("https://appli.test/");
await tel.evaluate((html) => {
  window.__ = { ouvertes: 0, fermees: 0, ecoute: {}, html };
  let f; window.JB_AGENT_PAGE = { addListener: (n, g) => (window.__.ecoute[n] = g), possible: async () => ({ ok: true }),
    open: async ({ url, script }) => { window.__.ouvertes++; f = document.createElement("iframe"); f.srcdoc = window.__.html; document.body.append(f); await new Promise((ok) => (f.onload = ok)); f.contentWindow.webkit = { messageHandlers: { jbAgent: { postMessage() {} } } }; f.contentWindow.eval(script); window.__.url = url; },
    etat: async () => ({ url: window.__.url, charge: true, cadres: [{ id: 1, principal: true }] }), appel: async ({ fonction, args }) => ({ valeur: await f.contentWindow.jbAppel(fonction, args) }), close: async () => { window.__.fermees++; f.remove(); } };
}, `<main>Missions : ${long}</main>`);
await tel.addScriptTag({ url: "https://appli.test/telephone.js" });
const t1 = await tel.evaluate(async () => { const r = await jobelloTelephone.lireAnnonce("https://soc.wd3.myworkdayjobs.com/1"); return { r, ...window.__ }; });
assert.match(t1.r.description, /CATIA V5/); assert.deepEqual([t1.ouvertes, t1.fermees], [1, 1]);
const t2 = await tel.evaluate(async () => { window.__.html = "<main></main>"; const u = "https://soc.wd3.myworkdayjobs.com/2"; setTimeout(() => window.__.ecoute.fermee(), 1500); const r = await jobelloTelephone.lireAnnonce(u), encore = await jobelloTelephone.lireAnnonce(u); return { r, encore, interdit: await jobelloTelephone.lireAnnonce("https://fr.indeed.com/x"), ouvertes: window.__.ouvertes }; });
assert.deepEqual(t2, { r: null, encore: null, interdit: null, ouvertes: 2 });

// coachplus.js en vrai : le site demande à sa fonction « lire-offre », l'appli au serveur des agents, avec le jeton de la personne
for (const appli of [false, true]) {
  const p = await nav.newPage(), erreurs = []; p.on("pageerror", (e) => erreurs.push(String(e)));
  await p.route("https://appli.test/**", async (r) => { const c = new URL(r.request().url()).pathname; return c === "/" ? r.fulfill({ contentType: "text/html", body: "<body></body>" }) : r.fulfill({ contentType: "text/javascript", body: await readFile(new URL("." + c, racine), "utf8") }); });
  await p.goto("https://appli.test/");
  await p.evaluate((appli) => {
    window.JOBELLO_CONFIG = { url: "https://base.test" }; if (appli) window.JOBELLO_STORE_CONFIG = window.JOBELLO_CONFIG; window.appels = []; for (const n of ["saveCand", "openCand", "render", "drawDeck", "toast", "closeSheet", "esc", "renderPicks", "renderAlerts", "prepDossier", "drawCandSum", "liveStart", "openDoc", "renderPrep"]) window[n] = () => {};
    window.state = { cands: [], docs: [], profil: {}, db: { doc: () => ({ get: async () => ({ exists: false }), onSnapshot: () => () => {} }), collection: () => ({ onSnapshot: () => () => {}, get: async () => ({ docs: [] }) }) } };
    window.jobelloSupa = () => ({ user: { id: "moi" }, sb: { auth: { getSession: async () => ({ data: { session: { access_token: "jeton" } } }) } } });
    window.fetch = async (u, o = {}) => { if (/lire-offre/.test(u)) window.appels.push([u, o.headers.authorization, o.body]); return new Response(JSON.stringify({ ok: true, description: "Missions" })); };
  }, appli);
  await p.addScriptTag({ url: "https://appli.test/coachplus.js" });
  assert.deepEqual(erreurs, []);
  const r = await p.evaluate(async () => [await jobelloLireOffre("https://a.fr/1"), window.appels]);
  assert.equal(r[0]?.description, "Missions", erreurs.join(" ; "));
  assert.deepEqual(r[1], [appli ? ["https://jobolino-agents.fly.dev/lire-offre", "Bearer jeton", '{"url":"https://a.fr/1"}'] : ["https://base.test/functions/v1/lire-offre", "Bearer jeton", '{"lire":"https://a.fr/1"}']]);
  await p.close();
}
await nav.close();
console.log("Annonces lues par Chrome : choix, rangement, reprise par le serveur, page réelle, offre gardée d'abord, téléphone");
