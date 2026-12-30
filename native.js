/* Appli iPhone / Android de Jobolino (Capacitor). Ce fichier n'est mis que dans l'appli des stores
   (scripts/build_www.mjs l'ajoute en premier dans index.html) ; sur le site, il ne fait rien.
   Dans l'appli, il :
   - enregistre et partage les fichiers (PDF de CV et de lettre, export des données, rendez-vous .ics,
     pièces jointes rangées) avec la feuille de partage du téléphone : une appli n'a pas de « Téléchargements » ;
   - ouvre les pages légales et les liens externes dans le navigateur ;
   - gère le bouton retour d'Android, la barre d'état, les notifications de l'iPhone et la mesure d'audience. */
(function () {
  const Cap = window.Capacitor;
  const vraieAppli = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  // Fenêtre « Partager › Jobolino » de l'iPhone (ios/App/Partage, 24/12/2026) : la même page, sans Capacitor, dans l'extension.
  // L'extension pose window.JB_FENETRE avant tout script. Elle garde la base de l'appli des stores, rien d'autre de ce fichier.
  const fen = !vraieAppli && !!window.JB_FENETRE && typeof window.JB_FENETRE === "object";
  const native = vraieAppli || fen;
  window.JB_NATIVE = native;
  if (!native) return;
  const platform = fen ? "ios" : Cap.getPlatform(); // "ios" ou "android"
  const SITE = "https://tulliodisegni-art.github.io/Jobello/";
  /* ---------- comptes propres à l'appli des stores (18/12/2026) ----------
     L'appli a sa base à elle (« Jobolino ») : un compte créé ici ne sert qu'à Jobolino, pas à Mijonote ni aux autres.
     config.js reprend cette configuration. Claude (fonction « ia ») reste servi par la base Jobello : il ne lit aucun compte. */
  window.JOBELLO_STORE_CONFIG = {
    url: "https://plfxbkyxgjeovxlahasg.supabase.co", key: "sb_publishable_SqXqsjyHPQ9D8bb7k_JdfQ_VYYqN8Hv",
    ia: "https://vvxkkqcmjrwytagbxdfg.supabase.co", iaKey: "sb_publishable_A-kJQIoJXxdXmjHF8iM40g_RP6myhMo",
    lien: SITE, appli: true
  };
  const plugin = (n) => (fen ? null : (Cap.Plugins && Cap.Plugins[n]) || (Cap.registerPlugin ? Cap.registerPlugin(n) : null));
  document.documentElement.classList.add("native", "native-" + platform);

  /* ---------- fenêtre « Partager › Jobolino » (extension iPhone) ----------
     La page parle à l'extension (ShareViewController.swift, messageHandler « fenetre ») :
     - « session » : la session de la fenêtre chaque fois qu'elle change (renouvelée, ou effacée), gardée dans le trousseau ;
     - « fin » : la réponse à « Postuler à cette offre ? » est donnée (postuler.js), la fenêtre dit le résultat et se ferme. */
  if (fen) {
    document.documentElement.classList.add("fenetre");
    const poste = (m) => { try { window.webkit.messageHandlers.fenetre.postMessage(m); } catch (e) {} };
    window.jbFenetreFin = (message) => poste({ type: "fin", message: message || "" });
    // 25/12/2026 (4e passe) : question répondue et enregistrée (postuler.js). Fermée avant, l'extension garde le lien.
    window.jbPartageFait = () => poste({ type: "repondu" });
    // « Fermer » pendant « Préparer mon dossier » (fait dans la page) : l'extension demande d'abord confirmation.
    window.jbFenetreOccupe = () => { try { return typeof prepBusy !== "undefined" && !!prepBusy; } catch (e) { return false; } };
    let derniere = null;
    const rendre = () => { let v = ""; try { v = localStorage.getItem("jobello.auth") || ""; } catch (e) {} if (v !== derniere) { derniere = v; poste({ type: "session", valeur: v }); } };
    const brancher = () => { const s = window.jobelloSupa && window.jobelloSupa(); if (!s || !s.sb) return false; s.sb.auth.onAuthStateChange(() => setTimeout(rendre, 50)); rendre(); return true; };
    (function essai(n) { if (!brancher() && n < 40) setTimeout(() => essai(n + 1), 500); })(0);
    // Session refusée par Supabase (révoquée) : la page n'a plus de compte et l'écouteur ci-dessus ne s'est peut-être jamais
    // branché. On regarde aussi toutes les 3 s : une session disparue est effacée du trousseau, et l'appli en refait une.
    setInterval(rendre, 3000);
    return;
  }

  /* ---------- fichiers : feuille de partage du téléphone ---------- */
  const Share = plugin("Share"), FS = plugin("Filesystem");
  const b64 = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = () => ko(r.error); r.readAsDataURL(blob); });
  const safeName = (n) => String(n || "fichier").replace(/[^\w.\-]+/g, "_").slice(-80) || "fichier";
  if (Share) {
    navigator.canShare = (d) => !!d && (!d.files || !d.files.length || !!FS);
    navigator.share = async (d = {}) => {
      const files = [];
      try {
        for (const f of d.files || []) {
          const w = await FS.writeFile({ path: "partage/" + Date.now() + "-" + safeName(f.name), data: await b64(f), directory: "CACHE", recursive: true });
          files.push(w.uri);
        }
        await Share.share({ title: d.title, text: d.text, url: d.url, files: files.length ? files : undefined, dialogTitle: "Partager" });
      } catch (e) {
        const err = new Error(String((e && e.message) || e));
        if (/cancel/i.test(err.message)) err.name = "AbortError";
        throw err;
      }
    };
  }
  // Déconnexion / suppression du compte (sync.js nettoyerAppareil) : les fichiers partagés (CV, lettres) ne restent pas dans le téléphone
  window.jbPartageVider = () => (FS ? Promise.resolve(FS.rmdir({ path: "partage", directory: "CACHE", recursive: true })).catch(() => {}) : Promise.resolve());
  const EXT = { "application/pdf": ".pdf", "application/json": ".json", "text/calendar": ".ics", "image/png": ".png", "image/jpeg": ".jpg", "text/plain": ".txt" };
  const shareBlob = (blob, name) => {
    let n = String(name || "fichier").trim() || "fichier";
    if (!/\.\w{2,4}$/.test(n) && EXT[blob.type]) n += EXT[blob.type];
    return navigator.share({ files: [new File([blob], n, { type: blob.type || "application/octet-stream" })] }).catch(() => {});
  };
  // les fichiers préparés par l'appli (URL.createObjectURL) : gardés un moment, même si la page les libère tout de suite
  const blobs = new Map();
  const realCreate = URL.createObjectURL.bind(URL), realRevoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (o) => { const u = realCreate(o); if (o instanceof Blob) blobs.set(u, o); return u; };
  URL.revokeObjectURL = (u) => { setTimeout(() => { blobs.delete(u); realRevoke(u); }, 60000); };
  const blobOf = async (href) => blobs.get(href) || (await (await fetch(href)).blob());
  const isFile = (a) => /^(blob|data):/i.test(a.getAttribute("href") || "");
  const saveLink = (a) => blobOf(a.href).then((b) => shareBlob(b, a.getAttribute("download") || a.textContent)).catch(() => {});
  // a.click() sur un lien de téléchargement créé par la page (PDF, export, rendez-vous)
  const realClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (isFile(this)) { saveLink(this); return; } return realClick.call(this); };
  // window.open : une fenêtre factice quand le lien part dans le navigateur (sinon la page l'ouvrirait une 2e fois)
  const realOpen = window.open.bind(window);
  const factice = () => ({ closed: false, close() { this.closed = true; }, focus() {}, blur() {}, postMessage() {}, location: {} });
  window.open = function (url, target, features) {
    const s = url == null ? "" : String(url);
    if (/^blob:/i.test(s)) { blobOf(s).then((b) => shareBlob(b, "fichier")).catch(() => {}); return factice(); }
    let u = null; try { u = s ? new URL(s, location.href) : null; } catch (e) {}
    if (u && u.origin === location.origin && !/(^|\/)(index\.html)?$/.test(u.pathname)) return realOpen(SITE + u.pathname.replace(/^\//, "") + u.search + u.hash, "_blank") || factice();
    return realOpen(url, target, features) || factice();
  };

  // page d'un site d'emploi ouverte par-dessus l'appli (navigateur intégré) : on ferme et on revient dans Jobolino
  /* 26/12/2026 : vue web intégrée (@capacitor/inappbrowser) qui signale chaque page atteinte : l'adresse où la personne
     s'arrête remonte toute seule (siPage). Builds sans ce module : vue Safari (Browser), sans adresse. */
  const VUE = { showToolbar: true, showURL: true, clearCache: false, clearSessionCache: false, mediaPlaybackRequiresUserAction: false,
    closeButtonText: "Fermer", toolbarPosition: 0, showNavigationButtons: true, leftToRight: false, customWebViewUserAgent: null,
    android: { allowZoom: true, hardwareBack: true, pauseMedia: true, isIsolated: true, successUrlPatterns: [] },
    iOS: { allowOverScroll: true, enableViewportScale: true, allowInLineMediaPlayback: false, surpressIncrementalRendering: false, viewStyle: 2, animationEffect: 2, allowsBackForwardNavigationGestures: true } };
  const viaSafari = (url, siFerme) => { const B = plugin("Browser"); if (siFerme && B?.addListener) { try { const h = B.addListener("browserFinished", () => { Promise.resolve(h).then((x) => x?.remove?.()); siFerme(); }); } catch {} } if (B && B.open) B.open({ url }).catch(() => realOpen(url, "_blank")); else realOpen(url, "_blank"); };
  // siFerme : la personne a touché « Fermer » (ou fini) : l'appli reprend la suite
  window.jobelloOuvrirPage = async (url, siPage, siFerme) => {
    const I = (Cap.isPluginAvailable && Cap.isPluginAvailable("InAppBrowser")) ? plugin("InAppBrowser") : null;
    if (!I || !I.openInWebView) return viaSafari(url, siFerme);
    try {
      try { await I.removeAllListeners(); } catch {}
      if (siPage) await I.addListener("browserPageNavigationCompleted", (d) => { try { if (d && /^https?:\/\//i.test(d.url || "")) siPage(d.url); } catch {} });
      await I.addListener("browserClosed", () => { try { I.removeAllListeners(); } catch {} try { siFerme?.(); } catch {} });
      await I.openInWebView({ url, options: VUE });
    } catch { viaSafari(url, siFerme); }
  };

  /* ---------- liens touchés ---------- */
  document.addEventListener("click", (ev) => {
    const a = ev.target && ev.target.closest && ev.target.closest("a[href]");
    if (!a) return;
    const href = a.getAttribute("href") || "";
    // fichier rangé dans l'appli (CV, pièce jointe) : feuille de partage (Aperçu, Enregistrer dans Fichiers, Mail…)
    if (href.startsWith("/_blob/")) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      Promise.resolve(window.jobelloBlob && window.jobelloBlob(href.slice(7)))
        .then((u) => (u ? blobOf(u).then((b) => shareBlob(b, a.getAttribute("download") || a.textContent)) : (window.toast || alert)("Ce fichier n'est plus là. Ferme la fiche, rouvre-la, puis réessaie.")))
        .catch(() => {});
      return;
    }
    if (isFile(a)) { ev.preventDefault(); saveLink(a); return; }
    if (!href || href.startsWith("#") || /^(mailto|tel|sms|javascript):/i.test(href)) return;
    let u; try { u = new URL(href, location.href); } catch (e) { return; }
    if (u.origin !== location.origin) return; // les sites externes s'ouvrent déjà dans le navigateur
    if (/(^|\/)(index\.html)?$/.test(u.pathname)) return;
    // pages légales, présentation… : sur le site, dans le navigateur (une appli iPhone n'a pas de bouton retour)
    ev.preventDefault();
    realOpen(SITE + u.pathname.replace(/^\//, "") + u.search + u.hash, "_blank");
  }, true);

  /* ---------- retour (bouton d'Android, glissement depuis le bord sur iPhone) : ferme d'abord ce qui est ouvert ---------- */
  const App = plugin("App");
  const retour = (siRien) => { // siRien : appelé si rien n'était ouvert
    // 25/12/2026 4e passe : la question « Utiliser Claude ? » est au-dessus de tout : retour = « Pas maintenant »
    const ia = document.querySelector("div#jb-ia .no");
    if (ia) { ia.click(); return; }
    const fete = document.querySelector("#jb-win .no"); // carte « Ton premier entretien ! » : elle d'abord
    if (fete) { fete.click(); return; }
    const signal = document.querySelector("#signal-dlg[open]");
    if (signal) { signal.close(); return; }
    // 25/12/2026 4e passe : les fenêtres posées par-dessus l'appli (écran du code, Coach+, fiche, visite) : la dernière d'abord
    const dernier = (q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length).pop();
    const code = dernier("#jb-back"); // écran du code reçu par e-mail : revenir à « Créer mon compte »
    if (code) { code.click(); return; }
    const fen = dernier(".cp-ov") || dernier(".fi-ov");
    if (fen) {
      const x = fen.querySelector('[data-cpx="fermer"], [data-cpa="plustard"], [data-fi-go="fermer"], [data-vi="fin"], [data-ordi="fermer"], [data-g="tard"], [data-pc="fermer"], [data-ec="fermer"]');
      if (x) x.click(); else fen.remove();
      return;
    }
    // 26/12/2026 : feuille « À toi » d'abord (une adresse collée ne part pas sans le demander), « Mes agents » reste ouvert
    const feuille = document.getElementById("ts-fond");
    if (feuille) {
      const adr = feuille.querySelector("#ts-adr");
      if (!adr || !adr.value.trim() || confirm("Fermer sans garder l'adresse collée ?")) feuille.querySelector('[data-dv="feuille-x"]')?.click();
      return;
    }
    const sheet = document.querySelector("#overlay:not([hidden])");
    // « J'ai eu un appel » : on referme ce bloc (en demandant si quelque chose a été tapé), pas toute la fiche
    const appel = sheet && sheet.querySelector('#hc-box [data-act="hc-cancel"]');
    if (appel) { if (!window.jobelloSaisieAppel?.() || confirm("Fermer sans enregistrer ?")) appel.click(); return; }
    // CV ou lettre ouvert depuis une candidature : on y revient
    const revenir = sheet && sheet.querySelector('[data-act="cand-back"]');
    if (revenir) { revenir.click(); return; }
    if (sheet && window.jobelloRetourCand && window.jobelloRetourCand()) return;
    if (sheet && typeof window.fermerSheet === "function") { window.fermerSheet(); return; }
    if (sheet && typeof window.closeSheet === "function") { window.closeSheet(); return; }
    const btn = document.querySelector('#jb-close, #jb-nx, #jr [data-a="annuler"], [data-cours-fermer]');
    if (btn) { btn.click(); return; }
    // écran « Mes agents » : du détail d'un agent on revient à la liste (« ‹ Tous ») avant de fermer
    const direct = dernier('.dv-ov [data-dv="bureau"]') || dernier('.dv-ov [data-dv="close"]');
    if (direct) { direct.click(); return; }
    // panneau de préparation du dossier : fini ou interrompu, on le ferme ; en cours, on le réduit (sans l'arrêter)
    if (!document.querySelector(".sw-ov:not([hidden]), .jb-ov")) {
      const prep = dernier('#live [data-live="close"]') || dernier('#live [data-live="toggle"][aria-expanded="true"]');
      if (prep) { prep.click(); return; }
    }
    // les autres fenêtres se ferment avec la touche Échap : on regarde si quelque chose a bougé
    let bouge = false;
    const mo = new MutationObserver(() => { bouge = true; });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class", "style"] });
    (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    setTimeout(() => {
      mo.disconnect();
      if (!bouge && siRien) siRien();
    }, 120);
  };
  if (App && platform === "android") {
    // Android : si rien n'était ouvert, revient à l'accueil, puis quitte
    App.addListener("backButton", () => retour(() => {
      if (document.querySelector(".jb-ov")) { App.exitApp(); return; } // écran de connexion
      const onglet = location.hash.slice(1);
      if (onglet && !onglet.startsWith("accueil")) { location.hash = "accueil"; return; }
      App.exitApp();
    }));
  }

  /* ---------- iPhone : glisser depuis le bord gauche ferme ce qui est ouvert (comme la croix),
     et toucher l'heure en haut de l'écran remonte aussi dans une fiche ouverte (l'iPhone ne le fait que pour la page) ---------- */
  if (platform === "ios") {
    let bord = null;
    document.addEventListener("touchstart", (e) => {
      const t = e.touches.length === 1 && e.touches[0];
      bord = t && t.clientX <= 24 ? { x: t.clientX, y: t.clientY, t: Date.now() } : null;
    }, { capture: true, passive: true });
    document.addEventListener("touchend", (e) => {
      const s = bord; bord = null;
      const t = s && e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - s.x, dy = Math.abs(t.clientY - s.y);
      if (dx > 70 && dy < dx * 0.6 && Date.now() - s.t < 800) retour();
    }, { capture: true, passive: true });
    window.addEventListener("statusTap", () => {
      // la première zone qui défile sous le milieu de l'écran (une petite bulle par-dessus ne compte pas)
      for (const haut of document.elementsFromPoint(innerWidth / 2, innerHeight / 2)) {
        for (let el = haut; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
          const o = getComputedStyle(el).overflowY;
          if ((o === "auto" || o === "scroll") && el.scrollTop > 0) { el.scrollTo({ top: 0, behavior: "smooth" }); return; }
        }
      }
    });
  }

  /* ---------- « Partager › Jobolino » depuis un site carrière, LinkedIn, Indeed… ----------
     iPhone : extension « Partage » (ios/App/Partage) ; Android : menu Partager (MainActivity.java).
     Les deux ouvrent l'appli avec jobolino://partage?texte=… : on recharge la page avec ?texte=…, lu par postuler.js.
     L'adresse déjà lue est notée : après le rechargement, l'adresse de lancement est encore la même, il ne faut pas la relire. */
  if (App) {
    const recevoir = (u, auLancement) => {
      let x; try { x = new URL(u); } catch (e) { return; }
      if (x.protocol !== "jobolino:") return;
      // widget de l'écran d'accueil : jobolino://candidature?id=… ouvre le dossier, jobolino://offres l'onglet Offres
      if (["candidature", "offres", "ouvrir"].includes(x.host)) { ouvrirDepuisWidget(x.host, x.searchParams.get("id")); return; }
      // 2e passe du 23/12/2026 : seul jobolino://partage?texte=… est accepté, et seulement son texte (pas d'autres paramètres
      // glissés dans un lien piégé). postuler.js demande ensuite « Postuler à cette offre ? » avant tout envoi.
      if (x.host !== "partage") return;
      const texte = x.searchParams.get("texte"); if (!texte) return;
      try { if (auLancement && sessionStorage.getItem("partage.lu") === u) return; sessionStorage.setItem("partage.lu", u); } catch (e) {}
      location.replace(location.pathname + "?texte=" + encodeURIComponent(texte.slice(0, 6000)));
    };
    App.getLaunchUrl().then((r) => r && r.url && recevoir(r.url, true)).catch(() => {});
    App.addListener("appUrlOpen", (e) => e && e.url && recevoir(e.url, false));
  }

  /* iPhone : l'extension « Partage » n'ouvre plus l'appli (Apple ne le permet pas) : elle range le lien dans le trousseau
     partagé (WidgetPont.swift › partages). À chaque ouverture ou retour dans l'appli, on prend le plus ancien et on recharge
     la page avec ?texte=…, comme avant. Il n'est effacé qu'après la réponse à « Postuler à cette offre ? » (postuler.js) :
     pas connecté ou appli fermée avant, il est reproposé. Un seul à la fois, et jamais de rechargement tant qu'un partage
     est en attente dans la page. Déconnexion : tous les partages en attente sont effacés (sync.js). */
  const Pont = plugin("Widget");
  if (Pont && platform === "ios") {
    const CLE = "partage.garde";
    let pris = new URLSearchParams(location.search).has("texte");
    const garde = (texte) => {
      try { const g = JSON.parse(sessionStorage.getItem(CLE) || "null"); return g && g.texte === String(texte).trim() ? g : null; } catch (e) { return null; }
    };
    const enAttente = async () => { try { return ((await Pont.partages()) || {}).liste || []; } catch (e) { return []; } };
    window.jbPartageGarde = (texte) => !!garde(texte);
    window.jbPartageFait = async (texte) => {
      const g = garde(texte); if (!g) return;
      try { sessionStorage.removeItem(CLE); await Pont.partageFait({ id: g.id }); pris = false; } catch (e) {}
    };
    window.jbPartagesVider = async () => {
      try { await Pont.partageSession({ valeur: "" }); } catch (e) {} // la fenêtre Partager ne garde pas un compte déconnecté
      for (const p of await enAttente()) { try { await Pont.partageFait({ id: p.id }); } catch (e) {} }
    };
    // La fenêtre « Partager › Jobolino » affiche la vraie page de l'appli : il lui faut sa PROPRE session du compte (une 2e,
    // fabriquée par la fonction « fenetre » de la base). Partager celle de l'appli la déconnecterait dès que l'extension
    // la renouvelle (rotation des jetons de Supabase). Demandée une fois par compte et par téléphone.
    const sessionFenetre = async () => {
      const s = window.jobelloSupa && window.jobelloSupa(); if (!s || !s.sb || !s.user || !window.supabase) return;
      const C = window.JOBELLO_STORE_CONFIG;
      let cur = ""; try { cur = ((await Pont.partageSession({ lire: true })) || {}).valeur || ""; } catch (e) { return; }
      try { const o = cur ? JSON.parse(cur) : null; if (o && o.refresh_token && o.user && o.user.id === s.user.id) return; } catch (e) {}
      const { data: g } = await s.sb.auth.getSession(); const jwt = g && g.session && g.session.access_token; if (!jwt) return;
      const r = await fetch(C.url + "/functions/v1/fenetre", { method: "POST", headers: { "content-type": "application/json", apikey: C.key, authorization: "Bearer " + jwt }, body: JSON.stringify({ action: "session" }) });
      const o = await r.json().catch(() => ({})); if (!o || !o.token_hash) return;
      const c = window.supabase.createClient(C.url, C.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "jobello.fenetre" } });
      const { data, error } = await c.auth.verifyOtp({ token_hash: o.token_hash, type: "magiclink" });
      if (error || !data || !data.session || !data.session.user || data.session.user.id !== s.user.id) return;
      await Pont.partageSession({ valeur: JSON.stringify(data.session) });
    };
    const quandConnecte = () => { if (window.jobelloReady) window.jobelloReady.then(() => setTimeout(() => sessionFenetre().catch(() => {}), 4000)); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", quandConnecte); else quandConnecte();
    if (App) App.addListener("appStateChange", (e) => { if (e && e.isActive) sessionFenetre().catch(() => {}); });
    const lireGardes = async () => {
      if (pris) return;
      const p = (await enAttente()).find((x) => x && x.id && x.texte);
      if (!p || pris) return;
      pris = true;
      const texte = String(p.texte).slice(0, 6000);
      try { sessionStorage.setItem(CLE, JSON.stringify({ id: p.id, texte: texte.trim() })); } catch (e) {}
      location.replace(location.pathname + "?texte=" + encodeURIComponent(texte));
    };
    lireGardes();
    if (App) App.addListener("appStateChange", (e) => { if (e && e.isActive) lireGardes(); });
  }

  /* ---------- widgets de l'écran d'accueil (ios/App/WidgetAccueil, android …/WidgetAccueil.java) ----------
     Ta prochaine action (la 1re de « À faire »), tes entretiens à venir et le nombre d'offres à trier. Écrit pour le
     widget à l'ouverture de l'appli puis quand on la quitte. Rien n'est envoyé sur internet. */
  const Widget = plugin("Widget");
  const propre = (t) => String(t || "").replace(/\s+·\s+/g, ", ").trim();
  // 25/12/2026 4e passe : le widget garde ce texte plusieurs jours : rien de relatif (« aujourd'hui » serait faux demain)
  function quandDurable(w) {
    const le = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return "le " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); };
    return String(w || "").replace(/aujourd'hui/i, () => le(0)).replace(/\bdemain\b/i, () => le(1))
      .replace(/\d+ j de retard/i, "en retard").replace(/\d+ j sans/i, "sans");
  }
  function donneesWidget() {
    if (typeof state === "undefined" || !state.loaded || typeof homeTasks !== "function") return null;
    const d = new Date(), jour = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const t = homeTasks().find((x) => x.k !== "ent" && x.c);
    const ents = state.cands.filter((c) => !archivedCand(c) && entretienAVenir(c))
      .sort((a, b) => (a.dateEntretien + (a.heureEntretien || "")).localeCompare(b.dateEntretien + (b.heureEntretien || ""))).slice(0, 4)
      .map((c) => ({ id: c.id, societe: c.entreprise || "", poste: c.poste || "", date: c.dateEntretien, heure: (c.heureEntretien || "").slice(0, 5), type: propre(c.typeEntretien) }));
    // « Mode discret » (Réglages) : le widget ne nomme aucune société non plus
    const discret = !!(window.jobelloStore && window.jobelloStore.get("notifDiscret", false));
    return {
      jour,
      action: t ? { id: t.c.id, titre: discret ? "Une action à faire" : propre(t.t), sous: discret ? "" : propre(t.s || t.c.poste), quand: propre(quandDurable(t.w)) } : null,
      entretiens: discret ? ents.map((e) => ({ ...e, societe: "", poste: "" })) : ents,
      offres: typeof window.jbOffresATrier === "function" ? window.jbOffresATrier() : 0,
      vide: !state.cands.length
    };
  }
  if (Widget) {
    let dernier = "";
    const envoyer = () => {
      let d = null; try { d = donneesWidget(); } catch (e) {}
      if (!d) return;
      const texte = JSON.stringify(d);
      if (texte === dernier) return;
      Widget.maj({ donnees: texte, images: [] }).then(() => { dernier = texte; }).catch(() => {});
    };
    // Déconnexion / suppression du compte (sync.js nettoyerAppareil) : plus rien de la personne sur l'écran d'accueil
    window.jbWidgetVider = () => { dernier = ""; return Promise.resolve(Widget.vider ? Widget.vider({}) : Widget.maj({ donnees: "{}", images: [] })).catch(() => {}); };
    addEventListener("load", () => setTimeout(envoyer, 8000));
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") envoyer(); });
    if (App) App.addListener("appStateChange", (e) => { if (e && !e.isActive) envoyer(); });
  }
  function ouvrirDepuisWidget(quoi, id) {
    if (quoi === "offres") { location.hash = "plateformes"; return; }
    if (quoi !== "candidature" || !id) return;
    let essais = 0;
    const t = setInterval(() => {
      essais++;
      let ok = false;
      try { ok = state.loaded && state.cands.some((c) => c.id === id); } catch (e) {}
      // 25/12/2026 (4e passe) : jamais par-dessus une saisie (index.html, ouvrirSansEcraser)
      if (ok && typeof openCand === "function") { clearInterval(t); const c = state.cands.find((x) => x.id === id); ouvrirSansEcraser(() => openCand(id), `À voir : ${c.entreprise || c.poste || "ta candidature"}`); }
      else if (essais > 60) clearInterval(t);
    }, 250);
  }

  /* ---------- barre d'état assortie au thème (clair, sombre ou celui du téléphone) ---------- */
  const Bar = plugin("StatusBar");
  const sombre = () => { const t = document.documentElement.dataset.theme; return t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches); };
  const syncBar = () => {
    if (!Bar) return;
    const d = sombre();
    Bar.setStyle({ style: d ? "DARK" : "LIGHT" }).catch(() => {});
    if (platform === "android") Bar.setBackgroundColor({ color: d ? "#0f2a33" : "#f4f8f7" }).catch(() => {});
  };
  syncBar();
  new MutationObserver(syncBar).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncBar); } catch (e) {}

  /* ---------- notifications du téléphone (iPhone : APNs) ----------
     notifs.js s'en sert à la place des notifications du navigateur (Web Push n'existe pas dans une appli).
     Le serveur (fonction « notifications » de la base Jobolino) envoie aux jetons rangés dans push_subs. */
  const Push = plugin("PushNotifications");
  const pushOK = !!Push && platform === "ios"; // Android : il faudra le fichier Firebase (google-services.json)
  const attente = [];
  if (pushOK) {
    Push.addListener("registration", (t) => { attente.splice(0).forEach((f) => f.ok(t.value)); });
    Push.addListener("registrationError", (e) => { attente.splice(0).forEach((f) => f.ko(new Error((e && e.error) || "L'iPhone a refusé l'inscription aux notifications."))); });
    // notification touchée : on ouvre la bonne candidature (notifs.js, ou plus tard s'il n'est pas encore prêt)
    Push.addListener("pushNotificationActionPerformed", (a) => {
      const d = (a && a.notification && a.notification.data) || {};
      if (!d.url) return;
      if (typeof window.jobelloOuvrir === "function") window.jobelloOuvrir(d.url); else window.jobelloOuvrirPlusTard = d.url;
    });
  }
  window.JBPush = pushOK ? {
    appareil: "iPhone",
    permission: async () => (await Push.checkPermissions()).receive, // "granted", "denied", "prompt"…
    demander: async () => (await Push.requestPermissions()).receive,
    jeton: () => new Promise((ok, ko) => {
      const f = { ok, ko }; attente.push(f);
      setTimeout(() => { const i = attente.indexOf(f); if (i >= 0) { attente.splice(i, 1); ko(new Error("L'iPhone n'a pas répondu : réessaie dans un instant.")); } }, 20000);
      Push.register().catch((e) => { const i = attente.indexOf(f); if (i >= 0) attente.splice(i, 1); ko(e); });
    }),
  } : null;

  /* ---------- mesure d'audience : distinguer l'appli des stores du site ---------- */
  addEventListener("load", () => {
    try {
      if (!window.posthog) return;
      window.posthog.register({ appli: "store", plateforme: platform });
      // 1er lancement après installation : compté une seule fois par appareil (suivi « installations » dans QG Business).
      // Seul un repère « déjà compté » est gardé, aucun identifiant.
      if (!localStorage.getItem("appli.installee")) {
        localStorage.setItem("appli.installee", "1");
        window.mesure && window.mesure("appli_installee", { plateforme: platform });
      }
    } catch (e) {}
  });

  /* ---------- achats Coach+ (Apple / Google, via RevenueCat) ----------
     Pass Coach+ 30 jours, payé une fois (pas d'abonnement), et recharges. Le compte RevenueCat porte l'identifiant
     du compte Jobolino : l'achat arrive à la base (fonction « coachplus-paiements ») qui ouvre le pass, jamais l'appli.
     coachplus.js appelle window.jobelloAchats.{ preparer, produits, acheter, restaurer }. */
  const Purchases = plugin("Purchases");
  let rcPret = null;
  window.jobelloAchats = Purchases && {
    plateforme: platform,
    // cles = { ios: "appl_…", android: "goog_…" } (clés PUBLIQUES, lues dans coachplus_etat), uid = id du compte connecté
    preparer(cles, uid) {
      const cle = cles && cles[platform];
      if (!cle || !uid) return Promise.reject(new Error("Achats pas encore ouverts"));
      if (!rcPret || rcPret.uid !== uid) {
        const p = Purchases.configure({ apiKey: cle, appUserID: uid }).then(() => true);
        rcPret = { uid, p: p.catch((e) => { rcPret = null; throw e; }) };
      }
      return rcPret.p;
    },
    // [{ id, titre, prix (texte affiché par le store, ex. « 49,99 € ») }]
    // type : "NON_SUBSCRIPTION" (Coach+, par défaut) ou "SUBSCRIPTION" (abonnement Coach, coach.js)
    async produits(ids, type) {
      const { products } = await Purchases.getProducts({ productIdentifiers: ids, type: type || "NON_SUBSCRIPTION" });
      // Android : un abonnement arrive sous la forme « coach_mensuel:forfait » (forfait de base Google) ; on garde le début
      return (products || []).map((p) => ({ id: String(p.identifier || "").split(":")[0], titre: p.title, prix: p.priceString, brut: p }));
    },
    // true si payé, false si la personne a annulé ; une erreur sinon
    async acheter(produit) {
      try { await Purchases.purchaseStoreProduct({ product: produit.brut }); return true; }
      catch (e) { if (e && (e.userCancelled || /cancel/i.test(String(e.code || e.message)))) return false; throw e; }
    },
    restaurer() { return Purchases.restorePurchases(); },
  };
})();
