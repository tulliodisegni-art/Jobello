// Coach+ : « Prends la main ». Quand l'agent arrive à une connexion, une création de compte, un « je ne suis pas
// un robot » ou une question sans réponse, il garde la page ouverte sur le serveur et la personne la pilote depuis
// son téléphone. Quand elle appuie « C'est bon, continue », l'agent reprend tout seul jusqu'à l'envoi.
//
// 30/12/2026 (Tullio : « ça remplit sous la fenêtre, pas sur la fiche », image floue) : la page prend la taille exacte de
// l'écran de la personne et part à la netteté de son téléphone, avec la place de chaque champ. L'appli pose un vrai champ
// par-dessus chacun : on écrit dans la fiche, avec le clavier du téléphone. Routes « vue » et « geste ».
// (« etat », « image » et « action » restent pour les applis déjà installées.)
//
// Sécurité :
// - chaque requête porte le jeton de connexion Supabase de la personne (Authorization: Bearer …), vérifié auprès
//   de la base : seul le propriétaire de la candidature peut voir et piloter la page ;
// - l'identifiant de la main est aléatoire (128 bits) et expire au bout de 15 minutes (25 au plus si la personne remplit) ;
// - ce que la personne tape (mot de passe compris) va directement dans la page : jamais dans un journal,
//   jamais dans la consigne de Claude (la lecture de page ne lit pas les champs mot de passe), et le contenu
//   d'un champ mot de passe n'est jamais renvoyé au téléphone.

import crypto from "node:crypto";
import { siteSansRobot, captchaVisible } from "./navigateur.mjs";
import { ecranSensible } from "./capture.mjs";

