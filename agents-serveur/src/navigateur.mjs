// Coach+ : le navigateur de l'agent (Playwright, Chromium sans écran).
// Lit la page sous forme de texte (champs numérotés) et exécute les actions décidées par Claude.
// Les garde-fous sont ici, dans le code : ils ne dépendent pas de ce que Claude décide.

import { chromium, request } from "playwright";
import dns from "node:dns/promises";
import net from "node:net";
import { ouvrirProxy, PAGE_SANS_ROBOT } from "./garde-proxy.mjs";
import fs from "node:fs";

// Leurs conditions d'utilisation interdisent les robots : l'agent n'y ouvre rien et n'y remplit JAMAIS un formulaire, même
// après « Prends la main ». Il cherche l'offre sur le site de l'employeur (site-employeur.mjs), sinon la personne envoie.
const SANS_ROBOT = /(^|\.)(indeed|glassdoor|monster|linkedin)\.((com|co)(\.[a-z]{2})?|[a-z]{2})$|(^|\.)(hellowork|meteojob|jobteaser|welcometothejungle)\.(com|fr)$|(^|\.)(apec|cadremploi)\.fr$|(^|\.)lnkd\.in$/i;
/** Les mêmes, à écarter de la recherche web. */
export const DOMAINES_SANS_ROBOT = ["indeed.com", "indeed.fr", "linkedin.com", "hellowork.com", "apec.fr", "cadremploi.fr", "welcometothejungle.com", "meteojob.com", "glassdoor.com", "glassdoor.fr", "jobteaser.com", "monster.com", "monster.fr"];
// Sites où l'on ne peut rien envoyer sans le compte de la personne : elle se connecte (« Prends la main »), puis l'agent continue.
const SITES_COMPTE = [/(^|\.)francetravail\.fr$/i, /(^|\.)pole-emploi\.fr$/i];
// Défis « je ne suis pas un robot » visibles : on ne les résout jamais.
const CAPTCHA = /recaptcha\/(api2|enterprise)\/bframe|hcaptcha\.com\/.*(challenge|hcaptcha\.html#frame=challenge)|challenges\.cloudflare\.com|arkoselabs|funcaptcha|geo\.captcha-delivery\.com/i;

export const siteACompte = (url) => { try { const h = new URL(url).hostname; return SITES_COMPTE.some((r) => r.test(h)); } catch { return false; } };
// Adresses IP qui ne sont pas l'Internet public. IPv4 : réseaux privés, boucle locale, CGNAT, lien local, réservés, multicast.
// IPv6 : seul 2000::/3 est public ; on en retire les formes qui cachent une adresse IPv4 (6to4, Teredo) et les réservés.
// Tout le reste est donc refusé : ::, ::1, ::ffff:x (IPv4 mappée), 64:ff9b::, fc00::/7 (fdaa:: de Fly), fe80::, ff00::…
const liste = (type, reseaux) => { const l = new net.BlockList(); for (const [a, n] of reseaux) l.addSubnet(a, n, type); return l; };
const PRIVEES4 = liste("ipv4", [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]]);
const PUBLIQUES6 = liste("ipv6", [["2000::", 3]]);
const RESERVEES6 = liste("ipv6", [["2001::", 32], ["2001:2::", 48], ["2001:10::", 28], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]]);
export function ipInterne(ip) {
  const famille = net.isIP(ip);
  if (famille === 4) return PRIVEES4.check(ip, "ipv4");
  if (famille !== 6 || ip.includes("%")) return true;
  return !PUBLIQUES6.check(ip, "ipv6") || RESERVEES6.check(ip, "ipv6");
}
export function adresseInterne(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "data:" || u.protocol === "blob:" || u.protocol === "about:") return false;
    if (u.protocol !== "http:" && u.protocol !== "https:") return true;
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, ""); // « localhost. » = localhost
    if (!h || h === "localhost" || /\.(localhost|internal|local|flycast|home\.arpa)$/.test(h)) return true;
    if (net.isIP(h)) return ipInterne(h); // l'analyseur d'adresse a déjà remis 0x7f.1, 2130706433… en 127.0.0.1
    return /^\d+$/.test(h) || /^0x/i.test(h); // adresses écrites en un seul nombre
  } catch { return true; }
}
// Garde renforcée (jugement du 23/12/2026) : un nom d'apparence publique peut pointer vers une adresse interne
// (DNS vers 127.0.0.1 ou fdaa:: du réseau privé de Fly). On résout le nom et on vérifie chaque adresse IP obtenue.
const cacheDns = new Map();
export async function hoteInterne(url, resoudre = (h) => dns.lookup(h, { all: true, verbatim: true })) {
  if (adresseInterne(url)) return true;
  let u; try { u = new URL(url); } catch { return true; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false; // data:, blob:, about: (déjà triés par adresseInterne)
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h.includes(":") || /^\d+\.\d+\.\d+\.\d+$/.test(h)) return false; // adresse IP écrite telle quelle : déjà vérifiée
  const c = cacheDns.get(h);
  if (c && c.t > Date.now() - 60000) return c.v;
  let v;
  // nom introuvable ou sans adresse : refusé (2e passe du 23/12/2026), le navigateur pourrait le résoudre autrement
  let panne = false;
  try { const r = await resoudre(h); v = !r.length || r.some((x) => ipInterne(String(x.address))); } catch { v = true; panne = true; }
  if (!panne) cacheDns.set(h, { v, t: Date.now() }); // une panne DNS passagère n'est pas gardée en mémoire
  return v;
}
// Une redirection rendue au navigateur est suivie SANS repasser par context.route : toute la chaîne doit être vue ici.
// Chaque requête est faite par la garde sans suivre la redirection, et chaque destination est vérifiée.
// - Page ou cadre : le navigateur reçoit un renvoi (nouvelle requête, donc revérifiée ici) : l'adresse affichée reste la vraie.
// - Le reste (et les renvois 307/308 d'un formulaire, qui gardent les données) : la garde suit la chaîne et rend la réponse finale.
// 2e passe du 23/12/2026 : TOUS les types (scripts, feuilles de style, polices…) ; avant, seuls quelques-uns l'étaient.
const SAUTS_MAX = 10;
// CORS (3e passe du 24/12/2026) : route.fulfill ajoute lui-même l'autorisation CORS quand le serveur n'en met pas, et
// route.fetch joint les cookies du contexte : une page piégée lisait alors la page connectée d'un autre site.
// - on n'envoie que les cookies que le navigateur aurait envoyés (en-tête de sa requête, vide s'il n'y en a pas) ;
// - sans autorisation du serveur, on en pose une qui ne correspond à rien (Playwright n'ajoute alors pas la sienne) ;
// - Playwright répond seul « oui » à la requête préalable (OPTIONS) : on la refait nous-mêmes au vrai serveur.
const AUCUNE_ORIGINE = "https://refus.invalid";
const origineDe = (u) => new URL(u).origin;
// en-têtes ajoutés par le navigateur ou sans requête préalable ; tout autre en-tête vient de la page
const ENTETES_LIBRES = /^(accept|accept-encoding|accept-language|content-language|content-length|user-agent|referer|origin|cookie|host|connection|cache-control|pragma|range|dnt|priority|sec-.*)$/;
async function prealableAccepte(route, entetes, origine, options) {
  const req = route.request(), methode = req.method();
  const autres = Object.keys(entetes).filter((k) => !ENTETES_LIBRES.test(k) && !(k === "content-type" && /^\s*(application\/x-www-form-urlencoded|multipart\/form-data|text\/plain)\s*(;|$)/i.test(entetes[k])));
  const simple = /^(GET|HEAD|POST)$/.test(methode);
  if (simple && !autres.length) return true;
  const avecCookies = !!(entetes.cookie || entetes.authorization);
  const demande = { origin: origine, accept: "*/*", cookie: "", "access-control-request-method": methode };
  if (autres.length) demande["access-control-request-headers"] = autres.sort().join(",");
  // requête préalable : toujours à part, ses Set-Cookie ne sont jamais gardés
  const r = await (await isole(req, options)).fetch(req.url(), { method: "OPTIONS", headers: demande, maxRedirects: 0 });
  const h = r.headers();
  if (!r.ok() || !autorise(h, origine, !!entetes.cookie)) return false;
  const liste = (v) => String(v || "").split(",").map((x) => x.trim().toLowerCase());
  const methodes = liste(h["access-control-allow-methods"]), noms = liste(h["access-control-allow-headers"]);
  const joker = (l) => !avecCookies && l.includes("*");
  if (!simple && !methodes.includes(methode.toLowerCase()) && !joker(methodes)) return false;
  return autres.every((n) => noms.includes(n) || (n !== "authorization" && joker(noms)));
}
// Le serveur laisse-t-il cette origine lire sa réponse ?
function autorise(h, origine, avecCookies) {
  const acao = h["access-control-allow-origin"];
  if (avecCookies) return acao === origine && h["access-control-allow-credentials"] === "true";
  return acao === "*" || acao === origine;
}
const sauts = new WeakMap(); // page → nombre de renvois de suite
// Cookies posés par les réponses (tour 4 du 24/12/2026). route.fetch range les Set-Cookie dans le pot du contexte SANS appliquer
// SameSite : une simple image d'un autre site déconnectait la personne, ou installait le compte d'un inconnu. Seules la page
// principale et les requêtes de même origine (cadres compris) passent par route.fetch. Tout le reste part par un contexte de
// requêtes à part, avec les seuls cookies que le navigateur avait joints ; sa réponse est rendue au navigateur, qui applique
// lui-même SameSite aux Set-Cookie (SameSite=None et sous-domaines du même site restent posés).
const isoles = new WeakMap(); // contexte du navigateur → contexte de requêtes à part
function isole(req, options) {
  const contexte = req.frame().page().context();
  if (!isoles.has(contexte)) {
    const p = request.newContext(options);
    isoles.set(contexte, p);
    contexte.once("close", () => p.then((c) => c.dispose()).catch(() => {}));
  }
  return isoles.get(contexte);
}
function aDroitAuPot(req, ici) {
  try {
    const navigation = req.isNavigationRequest();
    let f = req.frame();
    if (navigation) { f = f.parentFrame(); if (!f) return true; } // la page principale elle-même
    const o = origineDe(ici), ref = req.headers().referer;
    if (!navigation && ref && origineDe(ref) !== o) return false;
    for (; f; f = f.parentFrame()) if (origineDe(f.url()) !== o) return false;
    return true;
  } catch { return false; }
}
// Cookies d'un saut suivi à part (tour 5) : ceux que le navigateur aurait joints, plus ceux posés par les sauts d'avant.
// « Même site » : même protocole, même nom ou sous-domaine (prudent : au doute, les cookies Lax et Strict ne partent pas).
const memeSite = (a, b) => { const x = new URL(a), y = new URL(b); return x.protocol === y.protocol && (x.hostname === y.hostname || x.hostname.endsWith("." + y.hostname) || y.hostname.endsWith("." + x.hostname)); };
function contexteDeSite(req, ici) {
  try {
    let f = req.frame(); if (req.isNavigationRequest()) f = f.parentFrame();
    for (; f; f = f.parentFrame()) if (!memeSite(f.url(), ici)) return false;
    return true;
  } catch { return false; }
}
// Set-Cookie d'un saut : gardé pour la suite de la même chaîne, vers la même origine seulement
function noter(recus, ici, brut) {
  const o = origineDe(ici), m = recus.get(o) || new Map();
  for (const ligne of String(brut || "").split("\n")) {
    const [paire, ...reste] = ligne.split(";"), i = paire.indexOf("=");
    if (i < 1) continue;
    const a = new Map(reste.map((x) => { const [k, ...v] = x.split("="); return [k.trim().toLowerCase(), v.join("=").trim()]; }));
    const perime = (a.has("max-age") && +a.get("max-age") <= 0) || (!a.has("max-age") && Date.parse(a.get("expires")) < Date.now());
    m.set(paire.slice(0, i).trim(), { paire: perime ? "" : paire.trim(), chemin: a.get("path") || "/", partout: /^none$/i.test(a.get("samesite") || "") });
  }
  recus.set(o, m);
}
// Le navigateur joindrait-il ses cookies à ce saut (et accepterait-il donc son Set-Cookie) ?
function permisDuSaut(req, origine, ici) {
  const joints = !!req.headers().cookie;
  if (origineDe(ici) === origineDe(req.url())) return joints;
  const script = req.resourceType() === "fetch" || req.resourceType() === "xhr";
  return script ? joints && origine !== origineDe(req.url()) : !req.headers().origin;
}
async function cookiesDuSaut(req, origine, ici, recus) {
  const joints = String(req.headers().cookie || "").split(/;\s*/).filter(Boolean);
  const depart = origineDe(ici) === origineDe(req.url()), local = contexteDeSite(req, ici);
  // Même origine que la demande : seulement si le navigateur en avait joint (sinon peut-être « credentials: omit »).
  // Autre origine : un fetch ou XHR qui joignait déjà ses cookies à un autre site (include), ou un chargement sans CORS
  // (image, script…) dont la page ne lit pas la réponse.
  const permis = permisDuSaut(req, origine, ici);
  const envoi = new Map();
  if (permis) for (const c of await req.frame().page().context().cookies(ici)) {
    const paire = c.name + "=" + c.value;
    if ((depart && joints.includes(paire)) || (!c.partitionKey && (c.sameSite === "None" ? c.secure : local))) envoi.set(c.name, paire);
  }
  for (const [nom, c] of recus.get(origineDe(ici)) || []) {
    if (!(local || c.partout) || !new URL(ici).pathname.startsWith(c.chemin)) continue;
    if (c.paire) envoi.set(nom, c.paire); else envoi.delete(nom);
  }
  return [...envoi.values()].join("; ");
}
// interne : la vérification d'adresse. Seul l'essai test/essai-garde-cors.mjs en passe une autre (ses deux ports locaux).
export const creerGarde = (interne, optionsIsole) => async function garde(route) {
  const req = route.request(), url = req.url();
  if (await interne(url)) return route.abort("blockedbyclient");
  if (!/^https?:/i.test(url)) return route.continue();
  // médias et flux (vidéo, EventSource) : ne se lisent pas d'un bloc, leurs redirections ne pourraient pas être vérifiées ;
  // l'agent n'en a pas besoin pour remplir un formulaire
  if (req.resourceType() === "media" || req.resourceType() === "eventsource") return route.abort("blockedbyclient");
  const navigation = req.isNavigationRequest();
  // site qui interdit les robots : aucune page ne lui est demandée ; l'agent voit cette adresse et s'arrête
  if (navigation && siteSansRobot(url)) return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE_SANS_ROBOT });
  const script = req.resourceType() === "fetch" || req.resourceType() === "xhr";
  const origine = req.headers().origin || origineDe(url); // origine de la page qui demande (sans en-tête : même origine)
  let ici = url, methode = req.method(), corps, rep, ailleurs = false;
  const poses = []; // Set-Cookie reçus à part, de l'adresse demandée elle-même : au navigateur de juger
  let aPart = false; // dernière réponse reçue par le contexte à part
  let avecCookies = false; // le dernier saut est parti avec des cookies
  const recus = new Map(); // Set-Cookie des sauts de cette chaîne, par origine
  try {
    if (script && origine !== origineDe(url) && !(await prealableAccepte(route, req.headers(), origine, optionsIsole))) return route.abort("accessdenied");
  } catch { return route.abort("failed"); }
  for (let n = 0; ; n++) {
    try {
      const entetes = { ...req.headers() };
      // "" compte comme un en-tête présent : Playwright n'ajoute alors pas les cookies du contexte (prouvé par essai-garde-cors)
      entetes.cookie = entetes.cookie || "";
      if (n) {
        delete entetes.host; // saut suivant : en-têtes du nouveau domaine
        if (!corps) { delete entetes["content-length"]; delete entetes["content-type"]; }
        if (origineDe(ici) !== origineDe(url)) delete entetes.authorization;
        if (script && origineDe(ici) !== origine) entetes.origin = origine;
      }
      // Hors navigation, une requête partie sans cookie peut être « credentials: omit », même depuis le site lui-même : route.fetch
      // rangerait quand même son Set-Cookie (session anonyme à la place de la vraie). À part, le navigateur décide.
      aPart = (!navigation && !req.headers().cookie) || !aDroitAuPot(req, ici);
      if (n) {
        if (aPart) entetes.cookie = await cookiesDuSaut(req, origine, ici, recus);
        else if (origineDe(ici) !== origineDe(url)) {
          // Saut vers une autre origine : les cookies que le navigateur y aurait joints (sans eux, le site offrirait une
          // session anonyme que route.fetch rangerait). S'il les aurait joints, route.fetch range aussi son Set-Cookie,
          // comme le navigateur (jeton renouvelé, retour de connexion) ; sinon le saut part à part.
          entetes.cookie = await cookiesDuSaut(req, origine, ici, recus);
          aPart = !permisDuSaut(req, origine, ici);
        }
        else if (entetes.cookie && origine === origineDe(url)) delete entetes.cookie; // page du même site : cookies à jour (posés par la redirection)
      }
      avecCookies = !!entetes.cookie;
      if (aPart) {
        const donnees = n ? corps : req.postDataBuffer();
        rep = await (await isole(req, optionsIsole)).fetch(ici, { method: methode, headers: entetes, ...(donnees ? { data: donnees } : {}), maxRedirects: 0 });
      } else rep = await route.fetch(n ? { url: ici, method: methode, headers: entetes, ...(corps ? { postData: corps } : {}), maxRedirects: 0 } : { headers: entetes, maxRedirects: 0 });
    } catch { return route.abort("failed"); }
    if (aPart) noter(recus, ici, rep.headers()["set-cookie"]);
    // (un Set-Cookie d'une autre adresse, rendu ici, serait posé sur l'adresse demandée : il est jeté)
    if (aPart && origineDe(ici) === origineDe(url) && rep.headers()["set-cookie"]) poses.push(rep.headers()["set-cookie"]);
    const code = rep.status(), loc = code >= 300 && code < 400 ? rep.headers()["location"] : "";
    if (!loc) break;
    let cible; try { cible = new URL(loc, ici).href; } catch { return route.abort("blockedbyclient"); }
    if (!/^https?:/i.test(cible) || (await interne(cible))) return route.abort("blockedbyclient");
    if (n >= SAUTS_MAX) return route.abort("failed");
    const garde = code === 307 || code === 308;
    if (navigation && !(garde && methode !== "GET")) {
      const page = req.frame().page(), k = (sauts.get(page) || 0) + 1;
      if (k > SAUTS_MAX) { sauts.delete(page); return route.abort("failed"); }
      sauts.set(page, k);
      const js = JSON.stringify(cible).replace(/</g, "\\u003c");
      return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", headers: { "cache-control": "no-store", ...(poses.length ? { "set-cookie": poses.join("\n") } : {}) }, body: `<!doctype html><script>location.replace(${js})</script>` });
    }
    if (!garde && methode !== "GET" && methode !== "HEAD") { methode = "GET"; corps = undefined; }
    else if (methode !== "GET" && methode !== "HEAD") corps = req.postDataBuffer() || undefined;
    // 307/308 d'un formulaire ou d'un envoi vers une autre origine : refusé (les données partiraient ailleurs)
    if (methode !== "GET" && methode !== "HEAD" && origineDe(cible) !== origineDe(url)) return route.abort("blockedbyclient");
    if (origineDe(cible) !== origine) ailleurs = true;
    ici = cible;
  }
  const h = { ...rep.headers() };
  if (aPart || origineDe(ici) !== origineDe(url)) delete h["set-cookie"];
  if (poses.length) h["set-cookie"] = poses.join("\n");
  if (navigation) { sauts.delete(req.frame().page()); return route.fulfill({ response: rep, headers: h }); }
  // redirection suivie vers une autre origine : le navigateur croit lire l'adresse de départ, la garde applique donc CORS
  // (avec cookies, le serveur doit autoriser cette origine nommément, comme le navigateur l'exigerait)
  if (script && ailleurs && !autorise(h, origine, avecCookies && origineDe(ici) !== origine)) return route.abort("accessdenied");
  if (req.headers().origin && origine !== origineDe(url) && !h["access-control-allow-origin"])
    return route.fulfill({ response: rep, headers: { ...h, "access-control-allow-origin": AUCUNE_ORIGINE } });
  return route.fulfill({ response: rep, headers: h });
};
export const garderReseau = creerGarde(hoteInterne);
// Garde (contrôle de sécurité du 21/12/2026) : l'adresse d'un fichier vient des données de la personne. Le serveur ne télécharge
// que des liens signés du stockage Supabase, dans le dossier de CETTE personne (fichiers/<owner>/…) : jamais le CV d'un autre
// compte, ni une adresse interne de l'hébergeur.
export function lienFichierAutorise(url, owner) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && /\.supabase\.co$/i.test(u.hostname) && !u.username && !u.password
      && decodeURIComponent(u.pathname).startsWith(`/storage/v1/object/sign/fichiers/${owner}/`) && !decodeURIComponent(u.pathname).includes("..");
  } catch { return false; }
}

