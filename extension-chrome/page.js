/* Ce qui tourne DANS la page de l'employeur, seulement pendant une candidature que la personne a choisie.
   Portage de agents-serveur/src/navigateur.mjs (lirePage, champsSensibles, agir) sans Playwright.
   Chaque fonction est injectée seule (chrome.scripting) : elle n'utilise rien d'extérieur. */

// Sites qui refusent les robots : jamais lus, jamais remplis (même liste que le serveur).
export const SANS_ROBOT = /(^|\.)(indeed|glassdoor|monster|linkedin)\.((com|co)(\.[a-z]{2})?|[a-z]{2})$|(^|\.)(hellowork|meteojob|jobteaser|welcometothejungle)\.(com|fr)$|(^|\.)(apec|cadremploi)\.fr$|(^|\.)lnkd\.in$/i;
// Cadres qu'on ne lit pas (défis anti-robot, mesure d'audience)
export const CADRES_IGNORES = /recaptcha|hcaptcha|challenges\.cloudflare\.com|arkoselabs|funcaptcha|geo\.captcha-delivery\.com|googletagmanager|doubleclick|facebook\.com\/tr/i;

// Numérote les éléments utiles et renvoie une description compacte (copie de LIRE, navigateur.mjs).
export function jbLire(prefixe) {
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
  // lignes gardées (31/12/2026) : le serveur compare la page ligne par ligne avant et après le clic d'envoi
  const tout = String(document.body ? document.body.innerText : "").replace(/[^\S\n]+/g, " ").replace(/ ?\n\s*/g, "\n").trim().slice(0, 40000);
  // offre longue, formulaire tout en bas : la réponse du site est au-delà de l'extrait donné à Claude
  return { elements: out, titres, texte: tout.slice(0, 2500), ...(tout.length > 2500 ? { complet: tout } : {}) };
}