export const DUREE_MAIN_MS = 15 * 60e3;
const PROLONGE_MS = 8 * 60e3, DUREE_MAX_MS = 25 * 60e3; // tant que la personne remplit, la page ne se referme pas sous ses doigts (45 min : la base croit l'agent arrêté)
const VUE_TELEPHONE = { width: 412, height: 780 }; // la page se met en version mobile pendant que la personne pilote
const TOUCHES = new Set(["Enter", "Tab", "Backspace", "Escape", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Space"]);

const mains = new Map(); // id -> { owner, action, raison, context, page, resolve, timer, jusqua, vueAvant }

/**
 * Ouvre une main pour la personne et attend qu'elle ait fini (ou que le temps soit écoulé).
 * @param {object} o { owner, action, raison, page, prevenir(main), fichiers, suivi } — prevenir écrit dans « En direct » et
 *   notifie ; fichiers = les PDF prêts { cv, lettre } ; suivi.fichiers = ceux que l'agent a déjà joints
 * @returns {Promise<{ok: boolean, envoyee?: boolean, page?: import("playwright").Page}>} envoyee : elle a envoyé elle-même
 */
export function ouvrirMain({ owner, action, raison, candId = "", page, prevenir, fichiers = {}, suivi = {} }) {
  const id = crypto.randomBytes(16).toString("hex");
  const jusqua = Date.now() + DUREE_MAIN_MS;
  return new Promise(async (resolve) => {
    const m = { id, owner, action, raison, candId, urlDepart: page.url(), context: page.context(), page, jusqua, vueAvant: page.viewportSize(), fichiers, suivi, file: Promise.resolve(), dpr: 2, version: 0, attente: 0, ouverteLe: Date.now() };
    const fermer = async (ok, envoyee = false) => {
      if (!mains.has(id)) return;
      clearTimeout(m.timer); mains.delete(id); m.attente++;
      await m.file.catch(() => {}); // un geste encore en route ne doit pas tomber pendant que l'agent travaille
      const p = pageActive(m);
      try { if (m.vueAvant) await p.setViewportSize(m.vueAvant); } catch {}
      p0.off("request", soumis); m.context.off("page", brancher); m.context.pages().forEach((x) => x.off("filechooser", choisir));
      resolve(ok ? { ok: true, envoyee, page: p } : { ok: false, page: p }); // fermée sans finir : c'est cette page-là qui dit si c'est parti
    };
    m.fermer = fermer;
    // formulaire validé par la personne (« Suivant », « Se connecter ») : voir passe()
    const p0 = page, soumis = (r) => { if (r.isNavigationRequest() && r.method() === "POST" && r.frame() === p0.mainFrame()) m.soumis = true; };
    page.on("request", soumis);
    // le site ouvre lui-même un choix de fichier (« Parcourir », zone de dépôt) : l'appli propose le CV ou la lettre
    const choisir = (c) => { m.choix = c; }, brancher = (x) => x.on("filechooser", choisir);
    m.context.pages().forEach(brancher); m.context.on("page", brancher);
    const debut = Date.now();
    const minuter = () => { clearTimeout(m.timer); m.timer = setTimeout(() => fermer(false), m.jusqua - Date.now()); };
    m.prolonger = () => { const j = Math.min(debut + DUREE_MAX_MS, Date.now() + PROLONGE_MS); if (j > m.jusqua && mains.has(id)) { m.jusqua = j; minuter(); } };
    minuter();
    mains.set(id, m);
    try { await page.setViewportSize(VUE_TELEPHONE); } catch {}
    try { await prevenir(publique(m)); } catch {}
  });
}

export const mainsOuvertes = () => mains.size;
const publique = (m) => ({ id: m.id, action: m.action, raison: m.raison, jusqua: new Date(m.jusqua).toISOString() });

/* 30/12/2026 (Tullio : « deux trucs différents, c'est bizarre ») : « Prendre la main » passe toujours par ici, même quand
   l'agent travaille ou s'est arrêté : l'appli demande la main, l'agent la donne à sa prochaine étape, sur SA page. */
// (0 : la personne a refermé la fenêtre avant que la page soit prête)
const demandes = new Map(), travaux = new Map(); // "<owner>/<candidature>" -> date de la demande ; nombre d'agents dessus
const DEMANDE_MS = 3 * 60e3;
/** L'agent commence cette candidature ; renvoie la fonction à appeler quand il a fini. */
export function suivreTravail(owner, candId) {
  const k = owner + "/" + candId; let fini = false;
  travaux.set(k, (travaux.get(k) || 0) + 1);
  return () => { if (fini) return; fini = true; const n = travaux.get(k) - 1; if (n > 0) travaux.set(k, n); else { travaux.delete(k); demandes.delete(k); } };
}
/** La personne attend-elle la page de cette candidature ? (une demande ne sert qu'une fois)
    ecrite : date notée sur la fiche (envoi.mainLe) quand l'appli a relancé l'agent pour ça : elle survit à un redémarrage. */
export function demandeMain(owner, candId, ecrite = "") {
  const k = owner + "/" + candId, le = demandes.get(k);
  demandes.delete(k);
  if (le === 0) return false;
  return Date.now() - (le || 0) < DEMANDE_MS || Date.now() - (Date.parse(ecrite) || 0) < 10 * 60e3;
}
async function routeDemander(sb, req, res) {
  if (req.method === "OPTIONS") { res.writeHead(204, CORS).end(); return; }
  if (req.method !== "POST") return json(res, 405, { ok: false });
  const uid = await proprietaireMain(sb, req).catch(() => null);
  if (!uid) return json(res, 403, { ok: false });
  let a; try { a = await lireCorps(req); } catch { return json(res, 400, { ok: false }); }
  const cand = String(a.cand || ""); if (!/^[\w-]{1,80}$/.test(cand)) return json(res, 400, { ok: false });
  const k = uid + "/" + cand, ouverte = [...mains.values()].find((m) => m.owner === uid && m.candId === cand);
  if (a.annuler) demandes.set(k, 0);
  else if (ouverte) demandes.delete(k);
  else if (a.voir) {} // la personne attend que l'agent ait préparé la page : il la passera de lui-même
  else { demandes.set(k, Date.now()); if (demandes.size > 500) demandes.delete(demandes.keys().next().value); }
  json(res, 200, { ok: true, enCours: travaux.has(k), main: ouverte ? publique(ouverte) : null });
}

// La page à montrer : le dernier onglet ouvert (une connexion peut s'ouvrir dans une fenêtre à part)
function pageActive(m) {
  const pages = m.context.pages().filter((p) => !p.isClosed());
  return pages[pages.length - 1] || m.page;
}

// Vérifie le jeton de la personne auprès de Supabase (petit cache d'une minute)
const cacheJetons = new Map();
export async function proprietaire(sb, req) {
  const jwt = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!jwt || jwt.length > 4000) return null;
  const c = cacheJetons.get(jwt);
  if (c && c.exp > Date.now()) return c.uid;
  const { data, error } = await sb.auth.getUser(jwt);
  if (error || !data?.user) return null;
  cacheJetons.set(jwt, { uid: data.user.id, exp: Date.now() + 60e3 });
  if (cacheJetons.size > 500) cacheJetons.delete(cacheJetons.keys().next().value);
  return data.user.id;
}

/* 30/12/2026 (Tullio, depuis son ordinateur) : le site (base Jobello) et l'appli (base Jobolino) ont chacun leur connexion. Son
   compte, le seul recopié entre les deux (supabase/synchro-tullio.sql, même identifiant), peut aussi prendre la main depuis le
   site : son jeton est vérifié par la base du site elle-même. Seulement pour les routes /main, et pour ce compte-là. */
const SITE_BASE = "https://vvxkkqcmjrwytagbxdfg.supabase.co", SITE_CLE = "sb_publishable_A-kJQIoJXxdXmjHF8iM40g_RP6myhMo"; // clé publique (config.js)
const RECOPIE = "36cd7f8d-6cb5-4dcc-8a44-b915f98212f2";
const jetonsSite = new Map(); // à part : un jeton du site n'ouvre aucune autre route
export async function proprietaireMain(sb, req, lire = fetch) {
  const jwt = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  let p = {}; try { p = JSON.parse(Buffer.from(jwt.split(".")[1] || "", "base64url").toString("utf8")) || {}; } catch {}
  if (p.iss !== SITE_BASE + "/auth/v1") return proprietaire(sb, req);
  if (p.sub !== RECOPIE || jwt.length > 4000) return null;
  const c = jetonsSite.get(jwt); if (c > Date.now()) return RECOPIE;
  const r = await lire(SITE_BASE + "/auth/v1/user", { headers: { apikey: SITE_CLE, authorization: "Bearer " + jwt }, signal: AbortSignal.timeout(8000) });
  if (!r.ok || (await r.json())?.id !== RECOPIE) return null;
  jetonsSite.set(jwt, Date.now() + 60e3); if (jetonsSite.size > 20) jetonsSite.delete(jetonsSite.keys().next().value);
  return RECOPIE;
}

export const CORS = {
  "Access-Control-Allow-Origin": "*", // pas de cookie : l'accès est protégé par le jeton dans l'en-tête
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "600",
};

const json = (res, code, o) => res.writeHead(code, { ...CORS, "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(o));

export function lireCorps(req, max = 20000) {
  return new Promise((ok, ko) => {
    let n = 0; const b = [];
    req.on("data", (d) => { n += d.length; if (n > max) { ko(new Error("trop gros")); req.destroy(); } else b.push(d); });
    req.on("end", () => { try { ok(JSON.parse(Buffer.concat(b).toString("utf8") || "{}")); } catch (e) { ko(e); } });
    req.on("error", ko);
  });
}

/* ---------- La page telle qu'elle est, à la taille et à la netteté du téléphone ---------- */

// Une seule chose à la fois sur la page (un geste, une photo) : rien ne se croise
const enFile = (m, f) => { const p = m.file.catch(() => {}).then(f); m.file = p.catch(() => {}); return p; };
const auPlus = (p, ms, sinon) => Promise.race([p.catch(() => sinon), new Promise((ok) => setTimeout(() => ok(sinon), ms))]);
const dort = (ms) => new Promise((ok) => setTimeout(ok, ms));

// « scale » redessine la page plus finement sans changer sa mise en page (pas d'événement resize pour le site)
async function photo(page, vue, echelle, qualite) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { cssVisualViewport: v } = await cdp.send("Page.getLayoutMetrics");
    const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: qualite, clip: { x: v.pageX, y: v.pageY, width: vue.width, height: vue.height, scale: echelle } });
    return Buffer.from(data, "base64");
  } finally { cdp.detach().catch(() => {}); }
}

