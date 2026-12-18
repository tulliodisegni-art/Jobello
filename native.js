/* Appli iPhone / Android de Jobolino (Capacitor). Ce fichier n'est mis que dans l'appli des stores
   (scripts/build_www.mjs l'ajoute en premier dans index.html) ; sur le site, il ne fait rien.
   Dans l'appli, il :
   - enregistre et partage les fichiers (PDF de CV et de lettre, export des données, rendez-vous .ics,
     pièces jointes rangées) avec la feuille de partage du téléphone : une appli n'a pas de « Téléchargements » ;
   - ouvre les pages légales et les liens externes dans le navigateur ;
   - gère le bouton retour d'Android, la barre d'état et la mesure d'audience ;
   - prend en silence le nouveau code publié avec le site (mise à jour express, voir APPLI-MOBILE.md). */
(function () {
  const Cap = window.Capacitor;
  const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  window.JB_NATIVE = native;
  if (!native) return;
  const platform = Cap.getPlatform(); // "ios" ou "android"
  const SITE = "https://tulliodisegni-art.github.io/Jobello/";
  /* ---------- comptes propres à l'appli des stores (18/12/2026) ----------
     L'appli a sa base à elle (« Jobolino ») : un compte créé ici ne sert qu'à Jobolino, pas à Mijonote ni aux autres.
     config.js reprend cette configuration. Claude (fonction « ia ») reste servi par la base Jobello : il ne lit aucun compte. */
  window.JOBELLO_STORE_CONFIG = {
    url: "https://plfxbkyxgjeovxlahasg.supabase.co", key: "sb_publishable_SqXqsjyHPQ9D8bb7k_JdfQ_VYYqN8Hv",
    ia: "https://vvxkkqcmjrwytagbxdfg.supabase.co", iaKey: "sb_publishable_A-kJQIoJXxdXmjHF8iM40g_RP6myhMo",
    lien: SITE, appli: true
  };
  const plugin = (n) => (Cap.Plugins && Cap.Plugins[n]) || (Cap.registerPlugin ? Cap.registerPlugin(n) : null);
  document.documentElement.classList.add("native", "native-" + platform);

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

  /* ---------- liens touchés ---------- */
  document.addEventListener("click", (ev) => {
    const a = ev.target && ev.target.closest && ev.target.closest("a[href]");
    if (!a) return;
    const href = a.getAttribute("href") || "";
    // fichier rangé dans l'appli (CV, pièce jointe) : feuille de partage (Aperçu, Enregistrer dans Fichiers, Mail…)
    if (href.startsWith("/_blob/")) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      Promise.resolve(window.jobelloBlob && window.jobelloBlob(href.slice(7)))
        .then((u) => (u ? blobOf(u).then((b) => shareBlob(b, a.getAttribute("download") || a.textContent)) : alert("Fichier introuvable")))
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

  /* ---------- bouton retour d'Android : ferme d'abord ce qui est ouvert, puis revient à l'accueil ---------- */
  const App = plugin("App");
  if (App && platform === "android") {
    App.addListener("backButton", () => {
      const sheet = document.querySelector("#overlay:not([hidden])");
      if (sheet && typeof window.closeSheet === "function") { window.closeSheet(); return; }
      const btn = document.querySelector('#jb-close, #jb-nx, #jr [data-a="annuler"], [data-cours-fermer]');
      if (btn) { btn.click(); return; }
      // les autres fenêtres se ferment avec la touche Échap : on regarde si quelque chose a bougé
      let bouge = false;
      const mo = new MutationObserver(() => { bouge = true; });
      mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class", "style"] });
      (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      setTimeout(() => {
        mo.disconnect();
        if (bouge) return;
        if (document.querySelector(".jb-ov")) { App.exitApp(); return; } // écran de connexion
        const onglet = location.hash.slice(1);
        if (onglet && !onglet.startsWith("accueil")) { location.hash = "accueil"; return; }
        App.exitApp();
      }, 120);
    });
  }

  /* ---------- barre d'état assortie au thème (clair, sombre ou celui du téléphone) ---------- */
  const Bar = plugin("StatusBar");
  const sombre = () => { const t = document.documentElement.dataset.theme; return t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches); };
  const syncBar = () => {
    if (!Bar) return;
    const d = sombre();
    Bar.setStyle({ style: d ? "DARK" : "LIGHT" }).catch(() => {});
    if (platform === "android") Bar.setBackgroundColor({ color: d ? "#0e191e" : "#f4f8f7" }).catch(() => {});
  };
  syncBar();
  new MutationObserver(syncBar).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncBar); } catch (e) {}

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

  /* ---------- nouveau code de l'appli sans repasser par les stores (« mise à jour express ») ----------
     À chaque mise en ligne, le site publie le code web de l'appli (appli/maj.json, fait par scripts/paquet_appli.mjs).
     L'appli le télécharge en silence et le prend au démarrage suivant. Seuls les numéros d'appli listés dans
     appli-natifs.json le reçoivent : une version en cours de vérification chez Apple ou Google garde son code d'origine.
     Rien ne s'affiche à l'écran. Si un nouveau code ne démarre pas, le module revient seul au précédent. */
  const Maj = plugin("CapacitorUpdater");
  if (Maj) {
    Maj.notifyAppReady().catch(() => {}); // ce code-ci a bien démarré
    const MOI = window.APPLI_VERSION || "";
    const lire = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
    const garder = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
    const PRET = "appli.maj.pret", ESSAI = "appli.maj.essai";
    const pret = lire(PRET);
    if (pret && pret.version === MOI) garder(PRET, null); // le nouveau code tourne
    else if (pret && lire(ESSAI) !== pret.version) {
      garder(ESSAI, pret.version); // un seul essai par version : si elle ne démarre pas, on attend la suivante
      Maj.set({ id: pret.id }).catch(() => { garder(PRET, null); garder(ESSAI, null); }); // relance l'appli sur le nouveau code
    } else if (pret) garder(PRET, null);
    let occupe = false;
    const verifier = async () => {
      if (occupe || !MOI) return;
      occupe = true;
      try {
        const r = await fetch(SITE + "appli/maj.json?t=" + Date.now(), { cache: "no-store" });
        const m = r.ok ? await r.json() : null;
        if (!m || !m.version || m.version === MOI || m.version === lire(ESSAI) || !/^https:\/\//.test(m.url || "")) return;
        if ((lire(PRET) || {}).version === m.version) return; // déjà téléchargé, pris au prochain démarrage
        const nat = await Maj.getBuiltinVersion();
        if (!Array.isArray(m.natifs) || !m.natifs.includes(nat && nat.version)) return;
        const b = await Maj.download({ url: m.url, version: m.version, checksum: m.checksum });
        if (b && b.id) garder(PRET, { id: b.id, version: m.version });
      } catch (e) {} finally { occupe = false; }
    };
    setTimeout(verifier, 4000);
    const AppMaj = plugin("App");
    if (AppMaj) AppMaj.addListener("appStateChange", (s) => { if (s && s.isActive) verifier(); });
  }
})();