export const siteSansRobot = (url) => { try { return SANS_ROBOT.test(new URL(url).hostname.replace(/\.+$/, "")); } catch { return false; } };
/* Sites d'annonces (26/12/2026, règle de Tullio, pour TOUTES les sources) : ils servent à REPÉRER une offre, jamais à postuler.
   L'agent ne les ouvre pas. Liste : sites sans robots, sites à compte, Jooble, et les plateformes de plateformes.json,
   sauf les employeurs (agences d'intérim, INRAE) chez qui on postule vraiment. */
const EMPLOYEURS = new Set(["adecco", "qapa", "manpower", "randstad", "proman", "synergie", "crit", "temporis", "expectra", "inrae-jobs"]);
const ANNONCES = JSON.parse(fs.readFileSync(new URL("./plateformes.json", import.meta.url), "utf8")).flatMap((p) => {
  if (EMPLOYEURS.has(p.id) || !p.alerte_url) return [];
  return [{ hote: new URL(p.alerte_url).hostname.replace(/^(www|help|helpcenter|fr|candidat)\./, ""), nom: p.nom.replace(/\s*\(.*\)\s*/g, "") }];
});
const AUTRES_ANNONCES = /(^|\.)(jooble\.org|adzuna\.(fr|com)|optioncarriere\.com|jobrapido\.com|trovit\.(fr|com)|talent\.com|jobijoba\.com)$/;
const hoteDe = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/\.+$/, ""); } catch { return ""; } };
const plateformeDe = (h) => ANNONCES.find((p) => h === p.hote || h.endsWith("." + p.hote));
export const siteDAnnonces = (url) => { const h = hoteDe(url); return !!h && (siteSansRobot(url) || siteACompte(url) || AUTRES_ANNONCES.test(h) || !!plateformeDe(h)); };
/* 30/12/2026 (passe) : offre reçue par mail d'un site que personne ne connaît (alertes.mjs) : n'importe qui peut écrire un tel mail.
   Il sert à repérer l'offre, comme un site d'annonces : jamais d'identité ni de CV donnés à ce site. */