// Dans chaque cadre : les champs visibles, leur place, et ce qu'il faut pour poser un vrai champ par-dessus.
const CHAMPS = () => {
  // le curseur qui clignote ferait croire que la page change sans cesse
  if (!window.__jbCurseur) { window.__jbCurseur = true; try { const f = new CSSStyleSheet(); f.replaceSync("*{caret-color:transparent!important}"); document.adoptedStyleSheets = [...document.adoptedStyleSheets, f]; } catch {} }
  const L = [], TEXTE = /^(text|email|tel|url|search|number|password|date|month|time|week|datetime-local|)$/;
  const parcourir = (racine) => { for (const e of racine.querySelectorAll("*")) { if (e.matches("input, textarea, select, [contenteditable=''], [contenteditable='true']")) L.push(e); if (e.shadowRoot) parcourir(e.shadowRoot); } };
  parcourir(document);
  let actif = document.activeElement; while (actif?.shadowRoot?.activeElement) actif = actif.shadowRoot.activeElement;
  const out = [];
  for (const e of L) {
    const tag = e.tagName, type = tag === "INPUT" ? (e.getAttribute("type") || "text").toLowerCase() : "";
    const fichier = type === "file";
    if (tag === "INPUT" && !fichier && !TEXTE.test(type) || e.disabled || e.readOnly && !fichier) continue;
    let r = e.getBoundingClientRect(), s = getComputedStyle(e);
    let vu = r.width >= 8 && r.height >= 8 && s.visibility !== "hidden" && +s.opacity > 0.05;
    if (fichier) {
      // champ fichier : presque toujours caché derrière un bouton (son étiquette, ou la zone qui le contient)
      if (!vu) { const b = [...(e.labels || [])].find((l) => l.getBoundingClientRect().width > 8) || (e.parentElement && e.parentElement.getBoundingClientRect().height < 260 ? e.parentElement : null); if (b) { r = b.getBoundingClientRect(); vu = r.width >= 8 && r.height >= 8; } }
    }
    if (!vu || r.bottom < 4 || r.top > innerHeight - 4 || r.right < 4 || r.left > innerWidth - 4) continue;
    // caché sous une fenêtre ou un bandeau : pas de champ par-dessus
    const px = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), py = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    let d = document.elementFromPoint(px, py); while (d?.shadowRoot) { const n = d.shadowRoot.elementFromPoint(px, py); if (!n || n === d) break; d = n; }
    const lie = (a, b) => a === b || a.contains(b) || b.contains(a);
    if (d && !fichier && !lie(e, d) && ![...(e.labels || [])].some((l) => lie(l, d)) && !(e.parentElement && lie(e.parentElement, d) && !/^(HTML|BODY|FORM|MAIN)$/.test(d.tagName))) continue;
    if (!e.dataset.jbMain) e.dataset.jbMain = Math.random().toString(36).slice(2, 10);
    const secret = type === "password";
    const nom = (e.getAttribute("aria-label") || [...(e.labels || [])].map((l) => l.innerText).join(" ") || e.getAttribute("placeholder") || e.getAttribute("name") || "").replace(/\s+/g, " ").trim().slice(0, 80);
    const c = { r: e.dataset.jbMain, t: tag === "SELECT" ? "liste" : tag === "TEXTAREA" || e.isContentEditable ? "long" : type || "text", x: r.left, y: r.top, w: r.width, h: r.height, nom, actif: e === actif };
    if (fichier) { c.fichiers = [...(e.files || [])].map((f) => f.name).slice(0, 5); }
    else if (tag === "SELECT") { c.v = e.selectedIndex; c.options = [...e.options].slice(0, 400).map((o) => [o.text.trim().slice(0, 120), o.disabled ? 1 : 0]); if (e.multiple) continue; }
    else {
      if (secret) c.plein = !!e.value; else c.v = String(e.isContentEditable ? e.innerText : e.value).slice(0, 5000);
      c.ph = (e.getAttribute("placeholder") || "").slice(0, 120); c.im = e.getAttribute("inputmode") || ""; c.ac = e.getAttribute("autocomplete") || "";
      if (e.maxLength > 0) c.max = e.maxLength;
      c.taille = parseFloat(s.fontSize) || 16; c.pg = parseFloat(s.paddingLeft) || 0; c.pd = parseFloat(s.paddingRight) || 0; c.ph0 = parseFloat(s.paddingTop) || 0;
    }
    out.push(c);
  }
  return out;
};

