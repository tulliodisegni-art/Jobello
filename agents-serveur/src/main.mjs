// Coach+ : « Prends la main ». Quand l'agent arrive à une connexion, une création de compte, un « je ne suis pas
// un robot » ou une question sans réponse, il garde la page ouverte sur le serveur et la personne la pilote depuis
// son téléphone (capture de l'écran, toucher, taper, Entrée, défiler). Quand elle appuie « C'est bon, continue »,
// l'agent reprend tout seul jusqu'à l'envoi.
//
// Sécurité :
// - chaque requête porte le jeton de connexion Supabase de la personne (Authorization: Bearer …), vérifié auprès
//   de la base : seul le propriétaire de la candidature peut voir et piloter la page ;
// - l'identifiant de la main est aléatoire (128 bits) et expire au bout de 15 minutes ;
// - ce que la personne tape (mot de passe compris) va directement dans la page : jamais dans un journal,
//   jamais dans la consigne de Claude (la lecture de page ne lit pas les champs mot de passe).

import crypto from "node:crypto";

export const DUREE_MAIN_MS = 15 * 60e3;
const VUE_TELEPHONE = { width: 412, height: 780 }; // la page se met en version mobile pendant que la personne pilote
const TOUCHES = new Set(["Enter", "Tab", "Backspace", "Escape", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Space"]);

const mains = new Map(); // id -> { owner, action, raison, context, page, resolve, timer, jusqua, vueAvant }

/**
 * Ouvre une main pour la personne et attend qu'elle ait fini (ou que le temps soit écoulé).
 * @param {object} o { owner, action, raison, page, prevenir(main) } — prevenir écrit dans « En direct » et notifie
 * @returns {Promise<{ok: boolean, page?: import("playwright").Page}>}
 */
export function ouvrirMain({ owner, action, raison, page, prevenir }) {
  const id = crypto.randomBytes(16).toString("hex");
  const jusqua = Date.now() + DUREE_MAIN_MS;
  return new Promise(async (resolve) => {
    const m = { id, owner, action, raison, context: page.context(), page, jusqua, vueAvant: page.viewportSize() };
    const fermer = async (ok) => {
      if (!mains.has(id)) return;
      clearTimeout(m.timer); mains.delete(id);
      const p = pageActive(m);
      try { if (m.vueAvant) await p.setViewportSize(m.vueAvant); } catch {}
      resolve(ok ? { ok: true, page: p } : { ok: false });
    };
    m.fermer = fermer;
    m.timer = setTimeout(() => fermer(false), DUREE_MAIN_MS);
    mains.set(id, m);
    try { await page.setViewportSize(VUE_TELEPHONE); } catch {}
    try { await prevenir({ id, action, raison, jusqua: new Date(jusqua).toISOString() }); } catch {}
  });
}

export const mainsOuvertes = () => mains.size;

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

/** Routes /main/<id>/etat | image | action. Renvoie true si la requête a été traitée. */
export async function routeMain(sb, req, res) {
  const m0 = /^\/main\/([a-f0-9]{32})\/(etat|image|action)(\?.*)?$/.exec(req.url || "");
  if (!m0) return false;
  if (req.method === "OPTIONS") { res.writeHead(204, CORS).end(); return true; }
  const m = mains.get(m0[1]);
  if (!m) { json(res, 410, { ok: false, fini: true, message: "Cette page n'est plus ouverte (temps écoulé ou déjà terminée)." }); return true; }
  const uid = await proprietaire(sb, req).catch(() => null);
  if (!uid || uid !== m.owner) { json(res, 403, { ok: false }); return true; }
  const page = pageActive(m);
  const vue = page.viewportSize() || VUE_TELEPHONE;

  if (m0[2] === "etat" && req.method === "GET") {
    json(res, 200, { ok: true, action: m.action, raison: m.raison, url: page.url(), titre: await page.title().catch(() => ""), largeur: vue.width, hauteur: vue.height, jusqua: new Date(m.jusqua).toISOString() });
    return true;
  }
  if (m0[2] === "image" && req.method === "GET") {
    try {
      const img = await page.screenshot({ type: "jpeg", quality: 60, timeout: 8000 });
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
