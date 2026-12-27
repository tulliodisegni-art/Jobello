// 26/12/2026 (offre Sodern vide) : une offre de page carrière n'a que son titre ; on lit sa page.
import assert from "node:assert/strict";
import { texteDePage, completer } from "../src/veille-sources.mjs";

const long = "Vous concevez des systèmes optiques pour le spatial. ".repeat(12);
const ld = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization"},{"@type":"JobPosting","title":"Ingénieur","description":"&lt;p&gt;${long}&lt;/p&gt;","datePosted":"2026-12-20","jobLocation":{"address":{"addressLocality":"Limeil-Brévannes"}}}]}</script></head><body>menu</body></html>`;
let r = texteDePage(ld);
assert.match(r.description, /systèmes optiques/); assert.equal(r.ville, "Limeil-Brévannes"); assert.equal(r.date, "2026-12-20");
assert.doesNotMatch(r.description, /<p>/);

r = texteDePage(`<body><nav>Accueil Carrières</nav><main><h1>Ingénieur</h1><p>Missions : ${long}</p></main><footer>Mentions</footer></body>`);
assert.match(r.description, /^Ingénieur Missions : Vous concevez/); assert.doesNotMatch(r.description, /Mentions|Accueil/);
assert.deepEqual(texteDePage(`<body><div id="app"></div><script>x()</script></body>`), {}); // page qui n'affiche qu'avec un navigateur
assert.deepEqual(texteDePage(`<body><div>${long} Missions</div></body>`), {}); // tout le body : jamais
assert.deepEqual(texteDePage(`<script type="application/ld+json">{pas du json</script><body>court</body>`), {});

// completer : page lue seulement sans description, jamais pour un site exclu
let appels = 0;
const lire = async () => { appels++; return { texte: ld, url: "https://sodern.com/x" }; };
const o = await completer(lire, { url: "https://sodern.com/offre-123", titre: "Ingénieur", description: "", ville: "" });
assert.match(o.description, /systèmes optiques/); assert.equal(o.ville, "Limeil-Brévannes"); assert.equal(appels, 1);
assert.equal((await completer(lire, { url: "https://x.fr/a", description: "déjà là" })).description, "déjà là"); assert.equal(appels, 1);
await completer(lire, { url: "https://fr.indeed.com/viewjob?jk=1", description: "" }); assert.equal(appels, 1);
const ko = await completer(async () => { throw new Error("interdit par robots.txt"); }, { url: "https://a.fr/b", description: "" });
assert.equal(ko.description, "");
console.log("Texte des offres de pages carrière : JSON-LD, texte principal, page vide, sites exclus");
