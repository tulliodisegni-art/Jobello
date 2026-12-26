/* Jobolino : barre du bas à 4 onglets sur téléphone (choix de Tullio du 22/12/2026, après le retour d'une testeuse :
   « bcp d'items en bas », « un peu fouillis »). Rien n'est supprimé, tout est regroupé :
   - Accueil
   - Candidatures = Suivi + Agenda (petit sélecteur en haut des 2 écrans)
   - Offres
   - Moi = CV & lettres + Réseau + Prépa (sélecteur en haut des 3 écrans ; Prépa seulement si l'onglet existe)
   Sur ordinateur (≥ 820 px), la barre du haut garde tous les onglets. Chargé en dernier. */
(() => {
  const GROUPES = {
    candidatures: [["candidatures", "Suivi"], ["agenda", "Agenda"]],
    moi: [["documents", "CV & lettres"], ["contacts", "Réseau"], ["entrainement", "Prépa"]],
  };
  const groupeDe = (t) => Object.keys(GROUPES).find((g) => GROUPES[g].some(([x]) => x === t)) || t;
  const css = document.createElement("style");
  css.textContent = `
    nav.tabs a[data-tab="moi"] { display: none; }
    .nav4-seg { display: none; }
    @media ${window.JB_NATIVE ? "all" : "(max-width: 819px)"} {
      nav.tabs a[data-tab="contacts"], nav.tabs a[data-tab="agenda"], nav.tabs a[data-tab="documents"], nav.tabs a[data-tab="entrainement"] { display: none !important; }
      nav.tabs a[data-tab="moi"] { display: flex; }
      .nav4-seg { display: flex; gap: 4px; padding: 4px; margin: 0 0 14px; background: var(--surface, #fff); border-radius: 12px; box-shadow: 0 1px 3px rgba(0,0,0,.06); }
      .nav4-seg a { flex: 1; text-align: center; padding: 9px 6px; border-radius: 12px; font-weight: 600; font-size: .875rem; color: var(--muted); text-decoration: none; }
      .nav4-seg a[aria-current="page"] { background: var(--accent-soft); color: var(--accent); }
    }`;
  document.head.appendChild(css);

  function brancher() {
    const nav = document.getElementById("tabs");
    if (!nav || typeof showTab !== "function") return setTimeout(brancher, 100);
    // « Suivi » devient « Candidatures » dans la barre du téléphone
    const suivi = nav.querySelector('a[data-tab="candidatures"] .mob'); if (suivi) suivi.textContent = "Candidatures";
    if (!nav.querySelector('a[data-tab="moi"]')) {
      const a = document.createElement("a"); a.href = "#documents"; a.dataset.tab = "moi";
      a.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>Moi`;
      const offres = nav.querySelector('a[data-tab="plateformes"]'); offres ? offres.after(a) : nav.appendChild(a);
    }
    maj();
  }
  function segHTML(g, t) {
    const items = GROUPES[g].filter(([x]) => { const l = document.querySelector(`nav.tabs a[data-tab="${x}"]`); return document.getElementById("v-" + x) && l && !l.hidden; });
    return items.map(([x, l]) => `<a href="#${x}"${x === t ? ' aria-current="page"' : ""}>${l}</a>`).join("");
  }
  function maj() {
    const t = (location.hash.slice(1) || "accueil").split(":")[0], g = groupeDe(t);
    // onglet actif de la barre : celui du groupe
    // (sur grand écran, l'onglet a sa propre place dans la barre : un seul surligné)
    const propre = document.querySelector(`nav.tabs a[data-tab="${t}"]`), cache = !propre || getComputedStyle(propre).display === "none";
    document.querySelectorAll("nav.tabs a").forEach((a) => {
      const on = a.dataset.tab === t || (a.dataset.tab === g && g !== t && cache);
      if (on) a.setAttribute("aria-current", "page"); else if (a.dataset.tab === "moi" || a.dataset.tab === "candidatures") a.removeAttribute("aria-current");
    });
    // sélecteur en haut des écrans du groupe
    for (const [grp, items] of Object.entries(GROUPES)) for (const [x] of items) {
      const v = document.getElementById("v-" + x); if (!v) continue;
      let s = v.querySelector(":scope > .nav4-seg");
      if (!s) { s = document.createElement("nav"); s.className = "nav4-seg"; s.setAttribute("aria-label", grp === "moi" ? "Moi" : "Candidatures"); v.prepend(s); }
      s.innerHTML = segHTML(grp, x);
    }
  }
  addEventListener("hashchange", () => setTimeout(maj, 30));
  addEventListener("resize", () => setTimeout(maj, 30));
  brancher(); setTimeout(maj, 800);
})();
