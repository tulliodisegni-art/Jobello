// Garde réseau du navigateur de l'agent : un petit mandataire (proxy) local, un par navigateur (30/12/2026).
// Chromium fait lui-même ses requêtes (l'ancienne garde les refaisait depuis Node, et des sites comme Workday ne
// s'affichaient plus) ; chacune de ses connexions passe ici, redirections, cadres, workers et WebSocket compris.
// Pour chaque connexion : le nom est résolu ICI, chaque adresse obtenue est vérifiée, puis on se connecte à
// l'adresse vérifiée (jamais une 2e résolution : un nom ne peut pas changer d'adresse entre les deux).
// Rien n'est lu ni modifié en https (simple tuyau), et rien n'est journalisé.
import http from "node:http";
import net from "node:net";
import dns from "node:dns/promises";
import { adresseInterne, siteSansRobot } from "./navigateur.mjs";

const DELAI_CONNEXION = 10000, DELAI_INACTIF = 120000;
// en-têtes qui ne valent que pour un saut : jamais transmis (proxy-* en plus, et ceux que « Connection » nomme)
const SAUT = new Set(["connection", "keep-alive", "te", "trailer", "transfer-encoding", "upgrade"]);
export const PAGE_SANS_ROBOT = "<!doctype html><meta charset=utf-8><p>Ce site interdit les robots : Jobolino ne l'ouvre pas.</p>";

// en-têtes « bruts » [nom, valeur, …] : l'ordre et les doublons (Set-Cookie) sont gardés
function filtrer(bruts) {
  const exclus = new Set(SAUT);
  for (let i = 0; i < bruts.length; i += 2) if (bruts[i].toLowerCase() === "connection") for (const n of bruts[i + 1].split(",")) exclus.add(n.trim().toLowerCase());
  const garde = [];
  for (let i = 0; i < bruts.length; i += 2) {
    const n = bruts[i].toLowerCase();
    if (!exclus.has(n) && !n.startsWith("proxy-")) garde.push(bruts[i], bruts[i + 1]);
  }
  return garde;
}
const crochets = (h) => (h.includes(":") ? "[" + h + "]" : h);
const delai = (promesse, ms) => new Promise((ok, non) => {
  const t = setTimeout(() => non(new Error("délai")), ms);
  promesse.then(ok, non).finally(() => clearTimeout(t));
});