const MARQUE_INCONNU = " (alerte par mail)";
export const sourceInconnue = (domaine) => domaine + MARQUE_INCONNU;
// liens = ceux venus du mail : leur site n'est pas plus sûr que l'expéditeur, même sur un autre domaine (lien de suivi, redirection)
export const siteInconnu = (source, url, liens = []) => {
  const s = String(source || ""), h = hoteDe(url); if (!h || !s.endsWith(MARQUE_INCONNU)) return false;
  const d = s.slice(0, -MARQUE_INCONNU.length).trim().toLowerCase();
  return h === d || h.endsWith("." + d) || liens.some((l) => l && hoteDe(l) === h);
};
/** Le nom à dire à la personne. */
export const nomSiteDAnnonces = (url) => { const h = hoteDe(url); return siteACompte(url) ? "France Travail" : plateformeDe(h)?.nom || (/(^|\.)jooble\.org$/.test(h) ? "Jooble" : "ce site d'annonces"); };

// etatSession : cookies gardés des connexions faites par la personne (« Prends la main »), pour ne plus les lui redemander
/** Chromium seul (sans page), pour fabriquer les PDF avec le code de l'appli (pdf.mjs). */
export const lancerChromium = () => chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });

// Avec le mandataire (garde-proxy.mjs), context.route ne fait plus que trier : Chromium fait lui-même ses requêtes.
// Attention : dès qu'une route existe, Playwright répond seul « oui » aux requêtes préalables CORS (OPTIONS) : la demande
// est donc faite ici au vrai serveur, comme dans l'ancienne garde (prealableAccepte), à travers le mandataire.
// LIMITE connue : la requête préalable d'une REDIRECTION (que la route ne voit pas) reçoit toujours ce « oui » automatique.
export const creerFiltre = (interne, optionsIsole) => async function filtre(route) {
  const req = route.request(), url = req.url();
  if (!/^(https?|data|blob|about):/i.test(url)) return route.abort("blockedbyclient");
  if (!/^https?:/i.test(url)) return route.continue();
  if (req.resourceType() === "media" || req.resourceType() === "eventsource") return route.abort("blockedbyclient");
  if (req.isNavigationRequest() && siteSansRobot(url)) return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE_SANS_ROBOT });
  if (await interne(url)) return route.abort("blockedbyclient");
  if (req.resourceType() === "fetch" || req.resourceType() === "xhr") {
    const origine = req.headers().origin;
    try {
      if (origine && origine !== origineDe(url) && !(await prealableAccepte(route, req.headers(), origine, optionsIsole))) return route.abort("accessdenied");
    } catch { return route.abort("failed"); }
  }
  return route.continue();
};

