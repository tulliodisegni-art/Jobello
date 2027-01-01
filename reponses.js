/* Réponses toutes prêtes aux questions des formulaires de candidature (24/12/2026, demande de Tullio).
   Les sites posent souvent les mêmes questions (autorisation de travail, permis, attentes
   salariales, clause de non-concurrence…). Sans réponse, l'agent s'arrêtait et la personne devait finir elle-même.
   Ici, la personne répond UNE fois ; ses réponses partent dans la consigne de chaque candidature (chromePrompt),
   donc l'agent du serveur comme les tâches Claude remplissent ces questions à sa place.
   Règles :
   - l'agent ne devine jamais : il n'utilise que ces réponses ; « Me demander » = il s'arrête et pose la question ;
   - casier judiciaire et condamnations : JAMAIS demandés ni enregistrés (30/12/2026, interdit par la loi même avec
     l'accord de la personne) : elle y répond elle-même sur le site de l'employeur. Même règle : agents-serveur/src/casier.mjs ;
   - les autres réponses : rangées seulement dans profil/main.reponses (base de la personne, protégée par compte), effacées avec le compte, jamais envoyées ailleurs que dans les formulaires qu'elle a choisis ;
   - quand l'agent bloque sur une question, la fiche propose d'y répondre sur place, puis l'agent repart.
   Rangement : profil/main.reponses = { <clé>: <réponse>, autres: [{ q, r }], le }.
   « Ouvrir la page à finir » : certaines pages ne s'ouvrent pas hors de l'onglet de l'agent (Indeed Smart Apply,
   pages de questions d'un formulaire en cours) et donnent une page blanche : on ouvre alors l'offre sur le site. */