// interne(url) : la vérification d'adresse ; resoudre(nom) : [{ address }]. Seuls les essais en passent d'autres.
export async function ouvrirProxy({ resoudre = (h) => dns.lookup(h, { all: true, verbatim: true }), interne = adresseInterne } = {}) {
  const refus = []; // « hôte:port raison », jamais de chemin ni de paramètres
  const prises = new Set(); // toutes les connexions ouvertes, pour fermer()
  const suivre = (s) => { prises.add(s); s.on("error", () => {}); s.once("close", () => prises.delete(s)); return s; };

  async function verifier(hote, port) {
    const non = (raison) => { if (refus.length < 200) refus.push(`${crochets(hote)}:${port} ${raison}`); return { raison }; };
    const adresse = (h) => `http://${crochets(h)}:${port}/`;
    if (!hote || !(port > 0 && port < 65536)) return non("invalide");
    if (siteSansRobot(adresse(hote))) return non("robots");
    if (interne(adresse(hote))) return non("interne");
    if (net.isIP(hote)) return { adresses: [hote] };
    let r;
    try { r = await delai(Promise.resolve(resoudre(hote)), DELAI_CONNEXION); } catch { return non("introuvable"); }
    if (!r?.length) return non("introuvable");
    // une seule adresse interne (ou illisible) suffit à refuser le nom
    if (r.some((x) => !net.isIP(x.address) || interne(adresse(x.address)))) return non("interne");
    return { adresses: r.map((x) => x.address) };
  }

  // Les adresses vérifiées, l'une après l'autre (IPv6 injoignable → IPv4) : toujours une adresse IP, donc aucune résolution.
  async function joindre(adresses, port, client) {
    for (const [i, ip] of adresses.slice(0, 8).entries()) {
      if (client.destroyed) break;
      const s = suivre(net.connect({ host: ip, port }));
      const ok = await new Promise((fini) => {
        const t = setTimeout(() => fini(false), i < adresses.length - 1 ? DELAI_CONNEXION / 2 : DELAI_CONNEXION);
        s.once("connect", () => { clearTimeout(t); fini(true); });
        s.once("close", () => { clearTimeout(t); fini(false); });
      });
      if (ok && !client.destroyed) { s.setTimeout(DELAI_INACTIF, () => s.destroy()); return s; }
      s.destroy();
    }
    return null;
  }

  // « hôte:port » ou adresse absolue → nom normalisé par le même analyseur que la vérification
  function cible(texte) {
    try {
      const u = new URL(texte);
      return { u, hote: u.hostname.toLowerCase().replace(/^\[|\]$/g, ""), port: +(u.port || 80) };
    } catch { return null; }
  }

  // tuyau dans les deux sens, coupé des deux côtés dès que l'un tombe ou reste inactif
  function relier(client, serveur, tete) {
    client.setTimeout(DELAI_INACTIF, () => client.destroy());
    client.once("close", () => serveur.destroy());
    serveur.once("close", () => client.destroy());
    if (tete?.length) serveur.write(tete);
    client.pipe(serveur);
    serveur.pipe(client);
  }
  const fermerAvec = (s, code) => s.end(`HTTP/1.1 ${code}\r\nContent-Length: 0\r\nConnection: close\r\nX-Jobolino-Garde: 1\r\n\r\n`);

  async function tunnel(req, client, tete) { // CONNECT : https et WebSocket
    const c = /^[^\s/?#@\\]+:\d+$/.test(req.url) ? cible("http://" + req.url) : null;
    if (!c) return fermerAvec(client, "400 Bad Request");
    const port = +req.url.slice(req.url.lastIndexOf(":") + 1); // l'analyseur efface « :80 »
    const v = await verifier(c.hote, port);
    if (v.raison) return fermerAvec(client, "403 Forbidden");
    const serveur = await joindre(v.adresses, port, client);
    if (!serveur) return fermerAvec(client, "502 Bad Gateway");
    client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    relier(client, serveur, tete);
  }

  async function simple(req, res) { // http en clair : adresse absolue dans la ligne de requête
    const repondre = (code, corps = "") => {
      if (res.destroyed || res.headersSent) return res.destroy();
      res.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-jobolino-garde": "1", connection: "close" }).end(corps);
    };
    const c = /^http:\/\//i.test(req.url) ? cible(req.url) : null;
    if (!c) return repondre(400);
    const v = await verifier(c.hote, c.port);
    if (v.raison) return repondre(403, v.raison === "robots" ? PAGE_SANS_ROBOT : "<!doctype html><meta charset=utf-8><p>Jobolino n'ouvre pas cette adresse.</p>");
    const socket = await joindre(v.adresses, c.port, req.socket);
    if (!socket) return repondre(502);
    const entetes = filtrer(req.rawHeaders), sans = [];
    for (let i = 0; i < entetes.length; i += 2) if (entetes[i].toLowerCase() !== "host") sans.push(entetes[i], entetes[i + 1]);
    const chemin = req.url.replace(/^http:\/\/[^/?#]*/i, "").replace(/#.*$/, "");
    let amont;
    try {
      amont = http.request({
        createConnection: () => socket, method: req.method, path: chemin.startsWith("/") ? chemin : "/" + chemin,
        headers: ["Host", c.u.host, ...sans, "Connection", "close", ...(req.headers["transfer-encoding"] ? ["Transfer-Encoding", "chunked"] : [])],
      });
    } catch { socket.destroy(); return repondre(400); }
    amont.on("error", () => repondre(502));
    amont.on("upgrade", (_, s) => s.destroy());
    amont.on("response", (rep) => { // aucune redirection suivie ici : Chromium la suit et repasse par ce mandataire
      rep.on("error", () => res.destroy());
      try { res.writeHead(rep.statusCode, rep.statusMessage, filtrer(rep.rawHeaders)); } catch { return res.destroy(); }
      rep.pipe(res);
    });
    res.once("close", () => { amont.destroy(); socket.destroy(); });
    req.pipe(amont);
  }

  async function montee(req, client, tete) { // ws:// envoyé en adresse absolue
    const c = /^(http|ws):\/\//i.test(req.url) ? cible(req.url.replace(/^ws:/i, "http:")) : null;
    if (!c) return fermerAvec(client, "400 Bad Request");
    const v = await verifier(c.hote, c.port);
    if (v.raison) return fermerAvec(client, "403 Forbidden");
    const serveur = await joindre(v.adresses, c.port, client);
    if (!serveur) return fermerAvec(client, "502 Bad Gateway");
    const entetes = filtrer(req.rawHeaders), lignes = [`${req.method} ${req.url.replace(/^(http|ws):\/\/[^/?#]*/i, "") || "/"} HTTP/1.1`, "Host: " + c.u.host];
    for (let i = 0; i < entetes.length; i += 2) if (entetes[i].toLowerCase() !== "host") lignes.push(`${entetes[i]}: ${entetes[i + 1]}`);
    lignes.push("Connection: Upgrade", "Upgrade: " + req.headers.upgrade);
    serveur.write(lignes.join("\r\n") + "\r\n\r\n", "latin1");
    relier(client, serveur, tete);
  }

  const proxy = http.createServer((req, res) => { req.on("error", () => {}); res.on("error", () => {}); simple(req, res).catch(() => res.destroy()); });
  proxy.on("connection", suivre);
  proxy.on("connect", (req, s, tete) => { tunnel(req, s, tete).catch(() => s.destroy()); });
  proxy.on("upgrade", (req, s, tete) => { montee(req, s, tete).catch(() => s.destroy()); });
  proxy.on("clientError", (_, s) => s.destroy());
  await new Promise((ok, non) => { proxy.once("error", non); proxy.listen(0, "127.0.0.1", ok); });
  proxy.on("error", () => {});
  return {
    port: proxy.address().port,
    refus,
    fermer: () => new Promise((ok) => { proxy.close(() => ok()); for (const s of prises) s.destroy(); }),
  };
}
