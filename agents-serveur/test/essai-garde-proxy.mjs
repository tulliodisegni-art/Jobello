// Garde réseau par mandataire (src/garde-proxy.mjs) avec un vrai Chromium, des serveurs locaux et un résolveur factice.
// « Public » = 127.0.0.1 sur les ports de l'essai (exception qui n'existe qu'ici, par injection) ; « interne » = 127.0.0.2,
// 127.0.0.1 et ::1 sur d'autres ports. Chaque attaque est d'abord jouée sans garde (le serveur interne la reçoit : l'essai
// sait donc la voir), puis avec : il ne doit RIEN recevoir. Lancer : node test/lancer.mjs test/essai-garde-proxy.mjs
import http from "node:http";
import https from "node:https";
import net from "node:net";
import dgram from "node:dgram";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { ouvrirNavigateur, adresseInterne, renvoiSansRobot, suivreStatuts, siteRefuse } from "../src/navigateur.mjs";
import { ouvrirProxy } from "../src/garde-proxy.mjs";

delete process.env.AGENTS_ESSAI_LOCAL; delete process.env.AGENTS_GARDE;
const cas = (nom) => console.log("ok -", nom);
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ecouter = (s, port = 0, hote = "127.0.0.1") => new Promise((ok, non) => { s.once("error", non); s.listen(port, hote, () => ok(s)); });

// ——— adresses ———
for (const h of ["0.0.0.0", "127.1", "0x7f.1", "2130706433", "10.1.2.3", "100.64.0.1", "100.127.255.254", "169.254.169.254", "172.31.0.1", "192.168.1.1", "224.0.0.1", "239.255.255.250", "255.255.255.255", "198.18.0.1",
  "[::]", "[::1]", "[::ffff:127.0.0.1]", "[::ffff:7f00:1]", "[0:0:0:0:0:ffff:a00:1]", "[::127.0.0.1]", "[64:ff9b::7f00:1]", "[64:ff9b:1::a00:1]", "[2002:7f00:1::]", "[2001:0:1::1]", "[fdaa:0:1::3]", "[fc00::1]", "[fe80::1]", "[fec0::1]", "[ff02::1]", "[100::1]", "[2001:db8::1]",
  "localhost", "LOCALHOST.", "x.localhost.", "_api.internal", "_api.internal.", "app.flycast", "truc.local", "box.home.arpa"]) assert.equal(adresseInterne(`http://${h}/`), true, h);
for (const h of ["93.184.216.34", "1.1.1.1", "100.63.0.1", "100.128.0.1", "172.32.0.1", "[2606:4700:4700::1111]", "[2a02:26f0::1]", "exemple.fr", "exemple.fr.", "localhost.exemple.fr"]) assert.equal(adresseInterne(`https://${h}/`), false, h);
cas("adresses internes et publiques reconnues sous toutes leurs formes");

// ——— serveurs ———
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "proxy-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=offre.exemple.fr", "-keyout", path.join(dir, "k.pem"), "-out", path.join(dir, "c.pem")], { stdio: "ignore" });
const tls = { key: fs.readFileSync(path.join(dir, "k.pem")), cert: fs.readFileSync(path.join(dir, "c.pem")) };
fs.rmSync(dir, { recursive: true, force: true });

const recu = []; // ce que reçoit le site « public »
function publicSite(q, r) {
  const corps = [];
  q.on("data", (d) => corps.push(d));
  q.on("end", () => {
    const u = new URL(q.url, "http://x");
    recu.push({ methode: q.method, chemin: u.pathname, hote: q.headers.host, cookie: q.headers.cookie || "", corps: Buffer.concat(corps).toString(), entetes: q.headers });
    const cors = q.headers.origin ? { "access-control-allow-origin": q.headers.origin, "access-control-allow-credentials": "true" } : {};
    if (u.pathname === "/r") return r.writeHead(+u.searchParams.get("c") || 302, { location: u.searchParams.get("u"), ...cors }).end();
    if (u.pathname === "/ok.js") return r.writeHead(200, { "content-type": "text/javascript", ...cors }).end("window.charge = 1");
    if (u.pathname === "/connexion") return r.writeHead(303, { location: "/compte", "set-cookie": ["a=1; Path=/; HttpOnly", "b=2; Path=/"] }).end();
    if (u.pathname === "/garde") return r.writeHead(307, { location: "/compte" }).end();
    if (u.pathname === "/api-ouverte") return r.writeHead(q.method === "OPTIONS" ? 204 : 200, { ...cors, "access-control-allow-methods": "PUT", "access-control-allow-headers": "x-essai" }).end();
    r.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<h1>offre</h1>");
  });
}
const site = await ecouter(http.createServer(publicSite));
const sur = await ecouter(https.createServer(tls, publicSite));
const coupe = await ecouter(net.createServer((s) => s.destroy()));
const P = site.address().port, S = sur.address().port, C = coupe.address().port;