/* L'étape demandée est passée : le formulaire a été validé (ou un mot de passe tapé), la page a changé, et elle ne demande
   plus ni mot de passe, ni code, ni « je ne suis pas un robot ». L'appli propose alors de rendre la main toute seule. */
async function passe(m, page) {
  if (!(m.action === "demande" ? m.secret : ["compte", "connexion", "valider", "captcha"].includes(m.action) && (m.soumis || m.secret)) || page.url() === m.urlDepart) return false;
  return await auPlus(ecranSensible(page), 1500, null) === false && !(await auPlus(captchaVisible(page), 1500, true));
}

async function lireChamps(page, vue) {
  const tous = await Promise.all(page.frames().slice(0, 15).map(async (f) => {
    if (f.isDetached() || siteSansRobot(f.url())) return [];
    let dx = 0, dy = 0, cadre = null;
    if (f !== page.mainFrame()) { try { const b = await (await f.frameElement()).boundingBox(); if (!b || b.width < 20 || b.height < 20) return []; dx = b.x; dy = b.y; cadre = b; } catch { return []; } }
    const L = await f.evaluate(CHAMPS).catch(() => []);
    return L.map((c) => ({ ...c, x: Math.round((c.x + dx) * 10) / 10, y: Math.round((c.y + dy) * 10) / 10, w: Math.round(c.w * 10) / 10, h: Math.round(c.h * 10) / 10 }))
      .filter((c) => c.y < vue.height && c.y + c.h > 0 && (!cadre || (c.y < cadre.y + cadre.height && c.y + c.h > cadre.y)));
  }));
  return tous.flat().slice(0, 80);
}