// Redirection suivie par Chromium vers un site sans robots : le mandataire la refuse (context.route ne la voit pas). On ouvre
// alors cette adresse, pour que la route rende la page « interdit les robots » : l'agent voit la vraie adresse et s'arrête.
const renvois = new WeakMap(); // page → cette ouverture, en cours ou finie
/** Après un page.goto raté : true si c'était un renvoi vers un site sans robots, maintenant affiché. */
export async function renvoiSansRobot(page) {
  const r = renvois.get(page);
  renvois.delete(page);
  return r ? r : false;
}
async function montrer(page, url) {
  for (let n = 0; n < 4; n++) {
    await page.waitForTimeout(100 + n * 200); // la page d'erreur du navigateur s'installe d'abord
    try { await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 }); return true; } catch {}
  }
  return false;
}
function suivreRenvois(context) {
  context.on("requestfailed", (r) => {
    try {
      if (!r.isNavigationRequest() || !r.redirectedFrom() || !siteSansRobot(r.url()) || r.frame().parentFrame()) return;
      const page = r.frame().page();
      renvois.set(page, montrer(page, r.url()).catch(() => false));
    } catch {}
  });
}

// essai : réservé à test/essai-garde-proxy.mjs (résolveur et vérification d'adresse factices, certificat autosigné)
export async function ouvrirNavigateur(etatSession, essai = {}) {
  // (Seul l'essai local, qui imite un site sur 127.0.0.1, coupe toute garde : variable AGENTS_ESSAI_LOCAL=1.)
  const libre = process.env.AGENTS_ESSAI_LOCAL === "1";
  // TEMPORAIRE (30/12/2026) : AGENTS_GARDE=ancienne garde l'ancienne garde (requêtes refaites par Node), le temps de
  // comparer les deux depuis le serveur. À retirer ensuite, avec creerGarde et test/essai-garde-cors.mjs.
  const ancienne = !libre && process.env.AGENTS_GARDE === "ancienne";
  const proxy = libre || ancienne ? null : await ouvrirProxy({ resoudre: essai.resoudre, interne: essai.interne });
  const server = proxy && "http://127.0.0.1:" + proxy.port;
  let browser;
  try {
    browser = await chromium.launch({
      args: ["--no-sandbox", "--disable-dev-shm-usage", ...(proxy ? [
        "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", // Chromium ne résout rien lui-même
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp", // WebRTC : rien en UDP hors du mandataire
        "--disable-quic",
      ] : [])],
      // « <-loopback> » : localhost et 127.0.0.1 passent AUSSI par le mandataire (par défaut Chromium les joint en direct)
      ...(proxy ? { proxy: { server, bypass: "<-loopback>" } } : {}),
    });
  } catch (e) { await proxy?.fermer(); throw e; }
  if (proxy) browser.on("disconnected", () => proxy.fermer());
  const context = await browser.newContext({
    locale: "fr-FR", timezoneId: "Europe/Paris", viewport: { width: 1280, height: 900 },
    ...(etatSession ? { storageState: etatSession } : {}),
    acceptDownloads: false, permissions: [],
    serviceWorkers: "block", // un service worker passerait à côté de context.route
    ...essai.contexte,
  });
  context.setDefaultTimeout(15000);
  // Garde (contrôle de sécurité du 21/12/2026) : le lien de l'offre vient des données de la personne. Le navigateur ne va jamais
  // vers le réseau interne de l'hébergeur (localhost, adresses privées, *.internal) ni vers autre chose que http(s).
  if (!libre) {
    await context.route("**/*", ancienne ? garderReseau : creerFiltre(essai.interne || adresseInterne, { proxy: { server }, ...essai.contexte }));
    if (proxy) suivreRenvois(context);
    // WebSocket : ne passe pas par context.route ; même vérification de l'adresse (ws → http pour la vérifier)
    await context.routeWebSocket(/.*/, async (ws) => {
      const http = ws.url().replace(/^ws(s?):/i, "http$1:");
      if (!/^https?:/i.test(http) || (await (essai.interne || hoteInterne)(http))) return ws.close({ code: 1008, reason: "bloqué" });
      ws.connectToServer();
    });
  }
  // Jamais de paiement, jamais de pop-up de permission
  const page = await context.newPage();
  return { browser, context, page, proxy };
}

