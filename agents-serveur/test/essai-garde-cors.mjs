// Essai de la garde réseau avec un vrai Chromium : une page piégée (localhost) tente de lire un site où la personne
// est connectée (127.0.0.1, avec un cookie). Lancer : npm run test:garde (il faut le Chromium de Playwright).
import http from "node:http";
import assert from "node:assert/strict";
import { creerGarde, garderReseau, hoteInterne, lancerChromium } from "../src/navigateur.mjs";

const recu = []; // tout ce que le site connecté reçoit
const serveur = (f) => new Promise((ok) => { const s = http.createServer(f).listen(0, "127.0.0.1", () => ok(s)); });
const site = await serveur((q, r) => {
  recu.push({ methode: q.method, url: q.url, cookie: q.headers.cookie || "" });
  const cors = q.url === "/api" ? { "access-control-allow-origin": PIEGE, "access-control-allow-credentials": "true" }
    : q.url === "/publique" ? { "access-control-allow-origin": "*" } : {};
  r.writeHead(200, { "content-type": "text/html; charset=utf-8", ...cors }).end("SECRET " + (q.headers.cookie || "sans cookie"));
});
const SITE = "http://127.0.0.1:" + site.address().port;
const piege = await serveur((q, r) => {
  if (q.url === "/r302" || q.url === "/r307") return r.writeHead(+q.url.slice(2), { location: SITE + "/moncompte" }).end();
  r.writeHead(200, { "content-type": "text/html" }).end("<h1>offre</h1>");
});
const PIEGE = "http://localhost:" + piege.address().port;

// La vraie garde, avec une seule exception : les deux ports de cet essai. Tout le reste passe par hoteInterne.
const ports = new Set([PIEGE, SITE].map((u) => new URL(u).port));
const garde = creerGarde(async (u) => {
  const x = new URL(u);
  return ["localhost", "127.0.0.1"].includes(x.hostname) && ports.has(x.port) ? false : hoteInterne(u);
});

const navigateur = await lancerChromium();
async function ouvrir(route) {
  const contexte = await navigateur.newContext({ serviceWorkers: "block" });
  await contexte.route("**/*", route);
  await contexte.addCookies([{ name: "session", value: "SECRETSESSION", url: SITE, sameSite: "Lax", httpOnly: true }]);
  const page = await contexte.newPage();
  await page.goto(PIEGE + "/");
  return page;
}
const lire = (page, url, options) => page.evaluate(async ([u, o]) => {
  try { return await (await fetch(u, { credentials: "include", ...o })).text(); } catch { return "BLOQUÉ"; }
}, [url, options || {}]);
const cas = (nom) => console.log("ok -", nom);

try {
  // Témoin : sans précaution, route.fetch joint bien le cookie du contexte (l'essai sait donc voir la fuite)
  const temoin = await ouvrir(async (route) => {
    const h = { ...route.request().headers() }; delete h.cookie;
    await route.fulfill({ response: await route.fetch({ headers: h }) });
  });
  assert.match(await lire(temoin, SITE + "/moncompte"), /SECRETSESSION/);
  cas("témoin : une garde naïve laisse lire la page connectée");
  recu.length = 0;

  const page = await ouvrir(garde);
  assert.equal(await lire(page, SITE + "/moncompte"), "BLOQUÉ"); cas("lecture directe bloquée");
  assert.equal(await lire(page, PIEGE + "/r302"), "BLOQUÉ"); cas("après 302 bloquée");
  assert.equal(await lire(page, PIEGE + "/r307", { method: "POST", body: "a=1" }), "BLOQUÉ"); cas("après POST 307 (fetch) bloquée");
  await page.evaluate(() => {
    const f = document.createElement("form"); f.method = "post"; f.action = "/r307"; document.body.append(f); f.submit();
  });
  await page.waitForTimeout(1000);
  assert.doesNotMatch(await page.content().catch(() => ""), /SECRET/); cas("après POST 307 (formulaire) bloquée");
  assert.ok(recu.length >= 2, "le site a bien été appelé");
  assert.deepEqual(recu.filter((x) => x.cookie), []); cas("le site connecté n'a reçu aucun cookie");
  assert.deepEqual(recu.filter((x) => x.methode === "POST"), []); cas("aucune donnée envoyée au site par le 307");

  await page.goto(PIEGE + "/");
  assert.match(await lire(page, SITE + "/api"), /^SECRET/); cas("API avec bon CORS lisible");
  assert.match(await lire(page, SITE + "/publique", { credentials: "omit" }), /^SECRET sans cookie/); cas("API publique lisible");
  await page.goto(SITE + "/moncompte");
  assert.match(await page.textContent("body"), /SECRETSESSION/); cas("sur le site lui-même, la connexion marche toujours");

  // En production, rien ne change : la garde exportée refuse toujours les adresses locales
  const prod = await navigateur.newContext();
  await prod.route("**/*", garderReseau);
  await assert.rejects((await prod.newPage()).goto(SITE + "/moncompte"), /ERR_BLOCKED_BY_CLIENT/);
  cas("garde de production : adresse locale refusée");
} finally {
  await navigateur.close(); site.close(); piege.close();
}