/* 30/12/2026 (Tullio : « je dois défiler à droite et à gauche pour avoir toute la page ») : un site qui ne sait pas se faire
   étroit déborde de l'écran du téléphone. On lui donne une fois la largeur qu'il veut (900 px au plus), aux mêmes proportions :
   l'appli réduit l'image et la page entière tient en largeur. Une page suivante repart de la taille de l'écran. */
async function elargir(page, m) {
  if (!m.place) return;
  const url = page.url().split("#")[0], v = page.viewportSize();
  if (m.elargi && m.elargi !== url) { m.elargi = ""; if (v && v.width !== m.place.width) { await page.setViewportSize(m.place); await dort(200); } }
  if (m.elargi) return;
  const veut = await auPlus(page.evaluate(() => document.readyState === "loading" ? 0 : Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0)), 1500, 0);
  if (veut <= m.place.width + 24) return;
  const width = Math.min(900, Math.round(veut)); m.elargi = url;
  if (width > m.place.width) { await page.setViewportSize({ width, height: Math.round(m.place.height * width / m.place.width) }); await dort(250); }
}

/** Photo + champs + adresse. « version » ne change que si la page a changé. */
async function regarder(m, echelle = 0) {
  const page = pageActive(m);
  await elargir(page, m);
  const vue = page.viewportSize() || VUE_TELEPHONE;
  const champs = await auPlus(lireChamps(page, vue), 2500, []);
  const img = await photo(page, vue, echelle || m.dpr, echelle ? 60 : 74);
  const fait = await passe(m, page);
  const empreinte = crypto.createHash("sha1").update(img).update(JSON.stringify(champs)).update(page.url() + fait + !!m.choix).digest("hex");
  if (empreinte !== m.empreinte) {
    m.empreinte = empreinte; m.version++;
    const joints = [...new Set([...(m.suivi.fichiers || []), ...(m.joints || [])])].filter((k) => k === "cv" || k === "lettre");
    m.vue = { version: m.version, passe: fait, choix: !!m.choix, url: page.url(), titre: await auPlus(page.title(), 800, ""), largeur: vue.width, hauteur: vue.height, champs, joints, prets: ["cv", "lettre"].filter((k) => m.fichiers[k]), jusqua: new Date(m.jusqua).toISOString(), image: "data:image/jpeg;base64," + img.toString("base64") };
  }
  return m.vue;
}

