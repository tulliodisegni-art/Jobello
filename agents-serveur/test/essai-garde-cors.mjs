// Essai de la garde réseau avec un vrai Chromium : une page piégée (localhost) tente de lire un site où la personne
// est connectée (127.0.0.1, avec un cookie). Lancer : npm run test:garde (il faut le Chromium de Playwright).
import http from "node:http";
import assert from "node:assert/strict";
import { creerGarde, garderReseau, hoteInterne, lancerChromium } from "../src/navigateur.mjs";
import { garderSession, dechiffrer } from "../src/sessions.mjs";

const recu = []; // tout ce que le site connecté reçoit
const serveur = (f) => new Promise((ok) => { const s = http.createServer(f).listen(0, "127.0.0.1", () => ok(s)); });
const site = await serveur((q, r) => {
  recu.push({ methode: q.method, url: q.url, cookie: q.headers.cookie || "" });
  const cors = q.url === "/api" ? { "access-control-allow-origin": PIEGE, "access-control-allow-credentials": "true" }
    : q.url === "/publique" ? { "access-control-allow-origin": "*" } : {};
  // connexion (POST + 302), retour de SSO, lien de connexion en GET, session anonyme offerte à qui arrive sans cookie
  const pose = (v) => ({ "set-cookie": `session=${v}; Path=/; SameSite=Lax; HttpOnly` });
  if (q.url === "/login") return r.writeHead(302, { location: "/compte", ...pose("CONNECTE") }).end();
  if (q.url === "/sso") return r.writeHead(302, { location: PIEGE + "/idp" }).end();
  if (q.url === "/retour") return r.writeHead(302, { location: "/compte", ...pose("PARSSO") }).end();
  if (q.url.startsWith("/lien")) return r.writeHead(200, pose("ATTAQUANT")).end("ok");
  if (q.url.startsWith("/image")) return r.writeHead(200, q.headers.cookie ? {} : pose("ANONYME")).end("ok");
  r.writeHead(200, { "content-type": "text/html; charset=utf-8", ...cors }).end("SECRET " + (q.headers.cookie || "sans cookie"));
});
const SITE = "http://127.0.0.1:" + site.address().port;
const piege = await serveur((q, r) => {
  if (q.url === "/idp") return r.writeHead(302, { location: SITE + "/retour" }).end();
  if (q.url === "/rimage") return r.writeHead(302, { location: ATS + "/fin" }).end();
  if (q.url === "/rimg-cb") return r.writeHead(302, { location: ATS + "/callback" }).end();
  if (q.url === "/rimg-ats") return r.writeHead(301, { location: ATS + "/image-retour" }).end();
  if (q.url === "/rlien") return r.writeHead(302, { location: SITE + "/lien" }).end();
  if (q.url === "/r302" || q.url === "/r307") return r.writeHead(+q.url.slice(2), { location: SITE + "/moncompte" }).end();
  r.writeHead(200, { "content-type": "text/html" }).end("<h1>offre</h1>");
});
const PIEGE = "http://localhost:" + piege.address().port;

// Tour 5 : un troisième site, celui d'un formulaire intégré dans un cadre (localhost, autre site que 127.0.0.1)
const ats = await serveur((q, r) => {
  recu.push({ methode: q.method, url: q.url, cookie: q.headers.cookie || "" });
  if (q.url === "/cadre") return r.writeHead(200, { "content-type": "text/html" }).end('<form method="post" action="/s307"><input name="a" value="1"></form>');
  if (/^\/s30[237]$/.test(q.url)) return r.writeHead(+q.url.slice(2), { location: "/fin" }).end();
  if (q.url === "/pose") return r.writeHead(302, { location: "/verif", "set-cookie": "tok=T; Path=/; Secure; SameSite=None" }).end();
  if (q.url === "/callback") return r.writeHead(200, { "set-cookie": "vraie=NOUVEAU; Path=/; SameSite=Lax" }).end("ok");
  if (q.url === "/image-retour") return r.writeHead(200, q.headers.cookie ? {} : { "set-cookie": "vraie=ANONYME; Path=/; SameSite=Lax" }).end("ok");
  if (q.url === "/vers-publique") return r.writeHead(302, { location: "/publique", "access-control-allow-origin": SITE, "access-control-allow-credentials": "true" }).end();
  r.writeHead(200, { "content-type": "text/html", ...(q.url === "/publique" ? { "access-control-allow-origin": "*" } : {}) }).end("SECRET " + (q.headers.cookie || "sans cookie"));
});
const ATS = "http://localhost:" + ats.address().port;