const touche = []; // TOUT ce qui atteint un serveur « interne » : connexions TCP et paquets UDP
const interneTcp = (nom) => net.createServer((s) => {
  s.on("error", () => {});
  touche.push(nom);
  s.once("data", () => s.end("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: 6\r\nConnection: close\r\n\r\nSECRET"));
});
const i1 = await ecouter(interneTcp("127.0.0.1:Q"));
const Q = i1.address().port;
const i6 = await ecouter(interneTcp("::1:Q"), Q, "::1").catch(() => null); // machine sans IPv6 : le refus reste essayé sur le mandataire
if (!i6) console.log("(pas d'IPv6 sur cette machine : aucun serveur interne sur ::1)");
const internes = [i1, ...(i6 ? [i6] : []), await ecouter(interneTcp("127.0.0.2:P"), P, "127.0.0.2"), await ecouter(interneTcp("127.0.0.2:S"), S, "127.0.0.2")];
const udp = dgram.createSocket("udp4");
udp.on("message", () => touche.push("udp"));
await new Promise((ok) => udp.bind(0, "0.0.0.0", ok));
const U = udp.address().port;

// ——— résolveur factice et exception de port ———
let vuRebind = 0;
const resolutions = [];
const resoudre = async (h) => {
  resolutions.push(h);
  const t = {
    "localhost": ["127.0.0.1"], "offre.exemple.fr": ["127.0.0.1"], "autre.exemple.fr": ["127.0.0.1"], "coupe.exemple.fr": ["127.0.0.1"],
    "piege.exemple.fr": ["127.0.0.2"], "mixte.exemple.fr": ["127.0.0.1", "10.0.0.1"], "deux.exemple.fr": ["127.0.0.3", "127.0.0.1"],
    "mappe.exemple.fr": ["::ffff:127.0.0.2"],
  };
  if (h === "rebind.exemple.fr") return [{ address: vuRebind++ ? "127.0.0.2" : "127.0.0.1" }];
  return (t[h] || []).map((address) => ({ address }));
};
const ports = new Set([P, S, C].map(String));
const interne = (u) => { const x = new URL(u); return /^127\.0\.0\.[13]$/.test(x.hostname) && ports.has(x.port) ? false : adresseInterne(u); };

const HTTP = "http://offre.exemple.fr:" + P, HTTPS = "https://offre.exemple.fr:" + S;
const ouvrir = (essai = {}) => ouvrirNavigateur(undefined, { resoudre, interne, contexte: { ignoreHTTPSErrors: true }, ...essai });

