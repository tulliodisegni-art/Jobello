// La VRAIE page que l'agent remplit, montrée dans « Mes agents » (direct.js) : une petite image JPEG par candidature,
// écrasée à chaque étape, dans le stockage PRIVÉ « captures » (supabase/captures-agent.sql), sous <owner>/<envoiId>.jpg.
// Jamais quand un champ mot de passe, code ou carte est affiché ou a le curseur : la précédente est alors effacée aussi.
// Page d'erreur ou blanche : pas d'image, la précédente est effacée et l'appli le dit (capture.vide).
// Effacée à la fin de la candidature ; au plus tard après 24 h (route /captures/purge, appelée par la base).

import { dernierChamp } from "./navigateur.mjs";

export const SEAU = "captures";
export const LARGEUR = 960;
export const FORMAT = 0.95; // hauteur / largeur, comme la fenêtre de « Mes agents » (direct.js, .bu-cap)
export const TAILLE_MAX = 98 * 1024; // le stockage refuse au-delà de 100 Ko
const CHEMIN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\/\d+\.jpg$/i;

// Dans CHAQUE cadre, y compris les composants à shadow DOM ouvert. Au doute, on ne photographie pas.
const SENSIBLE = () => {
  const champs = [], parcourir = (racine) => { for (const e of racine.querySelectorAll("*")) { if (e.matches("input, textarea, [contenteditable='true']")) champs.push(e); if (e.shadowRoot) parcourir(e.shadowRoot); } };
  parcourir(document);
  // 30/12/2026 : jamais d'image d'une page qui demande le casier judiciaire (la réponse de la personne s'y verrait)
  const casier = /casier|condamn|criminal (?:record|conviction|offen)|\bconvicted\b/i;
  if ([...document.querySelectorAll("label, legend, [role=group], [role=radiogroup]")].some((e) => casier.test((e.getAttribute("aria-label") || "") + " " + (e.innerText || "").slice(0, 600)) && e.getBoundingClientRect().height > 0) || champs.some((e) => casier.test(e.getAttribute("aria-label") || ""))) return true;
  let actif = document.activeElement; while (actif?.shadowRoot?.activeElement) actif = actif.shadowRoot.activeElement;
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  return champs.some((e) => {
    const a = (n) => e.getAttribute(n) || "";
    const noms = a("name") + " " + e.id;
    const libelle = [a("aria-label"), a("placeholder"), ...[...(e.labels || [])].map((l) => l.innerText)].join(" ");
    const sensible = a("type").toLowerCase() === "password"
      || /one-time-code|(^|\s)cc-|current-password|new-password/i.test(a("autocomplete"))
      || /passw|pwd|mdp|motdepasse|otp|one.?time|cvv|cvc|card|iban|verif.*code|code.*verif|security.?code/i.test(noms)
      || /mot de passe|password|code (de (v[eé]rification|s[eé]curit[eé]|confirmation)|re[cç]u|[aà] usage unique|[aà] \d chiffres)|(verification|security|one.time) code|num[eé]ro de carte|card number|cvv|cvc|\biban\b/i.test(libelle);
    return sensible && (e === actif || vis(e));
  });
};

/** true : un champ sensible est là ; false : aucun ; null : on ne sait pas (la page change) → pas d'image. */
export async function ecranSensible(page) {
  let inconnu = false;
  for (const f of page.frames()) {
    if (f.isDetached()) continue;
    try { if (await f.evaluate(SENSIBLE)) return true; }
    catch { if (!f.isDetached()) inconnu = true; }
  }
  return inconnu ? null : false;
}

// Quelque chose à voir ? Un texte visible, ou une image, un cadre, un dessin, un champ de taille non nulle (shadow DOM ouvert compris).
const A_VOIR = () => {
  const vu = (r, e) => r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
  const chercher = (racine) => [...racine.childNodes].some((n) => {
    if (n.nodeType === 3) {
      if (!n.textContent.trim() || !n.parentElement && !racine.host) return false;
      const zone = document.createRange(); zone.selectNodeContents(n);
      return vu(zone.getBoundingClientRect(), n.parentElement || racine.host);
    }
    if (n.nodeType !== 1 || /^(script|style|noscript|template)$/i.test(n.tagName)) return false;
    if (n.matches("img, iframe, canvas, svg, video, object, embed, input:not([type=hidden]), select, textarea, button") && vu(n.getBoundingClientRect(), n)) return true;
    return chercher(n) || (!!n.shadowRoot && chercher(n.shadowRoot));
  });
  return !!document.body && chercher(document.body);
};

/** true : page d'erreur du navigateur ou blanche ; false : quelque chose s'affiche ; null : on ne sait pas (la page change). */
export async function pageVide(page) {
  if (/^(chrome-error:|about:blank)/i.test(page.url())) return true;
  try { return !(await page.evaluate(A_VOIR)); } catch { return null; }
}

/* 30/12/2026 (Tullio, sur son iPhone : « je dois défiler à droite et à gauche », « la page, elle bouge pas ») : le formulaire
   autour du champ que l'agent vient de remplir, cadré sur sa vraie largeur (étiquettes comprises), pour tenir dans l'écran d'un
   téléphone en restant lisible. Sans toucher à la fenêtre de l'agent (« clip »). */