// Script injecté dans chaque cadre : numérote les éléments utiles et renvoie une description compacte.
const LIRE = (prefixe) => {
  const vis = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && (s.opacity !== "0" || el.matches('input[type="checkbox"], input[type="radio"]')); }; // Workday : la vraie case est transparente, posée sous un dessin
  const txt = (s, n = 140) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
  const labelDe = (el) => {
    let l = el.getAttribute("aria-label") || "";
    if (!l && el.id) { const lb = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (lb) l = lb.innerText; }
    if (!l) { const lb = el.closest("label"); if (lb) l = lb.innerText; }
    if (!l && el.getAttribute("aria-labelledby")) l = el.getAttribute("aria-labelledby").split(/\s+/).map((i) => document.getElementById(i)?.innerText || "").join(" ");
    if (!l) { const f = el.closest("fieldset"); const lg = f && f.querySelector("legend"); if (lg) l = lg.innerText; }
    if (!l) { // texte juste avant le champ (formulaires sans <label>)
      let p = el.previousElementSibling, n = 0; while (p && n < 3 && !txt(p.innerText)) { p = p.previousElementSibling; n++; }
      if (p) l = p.innerText; else if (el.parentElement) { const pp = el.parentElement.previousElementSibling; if (pp) l = pp.innerText; }
    }
    return txt(l || el.getAttribute("placeholder") || el.getAttribute("name") || el.getAttribute("title") || "");
  };
  const out = []; let n = 0;
  const els = document.querySelectorAll('input, textarea, select, button, a[href], [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="combobox"], [role="option"], [contenteditable="true"]');
  for (const el of els) {
    const type = (el.getAttribute("type") || "").toLowerCase();
    const fichier = el.tagName === "INPUT" && type === "file";
    if (!fichier && !vis(el)) continue;
    if (el.tagName === "INPUT" && type === "hidden") continue;
    const ref = prefixe + (++n); el.setAttribute("data-jb-ref", ref);
    const o = { ref, tag: el.tagName.toLowerCase() };
    if (type) o.type = type;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.getAttribute("contenteditable") === "true" || /combobox|checkbox|radio/.test(el.getAttribute("role") || "")) {
      o.label = labelDe(el);
      if (el.required || el.getAttribute("aria-required") === "true") o.obligatoire = true;
      if (el.tagName === "SELECT") { o.valeur = txt(el.options[el.selectedIndex]?.text, 60); o.options = [...el.options].slice(0, 40).map((x) => txt(x.text, 50)); }
      else if (type === "checkbox" || type === "radio" || /checkbox|radio/.test(el.getAttribute("role") || "")) o.coche = !!(el.checked || el.getAttribute("aria-checked") === "true");
      else if (fichier) { o.fichiers = [...(el.files || [])].map((f) => f.name); o.accepte = el.getAttribute("accept") || ""; }
      else if (type !== "password") o.valeur = txt(el.value ?? el.innerText, 80);
      if (el.disabled) o.desactive = true;
    } else {
      o.texte = txt(el.innerText || el.value || el.getAttribute("aria-label") || el.getAttribute("title"), 80);
      // liste déroulante faite d'un bouton (« Sélectionnez-en une ») : sa question est dans l'étiquette
      if (el.getAttribute("aria-haspopup") === "listbox") { o.liste = true; const q = labelDe(el); if (q && q !== o.texte) o.label = q; if (el.getAttribute("aria-required") === "true") o.obligatoire = true; }
      if (el.tagName === "A") { try { o.lien = new URL(el.href).hostname + new URL(el.href).pathname.slice(0, 50); } catch {} }
      if (!o.texte && !o.lien) { el.removeAttribute("data-jb-ref"); n--; continue; }
    }
    out.push(o);
    if (out.length >= 220) break;
  }
  const titres = [...document.querySelectorAll("h1, h2, h3, [role=alert], .error, .errors, [aria-invalid=true]")].filter(vis).slice(0, 30).map((h) => txt(h.innerText || h.getAttribute("aria-label"), 120)).filter(Boolean);
  const texte = txt(document.body ? document.body.innerText : "", 2500);
  return { elements: out, titres, texte };
};

