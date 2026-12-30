// 30/12/2026 : l'extension lit d'avance, dans le Chrome de la personne, les annonces dont Jobolino n'a que le titre.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { aLire, lireAnnonces } from "../../extension-chrome/annonces.js";
import { jbAnnonce, SANS_ROBOT } from "../../extension-chrome/page.js";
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

// le serveur prend ce texte au lieu d'ouvrir la page ; une offre hors de la liste reste refusée
const sb = { from: () => { let p; const q = { select: () => q, eq: (k, v) => { if (k === "path") p = v; return q; }, maybeSingle: async () => ({ data: base[p] ? { data: base[p] } : null }) }; return q; } };
const non = async () => { throw new Error("site qui refuse"); };
assert.match((await lireOffrePour(sb, "a", U + "1", { lire: non })).description, /CATIA V5/);
assert.equal((await lireOffrePour(sb, "a", U + "2", { lire: non })).raison, "illisible");
assert.equal((await lireOffrePour(sb, "a", "https://ailleurs.fr/1", { lire: non })).raison, "inconnue");

// dans une vraie page
const nav = await chromium.launch(), page = await nav.newPage(), voir = async (h) => { await page.setContent(h); return page.evaluate(jbAnnonce); };
let r = await voir(`<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", description: "&lt;p&gt;" + long + "&lt;/p&gt;&lt;p&gt;Fin.&lt;/p&gt;", jobLocation: { address: { addressLocality: "Nanterre" } } })}</script><body>x</body>`);
assert.match(r.description, /^Vous concevez/); assert.doesNotMatch(r.description, /<|&lt;/); assert.equal(r.ville, "Nanterre");
r = await voir(`<nav>Menu</nav><main><h1>Ingénieur</h1><p>Missions : ${long}</p></main>`); assert.match(r.description, /^Ingénieur Missions/); assert.doesNotMatch(r.description, /Menu/);
assert.equal(await voir("<div id=root></div>"), null, "page blanche"); assert.equal(await voir(`<div>${long} missions</div>`), null, "jamais tout le body");
await nav.close();
console.log("Annonces lues par Chrome : choix, rangement, reprise par le serveur, page réelle");