const ETROIT = 420, LARGE = 820;
const ACTIF = () => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return e && e !== document.body && e !== document.documentElement ? e : null; };
const ZONE = (e) => {
  const r = e.getBoundingClientRect(), L = [r];
  const bloc = e.closest("form, [role=form], [role=dialog], main, [role=main]") || document.body;
  for (const x of bloc.querySelectorAll("input:not([type=hidden]), select, textarea, label, legend, button, h1, h2, h3")) { const q = x.getBoundingClientRect(); if (q.width > 1 && q.height > 1 && q.right > 0 && q.left < innerWidth && Math.abs(q.top - r.top) < innerHeight) L.push(q); }
  return { g: r.left - Math.min(...L.map((q) => q.left)), d: Math.max(...L.map((q) => q.right)) - r.left };
};
export async function cadre(page, v) {
  let el = dernierChamp.get(page) || null;
  let b = el && await el.boundingBox().catch(() => null);
  if (!b || !b.width || b.y + b.height < 0 || b.y > v.clientHeight) { el = (await page.evaluateHandle(ACTIF).catch(() => null))?.asElement() || null; b = el && await el.boundingBox().catch(() => null); }
  if (!b || !b.width || b.y + b.height < 0 || b.y > v.clientHeight) return null;
  const z = await el.evaluate(ZONE).catch(() => null); if (!z) return null;
  const gauche = Math.max(0, b.x - z.g - 16), droite = Math.min(v.clientWidth, b.x + z.d + 16), width = Math.min(v.clientWidth, Math.max(ETROIT, Math.min(LARGE, droite - gauche)));
  // plus large que l'image : on part des étiquettes, sauf si le champ sort du cadre
  return { width, x: b.x + Math.min(b.width, 200) > gauche + width ? b.x + Math.min(b.width, 200) - width + 16 : gauche, y: b.y + Math.min(b.height, 300) / 2 };
}
async function photographier(page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { cssVisualViewport: v } = await cdp.send("Page.getLayoutMetrics");
    const ou = await cadre(page, v).catch(() => null);
    const width = ou ? ou.width : Math.min(v.clientWidth, LARGE), height = Math.min(v.clientHeight, width * FORMAT);
    const dans = (n, max) => Math.max(0, Math.min(max, n));
    const x = dans(ou ? ou.x : (v.clientWidth - width) / 2, v.clientWidth - width), y = ou ? dans(ou.y - height / 2, v.clientHeight - height) : 0;
    for (const quality of [72, 55, 38, 20]) {
      const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality, clip: { x: v.pageX + x, y: v.pageY + y, width, height, scale: LARGEUR / width } });
      const img = Buffer.from(data, "base64");
      if (img.length < TAILLE_MAX) return img;
    }
    return null;
  } finally { cdp.detach().catch(() => {}); }
}

/** Les captures d'UNE candidature. prendre(page) après chaque étape, effacer() à la fin, quel que soit le résultat. */
export function creerCapture({ sb, owner, envoiId, dir }) {
  const chemin = `${owner}/${envoiId}.jpg`;
  let derniere = null, chaine = Promise.resolve(), fini = false;
  // envois et effacements à la suite : un envoi en retard ne doit jamais réécrire une image effacée
  const suite = (f) => (chaine = chaine.then(f).catch((e) => console.error(`[${envoiId}] capture :`, e?.message || e)));
  const retirer = async (etat = null) => {
    derniere = null;
    await dir.capture(etat);
    let { error } = await sb.storage.from(SEAU).remove([chemin]);
    if (error) ({ error } = await sb.storage.from(SEAU).remove([chemin]));
    if (error) throw error;
  };
  return {
    async prendre(page) {
      if (fini) return;
      try {
        if (await pageVide(page) === true) return void suite(async () => {
          await retirer({ vide: true, raison: "Le site ne s'affiche pas pour l'agent", le: new Date().toISOString() });
        });
        const avant = await ecranSensible(page);
        const img = avant === false ? await photographier(page) : null;
        const apres = img ? await ecranSensible(page) : avant; // la page a pu changer pendant la photo
        if (apres === true) return void suite(() => retirer());
        if (!img || apres !== false) return;
        suite(async () => {
          if (!derniere || !img.equals(derniere)) {
            const { error } = await sb.storage.from(SEAU).upload(chemin, img, { upsert: true, contentType: "image/jpeg", cacheControl: "0" });
            if (error) throw error;
            derniere = img;
          }
          await dir.capture({ chemin, le: new Date().toISOString() });
        });
      } catch (e) { console.error(`[${envoiId}] capture :`, e?.message || e); } // une image ratée n'arrête jamais une candidature
    },
    effacer() { fini = true; return suite(() => retirer()); },
    /** Gardée pour vérifier un envoi « pas sûr » : son chemin, ou "" si aucune image. */
    garder() { fini = true; return chaine.then(() => (derniere ? chemin : "")); },
  };
}

/** Compte supprimé (appli et page web) : toutes les images de cette personne, tout de suite. owner vient de son jeton, jamais de la demande. */
export async function oublier(sb, owner) {
  if (!/^[0-9a-f-]{36}$/i.test(owner || "")) return 0;
  let n = 0;
  for (let i = 0; i < 20; i++) {
    const { data, error } = await sb.storage.from(SEAU).list(owner, { limit: 500 });
    if (error) throw error;
    const L = (data || []).filter((f) => f.id).map((f) => owner + "/" + f.name);
    if (!L.length) break;
    const { error: e2 } = await sb.storage.from(SEAU).remove(L);
    if (e2) throw e2;
    n += L.length;
  }
  return n;
}

/** Filet des 24 h : la base donne les images trop vieilles, le serveur les efface par l'API du stockage (un DELETE SQL
    laisserait le fichier en place). */
export async function purger(sb, chemins) {
  const L = (Array.isArray(chemins) ? chemins : []).filter((c) => typeof c === "string" && CHEMIN.test(c)).slice(0, 500);
  if (!L.length) return 0;
  const { error } = await sb.storage.from(SEAU).remove(L);
  if (error) throw error;
  return L.length;
}
