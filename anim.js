/* Jobolino : 4 micro-animations. Ce fichier s'ajoute par-dessus : il ne change ni les données ni les actions existantes.
   1. Maintenir pour supprimer (au doigt ou au stylet seulement)  2. « Garder » se remplit comme un verre
   3. Boutons de Claude en barre de progression                   4. Pastille qui glisse dans la barre du bas
   Seulement transform et opacity. Si le téléphone demande de réduire les animations : rien de tout cela. */
(() => {
  if (!Element.prototype.animate || !window.matchMedia || !window.PointerEvent) return;
  const calme = matchMedia("(prefers-reduced-motion: reduce)");
  const SUPPR = '[data-act="delete"],[data-act="delete-doc"],[data-act="delete-contact"],[data-act="delete-cible"],[data-kit-del],[data-pc="suppr"],[data-ag="suppr"]';
  const BARRES = "#ai-fit-btn,#ai-letter-btn";
  const span = (classe) => { const s = document.createElement("span"); s.className = classe; s.setAttribute("aria-hidden", "true"); return s; };
  const echelleX = (el) => { const t = getComputedStyle(el).transform; return t && t !== "none" ? +t.split("(")[1].split(",")[0] : 0; };

  const piedAvec = (sel) => sel.split(",").map((s) => `.sheet-foot:has(${s})::after`);
  const css = document.createElement("style");
  css.textContent = `
    :is(${SUPPR}) { position: relative; isolation: isolate; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    .jb-jauge { position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: var(--t-refused); opacity: .22; transform: scaleX(0); transform-origin: 0 50%; pointer-events: none; }
    .jb-barre-hote { position: relative; }
    .jb-barre-hote:disabled { opacity: 1; }
    .jb-barre { position: absolute; inset: -1px; overflow: hidden; border-radius: inherit; background: var(--accent-soft); pointer-events: none; }
    .jb-barre i { position: absolute; inset: 0; background: var(--accent); transform: scaleX(0); transform-origin: 0 50%; }
    .jb-verre { position: fixed; z-index: 1000; overflow: hidden; display: flex; align-items: center; justify-content: center; box-sizing: border-box; pointer-events: none; }
    .jb-verre b { position: relative; font-weight: inherit; }
    .jb-eau { position: absolute; inset: 0; background: var(--accent); color: var(--accent-ink); }
    .jb-eau div { position: absolute; inset: 0; overflow: hidden; }
    .jb-eau div b { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
    .jb-eau svg { position: absolute; left: 0; bottom: 100%; width: 200%; height: 6px; margin-bottom: -.5px; fill: var(--accent); transform-origin: 50% 100%; }
    nav.tabs .jb-pastille { position: absolute; left: 0; z-index: -1; pointer-events: none; }
    .jb-pastille i { position: absolute; top: 0; bottom: 0; left: 0; width: 18px; background: var(--hero); transform-origin: 0 50%; }
    .jb-pastille i:first-child { border-radius: 18px 0 0 18px; }
    .jb-pastille i:last-child { border-radius: 0 18px 18px 0; }
    .jb-pastille i:nth-child(2) { width: 1px; }
    nav.tabs.jb-glisse a[aria-current="page"] { background: transparent !important; }`;
  document.head.appendChild(css);
  // Aide sous le bouton, sur écran tactile (règles à part : un vieux Safari sans :has les ignore sans casser le reste)
  [["supprimer", '[data-act="delete"],[data-act="delete-doc"],[data-act="delete-contact"],[data-pc="suppr"]'], ["retirer", '[data-act="delete-cible"]']].forEach(([mot, sel]) => {
    for (const regle of piedAvec(sel)) {
      const s = document.createElement("style");
      s.textContent = `@media (pointer: coarse) and (prefers-reduced-motion: no-preference) { ${regle} { content: "ou maintiens pour ${mot}"; flex-basis: 100%; text-align: right; font-size: .75rem; color: var(--muted); } }`;
      document.head.appendChild(s);
    }
  });

  /* ---------- 1. Maintenir pour supprimer ---------- */
  const DUREE = 1500; // 25/12/2026 4e passe : 1,5 s, un toucher lent ne supprime pas
  let appui = null, avaler = false;

  // La suppression tout de suite : on répond « oui » à la question de confirmation, le temps d'un seul clic.
  function supprimer(b) {
    if (b.matches('[data-pc="suppr"]')) {
      const c = window.confirm; window.confirm = () => true;
      try { b.click(); } finally { window.confirm = c; }
      return;
    }
    const { confirm: etat, quand } = b.dataset;
    b.dataset.confirm = "1"; b.dataset.quand = "0";
    b.click(); // l'action existante lit ces repères pendant le clic
    // puis on les remet : si la suppression est refusée, le toucher suivant redemande bien confirmation
    if (etat === undefined) delete b.dataset.confirm; else b.dataset.confirm = etat;
    if (quand === undefined) delete b.dataset.quand; else b.dataset.quand = quand;
  }
  function finAppui(clicRendu) {
    const a = appui; if (!a) return; appui = null;
    clearTimeout(a.minuteur);
    ["pointermove", "pointerup", "pointercancel", "contextmenu"].forEach((n) => a.b.removeEventListener(n, a.ecoute[n]));
    const vide = a.jauge.animate([{ transform: `scaleX(${echelleX(a.jauge)})` }, { transform: "scaleX(0)" }], { duration: 160, easing: "ease-out", fill: "forwards" });
    a.jauge.getAnimations().forEach((x) => { if (x !== vide) x.cancel(); });
    vide.onfinish = () => a.jauge.remove();
    // Lâché après un appui long : Android n'envoie alors pas de clic. On le rend, pour retrouver l'action d'avant.
    if (clicRendu && Date.now() - a.debut > 350) {
      // 25/12/2026 4e passe : écouté sur window en capture : postuler.js arrête le clic avant le bouton, il n'était pas vu et un 2e
      // clic valait confirmation. Un toucher = un clic au plus : un vrai clic arrivé après celui rendu ne compte pas.
      const noter = (ev) => { if (a.b.contains(ev.target)) vu = true; };
      let vu = false;
      addEventListener("click", noter, true);
      setTimeout(() => { removeEventListener("click", noter, true); if (!vu && a.b.isConnected && !a.b.disabled) { avaler = true; a.b.click(); } }, 120);
    }
  }
  addEventListener("pointerdown", (e) => {
    avaler = false;
    finAppui(false);
    if (calme.matches || e.pointerType === "mouse" || !e.isPrimary) return;
    const b = e.target.closest && e.target.closest(SUPPR);
    if (!b || b.disabled) return;
    const jauge = span("jb-jauge"), x = e.clientX, y = e.clientY;
    b.appendChild(jauge);
    jauge.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: DUREE, easing: "linear", fill: "forwards" });
    // écoutes posées sur le bouton : s'il disparaît de la page, le doigt levé lui arrive quand même
    const ecoute = {
      pointermove: (m) => { if (Math.hypot(m.clientX - x, m.clientY - y) > 12) finAppui(false); },
      pointerup: () => finAppui(true),
      pointercancel: () => finAppui(false),
      contextmenu: (m) => m.preventDefault(),
    };
    for (const n in ecoute) b.addEventListener(n, ecoute[n]);
    appui = { b, jauge, debut: Date.now(), ecoute, minuteur: setTimeout(() => {
      appui = null;
      ["pointermove", "pointerup", "pointercancel"].forEach((n) => b.removeEventListener(n, ecoute[n]));
      if (!b.isConnected || b.disabled) return jauge.remove();
      supprimer(b);
      avaler = true; // le doigt est encore posé : le clic qui suivra ne doit rien déclencher
      setTimeout(() => { jauge.remove(); b.removeEventListener("contextmenu", ecoute.contextmenu); }, 700);
    }, DUREE) };
  }, true);
  addEventListener("click", (e) => { if (avaler && e.isTrusted && e.detail) { avaler = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  document.addEventListener("visibilitychange", () => finAppui(false));

  /* ---------- 2. « Garder » une offre : le bouton se remplit comme un verre ----------
     La carte quitte la liste aussitôt : on joue l'effet sur une copie posée à la place du bouton. */
  addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-alert-keep]");
    if (!b || calme.matches) return;
    const r = b.getBoundingClientRect(), s = getComputedStyle(b), v = span("jb-verre"), eau = span("jb-eau");
    Object.assign(v.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", borderRadius: s.borderRadius, border: s.border, background: "var(--surface)", color: s.color, font: s.font });
    eau.innerHTML = '<svg viewBox="0 0 80 6" preserveAspectRatio="none"><path d="M0 3q10-4 20 0t20 0 20 0 20 0V6H0z"/></svg>';
    // deux fois le mot : un dans le verre vide, un dans l'eau (contre-déplacé pour rester en place)
    const texte = document.createElement("b"), bain = document.createElement("div"), noye = document.createElement("b");
    texte.textContent = noye.textContent = b.textContent; bain.appendChild(noye); eau.appendChild(bain);
    v.append(texte, eau); document.body.appendChild(v);
    const montee = { duration: 500, easing: "cubic-bezier(.3,.7,.3,1)", fill: "both" };
    eau.animate([{ transform: "translateY(100%)" }, { transform: "translateY(0)" }], montee);
    noye.animate([{ transform: "translateY(-100%)" }, { transform: "translateY(0)" }], montee);
    eau.firstChild.animate([{ transform: "translateX(0) scaleY(1)" }, { transform: "translateX(-40%) scaleY(.8)", offset: .75 }, { transform: "translateX(-50%) scaleY(0)" }], { duration: 560, fill: "both" });
    v.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, delay: 700, fill: "forwards" }).onfinish = () => v.remove();
  }, true);

  /* ---------- 3. Bouton de Claude en barre de progression ---------- */
  function barre(b, depart) {
    const fond = span("jb-barre"), plein = document.createElement("i");
    fond.appendChild(plein); b.classList.add("jb-barre-hote"); b.appendChild(fond);
    // avance vite puis ralentit, sans dépasser 90 % tant que la réponse n'est pas là
    plein.animate([{ transform: `scaleX(${depart})` }, { transform: "scaleX(.9)" }], { duration: depart ? 1 : 14000, easing: "cubic-bezier(.1,.6,.2,1)", fill: "forwards" });
    return () => {
      const fin = plein.animate([{ transform: `scaleX(${depart || echelleX(plein)})` }, { transform: "scaleX(1)" }], { duration: 220, easing: "ease-out", fill: "forwards" });
      fin.onfinish = () => { fond.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" }).onfinish = () => { fond.remove(); b.classList.remove("jb-barre-hote"); }; };
    };
  }
  // Après l'action existante : elle a désactivé le bouton si elle a vraiment commencé
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest(BARRES), zone = document.getElementById("overlay");
    if (!b || !b.disabled || calme.matches || !zone || b.querySelector(".jb-barre")) return;
    const finir = barre(b, 0);
    const guet = new MutationObserver(() => {
      if (b.isConnected && b.disabled) return;
      guet.disconnect();
      if (b.isConnected) return finir();
      const neuf = document.getElementById(b.id); // fiche redessinée : la barre se termine sur le nouveau bouton
      if (neuf) barre(neuf, .9)();
    });
    guet.observe(zone, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled"] });
  });

  /* ---------- 4. Pastille de la barre du bas ---------- */
  const telephone = matchMedia(window.JB_NATIVE ? "all" : "(max-width: 819px)");
  function pastille() {
    const nav = document.getElementById("tabs"); if (!nav) return;
    let avant = null, p = null;
    const actif = () => [...nav.querySelectorAll('a[aria-current="page"]')].find((a) => a.offsetWidth);
    const ranger = () => { if (p) { p.remove(); p = null; } nav.classList.remove("jb-glisse"); };
    const suivre = () => {
      const a = actif(); if (!a || a === avant) return;
      const de = avant; avant = a;
      if (!de || !de.offsetWidth || calme.matches || !telephone.matches) return ranger();
      // d'où l'on part : la pastille en route, sinon l'onglet quitté
      let g0 = de.offsetLeft, l0 = de.offsetWidth;
      if (p) {
        const origine = nav.getBoundingClientRect().left + nav.clientLeft, gauche = p.firstChild.getBoundingClientRect().left;
        g0 = gauche - origine; l0 = p.lastChild.getBoundingClientRect().right - gauche;
      }
      ranger();
      const g1 = a.offsetLeft, l1 = a.offsetWidth, d0 = g0 + l0, d1 = g1 + l1, droite = g1 > g0;
      // l'avant part en premier (avec un léger dépassement), l'arrière le rattrape
      const devant = (t) => { const u = Math.min(t / .7, 1) - 1; return 1 + 2.1 * u * u * u + 1.1 * u * u; };
      const derriere = (t) => { const u = Math.max(0, (t - .2) / .8); return u * u * (3 - 2 * u); };
      // Trois morceaux (deux bouts arrondis et un milieu étiré) : les arrondis ne se déforment pas.
      const R = 18, bouts = Array.from({ length: 21 }, (_, i) => {
        const t = i / 20, gauche = g0 + (g1 - g0) * (droite ? derriere(t) : devant(t)), bord = d0 + (d1 - d0) * (droite ? devant(t) : derriere(t));
        return [gauche, Math.max(bord, gauche + 2 * R)];
      });
      const q = p = span("jb-pastille");
      Object.assign(q.style, { top: a.offsetTop + "px", height: a.offsetHeight + "px" });
      q.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
      nav.classList.add("jb-glisse"); nav.appendChild(q);
      const jouer = (el, f) => el.animate(bouts.map(([g, d]) => ({ transform: f(g, d) })), { duration: 420, fill: "both" });
      jouer(q.children[0], (g) => `translateX(${g}px)`);
      jouer(q.children[1], (g, d) => `translateX(${g + R - .5}px) scaleX(${d - g - 2 * R + 1})`);
      jouer(q.children[2], (g, d) => `translateX(${d - R}px)`).onfinish = () => { if (p === q) ranger(); };
    };
    new MutationObserver(suivre).observe(nav, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current"] });
    suivre();
  }
  pastille();
})();