const noterVue = (m, v) => { m.derniere = { le: Date.now(), url: v.url, passe: v.passe, champs: v.champs.length }; };
// GET vue?depuis=N : répond dès que la page a changé depuis la version N (au plus 20 s d'attente)
async function envoyerVue(m, req, res) {
  const depuis = +new URL(req.url, "http://x").searchParams.get("depuis") || 0, tour = ++m.attente, debut = Date.now(), fin = debut + 20e3;
  let parti = false, connu = depuis; res.on("close", () => { parti = true; });
  for (;;) {
    const v = await enFile(m, () => regarder(m)).catch(() => null);
    if (parti) return;
    if (!mains.has(m.id)) return json(res, 410, { ok: false, fini: true });
    /* 30/12/2026 (passe) : données mobiles. La réponse d'un geste a déjà donné cette image : pas une 2e fois. Et quand la personne
       ne touche rien, une page qui bouge toute seule (roue, publicité) n'envoie plus qu'une image toutes les 4 s (9 Mo par minute avant). */
    if (m.rendueLe > debut && m.rendue > connu) connu = m.rendue;
    if (v && v.version > connu) {
      const calme = Date.now() - Math.max(m.gesteLe || 0, m.ouverteLe || 0) > 8e3, meme = m.derniere && m.derniere.url === v.url && m.derniere.passe === v.passe && m.derniere.champs === v.champs.length;
      if (!calme || !meme || !depuis || Date.now() - m.derniere.le >= 4e3) { noterVue(m, v); return json(res, 200, { ok: true, ...v }); }
    }
    if (tour !== m.attente || Date.now() > fin) return json(res, 200, { ok: true, version: depuis, pareil: true });
    await dort(v ? 450 : 800);
  }
}

async function champ(page, r) {
  if (!/^[a-z0-9]{4,12}$/.test(String(r))) throw new Error("champ inconnu");
  for (const f of page.frames()) { const l = f.locator(`[data-jb-main="${r}"]`); if (await l.count().catch(() => 0)) return l.first(); }
  throw new Error("champ disparu");
}
// Après un clic : la page a pu changer, ou ouvrir un onglet
async function apresClic(m, page, avant) {
  await dort(250);
  const p = pageActive(m);
  if (p !== page || m.context.pages().length > avant) { try { await p.setViewportSize(page.viewportSize() || VUE_TELEPHONE); } catch {} }
  await auPlus(p.waitForLoadState("domcontentloaded"), 4000);
}
const borne = (n, a, b) => Math.max(a, Math.min(b, +n || 0));