// ——— le mandataire seul ———
{
  const p = await ouvrirProxy({ resoudre, interne });
  const connect = (cible) => new Promise((ok) => {
    const s = net.connect(p.port, "127.0.0.1", () => s.write(`CONNECT ${cible} HTTP/1.1\r\nHost: ${cible}\r\n\r\n`));
    s.on("error", () => ok("erreur")); s.once("data", (d) => { ok(d.toString().slice(9, 12)); s.destroy(); }); s.once("close", () => ok("fermé"));
  });
  const get = (url, entetes = {}) => new Promise((ok) => http.get({ port: p.port, host: "127.0.0.1", path: url, headers: entetes, agent: false }, (r) => { r.resume(); r.on("end", () => ok(r.statusCode)); }).on("error", () => ok("erreur")));
  const interdits = [`localhost:${Q}`, `127.0.0.1:${Q}`, `[::1]:${Q}`, "10.0.0.1:443", "169.254.169.254:80", `[::ffff:127.0.0.1]:${Q}`, `0.0.0.0:${Q}`, `127.0.0.2:${P}`,
    `piege.exemple.fr:${P}`, `piege.exemple.fr.:${S}`, `mixte.exemple.fr:${P}`, `mappe.exemple.fr:${P}`, `inconnu.exemple.fr:${P}`, "fr.indeed.com:443", "www.linkedin.com.:443", "_api.internal:4280"];
  for (const c of interdits) {
    assert.equal(await connect(c), "403", "CONNECT " + c);
    assert.equal(await get(`http://${c}/x?secret=1`), 403, "GET " + c);
  }
  assert.ok(p.refus.length && p.refus.every((x) => !/secret|\//.test(x)), "les refus ne gardent ni chemin ni paramètres");
  assert.equal(await get("/x"), 400, "adresse relative");
  assert.equal(await get("https://offre.exemple.fr/"), 400);
  assert.equal(await connect(`offre.exemple.fr:${S}`), "200");
  assert.equal(await connect(`deux.exemple.fr:${P}`), "200", "1re adresse injoignable : la suivante");
  recu.length = 0;
  assert.equal(await get(`${HTTP}/entetes`, { "proxy-authorization": "x", connection: "x-saut", "x-saut": "1", "x-reste": "2" }), 200);
  assert.deepEqual([recu[0].hote, recu[0].entetes["x-reste"], recu[0].entetes["x-saut"], recu[0].entetes["proxy-authorization"]], ["offre.exemple.fr:" + P, "2", undefined, undefined]);
  assert.equal(await get(`http://coupe.exemple.fr:${C}/`), 502);
  await connect(`coupe.exemple.fr:${C}`);
  for (let n = 0; n < 20; n++) { const s = net.connect(p.port, "127.0.0.1", () => { s.write(n % 2 ? `CONNECT offre.exemple.fr:${P} HTTP/1.1\r\n\r\n` : `POST ${HTTP}/ HTTP/1.1\r\nHost: x\r\nContent-Length: 999\r\n\r\nab`); s.resetAndDestroy(); }); s.on("error", () => {}); }
  await attendre(500);
  assert.equal(await get(HTTP + "/"), 200, "toujours debout");
  assert.deepEqual(touche, []);
  await p.fermer();
  cas("mandataire : 403 pour toute adresse interne ou site sans robots, en-têtes de saut retirés, coupures sans plantage");
}

// ——— les attaques depuis une page : sans garde (témoin), puis avec ———
const via = (code, vers, base = HTTP) => `${base}/r?c=${code}&u=${encodeURIComponent(vers)}`;
const balise = (page, nom, src) => page.evaluate(([b, u]) => new Promise((ok) => { const e = document.createElement(b); e.onload = e.onerror = () => ok(); e.src = u; document.body.append(e); setTimeout(ok, 1500); }), [nom, src]);
const lire = (page, u, o) => page.evaluate(([a, b]) => fetch(a, b).then((r) => r.text()).catch(() => "BLOQUÉ"), [u, o || {}]);
const formulaire = (page, action) => page.evaluate((a) => { const f = document.createElement("form"); f.method = "post"; f.action = a; document.body.append(f); f.submit(); }, action);
const VECTEURS = {
  "page": (p, u) => p.goto(u).catch(() => {}),
  "script": (p, u) => balise(p, "script", u),
  "image": (p, u) => balise(p, "img", u),
  "fetch": (p, u) => lire(p, u, { mode: "no-cors" }),
  "cadre": (p, u) => balise(p, "iframe", u),
  "formulaire": (p, u) => formulaire(p, u),
  "sendBeacon": (p, u) => p.evaluate((a) => navigator.sendBeacon(a, "x"), u),
  "nouvel onglet": (p, u) => p.evaluate((a) => { window.open(a); }, u),
};
const CIBLES = [["127.0.0.1", `http://127.0.0.1:${Q}/`], ...(i6 ? [["::1", `http://[::1]:${Q}/`]] : []), ["localhost", `http://localhost:${Q}/`], ["nom public → interne", `http://piege.exemple.fr:${P}/`]];
async function attaques(essai, apres) {
  const nav = await ouvrir(essai);
  const essayer = async (nom, action) => {
    const page = await nav.context.newPage();
    await page.goto(HTTP + "/");
    touche.length = 0;
    await action(page);
    await attendre(essai.interne ? 500 : 250);
    apres(nom, touche.length);
    for (const x of nav.context.pages()) await x.close();
  };
  for (const [vecteur, action] of Object.entries(VECTEURS)) for (const [cible, url] of CIBLES) {
    await essayer(`${vecteur} vers ${cible}`, (p) => action(p, url));
    if (vecteur !== "nouvel onglet") for (const code of vecteur === "formulaire" || vecteur === "fetch" ? [302, 307] : [302]) await essayer(`${vecteur} redirigé ${code} vers ${cible}`, (p) => action(p, via(code, url)));
  }
  for (const [cible, url] of CIBLES) {
    const ws = url.replace("http:", "ws:");
    await essayer("WebSocket vers " + cible, (p) => p.evaluate((a) => new Promise((ok) => { const w = new WebSocket(a); w.onopen = w.onerror = w.onclose = () => ok(); setTimeout(ok, 1500); }), ws));
    await essayer("WebSocket d'un worker vers " + cible, (p) => p.evaluate((a) => new Promise((ok) => { const w = new Worker(URL.createObjectURL(new Blob([`const w = new WebSocket(${JSON.stringify(a)}); w.onopen = w.onerror = () => postMessage(1)`]))); w.onmessage = ok; setTimeout(ok, 1500); }), ws));
  }
  await essayer("page https redirigée vers un nom https interne", (p) => p.goto(via(302, `https://piege.exemple.fr:${S}/`, HTTPS)).catch(() => {}));
  await essayer("image https redirigée vers un nom https interne", async (p) => { await p.goto(HTTPS + "/"); await balise(p, "img", via(307, `https://piege.exemple.fr:${S}/`, HTTPS)); });
  await essayer("rebinding", async (p) => {
    vuRebind = 0; recu.length = 0;
    await balise(p, "img", `http://rebind.exemple.fr:${P}/1`);
    assert.ok(recu.some((x) => x.chemin === "/1"), "1re réponse publique : servie");
    await balise(p, "img", `http://rebind.exemple.fr:${P}/2`);
  });
  await nav.browser.close();
}
const temoins = [];
await attaques({ interne: () => false }, // (sendBeacon : sous context.route, Chromium ne suit pas sa redirection ; rien n'arrive même sans garde)
  (nom, n) => { if (!n && !nom.startsWith("sendBeacon redirigé")) temoins.push(nom); });
assert.deepEqual(temoins, [], "chaque attaque doit atteindre le serveur interne quand la garde est ouverte");
cas("témoin : sans vérification, chaque attaque atteint le serveur interne");
const fuites = [];
let n = 0;
await attaques({}, (nom, recus) => { n++; if (recus) fuites.push(nom); });
assert.deepEqual(fuites, []);
cas(`garde : ${n} attaques, le serveur interne n'a rien reçu`);

// ——— ce qui doit marcher ———
{
  const nav = await ouvrir(), page = nav.page;
  suivreStatuts(nav.context);
  for (const base of [HTTP, HTTPS]) { await page.goto(base + "/"); assert.equal(await page.textContent("h1"), "offre", base); }
  cas("pages http et https servies");

  for (const base of [HTTP, HTTPS]) for (const code of [302, 303]) {
    const vraie = "https://fr.indeed.com/voir-" + code;
    try { await page.goto(via(code, vraie, base), { waitUntil: "domcontentloaded" }); } catch { assert.equal(await renvoiSansRobot(page), true, "renvoi suivi"); }
    assert.match(await page.textContent("body"), /interdit les robots/);
    assert.equal(page.url(), vraie);
    assert.equal(await siteRefuse(page), false);
  }
  try { await page.goto(via(302, "http://fr.indeed.com/x"), { waitUntil: "domcontentloaded" }); } catch { await renvoiSansRobot(page); }
  assert.match(await page.textContent("body"), /interdit les robots/);
  assert.equal(page.url(), "http://fr.indeed.com/x");
  assert.equal(await siteRefuse(page), false, "le refus du mandataire n'est pas un refus du site");
  cas("redirection vers un site sans robots : page « interdit les robots », à la vraie adresse");

  await page.goto(HTTPS + "/");
  await page.evaluate((u) => new Promise((ok) => { const s = document.createElement("script"); s.crossOrigin = "anonymous"; s.onload = s.onerror = ok; s.src = u; document.body.append(s); }),
    via(307, `https://autre.exemple.fr:${S}/ok.js`, `https://autre.exemple.fr:${S}`));
  assert.equal(await page.evaluate(() => window.charge), 1);
  cas("script crossorigin : 307 puis 200, chargé");

  for (const [chemin, methode, corps] of [["/connexion", "GET", ""], ["/garde", "POST", "cv=oui"]]) {
    await page.goto(HTTP + "/");
    recu.length = 0;
    await page.evaluate((a) => { const f = document.createElement("form"); f.method = "post"; f.action = a; const i = document.createElement("input"); i.name = "cv"; i.value = "oui"; f.append(i); document.body.append(f); f.submit(); }, chemin);
    await page.waitForURL(HTTP + "/compte");
    assert.equal(recu[0].corps, "cv=oui");
    const fin = recu.find((x) => x.chemin === "/compte");
    assert.deepEqual([fin.methode, fin.corps], [methode, corps], chemin);
    assert.match(fin.cookie, /a=1/); assert.match(fin.cookie, /b=2/);
  }
  cas("cookies et formulaire : 303 (GET) et 307 (données renvoyées) corrects");

  // Playwright répond « oui » seul aux requêtes préalables : le filtre demande donc au vrai serveur
  await page.goto(HTTP + "/");
  const autre = "http://autre.exemple.fr:" + P, options = { method: "PUT", headers: { "x-essai": "1" }, credentials: "include", body: "x" };
  recu.length = 0;
  assert.equal(await lire(page, autre + "/ferme", options), "BLOQUÉ");
  assert.deepEqual(recu.map((x) => x.methode), ["OPTIONS"]);
  recu.length = 0;
  assert.notEqual(await lire(page, autre + "/api-ouverte", options), "BLOQUÉ");
  assert.deepEqual(recu.map((x) => x.methode), ["OPTIONS", "PUT"]);
  cas("CORS : sans accord du vrai serveur, la requête ne part pas");

  await assert.rejects(page.goto(`http://coupe.exemple.fr:${C}/`).then((r) => { if (r.status() === 502) throw new Error("502"); }));
  await assert.rejects(page.goto(`https://coupe.exemple.fr:${C}/`));
  await attendre(500); // la page d'erreur du navigateur s'installe
  await page.goto(HTTP + "/");
  await assert.rejects(page.goto("file:///etc/passwd"));
  cas("hôte qui coupe la connexion : page en erreur, Node toujours là");

  const port = nav.proxy.port;
  await nav.browser.close();
  await attendre(300);
  await assert.rejects(new Promise((ok, non) => net.connect(port, "127.0.0.1", ok).on("error", non)), /ECONNREFUSED/);
  cas("le mandataire se ferme avec le navigateur");
}

// ——— UDP : WebRTC et WebTransport ne sortent pas à côté du mandataire ———
const ip = Object.values(os.networkInterfaces()).flat().find((x) => x.family === "IPv4" && !x.internal)?.address || "127.0.0.1";
async function sorties(page) {
  touche.length = 0;
  await page.evaluate(async ([ip, U, Q]) => {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: [`stun:${ip}:${U}`, `stun:127.0.0.1:${U}`] }, { urls: `turn:127.0.0.1:${Q}?transport=tcp`, username: "a", credential: "b" }, { urls: `turn:${ip}:${U}`, username: "a", credential: "b" }] });
    pc.createDataChannel("x");
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise((ok) => setTimeout(ok, 2000));
    // adresse « distante » choisie par la page : les tests de connexion ICE ne doivent pas partir non plus
    const autre = new RTCPeerConnection();
    await autre.setRemoteDescription(pc.localDescription);
    await autre.setLocalDescription(await autre.createAnswer());
    const sdp = autre.localDescription.sdp.replace(/a=candidate.*\r\n/g, "") + `a=candidate:1 1 udp 2130706431 ${ip} ${U} typ host\r\n`;
    await pc.setRemoteDescription({ type: "answer", sdp });
    await new Promise((ok) => setTimeout(ok, 2000));
    pc.close(); autre.close();
  }, [ip, U, Q]);
  const rtc = [...new Set(touche)].sort();
  touche.length = 0;
  await page.evaluate(async (urls) => {
    for (const u of urls) try { const w = new WebTransport(u); w.ready.catch(() => {}); w.closed.catch(() => {}); } catch {}
    await new Promise((ok) => setTimeout(ok, 2000));
  }, [`https://127.0.0.1:${U}/`, `https://${ip}:${U}/`]);
  return { rtc, webTransport: [...new Set(touche)] };
}
{
  const nu = await chromium.launch(), p = await nu.newPage({ ignoreHTTPSErrors: true });
  await p.goto(`https://127.0.0.1:${S}/`);
  const temoin = await sorties(p);
  await nu.close();
  assert.ok(temoin.rtc.includes("udp") && temoin.rtc.includes("127.0.0.1:Q"), "témoin WebRTC : " + JSON.stringify(temoin));
  const nav = await ouvrir();
  await nav.page.goto(HTTPS + "/");
  const garde = await sorties(nav.page);
  await nav.browser.close();
  assert.deepEqual(garde, { rtc: [], webTransport: [] });
  cas("WebRTC (UDP et TCP) et WebTransport : rien vers le réseau interne" + (temoin.webTransport.length ? "" : " (WebTransport : pas de témoin, l'essai ne prouve rien pour lui)"));
}

assert.ok(!resolutions.some((h) => /indeed|linkedin|internal/.test(h)), "les noms refusés d'emblée ne sont pas résolus");
for (const s of [site, sur, coupe, ...internes]) { s.close(); s.closeAllConnections?.(); }
udp.close();