(function () {
  const DEMANDER = "Me demander à chaque fois";
  const Q = [
    { k: "autorisation", t: "Autorisé(e) à travailler en France sans visa ?", o: ["Oui (nationalité de l'UE ou titre de séjour)", "Non"] },
    { k: "visa", t: "Besoin d'un parrainage de visa ?", o: ["Non", "Oui"] },
    { k: "permis", t: "Permis B ?", o: ["Oui, avec une voiture", "Oui, sans voiture", "Non"] },
    { k: "nonConcurrence", t: "Une clause de non-concurrence en cours ?", o: ["Non", "Oui", DEMANDER] },
    { k: "public", t: "Toi ou un proche, employé de l'État ou d'un organisme public ?", o: ["Non, ni moi ni un proche", "Oui", DEMANDER] },
    { k: "procheSociete", t: "Un proche travaille dans la société où tu postules ?", o: ["Non", DEMANDER] },
    { k: "demenager", t: "Prêt(e) à déménager pour le poste ?", o: ["Oui", "Non", DEMANDER] },
    { k: "antecedents", t: "D'accord pour une vérification des antécédents ?", o: ["Oui", "Non", DEMANDER] },
    { k: "amenagements", t: "Besoin d'aménagements (handicap) pour l'entretien ou le poste ?", o: ["Non", "Je préfère ne pas répondre", DEMANDER] },
    { k: "deplacements", t: "Déplacements professionnels ?", o: ["Oui, occasionnels", "Oui, fréquents", "Non"] },
    { k: "diversite", t: "Questions facultatives (handicap, origine, genre…)", o: ["Je préfère ne pas répondre", DEMANDER] },
    { k: "disponibilite", t: "À partir de quand es-tu disponible ?", o: ["Tout de suite", "Sous 1 mois", "Sous 3 mois", DEMANDER] },
    { k: "salaireOffre", t: "Attentes salariales, si l'offre affiche un salaire plus haut que le tien", o: ["Donner le salaire affiché par l'offre", "Garder mon chiffre", DEMANDER] }
  ];
  // RGPD art. 9 : accord exprès pour une information de santé, dit là où la personne la donne
  const SANTE = `<p class="muted" style="margin:6px 0 0;font-size:.8125rem">Facultatif. Si tu parles de ta santé ou d'un handicap, tu acceptes que ta réponse soit gardée, lue par Claude (Anthropic, États-Unis) et écrite dans les formulaires qui la demandent. Tu peux la retirer quand tu veux.</p>`;
  const RX_CASIER = /condamn|casier|ant[ée]c[ée]dents? (?:judiciaire|p[ée]na)|(?:infraction|poursuite|sanction|peine|enqu[êe]te|proc[ée]dure)s? (?:p[ée]na|judiciaire)|mise? en examen|\bd[ée]lits?\b|criminal[ _-]?(?:record|histor|background|conviction|offen[cs]e|charge|proceeding|check)|\bconvicted\b|\b(?:any|prior|past|previous|unspent|spent) convictions?\b|felon|misdemeano/i;
  const casier = (...x) => x.some((v) => RX_CASIER.test(String(v == null ? "" : v)));
  const css = `.rp-ov{position:fixed;inset:0;z-index:72;background:var(--bg);overflow:auto;padding:16px 16px calc(24px + env(safe-area-inset-bottom))}
  .rp-ov h2{margin:4px 0 6px;font-size:1.125rem}.rp-q{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:8px 0;background:var(--surface)}
  .rp-q b{display:block;margin-bottom:6px;font-size:1rem}.rp-q .row{gap:6px;flex-wrap:wrap}
  .rp-q button[aria-pressed=true]{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
  .rp-q input,.rp-q textarea{width:100%}.rp-box{margin-top:10px;padding:10px 12px;border-radius:12px;border:1.5px solid var(--accent);background:var(--surface)}
  .rp-box textarea{width:100%;margin:6px 0}`;
  document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);

  // reponsesFormulaires : réponses déjà notées par les tâches Claude (avant cet écran) ; reprises si rien de neuf
  const R = () => {
    const p = state.profil || {}, r = { ...(p.reponses || {}) }, a = p.reponsesFormulaires || {};
    const oui = (v) => /^oui/i.test(String(v || "")), non = (v) => /^non/i.test(String(v || ""));
    if (!r.nonConcurrence && (oui(a.clauseNonConcurrence) || non(a.clauseNonConcurrence))) r.nonConcurrence = oui(a.clauseNonConcurrence) ? "Oui" : "Non";
    if (!r.public && (a.ancienEmployeEtat || a.procheEmployeEtat)) { if (oui(a.ancienEmployeEtat) || oui(a.procheEmployeEtat)) r.public = "Oui"; else if (non(a.ancienEmployeEtat) && non(a.procheEmployeEtat)) r.public = "Non, ni moi ni un proche"; }
    delete r.condamnations; if (Array.isArray(r.autres)) r.autres = r.autres.filter((x) => x && !casier(x.q, x.r));
    return r;
  };
  const E = (s) => (typeof esc === "function" ? esc(s) : String(s == null ? "" : s));
  const cand = (id) => (state.cands || []).find((c) => c.id === id);
  const salaire = () => (state.profil && state.profil.salaire) || "";

  /* ---------- Pour la consigne des agents ---------- */
  function texteConsigne() {
    const r = R(), L = [];
    Q.filter((q) => q.k !== "salaireOffre").forEach((q) => { const v = r[q.k]; if (v && v !== DEMANDER) L.push(`- ${q.t} → ${v}`); else if (v === DEMANDER) L.push(`- ${q.t} → ne réponds pas : arrête-toi et demande-moi.`); });
    if (salaire()) L.push(`- Attentes / prétentions salariales (champ chiffré) → ${salaire()}${r.salaireOffre === "Donner le salaire affiché par l'offre" ? " ; si l'offre affiche un salaire plus haut, donne celui de l'offre" : r.salaireOffre === DEMANDER ? " ; si l'offre affiche un salaire plus haut, arrête-toi et demande-moi" : ""}`);
    (r.autres || []).filter((x) => x && x.q && x.r).forEach((x) => L.push(`- ${x.q} → ${x.r}`));
    const jamais = "\nCasier judiciaire, condamnations, poursuites pénales : ne réponds JAMAIS à ma place, même si tu crois savoir. Question facultative : laisse vide. Question obligatoire : arrête-toi et cite-la, j'y réponds moi-même sur le site.";
    if (!L.length) return jamais;
    return `\nMes réponses aux questions des formulaires (je les ai données moi-même). Utilise chacune SEULEMENT si le formulaire pose cette question, telle quelle (adapte juste la forme : Oui/Non, liste ou texte ; pour une question de même sens, prends la réponse qui correspond). Ne les écris nulle part ailleurs. Les questions ouvertes (motivation, expérience, pourquoi ce poste, points forts…) : réponds toi-même avec mon CV, mon message de candidature et mes informations. Arrête-toi seulement pour un fait personnel ou une déclaration obligatoire que ni ces réponses, ni mes informations, ni mon CV ne donnent, ou quand j'ai mis « demande-moi » : cite alors la question exacte. N'invente jamais un fait.${jamais}\n${L.join("\n")}`;
  }
  window.jobelloReponsesConsigne = texteConsigne;
  if (typeof chromePrompt === "function") {
    const _cp = chromePrompt;
    chromePrompt = function () { const t = _cp.apply(this, arguments), add = texteConsigne(); if (!add) return t; const i = t.lastIndexOf("\nNe paie rien"); return i > 0 ? t.slice(0, i) + "\n" + add + t.slice(i) : t + "\n" + add; };
  }

  /* ---------- Page à finir : jamais une page blanche ---------- */
  // pages qui n'existent que dans l'onglet de l'agent (formulaire en cours) : on ouvre l'offre à la place
  const pageEphemere = (u) => /(^|\.)smartapply\.indeed\.com$|(^|\.)apply\.indeed\.com$/i.test(u.hostname) || /\/(apply|postuler)\/(questions|review|autofill|form)/i.test(u.pathname) || /indeedapply|questions-module|review-module/i.test(u.pathname);
  window.jobelloPageAFinir = function (page, lien) {
    const ok = (s) => { try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; } };
    const p = ok(page), l = ok(lien);
    if (p && !pageEphemere(p)) return p.href;
    return l ? l.href : p ? p.href : "";
  };

  /* ---------- Écran « Mes réponses aux formulaires » ---------- */
  let ov = null, brouillon = null;
  const fermer = () => { if (!ov) return; ov.remove(); ov = null; try { unlockScroll(); } catch {} };
  function dessiner() {
    const b = brouillon;
    ov.innerHTML = `<div style="max-width:620px;margin:0 auto">
      <div class="row" style="justify-content:space-between;align-items:center"><h2>Réponses aux formulaires</h2><button type="button" class="ghost small" data-rp="fermer" aria-label="Fermer">Fermer</button></div>
      <p class="fi-note" style="margin:0 0 6px">Réponds une seule fois : ton agent remplira ces questions à ta place sur chaque site. « Me demander » : il s'arrête et te pose la question. Ces réponses restent sur ton compte. Ton agent (l'IA) les lit à chaque candidature que tu lui confies, et ne les écrit que dans les formulaires qui posent la question. Le casier judiciaire n'est jamais demandé ni gardé ici : tu y réponds toi-même sur le site.</p>
      ${Q.map((q) => `<div class="rp-q"><b>${E(q.t)}</b><div class="row">${q.o.map((o) => `<button type="button" class="small" data-rp="choix" data-k="${q.k}" data-v="${E(o)}" aria-pressed="${b[q.k] === o}">${E(o)}</button>`).join("")}</div>${q.k === "amenagements" ? SANTE : ""}</div>`).join("")}
      <div class="rp-q"><b>Autres questions déjà répondues</b>${(b.autres || []).map((x, i) => `<div style="margin:6px 0"><input data-rp-q="${i}" value="${E(x.q)}" placeholder="Question"><textarea data-rp-r="${i}" rows="2" placeholder="Ta réponse">${E(x.r)}</textarea><button type="button" class="small ghost danger" data-rp="suppr" data-i="${i}">Retirer</button></div>`).join("") || `<p class="muted" style="margin:0;font-size:.875rem">Aucune pour l'instant. Quand ton agent bloque sur une question, ta réponse s'ajoute ici.</p>`}
        <div class="row" style="margin-top:6px"><button type="button" class="small" data-rp="ajout">Ajouter une question</button></div></div>
      <div class="row" style="margin-top:12px"><button type="button" class="primary" data-rp="ok">Enregistrer</button></div></div>`;
  }
  function lireAutres() {
    if (!ov) return;
    ov.querySelectorAll("[data-rp-q]").forEach((el) => { const i = +el.dataset.rpQ; brouillon.autres[i].q = el.value.trim(); });
    ov.querySelectorAll("[data-rp-r]").forEach((el) => { const i = +el.dataset.rpR; brouillon.autres[i].r = el.value.trim(); });
  }
  function ouvrir() {
    brouillon = JSON.parse(JSON.stringify(R())); brouillon.autres = brouillon.autres || [];
    fermer(); ov = document.createElement("div"); ov.className = "rp-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
    document.body.appendChild(ov); try { lockScroll(); } catch {} dessiner();
  }
  window.jobelloReponsesOuvrir = ouvrir;
  // réponses données avant la recopie pour les tâches Claude : on recopie une fois, sans rien changer d'autre
  let enCopie = false, essais = 0;
  const minuteur = setInterval(async () => {
    if (state.profilVu && !(state.profil && state.profil.reponses)) return clearInterval(minuteur); // rien à recopier (les nouvelles réponses sont recopiées à l'enregistrement)
    if (enCopie || !state.db || !state.profil) return;
    if (++essais > 4) return clearInterval(minuteur);
    const m = state.profil.reponsesFormulaires || {}, r = R(), P = state.profil.reponses || {};
    // 30/12/2026 : ce qui avait été enregistré sur le casier est effacé, sans rien demander
    const aEffacer = "condamnations" in P || (P.autres || []).some((x) => x && casier(x.q, x.r)) || Object.entries(m).some(([k, v]) => casier(k, v));
    if (aEffacer) { enCopie = true; try { await enregistrer(r, false); } finally { enCopie = false; } return; }
    if (!(Q.some((q) => r[q.k] && r[q.k] !== DEMANDER && m[q.t] !== r[q.k]) || (r.autres || []).some((x) => x.q && x.r && m[x.q] !== x.r))) return clearInterval(minuteur);
    enCopie = true;
    try { if (await enregistrer(r, "Tes réponses aux formulaires sont prêtes pour ton agent")) clearInterval(minuteur); } finally { enCopie = false; } // en cas d'échec, on réessaie (4 fois au plus)
  }, 5000);
  // aussi recopié dans profil/main.reponsesFormulaires (question → réponse), que les tâches Claude lisent déjà
  const enregistrer = (rep, msg) => {
    const propre = { ...rep, autres: (rep.autres || []).filter((x) => x.q && x.r && !casier(x.q, x.r)), le: new Date().toISOString() };
    delete propre.condamnations;
    const miroir = { ...((state.profil && state.profil.reponsesFormulaires) || {}) };
    Q.forEach((q) => { if (propre[q.k] && propre[q.k] !== DEMANDER) miroir[q.t] = propre[q.k]; else delete miroir[q.t]; });
    Object.keys(miroir).forEach((k) => { if (casier(k, miroir[k])) delete miroir[k]; });
    propre.autres.forEach((x) => { miroir[x.q] = x.r; });
    miroir.date = new Date().toISOString().slice(0, 10);
    return saveProfil({ reponses: propre, reponsesFormulaires: miroir }, msg);
  };

  const RX_Q = /question|disponib|préavis|preavis|répond(?! (?:pas|plus))|repond(?! (?:pas|plus))|attentes|salari|visa|permis|autoris|clause|déménag|demenag|relocat|antécédent|antecedent|background|aménagement|amenagement|accommodation/i;
  window.jobelloBloqueQuestion = (e) => !!e && e.statut === "bloquee" && ["main", "question"].includes(e.action) && RX_Q.test(e.raison || "") && !casier(e.raison);
  const SUR_LE_SITE = "Le casier judiciaire ne s'enregistre pas dans Jobolino, c'est la loi : réponds à cette question toi-même sur le site.";

  // chez Tullio, sans Coach+ : la relance passe par sa tâche Claude (« Exécuter maintenant »)
  const lanceTache = (c) => { const A = window.jobelloAgents; return !!(A && A.lancerMode && A.lancerMode() && !A.occupe() && !(A.coachplus && A.coachplus(c.envoi))); };

  /* ---------- Fiche bloquée sur une question : répondre sur place, l'agent repart ---------- */
  const _ds = drawCandSum; // à chaque dessin de la fiche (après le bloc de l'agent, postuler.js)
  drawCandSum = function () {
    const res = _ds.apply(this, arguments);
    try {
      const c = sheetKind === "candsum" && editing && cand(editing.id), e = c && c.envoi;
      if (e && e.statut === "bloquee" && casier(e.raison) && !document.getElementById("rp-casier")) {
        const b = document.querySelector("#overlay .sheet .relance-box"), p = b && b.querySelector("p");
        if (p) p.insertAdjacentHTML("afterend", `<p id="rp-casier" class="muted" style="margin:6px 0 0;font-size:.875rem">${SUR_LE_SITE}</p>`);
      }
      if (!window.jobelloBloqueQuestion(e)) return res;
      const box = document.querySelector("#overlay .sheet .relance-box") || document.querySelector("#overlay .sheet .sheet-head");
      if (!box || document.getElementById("rp-fiche")) return res;
      const manquent = Q.filter((q) => !R()[q.k] && new RegExp({ autorisation: "autoris|work permit|right to work", visa: "visa|sponsor", permis: "permis|driving", nonConcurrence: "concurrence|non-compete", public: "état|etat|public|government", procheSociete: "proche|parent|relative", deplacements: "déplacement|deplacement|travel", demenager: "déménag|demenag|relocat", antecedents: "antécédent|antecedent|background", amenagements: "aménagement|amenagement|accommodation", diversite: "handicap|diversit|genre|gender", salaireOffre: "attentes|salari|salary|prétention|pretention", disponibilite: "disponib|préavis|preavis|date de début|date de debut|start date|notice period" }[q.k], "i").test(e.raison || ""));
      // le message dit clairement : une seule fois, puis tout seul les fois suivantes (demande de Tullio, 24/12)
      const para = box.classList.contains("relance-box") && box.querySelector("p");
      if (para) para.textContent = `Ton agent a tout rempli, sauf ${manquent.length > 1 ? "des questions" : "une question"} sur toi qu'il ne peut pas deviner. Réponds-y juste en dessous, une seule fois : Jobolino garde ta réponse, il finit cette candidature tout seul, et la prochaine fois que la question revient, il la remplit sans te la redemander.`;
      (para || box).insertAdjacentHTML("afterend", `<div class="rp-box" id="rp-fiche" data-id="${E(c.id)}" data-lance="${lanceTache(c) ? 1 : 0}"><b>Réponds ici, une seule fois</b>
        <p class="muted" style="margin:2px 0 6px;font-size:.875rem">La prochaine fois, c'est rempli tout seul. Tu retrouves et changes tes réponses dans Profil, « Mes réponses toutes prêtes ».</p>${manquent.length ? "" : `<p style="margin:0 0 6px;font-size:.875rem"><b>Ce que le site demande :</b> ${E((e.raison || "").replace(/[.\s]+$/, ""))}</p>`}
        ${manquent.map((q) => `<div class="rp-q"><b>${E(q.t)}</b><div class="row">${q.o.filter((o) => o !== DEMANDER).map((o) => `<button type="button" class="small" data-rpf="choix" data-k="${q.k}" data-v="${E(o)}" aria-pressed="false">${E(o)}</button>`).join("")}</div>${q.k === "amenagements" ? SANTE : ""}</div>`).join("")}
        <label class="muted" style="font-size:.875rem" for="rp-lq">${manquent.length ? "Une autre question ? Recopie-la avec ta réponse" : "Recopie la question et ta réponse"}</label>
        <input id="rp-lq" value="${manquent.length ? "" : E(((e.raison || "").match(/«\s*([^»]+?)\s*»/) || [])[1] || "")}" placeholder="La question (ex. Pourquoi ce poste ?)"><textarea id="rp-lr" rows="2" placeholder="Ta réponse"></textarea>${SANTE}
        <div class="row">${lanceTache(c) ? `<a class="btn small primary" data-rpf="ok" href="${E(window.jobelloAgents.tacheURL())}" target="_blank" rel="noopener">Enregistrer et relancer l'agent ⚡</a>` : `<button type="button" class="small primary" data-rpf="ok">Enregistrer et relancer l'agent</button>`}<button type="button" class="small ghost" data-rpf="tout">Toutes mes réponses</button></div></div>`);
    } catch (err) {}
    return res;
  };

  const aQuoiEnregistrer = (boite) => {
    if (!boite) return false;
    const lq = (boite.querySelector("#rp-lq")?.value || "").trim(), lr = (boite.querySelector("#rp-lr")?.value || "").trim();
    return !(lq || lr) ? !!boite.querySelector('[data-rpf="choix"][aria-pressed="true"]') : !!(lq && lr);
  };
  async function validerFiche(boite) {
    const rep = JSON.parse(JSON.stringify(R())); rep.autres = rep.autres || [];
    boite.querySelectorAll('[data-rpf="choix"][aria-pressed="true"]').forEach((b) => { rep[b.dataset.k] = b.dataset.v; });
    const lq = (boite.querySelector("#rp-lq")?.value || "").trim(), lr = (boite.querySelector("#rp-lr")?.value || "").trim();
    if (casier(lq, lr)) { toast(SUR_LE_SITE); return; }
    if (lq && lr) rep.autres.push({ q: lq, r: lr });
    else if (lq || lr) { toast("Écris la question et ta réponse"); return; }
    if (!boite.querySelector('[data-rpf="choix"][aria-pressed="true"]') && !lq) { toast("Choisis ou écris au moins une réponse"); return; }
    if (!(await enregistrer(rep, ""))) return;
    const c = cand(boite.dataset.id); if (!c || !c.envoi) return;
    // agent arrêté : les réponses sont gardées, la candidature ne repart pas (25/12/2026 4e passe)
    if (window.jobelloRefusArret && window.jobelloRefusArret(c.envoi)) return;
    if (window.jobelloExclue?.(c)) { toast("C'est une entreprise que tu as exclue : rien ne part."); closeSheet(); render(); return; }
    const A = window.jobelloAgents || {};
    let consigne = c.envoi.consigne; try { if (consigne) consigne = chromePrompt(c, false); } catch {}
    // une étape de formulaire (Indeed Smart Apply…) ne se rouvre pas hors de l'onglet de l'agent : on repart de l'offre
    const pg = (u) => { try { return pageEphemere(new URL(u)) ? "" : u; } catch { return ""; } };
    const avantEnvoi = c.envoi, { etape, raison, action, ...reste } = c.envoi; // l'ancien blocage ne s'affiche plus
    c.envoi = { ...reste, statut: "valide", consigne, reprise: [c.envoi.page, c.envoi.reprise].map((u) => pg(u || "")).find((u) => u && !window.jobelloPageConfirmation?.(u)) || "", relanceLe: new Date().toISOString(), essais: (c.envoi.essais || 0) + 1 };
    const vu = avantEnvoi.statut; let change = false;
    const ecrite = await saveCand(c, { si: (cur) => !(change = !window.jobelloPeutRepartir(cur, vu)) });
    if (change) { c.envoi = avantEnvoi; toast("Tes réponses sont gardées, mais cette candidature a changé entre-temps : regarde sa fiche."); closeSheet(); render(); return; }
    if (!ecrite) c.envoi = avantEnvoi;
    if (!ecrite) { if (boite.dataset.lance === "1") toast("La candidature n'a pas pu repartir : sur la page Claude, n'exécute pas tout de suite, réessaie ici d'abord"); return; }
    const cp = A.coachplus && A.coachplus(c.envoi), lance = boite.dataset.lance === "1";
    toast(cp ? "Réponses gardées : ton agent Coach+ la reprend tout de suite, depuis le serveur"
      : lance ? "Réponses gardées. Sur la page Claude qui s'ouvre, touche « Exécuter maintenant » : ton ordinateur doit être allumé, Chrome ouvert"
      : "Réponses gardées : ton agent la reprend " + ((A.quand && A.quand(c.envoi)) || "au prochain passage"));
    closeSheet(); render();
  }

  document.addEventListener("click", async (ev) => {
    const t = ev.target && ev.target.closest && ev.target.closest("[data-rp],[data-rpf]"); if (!t) return;
    // le lien ⚡ ouvre la tâche Claude pendant l'enregistrement (ouverture dans le geste, sinon l'iPhone la bloque),
    // mais seulement s'il y a bien une réponse à enregistrer ; si l'enregistrement échoue, le message le dit
    const lienOk = t.tagName === "A" && t.dataset.rpf === "ok" && !t.dataset.enCours && aQuoiEnregistrer(t.closest("#rp-fiche"));
    if (!lienOk) ev.preventDefault();
    if (t.dataset.rpf) {
      const boite = t.closest("#rp-fiche"); if (!boite) return;
      if (t.dataset.rpf === "choix") { boite.querySelectorAll(`[data-rpf="choix"][data-k="${t.dataset.k}"]`).forEach((b) => b.setAttribute("aria-pressed", String(b === t))); return; }
      if (t.dataset.rpf === "tout") { closeSheet(); ouvrir(); return; }
      if (t.dataset.rpf === "ok") { if (t.dataset.enCours) { ev.preventDefault(); return; } t.dataset.enCours = "1"; t.disabled = true; try { await validerFiche(boite); } finally { t.disabled = false; delete t.dataset.enCours; } }
      return;
    }
    const a = t.dataset.rp;
    if (a === "ouvrir") { ouvrir(); return; }
    if (!ov) return;
    if (a === "fermer") return fermer();
    lireAutres();
    if (a === "choix") { brouillon[t.dataset.k] = brouillon[t.dataset.k] === t.dataset.v ? undefined : t.dataset.v; if (brouillon[t.dataset.k] === undefined) delete brouillon[t.dataset.k]; dessiner(); }
    if (a === "ajout") { brouillon.autres.push({ q: "", r: "" }); dessiner(); }
    if (a === "suppr") { brouillon.autres.splice(+t.dataset.i, 1); dessiner(); }
    if (a === "ok" && brouillon.autres.some((x) => casier(x.q, x.r))) { toast(SUR_LE_SITE + " Retire-la pour enregistrer le reste."); return; }
    if (a === "ok") { if (await enregistrer(brouillon, "Réponses enregistrées : ton agent les utilisera")) fermer(); }
  });
})();