/** Les gestes de la personne. Chacun renvoie "" ou un message à lui montrer. */
const GESTES = {
  // la place disponible sur son écran : la page se met à cette taille exacte
  async taille(page, a, m) {
    m.dpr = borne(a.dpr || 2, 1, 3);
    const vue = { width: Math.round(borne(a.largeur, 300, 1400)), height: Math.round(borne(a.hauteur, 260, 1400)) }, v = page.viewportSize();
    m.place = vue; m.elargi = ""; // sa largeur est remesurée (elargir)
    if (!v || v.width !== vue.width || v.height !== vue.height) { await page.setViewportSize(vue); await dort(300); }
  },
  async toucher(page, a, m) {
    const v = page.viewportSize() || VUE_TELEPHONE, avant = m.context.pages().length;
    await page.mouse.click(borne(a.x, 0, 1) * v.width, borne(a.y, 0, 1) * v.height);
    await apresClic(m, page, avant);
  },
  // le contenu entier du champ, tel qu'il est écrit sur le téléphone
  async ecrire(page, a, m) {
    const el = await champ(page, a.r), t = String(a.texte ?? "").slice(0, 5000);
    const e = await el.evaluate((e) => ({ secret: e.type === "password", v: e.isContentEditable ? null : e.value, actif: e.getRootNode().activeElement === e, date: /^(date|month|time|week|datetime-local|number)$/.test(e.type || "") }));
    if (e.secret && t) m.secret = true;
    if (!e.actif) await el.focus();
    // la suite du mot : touche par touche, comme au clavier (listes à suggestions, contrôles du site) ; sinon on remplace tout
    if (e.v !== null && !e.date && e.v && t.startsWith(e.v) || e.v === "" && !e.date) { const suite = t.slice(e.v.length); if (suite.length <= 40) { await page.keyboard.press("End"); if (suite) await page.keyboard.type(suite); return ""; } }
    if (e.v !== t) await el.fill(t);
    return "";
  },
  async choisir(page, a) { await (await champ(page, a.r)).selectOption({ index: Math.round(borne(a.index, 0, 5000)) }); await dort(200); },
  // code à cases (une lettre par case) : les touches partent telles quelles, le site avance tout seul
  async frappe(page, a) { if (a.r) await (await champ(page, a.r)).focus(); const t = String(a.texte || "").slice(0, 60); if (t) await page.keyboard.type(t, { delay: 20 }); },
  async touche(page, a, m) {
    if (!TOUCHES.has(a.touche)) return "";
    const avant = m.context.pages().length;
    await page.keyboard.press(a.touche === "Space" ? " " : a.touche);
    if (a.touche === "Enter") await apresClic(m, page, avant);
  },
  // sous le doigt : une liste ou une fenêtre du site défile, pas seulement la page
  async defiler(page, a) {
    const v = page.viewportSize() || VUE_TELEPHONE;
    await page.mouse.move(borne(a.x ?? 0.5, 0.01, 0.99) * v.width, borne(a.y ?? 0.5, 0.01, 0.99) * v.height);
    await page.mouse.wheel(borne(a.dx, -3000, 3000), borne(a.dy, -4000, 4000));
    await dort(90);
  },
  async retour(page) { await page.goBack({ timeout: 10000, waitUntil: "domcontentloaded" }).catch(() => {}); },
  // le CV ou la lettre préparés par Jobolino : la personne n'a pas les PDF sur son téléphone
  async joindre(page, a, m) {
    const f = a.fichier === "cv" || a.fichier === "lettre" ? m.fichiers[a.fichier] : null;
    if (!f) return "Ce PDF n'est pas prêt pour cette candidature.";
    const pdf = { name: f.nom, mimeType: "application/pdf", buffer: f.buffer }, choix = m.choix; m.choix = null;
    if (a.r) await (await champ(page, a.r)).setInputFiles(pdf); else if (choix) await choix.setFiles(pdf); else return "Touche d'abord l'endroit du site où déposer le fichier.";
    (m.joints ||= []).push(a.fichier);
    await dort(900);
  },
  async sansfichier(page, a, m) { m.choix = null; },
};

