/* Jobolino : recherche automatique des offres pour les utilisateurs autres que le propriétaire.
   5 fois par jour, la fonction Supabase « offres » cherche des offres d'après la fiche (sites carrières, Jooble, France Travail ; depuis le 25/12/2026 plus de sites qui interdisent les robots ; avant : LinkedIn, HelloWork, Jobijoba et Talent.com depuis le 22/12/2026, gratuit et sans clé ; Adzuna exige désormais une carte)
   et les range dans alertes/jour : elles apparaissent dans Offres et dans « Swipe et ça part ».
   - Utilisateur : panneau « Mes offres automatiques » + « Chercher maintenant » (une fois par heure).
   - Propriétaire : panneau d'état (plus rien à brancher).
   Chargé après accueil.js ; utilise state, esc, toast, $ d'index.html. */
(() => {
  // la fonction « offres » de la base du compte (site : Jobello ; appli des stores : Jobolino)
  const FN = ((window.JOBELLO_CONFIG && window.JOBELLO_CONFIG.url) || "https://vvxkkqcmjrwytagbxdfg.supabase.co") + "/functions/v1/offres";
  // dans l'appli des stores, le propriétaire a la même recherche automatique que tout le monde (sa veille Claude reste sur le site)
  const owner = () => { try { return !window.JB_NATIVE && !!(window.jobelloIsOwner && window.jobelloIsOwner()); } catch { return false; } };
  const supa = () => (window.jobelloSupa ? window.jobelloSupa() : null);
  const heure = (iso) => new Date(iso).toLocaleString("fr-FR", { weekday: "long", hour: "2-digit", minute: "2-digit" });
  let busy = false, rate = false, etat = null;

  async function chercher(stEl) {
    const s = supa(); if (!s) { toast("Connecte-toi à Jobolino pour chercher des offres"); return; }
    const p = state.profil || {};
    if (!p.fiche || !(p.postes || []).length) {
      // un bouton tout de suite plutôt qu'un message (2e passe du 23/12/2026)
      if (typeof window.jobelloFiche === "function") { toast("Ajoute d'abord les postes que tu vises : j'ouvre ta fiche"); setTimeout(() => window.jobelloFiche(2), 600); }
      else toast(!window.JB_NATIVE && innerWidth >= 820 ? "Remplis d'abord ta fiche (postes visés) dans CV & lettres" : "Remplis d'abord ta fiche (postes visés) dans Moi");
      return;
    }
    if (busy) return; busy = true; rate = false; draw();
    // le panneau est redessiné entre-temps : on écrit dans la ligne d'état affichée, pas dans l'ancienne
    const msg = (t) => { const el = (stEl && stEl.id && document.getElementById(stEl.id)) || stEl; if (el) el.textContent = t; };
    msg("Je cherche les offres…");
    try {
      const { data } = await s.sb.auth.getSession();
      const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (data?.session?.access_token || "") }, body: "{}" });
      const j = await r.json().catch(() => ({}));
      if (j.attendre) { msg("Déjà cherché il y a moins d'une heure."); toast("Recherche déjà faite il y a moins d'une heure : réessaie plus tard"); }
      else if (j.erreur && /cle_adzuna|configuration/.test(j.erreur)) { msg("La recherche automatique n'est pas encore branchée."); toast("La recherche automatique n'est pas encore active : réessaie demain"); }
      else if (!r.ok || j.erreur) { rate = true; msg("La recherche n'a pas abouti."); toast("La recherche n'a pas abouti. Réessaie dans quelques minutes."); }
      else {
        const n = (j.resultats || [])[0]?.trouvees || 0;
        msg("Mise à jour de ta liste…");
        try { const sn = await state.db.doc("alertes/jour").get(); if (sn.exists) state.alertes = sn.data(); } catch {}
        try { renderAlerts(); } catch {}
        msg(n ? `${n} nouvelle${n > 1 ? "s" : ""} offre${n > 1 ? "s" : ""}` : "Rien de nouveau pour l'instant");
        toast(n ? `${n} nouvelle${n > 1 ? "s" : ""} offre${n > 1 ? "s" : ""} pour toi` : "Pas de nouvelle offre pour l'instant");
      }
    } catch (e) { rate = true; const m = jbSansReseau(e) ? MSG_HORS_LIGNE : "La recherche n'a pas abouti. Réessaie."; msg(m); toast(m); }
    busy = false; draw();
  }
  window.jobelloOffresAuto = chercher;

  async function sauverCle(btn) {
    const s = supa(); if (!s) return toast("Connecte-toi d'abord");
    const id = document.getElementById("oa-id")?.value.trim(), key = document.getElementById("oa-key")?.value.trim();
    if (!id || !key) return toast("Colle l'App ID et l'App Key");
    btn.disabled = true;
    const { error } = await s.sb.rpc("offres_set_cle", { p_id: id, p_key: key });
    btn.disabled = false;
    if (error) return toast("Pas enregistré : " + (error.message || "réessaie"));
    toast("Clé Adzuna enregistrée : la recherche automatique est active"); etat = null; lireEtat();
  }
  async function lireEtat() {
    const s = supa(); if (!s || !owner()) return;
    try { const { data } = await s.sb.rpc("offres_etat"); etat = data || {}; } catch { etat = {}; }
    draw();
  }

  // accord distinct pour la note automatique sur le serveur (profil.accordIA.veille), en plus de l'accord général
  async function accordVeille(box) {
    const oui = box.checked; box.disabled = true;
    const accord = !oui || !window.jobelloIA || (await window.jobelloIA.demander());
    if (accord && typeof saveProfil === "function") {
      const patch = { ...(state.profil?.accordIA || {}), veille: oui, ...(oui ? { ok: true, le: new Date().toISOString() } : {}) };
      await saveProfil({ accordIA: patch }, oui ? "Claude notera les offres trouvées pour toi" : "Claude ne note plus les offres trouvées");
    }
    draw();
  }

  // les autres sites : ceux du métier (coachplus.js), et les mails seulement comme ils sont vraiment
  function ailleurs() {
    const i = window.jobelloAlertesInfo ? window.jobelloAlertesInfo() : { noms: "", ouverts: false, recus: false };
    const chez = `Pour ${i.noms ? esc(i.noms) : "les autres sites d'emploi"}, crée tes alertes chez eux`;
    if (i.recus) return `${chez} : comme tes mails sont transférés à Jobolino, leurs offres arrivent ici.`;
    if (!i.ouverts) return `${chez} : ils t'envoient leurs offres par e-mail.`;
    return `${chez} : quand tu auras branché tes mails, leurs offres arriveront ici. <button type="button" class="small ghost" data-oa="mails">Brancher mes mails</button>`;
  }
  function html() {
    if (owner()) {
      return `<summary><span class="fold-t">Recherche auto pour tes utilisateurs</span><span class="fold-s">active</span></summary><div class="fold-b">
        <p class="muted" style="margin:0;font-size:.875rem">C'est branché, sans clé et sans frais : 5 fois par jour (7 h, 10 h, 13 h, 16 h et 19 h), Jobolino cherche sur les sites carrières des employeurs, Jooble et France Travail, et lit les alertes emploi reçues par mail, les offres des 7 derniers jours pour chaque personne qui a rempli sa fiche. Tu n'as rien à faire. Ta propre veille ne change pas.</p></div>`;
    }
    const p = state.profil || {}, f = p.fiche, a = state.alertes || {}, auto = a.auto;
    const sous = auto ? `${auto.trouvees || 0} trouvée${(auto.trouvees || 0) > 1 ? "s" : ""} ${heure(auto.le)}` : "5 fois par jour";
    return `<summary><span class="fold-t">Mes offres automatiques</span><span class="fold-s">${esc(sous)}</span></summary><div class="fold-b">
      <p class="muted" style="margin:0;font-size:.875rem">${f && (p.postes || []).length ? `5 fois par jour (de 7 h à 19 h), Jobolino cherche pour toi les offres des 7 derniers jours qui collent à ta fiche (${esc((p.postes || []).slice(0, 3).join(", "))}, autour de ${esc(f.villeRecherche || f.ville || p.mobilite || "chez toi")}). Elles arrivent ci-dessous et dans « Fais glisser »${window.JB_NATIVE && /Android/i.test(navigator.userAgent) ? "" : ", avec une notification si tu les as activées"}. Claude prépare ensuite CV et lettre en un geste.` : f ? "Ajoute un poste visé dans ta fiche (CV & lettres) : ensuite, Jobolino te trouve des offres chaque jour, sans rien faire." : "Remplis ta fiche (CV & lettres, « Remplir ma fiche ») : ensuite, Jobolino te trouve des offres chaque matin, sans rien faire."}</p>
      <div class="row"><button type="button" class="small" data-oa="go" ${busy || !f ? "disabled" : ""}>${busy ? "Recherche en cours…" : rate ? "Réessayer" : "Chercher maintenant"}</button><span class="muted" id="oa-st" style="font-size:.8125rem"></span></div>
      <p class="muted" style="margin:6px 0 0;font-size:.75rem">Offres trouvées sur les sites carrières d'une sélection d'employeurs (tous les métiers n'y sont pas encore), Jooble et France Travail. ${ailleurs()}</p>
      <label style="display:flex;gap:8px;align-items:flex-start;margin-top:8px;font-size:.8125rem"><input type="checkbox" data-oa-veille style="width:auto;flex:none;margin-top:2px" ${p.accordIA?.ok === true && p.accordIA?.veille === true ? "checked" : ""}><span>Laisser Claude noter les offres trouvées pour moi (mon CV et ma fiche lui sont envoyés, rien n'est gardé)</span></label></div>`;
  }
  function draw() {
    const off = document.getElementById("v-plateformes"); if (!off || typeof state === "undefined" || !state.db) return;
    let el = document.getElementById("oa-panel");
    if (!el) { el = document.createElement("details"); el.className = "fold"; el.id = "oa-panel"; off.insertAdjacentElement("afterbegin", el); if (!owner()) el.open = true; }
    const ouvert = el.open, st = document.getElementById("oa-st")?.textContent || "";
    el.innerHTML = html(); el.open = ouvert;
    const s2 = document.getElementById("oa-st"); if (s2 && st) s2.textContent = st;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-oa]"); if (!b) return;
    e.preventDefault();
    if (b.dataset.oa === "go") return chercher(document.getElementById("oa-st"));
    if (b.dataset.oa === "cle") return sauverCle(b);
    if (b.dataset.oa === "mails") return window.jobelloGuideMails && window.jobelloGuideMails();
  });
  document.addEventListener("change", (e) => { if (e.target.matches && e.target.matches("[data-oa-veille]")) accordVeille(e.target); });
  // se dessine quand les données sont là, puis à chaque passage sur l'onglet Offres
  const essai = setInterval(() => { if (typeof state !== "undefined" && state.loaded && state.db) { clearInterval(essai); draw(); lireEtat(); } }, 800);
  window.addEventListener("hashchange", () => { if (/plateformes/.test(location.hash)) draw(); });
  document.addEventListener("jobello:mails", () => draw());
})();
