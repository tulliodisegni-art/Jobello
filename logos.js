/* Jobolino : logos des sociétés sur les cartes (choix de Tullio du 23/12/2026, rien d'autre ne change dans le design).
   - jbLogo(nom, { lien, taille }) rend une pastille : le logo de la société s'il est trouvé, sinon l'initiale sur une couleur fixe.
   - Le site de la société (son domaine) vient, dans l'ordre : de ce qui est déjà connu sur ce téléphone ou dans le compte,
     de l'adresse mail d'un contact de la société, du lien de l'offre (si ce n'est pas un site d'emploi), des sources de la fiche société,
     puis de Claude (une petite demande groupée, seulement si la personne a déjà accepté d'utiliser Claude ; jamais de fenêtre).
   - L'image vient d'icon.horse (gratuit, sans clé) ; s'il n'a rien, l'initiale reste. Seul le domaine de la société est envoyé. */
(function () {
  const CACHE = "logoDom", DOC = "accueil/logos";
  const st = window.jobelloStore || { get: (k, d) => d, set: () => {} };
  let dom = Object.assign({}, st.get(CACHE, {}) || {});
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(sas|sasu|sa|sarl|se|group|groupe|france|inc|ltd|gmbh)\b/g, " ").replace(/\s+/g, " ").trim();
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const okDom = (d) => /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(d || "");

  // Sites d'emploi, d'agrégation ou de messagerie : leur domaine n'est pas celui de la société
  const PAS_SOCIETE = /(^|\.)(linkedin|indeed|welcometothejungle|hellowork|francetravail|pole-emploi|jobijoba|talent|apec|cadremploi|monster|glassdoor|jooble|jobteaser|keljob|meteojob|regionsjob|staffme|qapa|google|bing|gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|orange|free|sfr|laposte|wanadoo|proton|protonmail|gmx|myworkdayjobs|workday|smartrecruiters|lever|greenhouse|teamtailor|recruitee|taleo|successfactors|icims|jobvite|workable|softgarden|flatchr|digitalrecruiters|join|jobs|ashbyhq|bamboohr|personio|breezy|wttj|cvwarehouse|beetween|profilsearch|taleez|werecruit|careerbuilder|ziprecruiter|stepstone|figaro|lefigaro|lesjeudis|chooseyourboss|malt|freelance-info|crème-de-la-crème|comet|silkhom|michaelpage|hays|adecco|randstad|manpower)\.[a-z.]+$/;
  const SOUS = /^(www\d?|careers?|jobs?|emplois?|recrutements?|carrieres?|talents?|join|apply|candidats?|rh|hr)\./;
  const domDeUrl = (u) => {
    try { let h = new URL(/^https?:\/\//.test(u) ? u : "https://" + u).hostname.toLowerCase(); while (SOUS.test(h)) h = h.replace(SOUS, ""); return okDom(h) && !PAS_SOCIETE.test(h) ? h : ""; } catch (e) { return ""; }
  };
  const domDeMail = (m) => { const h = String(m || "").toLowerCase().split("@")[1] || ""; return okDom(h) && !PAS_SOCIETE.test(h) ? h : ""; };

  function devine(nom, lien) {
    const k = norm(nom); if (!k) return "";
    if (k in dom) return dom[k];
    const S = typeof state !== "undefined" ? state : null;
    if (S) {
      const pareil = (x) => norm(x) === k;
      for (const p of S.contacts || []) if ((pareil(p.entreprise) || pareil(p.societe)) && domDeMail(p.email)) return (dom[k] = domDeMail(p.email));
      const soc = (S.societes || []).find((s) => pareil(s.nom) || norm(s.id && s.id.replace(/-/g, " ")) === k);
      const site = soc && (domDeUrl(soc.site || soc.web || "") || (soc.sources || []).map(domDeUrl).find((d) => d && !/wikipedia|societe\.com|pappers|infogreffe|verif|glassdoor/.test(d)));
      if (site) return (dom[k] = site);
      const cib = (S.cibles || []).find((x) => pareil(x.nom) || pareil(x.entreprise));
      if (cib && domDeUrl(cib.carriere || cib.site || "")) return (dom[k] = domDeUrl(cib.carriere || cib.site));
    }
    if (lien && domDeUrl(lien)) return (dom[k] = domDeUrl(lien));
    file.add(k); noms[k] = nom; planifier();
    return "";
  }

  /* ---------- Demande groupée à Claude pour les sociétés restantes ---------- */
  const file = new Set(), noms = {}; let minuteur = null, enCours = false, essais = 0;
  const iaOk = () => { try { return !!(window.jobelloIA && window.jobelloIA.ok()) && !!(window.jobelloIADirecte && window.jobelloIADirecte()); } catch (e) { return false; } };
  function planifier() { if (!minuteur && !enCours) minuteur = setTimeout(demander, 2500); }
  async function demander() {
    minuteur = null;
    const S = (typeof state !== "undefined" ? state : null);
    const liste = [...file].filter((k) => !(k in dom)).slice(0, 25);
    if (!liste.length || !iaOk() || !S || !S.sample || !S.sample.json || essais >= 6) return;
    enCours = true; essais++;
    try {
      const r = await S.sample.json(`Pour chaque entreprise ci-dessous, donne le nom de domaine de son site officiel (de préférence le site français, par exemple "decathlon.fr" ou "airbus.com"), sans "www" ni "https".
Si tu n'es pas sûr à 90 % de quelle entreprise il s'agit, ou si c'est une petite société que tu ne connais pas, mets "".
Entreprises : ${liste.map((k) => JSON.stringify(noms[k] || k)).join(", ")}
Réponds uniquement en JSON : {"Nom exact donné": "domaine.fr", ...}`, { modelTier: "quick", cache: false });
      const out = {};
      liste.forEach((k) => { const v = r && (r[noms[k]] ?? r[k] ?? Object.entries(r).find(([n]) => norm(n) === k)?.[1]); const d = String(v || "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].trim(); out[k] = okDom(d) ? d : ""; file.delete(k); });
      enregistrer(out);
    } catch (e) { /* hors ligne ou refus : on réessaiera au prochain affichage */ }
    enCours = false;
    if ([...file].some((k) => !(k in dom))) planifier();
  }
  function enregistrer(out) {
    Object.assign(dom, out); st.set(CACHE, dom);
    try { const S = state; if (S && S.db) S.db.doc(DOC).set({ dom }).catch(() => {}); } catch (e) {}
    redessiner();
  }
  let rd = null;
  const redessiner = () => { clearTimeout(rd); rd = setTimeout(() => { try { if (typeof render === "function") render(); } catch (e) {} }, 300); };

  // Domaines déjà trouvés sur un autre appareil du même compte
  (function brancher() {
    const S = (typeof state !== "undefined" ? state : null);
    if (!S || !S.db) return setTimeout(brancher, 1500);
    try {
      S.db.doc(DOC).get().then((snap) => {
        const d = snap.exists ? (snap.data().dom || {}) : {};
        const neuf = Object.keys(d).filter((k) => !(k in dom) || (!dom[k] && d[k]));
        if (neuf.length) { neuf.forEach((k) => { dom[k] = d[k]; }); st.set(CACHE, dom); redessiner(); }
      }).catch(() => {});
    } catch (e) {}
  })();

  /* ---------- Pastille ---------- */
  const TEINTES = [200, 160, 268, 24, 340, 120, 225, 300, 190, 45];
  const teinte = (k) => { let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return TEINTES[h % TEINTES.length]; };
  window.jbLogo = (nom, o = {}) => {
    const k = norm(nom), t = o.taille || 32;
    const ini = (String(nom || "?").trim().match(/[\p{L}\p{N}]/u) || ["?"])[0].toUpperCase();
    const d = k ? devine(nom, o.lien) : "";
    const img = d ? `<img src="https://icon.horse/icon/${esc(d)}/128?fallback=404&trim=1" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="if(this.naturalWidth&lt;24)this.remove();else if(this.parentNode)this.parentNode.classList.add('jl-ok')" onerror="this.remove()">` : "";
    return `<span class="jl${o.cls ? " " + o.cls : ""}" style="--jl:${t}px;--jlh:${teinte(k || "?")}" aria-hidden="true"><i>${esc(ini)}</i>${img}</span>`;
  };
  window.jbLogoDomaine = (nom) => dom[norm(nom)] || "";

  const css = document.createElement("style");
  css.textContent = `
  .jl{position:relative;flex:none;width:var(--jl);height:var(--jl);border-radius:calc(var(--jl)*.28);overflow:hidden;display:inline-grid;place-items:center;background:hsl(var(--jlh) 55% 92%);color:hsl(var(--jlh) 55% 32%);vertical-align:middle}
  .jl i{font-style:normal;font-weight:700;font-size:calc(var(--jl)*.46);line-height:1;font-family:var(--display,inherit)}
  .jl img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#fff;padding:calc(var(--jl)*.12);box-sizing:border-box}
  .jl.jl-ok{box-shadow:inset 0 0 0 1px rgba(14,31,43,.08)}
  :root[data-theme=dark] .jl:not(.jl-ok){background:hsl(var(--jlh) 35% 24%);color:hsl(var(--jlh) 70% 82%)}
  @media (prefers-color-scheme:dark){:root:not([data-theme=light]) .jl:not(.jl-ok){background:hsl(var(--jlh) 35% 24%);color:hsl(var(--jlh) 70% 82%)}}
  .cc-top .jl{margin-right:4px}
  .cc-top>.cc-co{min-width:0;max-width:calc(100% - 40px)}
  .task.jl-row{grid-template-columns:34px minmax(0,1fr) auto 16px}
  .news-row .task.jl-row{grid-template-columns:34px minmax(0,1fr) auto}
  .task .jl-st{position:relative;width:34px;height:34px;display:grid;place-items:center}
  .task .jl-st::after{content:"";position:absolute;right:-2px;bottom:-2px;width:10px;height:10px;border-radius:50%;background:var(--st,var(--accent));box-shadow:0 0 0 2px var(--surface,#fff)}
  .pick .jl{margin-right:8px}
  .pick .cc-top>b{display:flex;align-items:center;min-width:0}
  .sw-card .sw-ent{display:flex;align-items:center;gap:12px}`;
  document.head.appendChild(css);
})();