/** Routes /main/<id>/vue | geste (et etat | image | action, anciennes applis). Renvoie true si la requête a été traitée. */
export async function routeMain(sb, req, res) {
  if (/^\/main\/demander(\?.*)?$/.test(req.url || "")) { await routeDemander(sb, req, res); return true; }
  const m0 = /^\/main\/([a-f0-9]{32})\/(etat|image|action|vue|geste)(\?.*)?$/.exec(req.url || "");
  if (!m0) return false;
  if (req.method === "OPTIONS") { res.writeHead(204, CORS).end(); return true; }
  const m = mains.get(m0[1]);
  if (!m) { json(res, 410, { ok: false, fini: true, message: "Cette page n'est plus ouverte (temps écoulé ou déjà terminée)." }); return true; }
  const uid = await proprietaireMain(sb, req).catch(() => null);
  if (!uid || uid !== m.owner) { json(res, 403, { ok: false }); return true; }
  const page = pageActive(m);
  const vue = page.viewportSize() || VUE_TELEPHONE;

  if (m0[2] === "vue" && req.method === "GET") { await envoyerVue(m, req, res); return true; }
  if (m0[2] === "geste" && req.method === "POST") {
    let a; try { a = await lireCorps(req); } catch { json(res, 400, { ok: false }); return true; }
    if (["fini", "envoyee", "abandon"].includes(a.type)) { json(res, 200, { ok: true, fini: true }); m.fermer(a.type !== "abandon", a.type === "envoyee"); return true; }
    if (!Object.hasOwn(GESTES, a.type)) { json(res, 400, { ok: false }); return true; }
    m.prolonger(); m.gesteLe = Date.now();
    const r = await enFile(m, async () => {
      if (!mains.has(m.id)) return null; // rendue à l'agent pendant que ce geste attendait son tour : il n'est pas joué
      let message = "";
      try { message = (await GESTES[a.type](pageActive(m), a, m)) || ""; } catch { message = "Ça n'a pas marché : réessaie."; }
      return { message, vue: await regarder(m, a.rapide ? 1.5 : 0).catch(() => null) };
    });
    if (!r) { json(res, 410, { ok: false, fini: true }); return true; }
    if (r.vue) { m.rendue = r.vue.version; m.rendueLe = Date.now(); noterVue(m, r.vue); }
    json(res, 200, { ok: !r.message, message: r.message, ...(r.vue || {}), jusqua: new Date(m.jusqua).toISOString() });
    return true;
  }
  if (m0[2] === "etat" && req.method === "GET") {
    json(res, 200, { ok: true, action: m.action, raison: m.raison, url: page.url(), titre: await page.title().catch(() => ""), largeur: vue.width, hauteur: vue.height, jusqua: new Date(m.jusqua).toISOString() });
    return true;
  }
  if (m0[2] === "image" && req.method === "GET") {
    try {
      const img = await photo(page, vue, 2, 70); // deux fois plus de points : nette aussi dans les applis déjà installées
      res.writeHead(200, { ...CORS, "content-type": "image/jpeg", "cache-control": "no-store", "x-largeur": String(vue.width), "x-hauteur": String(vue.height) }).end(img);
    } catch { json(res, 503, { ok: false, message: "La page se charge…" }); }
    return true;
  }
  if (m0[2] === "action" && req.method === "POST") {
    let a; try { a = await lireCorps(req); } catch { json(res, 400, { ok: false }); return true; }
    try {
      if (a.type === "toucher") {
        // x, y entre 0 et 1 (position du doigt sur la capture)
        const x = Math.max(0, Math.min(1, +a.x || 0)) * vue.width, y = Math.max(0, Math.min(1, +a.y || 0)) * vue.height;
        const avant = m.context.pages().length;
        await page.mouse.click(x, y);
        await page.waitForTimeout(400);
        if (m.context.pages().length > avant) await pageActive(m).waitForLoadState("domcontentloaded").catch(() => {});
      } else if (a.type === "taper") {
        const t = String(a.texte || "").slice(0, 500);
        if (t) await page.keyboard.type(t, { delay: 15 });
      } else if (a.type === "touche") {
        if (!TOUCHES.has(a.touche)) { json(res, 400, { ok: false }); return true; }
        await page.keyboard.press(a.touche === "Space" ? " " : a.touche);
      } else if (a.type === "effacer") {
        // vider le champ où est le curseur (Ctrl+A puis Retour)
        await page.keyboard.press("Control+A"); await page.keyboard.press("Backspace");
      } else if (a.type === "defiler") {
        await page.mouse.wheel(0, Math.max(-3000, Math.min(3000, +a.dy || 0)));
      } else if (a.type === "retour") {
        await page.goBack({ timeout: 10000 }).catch(() => {});
      } else if (a.type === "fini") {
        json(res, 200, { ok: true, fini: true }); m.fermer(true); return true;
      } else if (a.type === "abandon") {
        json(res, 200, { ok: true, fini: true }); m.fermer(false); return true;
      } else { json(res, 400, { ok: false }); return true; }
      await page.waitForTimeout(250);
      json(res, 200, { ok: true });
    } catch (e) { json(res, 200, { ok: false, message: "Action pas faite, réessaie." }); }
    return true;
  }
  json(res, 405, { ok: false });
  return true;
}