// Lit la page principale et ses cadres (beaucoup de formulaires sont dans un iframe : Greenhouse, Lever…)
/** 31/12/2026 (tour 6) : une page muette (script qui tourne sans fin, page fermée au mauvais moment) ne bloque pas l'agent pour toujours. */
export const borne = (p, ms = 20000) => { let t; return Promise.race([p, new Promise((_, ko) => { t = setTimeout(() => ko(new Error("page muette")), ms); })]).finally(() => clearTimeout(t)); };
export async function lirePage(page) {
  const cadres = [];
  const frames = page.frames();
  let i = 0;
  for (const f of frames) {
    const url = f.url();
    if (!url || url === "about:blank" || CAPTCHA.test(url) || /recaptcha|hcaptcha|googletagmanager|doubleclick|facebook\.com\/tr/i.test(url)) continue;
    try {
      const r = await borne(f.evaluate(LIRE, f === page.mainFrame() ? "e" : `c${i}-`));
      if (f === page.mainFrame() || r.elements.length || r.titres.length || r.texte.length > 20) cadres.push({ url, ...r });
    } catch {}
    i++;
  }
  return { url: page.url(), titre: await borne(page.title()).catch(() => ""), cadres };
}

// Le site refuse le serveur (centre de données) : réponse 403 / 429 / 451 sur la page elle-même, ou page de défi / de blocage
// anti-robot (Cloudflare, Imperva) servie avec un autre code.
const statuts = new WeakMap(); // page → code HTTP de son dernier document principal
// 30/12/2026 (Arabelle Solutions, Workday) : la page répond 200 mais ses données sont refusées (429), elle reste blanche.
const donneesRefusees = new WeakSet(); // pages dont le site a refusé les données depuis leur dernière ouverture
// ce que le site n'a pas donné depuis la dernière ouverture (code, type, adresse sans paramètres) : pour comprendre une page blanche
const echecs = new WeakMap();
export const echecsDe = (page) => echecs.get(page) || [];
const noterEchec = (req, quoi) => {
  try {
    const u = new URL(req.url()), page = req.frame().page(), L = echecs.get(page) || [];
    if (L.length < 12) echecs.set(page, L.concat(`${quoi} ${req.resourceType()} ${u.host}${u.pathname}`.slice(0, 160)));
  } catch {}
};
export function suivreStatuts(context) {
  context.on("requestfailed", (r) => noterEchec(r, r.failure()?.errorText || "échec"));
  context.on("response", (r) => {
    try {
      const f = r.frame(), page = f.page();
      // x-jobolino-garde : un refus de notre mandataire n'est pas un refus du site
      if (r.request().isNavigationRequest() && !f.parentFrame()) { statuts.set(page, r.headers()["x-jobolino-garde"] ? 0 : r.status()); donneesRefusees.delete(page); echecs.delete(page); }
      else if (!f.parentFrame() && ["fetch", "xhr"].includes(r.request().resourceType()) && [403, 429, 451].includes(r.status()) && new URL(r.url()).host === new URL(page.url()).host) donneesRefusees.add(page);
      if (r.status() >= 400) noterEchec(r.request(), r.status());
    } catch {}
  });
}
// Rien à lire ni à toucher, dans la page comme dans ses cadres. Une lecture qui échoue ne compte pas comme blanche.
async function pageBlanche(page) {
  for (const f of page.frames()) {
    const vide = await borne(f.evaluate(() => !!document.body && document.body.innerText.trim().length < 20
      && ![...document.querySelectorAll("a, button, input, select, textarea, [role=button]")].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }))).catch(() => false);
    if (!vide) return false;
  }
  return true;
}
export async function siteRefuse(page) {
  if ([403, 429, 451].includes(statuts.get(page))) return true;
  if (/^(just a moment|attention required! \| cloudflare|un instant(…|\.\.\.)$|access denied \|.*used cloudflare)/i.test(await page.title().catch(() => ""))) return true;
  // page courte seulement : une vraie offre qui cite ces mots n'est pas un blocage
  const t = await borne(page.evaluate(() => (document.body ? document.body.innerText : ""))).catch(() => "");
  if (donneesRefusees.has(page) && await pageBlanche(page)) return true;
  return t.length < 1500 && /sorry, you have been blocked|pardon our interruption|incapsula incident id|verifying you are human/i.test(t);
}