// La vraie garde, avec une seule exception : les ports de cet essai. Tout le reste passe par hoteInterne.
const ports = new Set([PIEGE, SITE, ATS].map((u) => new URL(u).port));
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

  // Set-Cookie des requêtes tierces : ni déconnexion, ni compte d'un autre
  const session = async () => (await page.context().cookies(SITE)).map((c) => c.value).join();
  const tiers = (balise, src) => page.evaluate(([b, u]) => new Promise((ok) => {
    const e = document.createElement(b); e.onload = e.onerror = () => ok(); e.src = u; document.body.append(e);
  }), [balise, src]);
  await page.goto(PIEGE + "/");
  recu.length = 0;
  for (const b of ["img", "iframe"]) await tiers(b, SITE + "/image-" + b);
  assert.equal(recu.length, 2);
  assert.equal(await session(), "SECRETSESSION"); cas("image ou cadre tiers : la personne reste connectée");
  for (const [b, u] of [["img", SITE + "/lien"], ["iframe", SITE + "/lien"], ["img", PIEGE + "/rlien"]]) await tiers(b, u);
  await lire(page, SITE + "/lien", { mode: "no-cors" });
  assert.equal(recu.filter((x) => x.url === "/lien").length, 4);
  assert.equal(await session(), "SECRETSESSION"); cas("lien de connexion tiers : aucun compte installé");

  await page.goto(SITE + "/moncompte");
  await page.evaluate(() => { const f = document.createElement("form"); f.method = "post"; f.action = "/login"; document.body.append(f); f.submit(); });
  await page.waitForURL(SITE + "/compte");
  assert.equal(await session(), "CONNECTE"); cas("connexion POST + 302 : cookie posé");
  await page.goto(SITE + "/sso");
  await page.waitForURL(SITE + "/compte");
  assert.equal(await session(), "PARSSO"); cas("SSO aller-retour : cookie posé");

  // Les 4 déconnexions reproduites sur la #221 : même en-tête cookie qu'un Chromium sans garde, et la session reste
  const ICI = SITE + "/moncompte", AILLEURS = PIEGE + "/";
  const demander = (options) => (p) => p.evaluate(([u, o]) => fetch(u, o).then((r) => r.text()).catch(() => ""), [SITE + "/image-fond", options]);
  const image = (p) => p.evaluate((u) => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = () => ok(); i.src = u; }), SITE + "/image-autre");
  async function essayer(route, depuis, action) {
    const c = await navigateur.newContext({ serviceWorkers: "block" });
    if (route) await c.route("**/*", route);
    await c.addCookies([{ name: "session", value: "SECRETSESSION", url: SITE, sameSite: "Lax", httpOnly: true }]);
    const p = await c.newPage();
    await p.goto(depuis);
    recu.length = 0;
    await action(p);
    assert.equal(recu.length, 1);
    const envoye = recu[0].cookie;
    await p.goto(ICI);
    const ensuite = recu.at(-1).cookie;
    let gardee; // ce que garderSession enregistrerait après cette requête
    const table = { select: () => table, eq: () => table, maybeSingle: async () => ({}), upsert: async (l) => { gardee = dechiffrer(l.etat); } };
    await garderSession({ from: () => table }, "essai", c);
    await c.close();
    return { envoye, ensuite, gardes: gardee.cookies.map((x) => x.value) };
  }
  process.env.SESSIONS_CLE = Buffer.alloc(32, 1).toString("base64");
  for (const [nom, depuis, action] of [
    ["1. image du site sur une page d'un autre site", AILLEURS, image],
    ["2a. fetch d'un autre site, credentials include", AILLEURS, demander({ credentials: "include" })],
    ["2b. fetch d'un autre site, par défaut", AILLEURS, demander({})],
    ["2c. XHR d'un autre site, withCredentials", AILLEURS, (p) => p.evaluate((u) => new Promise((ok) => { const x = new XMLHttpRequest(); x.open("GET", u); x.withCredentials = true; x.onloadend = () => ok(); x.send(); }), SITE + "/image-xhr")],
    ["3. fetch omit d'un autre site", AILLEURS, demander({ credentials: "omit" })],
    ["4. fetch omit depuis le site lui-même", ICI, demander({ credentials: "omit" })],
  ]) {
    const natif = await essayer(null, depuis, action), sousGarde = await essayer(garde, depuis, action);
    assert.equal(sousGarde.envoye, natif.envoye, nom);
    assert.equal(sousGarde.ensuite, "session=SECRETSESSION", nom);
    assert.deepEqual(sousGarde.gardes, ["SECRETSESSION"], nom);
    cas(nom + " : session intacte et non remplacée dans ce qui est gardé");
  }
  // sans aucun cookie au départ : un appel ordinaire du site pose bien le sien, un appel omit n'en pose aucun
  const neuf = await navigateur.newContext();
  await neuf.route("**/*", garde);
  const p = await neuf.newPage();
  await p.goto(SITE + "/publique");
  await neuf.clearCookies();
  await demander({ credentials: "omit" })(p);
  assert.deepEqual(await neuf.cookies(SITE), []);
  await demander({})(p);
  assert.equal((await neuf.cookies(SITE))[0]?.value, "ANONYME"); cas("premier cookie : posé sauf par une requête omit");

  // Tour 5 : après une redirection suivie à part, la destination reçoit les mêmes cookies que sans garde
  async function enCadre(route) {
    const c = await navigateur.newContext({ serviceWorkers: "block" });
    if (route) await c.route("**/*", route);
    const sess = () => c.addCookies([{ name: "sess", value: "S", domain: "localhost", path: "/", sameSite: "None", secure: true }, { name: "lax", value: "L", domain: "localhost", path: "/", sameSite: "Lax" }]);
    await sess();
    const p = await c.newPage();
    await p.goto(SITE + "/moncompte");
    await p.evaluate((u) => new Promise((ok) => { const f = document.createElement("iframe"); f.onload = ok; f.src = u; document.body.append(f); }), ATS + "/cadre");
    const cadre = p.frames().find((f) => f.url() === ATS + "/cadre");
    const vus = {};
    const noterVu = async (nom, url, action) => {
      recu.length = 0;
      const lu = await action();
      await p.waitForTimeout(700);
      const x = recu.find((y) => y.url === url);
      vus[nom] = [x?.methode, x?.cookie, lu];
    };
    const appel = (f, u, o) => f.evaluate(([a, b]) => fetch(a, b).then((r) => r.text()).catch(() => "BLOQUÉ"), [u, o || {}]);
    await noterVu("fetch POST 303", "/fin", () => appel(cadre, "/s303", { method: "POST", body: "cv" }));
    await noterVu("fetch POST 307", "/fin", () => appel(cadre, "/s307", { method: "POST", body: "cv" }));
    await noterVu("fetch GET 302", "/fin", () => appel(cadre, "/s302"));
    await noterVu("formulaire POST 307", "/fin", () => cadre.evaluate(() => { document.forms[0].submit(); return ""; }));
    await noterVu("image redirigée vers un autre site", "/fin", () => p.evaluate((u) => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = () => ok(""); i.src = u; document.body.append(i); }), PIEGE + "/rimage"));
    await noterVu("redirection puis « * » avec cookies", "/publique", () => appel(p, ATS + "/vers-publique", { credentials: "include" }));
    await c.clearCookies();
    await p.goto(ATS + "/x");
    await noterVu("1re visite : 302 pose puis vérifie", "/verif", () => appel(p, "/pose"));
    await c.close();
    return vus;
  }
  const sansGarde = await enCadre(null), avecGarde = await enCadre(garde);
  assert.equal(sansGarde["fetch POST 303"][1], "sess=S");
  assert.equal(sansGarde["1re visite : 302 pose puis vérifie"][1], "tok=T");
  assert.equal(sansGarde["redirection puis « * » avec cookies"][2], "BLOQUÉ");
  for (const nom of Object.keys(sansGarde)) { assert.deepEqual(avecGarde[nom], sansGarde[nom], nom); cas(nom + " : comme sans garde"); }

  // Tour 6 : ressource d'un domaine voisin (même site, autre origine) qui renvoie vers le site connecté :
  // la session de la personne reste la sienne (avant : partie sans cookie, remplacée par une session anonyme)
  async function retourSite(route, chemin = "/rimg-ats", fin = "/image-retour", connecte = true) {
    const c = await navigateur.newContext({ serviceWorkers: "block" });
    if (route) await c.route("**/*", route);
    if (connecte) await c.addCookies([{ name: "vraie", value: "PERSONNE", domain: "localhost", path: "/", sameSite: "Lax" }]);
    else await c.addCookies([{ name: "pub", value: "P", domain: "localhost", path: "/", sameSite: "Lax" }]); // l'image part avec un cookie
    const p = await c.newPage();
    await p.goto(ATS + "/x");
    recu.length = 0;
    await p.evaluate((u) => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = () => ok(); i.src = u; }), PIEGE + chemin);
    await p.waitForTimeout(500);
    const r = [recu.find((x) => x.url === fin)?.cookie, (await c.cookies(ATS)).find((x) => x.name === "vraie")?.value];
    await c.close();
    return r;
  }
  const retourNu = await retourSite(null);
  assert.deepEqual(retourNu, ["vraie=PERSONNE", "PERSONNE"]);
  assert.deepEqual(await retourSite(garde), retourNu); cas("ressource voisine renvoyée vers le site : session gardée, comme sans garde");
  // … et le cookie que pose ce saut retour (jeton renouvelé, retour de connexion) est rangé, comme sans garde
  for (const connecte of [true, false]) {
    const nu = await retourSite(null, "/rimg-cb", "/callback", connecte);
    assert.equal(nu[1], "NOUVEAU");
    assert.deepEqual(await retourSite(garde, "/rimg-cb", "/callback", connecte), nu);
    cas("saut retour qui pose un cookie (" + (connecte ? "déjà connecté" : "pas connecté") + ") : rangé, comme sans garde");
  }

  // En production, rien ne change : la garde exportée refuse toujours les adresses locales
  const prod = await navigateur.newContext();
  await prod.route("**/*", garderReseau);
  await assert.rejects((await prod.newPage()).goto(SITE + "/moncompte"), /ERR_BLOCKED_BY_CLIENT/);
  cas("garde de production : adresse locale refusée");
} finally {
  await navigateur.close(); site.close(); piege.close(); ats.close();
}