// Défi « je ne suis pas un robot » visible, mot de passe, code, paiement : l'agent s'arrête, il ne les remplit jamais.
export function jbSignaux() {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const voit = (s) => [...document.querySelectorAll(s)].some(vis);
  const defi = /recaptcha\/(api2|enterprise)\/bframe|hcaptcha\.com\/.*(challenge|hcaptcha\.html#frame=challenge)|challenges\.cloudflare\.com|arkoselabs|funcaptcha|geo\.captcha-delivery\.com/i;
  const captcha = /^(just a moment|attention required! \| cloudflare|un instant(…|\.\.\.)$)/i.test(document.title)
    || [...document.querySelectorAll("iframe")].some((f) => { const r = f.getBoundingClientRect(); return defi.test(f.src) && r.width > 120 && r.height > 120 && r.bottom > 0 && getComputedStyle(f).visibility !== "hidden"; });
  return {
    captcha,
    champsSensibles: {
      motDePasse: voit('input[type="password"]'),
      carte: voit('input[autocomplete^="cc-"], input[name*="card" i], input[name*="cvv" i], input[name*="iban" i]'),
      code: voit('input[autocomplete="one-time-code"], input[name*="otp" i], input[name*="verification_code" i]'),
    },
  };
}

/** Exécute une action dans CE cadre. Renvoie un court texte pour Claude. Les refus sont des refus du code. */
export async function jbAgir(nom, entree, fichier, sansRobot) {
  const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const el = /^(e|c\d+-)\d+$/.test(String(entree.ref)) && document.querySelector(`[data-jb-ref="${entree.ref}"]`);
  if (!el) return "ÉCHEC : élément introuvable (la page a peut-être changé) : relis la page";
  const interdit = new RegExp(sansRobot, "i");
  if (interdit.test(location.hostname)) return "REFUSÉ : ce site interdit les robots. Termine avec bloquee / site.";
  const type = (el.getAttribute("type") || "").toLowerCase();
  const signaler = (e) => { e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
  // passer par l'accesseur d'origine : sans ça, les formulaires React ne voient pas le changement
  const ecrire = (e, cle, v) => { const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), cle); if (d && d.set) d.set.call(e, v); else e[cle] = v; };
  // la personne voit ce que fait l'agent : l'élément est amené à l'écran et entouré un instant (comme Claude dans Chrome)
  try {
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    const avant = [el.style.outline, el.style.outlineOffset];
    el.style.outline = "3px solid #7c5cff"; el.style.outlineOffset = "2px";
    setTimeout(() => { el.style.outline = avant[0]; el.style.outlineOffset = avant[1]; }, 1400);
    await attendre(400);
  } catch {}

  if (nom === "remplir") {
    if (type === "password") return "REFUSÉ : jamais de mot de passe. Termine avec bloquee / connexion.";
    if (/cc-|card|cvv|iban|one-time-code/i.test((el.getAttribute("autocomplete") || "") + (el.getAttribute("name") || ""))) return "REFUSÉ : jamais de moyen de paiement ni de code. Termine avec bloquee.";
    el.focus();
    if (el.getAttribute("contenteditable") === "true") el.textContent = String(entree.texte || "");
    else {
      // le texte s'écrit sous les yeux de la personne (1 s au plus), puis la valeur entière est posée
      const t = String(entree.texte || ""), pas = Math.max(1, Math.ceil(t.length / 25));
      if (t.length <= 400) for (let i = pas; i < t.length; i += pas) { ecrire(el, "value", t.slice(0, i)); await attendre(40); }
      ecrire(el, "value", t);
    }
    signaler(el);
    if (el.getAttribute("role") === "combobox" || el.getAttribute("aria-autocomplete")) await attendre(800);
    else el.blur();
    return "rempli";
  }
  if (nom === "choisir") {
    const voulu = String(entree.valeur).trim().toLowerCase();
    const choisirDans = (liste) => liste.find((o) => o.textContent.trim().toLowerCase() === voulu) || liste.find((o) => o.textContent.toLowerCase().includes(voulu));
    if (el.tagName === "SELECT") {
      const o = choisirDans([...el.options]);
      if (!o) return "option introuvable. Options : " + [...el.options].slice(0, 40).map((x) => x.text.trim()).join(" | ");
      ecrire(el, "value", o.value); signaler(el);
      return "choisi";
    }
    el.click(); await attendre(600);
    const o = voulu && choisirDans([...document.querySelectorAll('[role="option"]')]);
    if (!o) return "liste ouverte mais option introuvable : relis la page";
    o.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); o.click();
    return "choisi dans la liste";
  }
  if (nom === "cocher") {
    const lab = ((el.closest("label")?.innerText || el.getAttribute("aria-label") || "") + " " + (el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText || "" : "")).toLowerCase();
    if (/newsletter|offres commerciales|marketing|partenaires|promotional|news and offers/.test(lab) && entree.coche) return "REFUSÉ : pas de newsletter ni d'offres commerciales.";
    const coche = !!(el.checked || el.getAttribute("aria-checked") === "true");
    if (coche !== !!entree.coche) el.click();
    return entree.coche ? "coché" : "décoché";
  }
  if (nom === "joindre") {
    if (!fichier) return `REFUSÉ : pas de fichier « ${entree.fichier} » pour cette candidature.`;
    // bouton « Importer » : le navigateur n'ouvre pas le sélecteur sans la personne, on vise le champ fichier voisin
    let champ = el.tagName === "INPUT" && type === "file" ? el : null;
    for (let p = el; !champ && p && p !== document.body; p = p.parentElement) { const L = p.querySelectorAll('input[type="file"]'); if (L.length === 1) champ = L[0]; else if (L.length) break; }
    if (!champ) return "ÉCHEC : vise directement le champ fichier (type file)";
    const octets = Uint8Array.from(atob(fichier.base64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer(); dt.items.add(new File([octets], fichier.nom, { type: "application/pdf" }));
    champ.files = dt.files; signaler(champ);
    await attendre(1500);
    return `${fichier.nom} joint`;
  }
  if (nom === "cliquer") {
    const lien = el.closest("a[href]");
    if (lien) {
      let u = null; try { u = new URL(lien.getAttribute("href"), location.href); } catch {}
      if (u && interdit.test(u.hostname)) return "REFUSÉ : ce lien mène à un site qui interdit les robots. Termine avec bloquee / site.";
      if (lien.target === "_blank") lien.target = "_self"; // sans geste de la personne, un nouvel onglet serait bloqué
    }
    // après le retour de cette fonction : la page peut changer pendant le clic
    setTimeout(() => el.click(), 50);
    return "cliqué";
  }
  return "action inconnue";
}

/** Le texte de l'annonce affichée : sa fiche « JobPosting » (celle que lit Google), sinon le texte principal ; rien s'il est trop court. */
export function jbAnnonce() {
  const net = (s) => String(s || "").replace(/\s+/g, " ").trim(), mots = (s) => net(s).split(" ").filter(Boolean).length;
  const texte = (html) => { const d = new DOMParser().parseFromString(String(html || ""), "text/html"); const t = d.body.textContent || ""; return /<[a-z][^>]*>/i.test(t) ? new DOMParser().parseFromString(t, "text/html").body.textContent : t; };
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    let j; try { j = JSON.parse(s.textContent); } catch { continue; }
    const pile = [j];
    for (let n = 0; pile.length && n < 200; n++) {
      const x = pile.shift();
      if (!x || typeof x !== "object") continue;
      if (Array.isArray(x)) { pile.push(...x); continue; }
      if ([].concat(x["@type"] || []).includes("JobPosting") && mots(x.description) >= 50) {
        const lieu = [].concat(x.jobLocation || [])[0]?.address;
        return { description: net(texte(String(x.description).replace(/<(br|\/p|\/li|\/h\d|\/div)\b[^>]*>/gi, " $&"))).slice(0, 4000), ville: lieu && typeof lieu === "object" ? net(lieu.addressLocality) : "" };
      }
      if (x["@graph"]) pile.push(x["@graph"]);
    }
  }
  const zone = document.querySelector("main, [role=main], article"), t = net(zone && zone.innerText); // jamais tout le <body> : bandeau cookies, liste d'offres
  return mots(t) >= 60 && /mission|profil|poste|responsabilit|comp[ée]tence|exp[ée]rience|requirements|responsibilit|qualification/i.test(t) ? { description: t.slice(0, 4000), ville: "" } : null;
}

