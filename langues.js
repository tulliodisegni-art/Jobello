/* Langue de l'appli (11/12/2026, demandé par Tullio pour une amie danoise).
   Réglages > Langue : « Français » ou « Ajouter une langue » (on tape la langue voulue, n'importe laquelle).
   Rien de lourd n'est chargé : l'appli note les textes français qu'elle affiche (demandes/langue.manquants),
   Claude les traduit à ses passages (tâche « Traduction de Jobolino ») dans un petit dictionnaire (langue/ui.dict),
   et ce fichier remplace les textes à l'écran au fur et à mesure. Ce qui n'est pas encore traduit reste en français.
   Ne touche pas aux contenus de l'utilisateur (CV, lettres, annonces, champs de saisie). */
(function () {
  const ls = window.jobelloStore || { get: (k, d) => d, set() {} };
  const cur = () => ls.get("uiLangue", "") || "";
  let dict = {}, langue = cur(), manquants = new Set(), envoyes = new Set(), timer = null, dbPret = false;
  const SKIP = "script,style,textarea,input,select,option,code,pre,[contenteditable],[data-no-tr],.desc,.doc-view,.cv-view,.lt-txt,#d-contenu,.ann-txt";
  const norm = (t) => String(t).replace(/\s+/g, " ").trim();
  const aTraduire = (t) => t.length >= 2 && t.length <= 400 && /[A-Za-zÀ-ÿ]{2}/.test(t) && !/^https?:|@|^[\d\s.,:%€/+-]+$/.test(t);
  const orig = new WeakMap();

  function traduireNoeud(n) {
    const p = n.parentElement; if (!p || p.closest(SKIP)) return;
    let base = orig.get(n);
    if (base == null || (n.nodeValue !== base && n.nodeValue !== n.__tr)) { base = n.nodeValue; orig.set(n, base); }
    const k = norm(base); if (!aTraduire(k)) return;
    const t = dict[k];
    if (t) { const v = base.match(/^\s*/)[0] + t + base.match(/\s*$/)[0]; if (n.nodeValue !== v) { n.__tr = v; n.nodeValue = v; } }
    else if (!envoyes.has(k)) manquants.add(k);
  }
  function traduireAttr(el) {
    if (el.closest(SKIP.replace(/textarea,input,/, ""))) return;
    ["placeholder", "title", "aria-label"].forEach((a) => {
      const v = el.getAttribute(a); if (!v) return;
      const ok = "data-tr-" + a, base = el.getAttribute(ok) || v, k = norm(base); if (!aTraduire(k)) return;
      if (dict[k]) { if (!el.hasAttribute(ok)) el.setAttribute(ok, base); if (v !== dict[k]) el.setAttribute(a, dict[k]); }
      else if (!envoyes.has(k)) manquants.add(k);
    });
  }
  function passe(root) {
    if (!langue) return;
    const r = root && root.nodeType === 1 ? root : document.body; if (!r) return;
    const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) traduireNoeud(n);
    r.querySelectorAll("[placeholder],[title],[aria-label]").forEach(traduireAttr);
    planifierEnvoi();
  }
  let mo = null, attente = null;
  function observer() {
    if (mo || !langue) return;
    mo = new MutationObserver(() => { clearTimeout(attente); attente = setTimeout(() => passe(document.body), 120); });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    document.documentElement.lang = "";
  }
  /* Les textes pas encore traduits partent à Claude, par paquets */
  function planifierEnvoi() { if (!manquants.size || timer) return; timer = setTimeout(envoyer, 20000); }
  async function envoyer() {
    timer = null; const db = window.state ? window.state.db : (typeof state !== "undefined" ? state.db : null);
    if (!db || !langue || !manquants.size) return;
    const lot = [...manquants].slice(0, 300); lot.forEach((k) => { manquants.delete(k); envoyes.add(k); });
    try {
      const sn = await db.doc("demandes/langue").get(), d = sn.exists ? sn.data() : {};
      const deja = d.langue === langue ? d.manquants || [] : [];
      const liste = [...new Set([...deja, ...lot])].filter((k) => !dict[k]).slice(-1500);
      await db.doc("demandes/langue").set({ langue, statut: "en_attente", demandeLe: d.langue === langue && d.statut === "en_attente" ? d.demandeLe : new Date().toISOString(), manquants: liste });
      window.jobelloIaServeur?.();
    } catch { lot.forEach((k) => { envoyes.delete(k); manquants.add(k); }); }
    if (manquants.size) planifierEnvoi();
  }
  async function chargerDict() {
    const db = typeof state !== "undefined" ? state.db : null; if (!db || dbPret) return; dbPret = true;
    if (!langue) return;
    try {
      db.doc("langue/ui").onSnapshot((sn) => {
        const d = sn.exists ? sn.data() : null;
        dict = d && norm(d.langue || "").toLowerCase() === norm(langue).toLowerCase() ? d.dict || {} : {};
        passe(document.body);
      }, () => {});
    } catch {}
  }
  const tick = setInterval(() => { if (typeof state !== "undefined" && state.db) { clearInterval(tick); chargerDict(); } }, 800);
  if (langue) { const go = () => { observer(); passe(document.body); }; if (document.body) go(); else document.addEventListener("DOMContentLoaded", go); }

  function choisir(nom) {
    nom = norm(nom || ""); ls.set("uiLangue", nom);
    const db = typeof state !== "undefined" ? state.db : null;
    if (nom && db) db.doc("demandes/langue").get().then((sn) => { const d = sn.exists ? sn.data() : {}; if (d.langue !== nom) return db.doc("demandes/langue").set({ langue: nom, statut: "en_attente", demandeLe: new Date().toISOString(), manquants: [] }); }).catch(() => {}).finally(() => location.reload());
    else location.reload();
  }
  window.jobelloLangueTest = (d) => { if (d) { dict = d; passe(document.body); } return { langue, nb: Object.keys(dict).length, manquants: manquants.size }; };
  /* Bloc des Réglages */
  window.jobelloLangueReglage = function (slot) {
    if (!slot) return;
    const l = cur(), nb = Object.keys(dict).length;
    // Seule la tâche du propriétaire traduit : pour les autres comptes, on ne propose ni ne promet rien
    const proprio = !!(window.jobelloIsOwner && window.jobelloIsOwner());
    if (!proprio) {
      const titre = slot.previousElementSibling, H = titre && /^H\d$/.test(titre.tagName) ? titre : null;
      slot.hidden = !l; if (H) H.hidden = !l;
      if (!l) { slot.innerHTML = ""; return; }
      slot.innerHTML = `<p style="text-align:left;margin:0 0 8px">Appli en <b>${l.replace(/[<>&"]/g, "")}</b>. La traduction automatique n'est pas disponible : ce qui n'est pas traduit reste en français.</p><div class="row"><button class="ghost" id="jb-lang-fr" type="button">Revenir au français</button></div>`;
      slot.setAttribute("data-no-tr", "");
      slot.querySelector("#jb-lang-fr").onclick = () => choisir("");
      return;
    }
    slot.innerHTML = `<p style="text-align:left;margin:0 0 8px">${l ? `Appli en <b>${l.replace(/[<>&"]/g, "")}</b>. ${nb ? `${nb} textes déjà traduits. ` : ""}Claude traduit les écrans au fur et à mesure (toutes les heures, de 8h47 à 20h47) : ce qui n'est pas encore traduit reste en français.` : "L'appli est en français. Tu peux ajouter la langue que tu veux : tape-la ci-dessous."}</p>
      <div class="row" style="gap:6px;flex-wrap:wrap"><input id="jb-lang-in" type="text" placeholder="ex. English" aria-label="Ajouter une langue" style="flex:1;min-width:180px" data-no-tr><button class="ghost" id="jb-lang-ok" type="button">Ajouter</button>${l ? `<button class="ghost" id="jb-lang-fr" type="button">Revenir au français</button>` : ""}</div>`;
    slot.setAttribute("data-no-tr", "");
    slot.querySelector("#jb-lang-ok").onclick = () => { const v = slot.querySelector("#jb-lang-in").value; if (norm(v)) choisir(v); };
    const fr = slot.querySelector("#jb-lang-fr"); if (fr) fr.onclick = () => choisir("");
  };
})();
