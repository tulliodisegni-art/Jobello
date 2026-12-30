/* Coach (26/12/2026, Tullio : « fais-le payant, c'est comme Coach+ ») : abonnement 14,90 €/mois.
   Coach = tout ce que Claude écrit « soigné » : CV et lettre adaptés, dossier, préparation d'entretien.
   - L'état vient de la base (fonction coach_etat, supabase/coach-abonnement.sql) : personne ne se l'attribue soi-même.
   - ÉTEINT tant que coachplus.config.coach_payant = false : ok() répond toujours oui, rien ne change pour la bêta.
   - Coach+ en cours comprend Coach. Le compte de Tullio et celui de la revue d'Apple l'ont toujours.
   - shim.js demande ok() avant chaque texte soigné ; si c'est non, l'écran Coach s'ouvre et le texte n'est pas demandé.
   L'achat passe par window.jobelloAchats (native.js, RevenueCat) ; la base l'apprend par la fonction coachplus-paiements. */
(function () {
  const supa = () => { try { return window.jobelloSupa && window.jobelloSupa(); } catch { return null; } };
  const E = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dateFr = (d) => { try { return new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }); } catch { return ""; } };
  const ID = "coach_mensuel";
  let etat = null, lu = 0;

  async function lire(force) {
    const s = supa(); if (!s || !s.sb) return etat;
    if (!force && etat && Date.now() - lu < 60e3) return etat;
    try { const { data, error } = await s.sb.rpc("coach_etat"); if (!error && data) { etat = data; lu = Date.now(); } } catch {}
    return etat;
  }
  // Oui tant que Coach n'est pas payant ou que l'état n'est pas encore connu (la fonction « ia » reste le vrai juge)
  const ok = () => !etat || !etat.payant || !!etat.actif;

  function feuille(html) {
    const ov = document.createElement("div"); ov.className = "cp-ov"; ov.style.overflowY = "auto"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
    ov.innerHTML = `<div style="max-width:560px;width:100%;margin:0 auto;display:flex;flex-direction:column;gap:12px">${html}<button type="button" class="ghost" data-cox="fermer">Fermer</button></div>`;
    document.body.appendChild(ov); try { lockScroll(); } catch {}
    const fermer = () => { ov.remove(); try { unlockScroll(); } catch {} };
    ov.addEventListener("click", (e) => { if (e.target.closest("[data-cox=fermer]")) fermer(); });
    return { ov, fermer, $: (q) => ov.querySelector(q) };
  }

  async function attendreActif() {
    for (let i = 0; i < 8; i++) { await new Promise((r) => setTimeout(r, i ? 2500 : 800)); await lire(true); if (etat && etat.abonne) return true; }
    return false;
  }

  let ouvert = false;
  async function ecran(pourquoi) {
    if (ouvert) return; ouvert = true;
    const Rn = window.jobelloRenoncer;
    await Promise.all([lire(true), Rn && Rn.charger()]);
    // sans compte connecté, un paiement ne pourrait être rattaché à personne : pas de bouton d'achat
    const su = supa(), A = su && su.user ? window.jobelloAchats : null, prix = etat && etat.prix ? Number(etat.prix).toFixed(2).replace(".", ",") : "14,90";
    const abonne = etat && etat.abonne;
    const f = feuille(`<h2 style="font-size:1.375rem">Coach</h2>
      ${pourquoi ? `<p class="muted" style="margin:0">${E(pourquoi)}</p>` : ""}
      <div class="cp-card cp-plus">
        ${abonne ? `<p><b>Coach est actif${etat.jusqu_au ? " jusqu'au " + E(dateFr(etat.jusqu_au)) : ""}.</b> ${etat.renouvelle ? "Il se renouvelle chaque mois." : "Il ne se renouvellera pas."}</p>`
          : `<div class="cp-prix">${E(prix)} € <small style="font-size:.9rem;font-weight:500">/ mois</small></div>`}
        <p>Pour chaque offre que tu gardes : <b>un CV et une lettre adaptés</b>, ta mise en page gardée, sans jamais inventer une compétence.</p>
        <p>La préparation de tes entretiens, et les dossiers prêts à envoyer.</p>
        <p>Le suivi de tes candidatures, l'agenda et les relances restent gratuits.</p>
      </div>
      ${A ? `${abonne ? "" : `<label style="display:flex;gap:8px;align-items:flex-start;font-size:.875rem"><input type="checkbox" id="co-debut" style="margin-top:3px"> Je demande que Coach commence tout de suite, sans attendre la fin des 14 jours pendant lesquels je peux renoncer à cet achat.</label>`}
        <div id="co-boutons" class="row" style="flex-direction:column;gap:8px"><p class="muted" style="margin:0">Chargement du prix…</p></div>
        <div class="row"><button type="button" class="ghost" style="font-size:.875rem" data-cox="restaurer">Restaurer mes achats</button></div>`
        : !(su && su.user) ? `<p class="muted">Connecte-toi à ton compte Jobolino pour prendre Coach.</p>`
        : `<p class="muted">L'abonnement se prend dans l'appli Jobolino sur iPhone ou Android (paiement sécurisé par Apple ou Google).</p>`}
      <p class="muted" style="font-size:.8125rem">Abonnement de 1 mois à ${E(prix)} €, renouvelé automatiquement chaque mois au même prix, sauf si tu l'arrêtes au moins 24 heures avant la fin du mois en cours. Paiement par ton compte ${window.jobelloMagasin()} ; tu l'arrêtes quand tu veux dans les réglages de ton compte ${window.jobelloMagasin()}. <a href="cgu.html" target="_blank" rel="noopener">Conditions d'utilisation</a> · <a href="confidentialite.html" target="_blank" rel="noopener">Confidentialité</a></p>
      ${Rn ? Rn.html() : ""}
      <p id="co-msg" class="muted" role="status"></p>`);
    // « Renoncer au contrat ici » (14 jours) : l'écran est celui de Coach+
    f.ov.addEventListener("click", (e) => { const b = e.target.closest("[data-cpp]"); if (!b || !Rn) return; e.stopPropagation(); f.fermer(); b.dataset.cpp === "renoncer" ? Rn.ouvrir() : Rn.accuses(); });
    const fin = new MutationObserver(() => { if (!f.ov.isConnected) { ouvert = false; fin.disconnect(); } }); fin.observe(document.body, { childList: true });
    if (!A) return;
    const msg = f.$("#co-msg"), zone = f.$("#co-boutons"), debut = f.$("#co-debut");
    let prod = null;
    try {
      await A.preparer(etat && etat.cles, su.user.id);
      prod = (await A.produits([ID], "SUBSCRIPTION")).find((x) => x.id === ID) || null;
    } catch { zone.innerHTML = `<p class="muted" style="margin:0">Les achats ne sont pas encore ouverts. Réessaie plus tard.</p>`; }
    if (zone.isConnected && !abonne) zone.innerHTML = prod ? `<button type="button" class="primary" data-cobuy disabled>Prendre Coach · ${E(prod.prix)} / mois</button>` : zone.innerHTML.includes("pas encore") ? zone.innerHTML : `<p class="muted" style="margin:0">Produit introuvable dans le store.</p>`;
    else if (abonne) zone.innerHTML = "";
    if (debut) debut.addEventListener("change", () => { const b = f.$("[data-cobuy]"); if (b) b.disabled = !debut.checked; });
    f.ov.addEventListener("click", async (e) => {
      if (e.target.closest("[data-cox=restaurer]")) { msg.textContent = "Je vérifie tes achats…"; try { await A.restaurer(); await attendreActif(); msg.textContent = etat && etat.abonne ? "Coach est bien actif ✓" : "Aucun abonnement Coach sur ce compte."; } catch { msg.textContent = "Impossible de vérifier pour l'instant."; } return; }
      const b = e.target.closest("[data-cobuy]"); if (!b || b.disabled || !prod) return;
      b.disabled = true; msg.textContent = "Paiement en cours…";
      try {
        try { await su.sb.rpc("coachplus_debut", { p_produit: ID }); } catch {} // preuve de la case « tout de suite »
        const paye = await A.acheter(prod);
        if (!paye) { msg.textContent = ""; b.disabled = false; return; }
        msg.textContent = "Paiement reçu, j'active Coach…";
        msg.textContent = (await attendreActif()) ? "Coach est actif ✓" : "Paiement reçu. Coach s'active dans quelques minutes : rouvre cet écran pour vérifier.";
      } catch { msg.textContent = "Le paiement n'a pas abouti. Rien n'a été prélevé."; b.disabled = false; }
    });
  }

  window.jobolinoCoach = {
    ok, lire, ecran,
    // Avant un texte soigné : vrai si on peut continuer, sinon ouvre l'écran Coach
    exiger(pourquoi) { if (ok()) return true; ecran(pourquoi || "Cette partie fait partie de Coach."); return false; },
  };
  // État lu au démarrage, puis à chaque retour dans l'appli
  const go = () => lire(true);
  setTimeout(go, 3000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) lire(); });
})();