/** Le petit bandeau « Jobolino remplit… » en bas de l'onglet de l'agent (cadre principal). Dans une ombre fermée :
    jbLire ne le voit pas, la page ne peut pas le toucher. etat = "marche" (bouton Arrêter) ou "bloque" (texte = à toi de finir). */
export function jbBandeau(etat, texte) {
  let hote = document.getElementById("jb-bandeau-hote");
  if (hote) hote.remove();
  hote = document.createElement("div");
  hote.id = "jb-bandeau-hote";
  hote.style.cssText = "all:initial;position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483647";
  const ombre = hote.attachShadow({ mode: "closed" });
  const boite = document.createElement("div");
  boite.style.cssText = "font:600 14px/1.3 system-ui,sans-serif;color:#fff;background:#5b3fd6;padding:10px 14px;border-radius:999px;box-shadow:0 6px 24px rgba(40,20,120,.35);display:flex;gap:12px;align-items:center;max-width:min(560px,90vw)";
  const mot = document.createElement("span");
  mot.textContent = etat === "bloque" ? "Jobolino s'arrête ici : " + (texte || "à toi de finir.") : "Jobolino remplit ta candidature…";
  boite.append(mot);
  if (etat !== "bloque") {
    const b = document.createElement("button");
    b.textContent = "Arrêter";
    b.style.cssText = "font:600 13px system-ui,sans-serif;border:0;border-radius:999px;padding:6px 12px;background:#fff;color:#5b3fd6;cursor:pointer";
    b.addEventListener("click", () => { mot.textContent = "Arrêt…"; b.remove(); chrome.runtime.sendMessage({ jb: "arreter" }); });
    boite.append(b);
  }
  ombre.append(boite);
  (document.body || document.documentElement).append(hote);
}