// Défi captcha visible ? (le reCAPTCHA invisible, qui ne demande rien, n'est pas un défi)
export async function captchaVisible(page) {
  for (const f of page.frames()) {
    if (!CAPTCHA.test(f.url())) continue;
    try { const el = await f.frameElement(); const b = await el.boundingBox(); if (b && b.width > 120 && b.height > 120) return true; } catch {}
  }
  return false;
}

export async function champsSensibles(page) {
  for (const f of page.frames()) {
    try {
      const r = await borne(f.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        return {
          motDePasse: [...document.querySelectorAll('input[type="password"]')].some(vis),
          carte: [...document.querySelectorAll('input[autocomplete^="cc-"], input[name*="card" i], input[name*="cvv" i], input[name*="iban" i]')].some(vis),
        };
      }));
      if (r.motDePasse || r.carte) return r;
    } catch {}
  }
  return { motDePasse: false, carte: false };
}

// page → le dernier élément que l'agent a touché : la photo de « Mes agents » se cadre dessus (capture.mjs)
export const dernierChamp = new WeakMap();
async function element(page, ref) {
  if (!/^(e|c\d+-)\d+$/.test(String(ref))) throw new Error("référence inconnue");
  for (const f of page.frames()) {
    const loc = f.locator(`[data-jb-ref="${ref}"]`);
    if (await loc.count().catch(() => 0)) {
      if (siteSansRobot(page.url()) || siteSansRobot(f.url())) throw new Error("REFUSÉ : ce site interdit les robots. Termine avec bloquee / site.");
      const h = await loc.first().elementHandle({ timeout: 1000 }).catch(() => null);
      if (h) { dernierChamp.get(page)?.dispose().catch(() => {}); dernierChamp.set(page, h); await h.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" })).catch(() => {}); }
      return loc.first();
    }
  }
  throw new Error("élément introuvable (la page a peut-être changé) : relis la page");
}

// Exécute une action. Renvoie un court texte pour Claude. Les refus sont des refus du code, pas de Claude.
export async function agir(page, a, fichiers) {
  const t = a.nom, i = a.entree || {};
  if (t === "remplir") {
    const el = await element(page, i.ref);
    const type = (await el.getAttribute("type") || "").toLowerCase();
    if (type === "password") return "REFUSÉ : jamais de mot de passe. Termine avec bloquee / connexion.";
    const ac = (await el.getAttribute("autocomplete") || "") + (await el.getAttribute("name") || "");
    if (/cc-|card|cvv|iban/i.test(ac)) return "REFUSÉ : jamais de moyen de paiement. Termine avec bloquee.";
    const ce = await el.getAttribute("contenteditable");
    if (ce === "true") { await el.click(); await el.fill(String(i.texte || "")); }
    else await el.fill(String(i.texte || ""));
    // Champs à suggestions (ville, école…) : on laisse la liste s'ouvrir
    if ((await el.getAttribute("role")) === "combobox" || (await el.getAttribute("aria-autocomplete"))) await page.waitForTimeout(800);
    return "rempli";
  }
  if (t === "choisir") {
    const el = await element(page, i.ref);
    const tag = await el.evaluate((e) => e.tagName);
    if (tag === "SELECT") {
      try { await el.selectOption({ label: String(i.valeur) }); }
      catch { const opts = await el.evaluate((e) => [...e.options].map((o) => o.text.trim())); const m = opts.find((o) => o.toLowerCase().includes(String(i.valeur).toLowerCase())); if (!m) return "option introuvable. Options : " + opts.slice(0, 40).join(" | "); await el.selectOption({ label: m }); }
      return "choisi";
    }
    await el.click(); await page.waitForTimeout(600);
    const opt = page.getByRole("option", { name: String(i.valeur) }).first();
    if (await opt.count()) { await opt.click(); return "choisi dans la liste"; }
    const txtLoc = page.getByText(String(i.valeur), { exact: false }).first();
    if (await txtLoc.count()) { await txtLoc.click(); return "choisi (par le texte)"; }
    return "liste ouverte mais option introuvable : relis la page";
  }
  if (t === "cocher") {
    const el = await element(page, i.ref);
    const lab = (await el.evaluate((e) => (e.closest("label")?.innerText || e.getAttribute("aria-label") || "") + " " + (e.id ? document.querySelector(`label[for="${CSS.escape(e.id)}"]`)?.innerText || "" : ""))).toLowerCase();
    if (/newsletter|offres commerciales|marketing|partenaires|promotional|news and offers/.test(lab) && i.coche) return "REFUSÉ : pas de newsletter ni d'offres commerciales.";
    if (i.coche) await el.check({ force: true }).catch(async () => el.click());
    else await el.uncheck({ force: true }).catch(async () => el.click());
    return i.coche ? "coché" : "décoché";
  }
  if (t === "joindre") {
    const f = fichiers[i.fichier];
    if (!f) return `REFUSÉ : pas de fichier « ${i.fichier} » pour cette candidature.`;
    const el = await element(page, i.ref);
    const type = (await el.getAttribute("type") || "").toLowerCase();
    if (type === "file") { await el.setInputFiles({ name: f.nom, mimeType: "application/pdf", buffer: f.buffer }); }
    else {
      // Bouton « Importer » qui ouvre le sélecteur de fichiers
      const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 6000 }), el.click()]);
      await chooser.setFiles({ name: f.nom, mimeType: "application/pdf", buffer: f.buffer });
    }
    await page.waitForTimeout(1500);
    return `${f.nom} joint`;
  }
  if (t === "cliquer") {
    const el = await element(page, i.ref);
    const href = await el.getAttribute("href");
    if (href) { try { const u = new URL(href, page.url()); if (siteSansRobot(u.href)) return "REFUSÉ : ce lien mène à un site qui interdit les robots. Termine avec bloquee / site."; } catch {} }
    const pages = page.context().pages().length;
    await el.click({ timeout: 10000 });
    await page.waitForLoadState("domcontentloaded", { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1800);
    // Un clic qui ouvre un nouvel onglet : on continue dans le nouvel onglet
    const ctxPages = page.context().pages();
    if (ctxPages.length > pages) return { message: "nouvel onglet ouvert", nouvellePage: ctxPages[ctxPages.length - 1] };
    return "cliqué";
  }
  if (t === "attendre") { await page.waitForTimeout(Math.min(8000, Math.max(1000, (+i.secondes || 3) * 1000))); return "attendu"; }
  return "action inconnue";
}
