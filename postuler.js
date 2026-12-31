/* Jobolino : « Swipe et ça part ».
   - Sur le téléphone, on fait défiler les offres : à droite = je postule, à gauche = pas pour moi.
   - Chaque offre validée part dans la file des agents (demandes/dossiers, auto:true).
   - La tâche « Agents Jobello » (Claude du projet) prépare CV + lettre, puis plusieurs agents
     remplissent et envoient les candidatures en même temps dans Chrome, sur l'ordinateur.
   - L'appli prépare les PDF à joindre (lien temporaire) et montre l'avancement de chaque agent.
   Suivi d'une candidature : c.envoi = { statut: a_valider | valide | en_cours | envoyee | bloquee, auto, valideLe,
     fichiers: [{ type, nom, url }], fichiersLe, debut, fin, raison, agent,
     action: compte | connexion | main (ce que Tullio doit faire), page: lien exact de la page à finir, reprise: page où l'agent repart après « Réessayer » }.
   Réglages : docs path demandes/envois = { valider: false, passage: { le, chrome, texte } }.
   Départ immédiat : une fois le téléphone et l'ordi reliés (jeton de la tâche collé ici, rangé dans Vault),
     la base réveille la tâche dès qu'une offre est swipée (fonctions agents_* de Supabase).
   Ce fichier se charge après la page de l'appli : il utilise ses données (state) et ses outils. */
(function () {
  const css = `
  .ag-go{display:flex;align-items:center;gap:12px;width:100%;text-align:left;margin:0 0 10px;padding:14px;border-radius:18px;border:0;background:var(--hero);color:var(--hero-fg);font:inherit;cursor:pointer;box-shadow:0 6px 18px color-mix(in srgb,#0b2e6b 22%,transparent)}
  .ag-go .ic{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:color-mix(in srgb,#fff 18%,transparent);font-size:1.25rem}
  .ag-go .tx{flex:1;min-width:0;display:flex;flex-direction:column}.ag-go b{font-size:1rem}.ag-go small{color:var(--hero-muted);font-size:.8125rem}
  .ag-go .ch{flex:none;font-size:1.4rem}
  .ag-list{display:flex;flex-direction:column;gap:6px}
  .ag-it{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:12px;background:var(--surface);border:1px solid var(--line);cursor:pointer}
  .ag-it .dot{flex:none;width:10px;height:10px;border-radius:50%;background:var(--s-todo)}
  .ag-it.run .dot{background:var(--accent);animation:agp 1.1s ease-in-out infinite}
  .ag-link{display:flex;align-items:center;gap:12px;width:100%;text-align:left;margin:0 0 10px;padding:11px 14px;border-radius:12px;border:1.5px dashed var(--accent);background:var(--surface);color:var(--fg);font:inherit;cursor:pointer}
  .ag-link.on{border-style:solid;border-color:var(--line)}.ag-link.ko{border-color:var(--s-follow)}
  .autres-choix{margin-top:6px}.autres-choix>summary{cursor:pointer;min-height:44px;display:flex;align-items:center;color:var(--muted);font-size:.875rem;font-weight:600}.autres-choix>summary::after{content:"\\25BE";margin-left:6px}.autres-choix[open]>summary::after{content:"\\25B4"}.autres-choix .row{flex-wrap:wrap;gap:6px}.autres-choix .apply-box{margin-top:8px}
  a.ag-link{text-decoration:none}.ag-link.run{cursor:default;border-style:solid;border-color:var(--line)}.ag-link.run .ic{animation:agp 1.6s ease-in-out infinite}
  .sw-end .btn.primary{padding:12px 18px;font-size:1rem}
  .ag-link .ic{flex:none;font-size:1.25rem}.ag-link .tx{flex:1;min-width:0;display:flex;flex-direction:column}.ag-link small{color:var(--muted);font-size:.8125rem}.ag-link .ch{flex:none;font-size:1.3rem;color:var(--muted)}
  .ag-steps{margin:14px 0;padding-left:22px;display:flex;flex-direction:column;gap:12px;line-height:1.45}
  .ag-steps input{width:100%;margin-top:6px}
  .ag-it.ok .dot{background:var(--accent)}.ag-it.ko .dot{background:#e8782f}
  .ag-it.pause{opacity:.78}.ag-it.pause .dot{background:transparent;border:2px solid var(--muted)}
  .ag-it button.small{flex:none;min-height:36px}
  .ag-it .t{flex:1;min-width:0;display:flex;flex-direction:column}.ag-it .t b{font-size:.875rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ag-it .t span{font-size:.8125rem;color:var(--muted)}
  .ag-it .st{flex:none;font-size:.75rem;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--surface-2);white-space:nowrap}
  .ag-it.ok .st{background:var(--accent-soft);color:var(--accent)}.ag-it.ko .st{background:var(--warn-bg);color:var(--warn-fg)}
  .ag-meta{font-size:.8125rem;color:var(--muted);margin:8px 2px 0}
  .ag-set{display:flex!important;flex-direction:row!important;align-items:center;gap:8px;font-size:.8125rem;color:var(--muted);margin-top:8px;font-weight:400}.ag-set input{width:auto!important;margin:0;flex:none}
  @keyframes agp{50%{opacity:.35}}
  html.sw-lance #live{display:none!important}
  .sw-ov{position:fixed;inset:0;z-index:38;background:var(--bg);display:flex;flex-direction:column;padding:calc(10px + env(safe-area-inset-top,0px)) 14px calc(14px + env(safe-area-inset-bottom,0px));overscroll-behavior:contain}
  .sw-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
  .sw-top h2{margin:0;font-family:var(--display);font-size:1.125rem}.sw-top .n{color:var(--muted);font-size:.875rem}
  .sw-stack{position:relative;flex:1;min-height:0;max-width:520px;width:100%;margin:0 auto}
  .sw-card{position:absolute;inset:0;display:flex;flex-direction:column;gap:8px;padding:18px;border-radius:18px;background:var(--surface);border:1px solid var(--line);box-shadow:0 12px 30px color-mix(in srgb,#000 14%,transparent);touch-action:none;user-select:none;-webkit-user-select:none;overflow:hidden;will-change:transform}
  .sw-card.back{transform:scale(.95) translateY(12px);opacity:.7;pointer-events:none}
  .sw-card .ent{font-family:var(--display);font-size:1.375rem;font-weight:700;line-height:1.15}
  .sw-card .pst{font-size:1rem;font-weight:600}
  .sw-card .inf{font-size:.875rem;color:var(--muted);display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .sw-card .why{font-size:.875rem;padding:8px 10px;border-radius:12px;background:var(--accent-soft)}
  .sw-card>*{flex:none}
  .sw-card>.sw-scroll{flex:1 1 0;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:8px;overscroll-behavior:contain;touch-action:none;-webkit-mask-image:linear-gradient(#000 80%,transparent);mask-image:linear-gradient(#000 80%,transparent)}
  .sw-scroll>*{flex:none}.sw-scroll.defile{touch-action:pan-y;padding-bottom:28px}
  .sw-card .desc{font-size:.875rem;color:var(--muted);white-space:pre-line}
  .sw-card .lnk{font-size:.875rem}
  .sw-stamp{position:absolute;top:22px;padding:4px 12px;border:3px solid;border-radius:12px;font-weight:800;font-size:1.125rem;opacity:0;transform:rotate(-12deg);pointer-events:none}
  .sw-stamp.tard{left:50%;color:var(--t-follow);border-color:var(--t-follow);transform:translateX(-50%)}
  .sw-stamp.yes{left:18px;color:var(--accent);border-color:var(--accent)}.sw-stamp.no{right:18px;color:#d0573a;border-color:#d0573a;transform:rotate(12deg)}
  .sw-btns{display:flex;justify-content:center;align-items:center;gap:22px;padding-top:14px}
  .sw-btns button{width:62px;height:62px;border-radius:50%;font-size:1.6rem;display:grid;place-items:center;padding:0;border:1px solid var(--line);background:var(--surface);box-shadow:0 4px 12px color-mix(in srgb,#000 10%,transparent)}
  .sw-btns button{position:relative}.sw-btns{margin-bottom:18px}.sw-mot{position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:3px;font-size:.75rem;font-weight:600;line-height:1.2;color:var(--muted);white-space:nowrap}
  .sw-btns .no{color:#d0573a}.sw-btns .yes{width:74px;height:74px;background:var(--accent);color:var(--accent-ink);border:0}
  .sw-btns .undo{width:46px;height:46px;font-size:1.125rem;color:var(--muted)}
  .sw-btns .later{width:auto;height:46px;border-radius:999px;padding:0 14px;font-size:.875rem;font-weight:700;display:flex;gap:6px;color:var(--t-follow)}.sw-btns .later svg{width:18px;height:18px}
  .sw-btns:has(.later){gap:12px}
  .sw-help{text-align:center;font-size:.8125rem;color:var(--muted);margin-top:8px}
  .sw-end{margin:auto;text-align:center;display:flex;flex-direction:column;gap:12px;align-items:center;max-width:380px}
  .sw-end .big{font-size:2.6rem}
  .sw-lang{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:.8125rem;color:var(--muted)}
  .sw-lang button{padding:3px 10px;border-radius:999px;font-size:.8125rem;border:1px solid var(--line);background:var(--surface-2);color:var(--fg);min-height:0}
  .sw-lang button.on{background:var(--accent);color:var(--accent-ink);border-color:var(--accent);font-weight:700}
  /* 25/12/2026 4e passe : petits écrans (iPhone SE) : carte compacte */
  @media (max-width:359px){.sw-lang{flex-wrap:nowrap}.sw-lang span{display:none}.sw-lang button{white-space:nowrap}.sw-btns:has(.later){gap:8px}.sw-btns .later{padding:0 10px;white-space:nowrap}}
  @media (max-height:700px){
    .sw-top{margin-bottom:6px}.sw-card{padding:12px 14px;gap:5px}.sw-scroll{gap:5px}
    .sw-card .ent{font-size:1.125rem}.sw-card .sw-ent .jl{--jl:32px!important}
    .sw-btns{padding-top:8px}.sw-btns button{width:52px;height:52px}.sw-btns .yes{width:60px;height:60px}.sw-btns .undo{width:44px;height:44px}.sw-btns .later{width:auto;height:44px}
    .sw-help{font-size:.75rem;margin-top:4px;line-height:1.3}.sw-lang span:last-child{display:none}.sw-btns .later{white-space:nowrap}
  }
  `;
  const stEl = document.createElement("style"); stEl.textContent = css; document.head.appendChild(stEl);

  const ENVOI_URL = "https://tulliodisegni-art.github.io/Jobello/";
  /* Passages de la tâche « Agents Jobello » : toutes les heures, de 8h17 à 21h17 (heure de Paris) */
  const AG_SLOTS_TULLIO = Array.from({ length: 14 }, (_, i) => (8 + i) * 60 + 17);
  // Invité qui a programmé Claude dans Chrome sur son ordi (envoi-chrome.js) : ses propres horaires
  const chromeAuto = () => { try { return window.jobelloEnvoiChrome ? window.jobelloEnvoiChrome() : null; } catch { return null; } };
  const slots = () => { const g = chromeAuto(); const h = g && (g.heures || []).map((x) => { const m = /^(\d{1,2}):(\d{2})$/.exec(x); return m ? +m[1] * 60 + +m[2] : null; }).filter((x) => x != null).sort((a, b) => a - b); return h && h.length ? h : AG_SLOTS_TULLIO; };
  const ready = () => !!(state && state.loaded && state.db);
  let cfg = { valider: false };
  window.jobelloAgentsValider = () => !!cfg.valider; // lu par coachplus.js : le propriétaire garde son « dernier OK » avec Coach+
  let lien = null; // départ immédiat : état du lien téléphone ↔ ordi (fonction agents_status de la base)
  // 24/12/2026 : le propriétaire passé sur Coach+ (coachplus.js) vit le parcours des clients : rien ne part plus
  // par ses tâches Claude (ni ⚡, ni « Exécuter maintenant », ni départ immédiat par le lien téléphone ↔ ordi)
  // 30/12/2026 : le choix suffit, sans attendre la réponse du serveur. L'offre est gardée (demandes/gardees), son dossier se
  // prépare, et coachplus.js la confie dès que Coach+ répond. Jamais de repli vers la file Claude, jamais de swipe refusé.
  const cpMoi = () => { try { return !!(window.jobelloCoachPlusMoi && window.jobelloCoachPlusMoi()); } catch { return false; } };
  const relie = () => !cpMoi() && !!(lien && lien.relie);
  // Une candidature confiée à l'agent Coach+ porte envoi.agent = "coachplus" : les agents Claude n'y touchent jamais
  const cpCand = (e) => !!(e && e.agent === "coachplus");
  // Des candidatures attendent tes agents Claude (compte resté sur les agents Claude ; sur Coach+, ⚡ ne s'affiche jamais)
  const claudeAttend = () => { try { return (state.cands || []).some((c) => c.statut === "a_envoyer" && c.envoi && !cpCand(c.envoi) && ["valide", "en_cours"].includes(c.envoi.statut)) || (state.demandes?.liste || []).some((d) => d.auto && ["en_attente", "en_preparation"].includes(d.statut)); } catch { return false; } };
  // … et ⚡ ne s'affiche pas quand seules des candidatures Coach+ attendent (tes agents Claude n'y ont rien à faire)
  const cpAttend = () => { try { return (state.cands || []).some((c) => c.statut === "a_envoyer" && cpCand(c.envoi) && ["valide", "en_cours", "a_valider"].includes(c.envoi.statut)); } catch { return false; } };
  const lancerMode = () => !cpMoi() && !!(lien && lien.lancer) && (claudeAttend() || !cpAttend()); // départ avec le bouton ⚡ (la tâche s'ouvre, « Exécuter maintenant »)
  const occupe = () => lancerMode() && !!lien.enCours; // un passage des agents est en cours
  const cand = (id) => state.cands.find((c) => c.id === id);
  // 24/12/2026 (Tullio) : « Annuler l'envoi » met en pause une offre swipée. Les adresses en pause sont gardées dans
  // demandes/envois (que seule l'appli écrit) : même si la préparation était déjà lancée, rien ne part ensuite.
  const enPause = (url) => !!url && (cfg.pauses || []).includes(url);
  window.jobelloEnPause = enPause;
  /* 26/12/2026 : « Reprendre » (après « Arrêter mon agent ») ne concerne que les envois mis en pause par cet arrêt et pas
     touchés depuis : jamais ceux que la personne a mis en pause ou arrêtés elle-même. */
  /* 27/12/2026 (TerX) : clic d'envoi sans confirmation reconnue : jamais de relance, la personne vérifie ses mails. */
  window.jobelloPasSur = (e) => !!e && e.statut !== "envoyee" && !e.verifie && (e.etat === "pas_sur" || /peut-être déjà partie/.test(e.raison || ""));
  /* 30/12/2026 (tour 2) : une candidature ne (re)part que si la version RELUE en base est celle que la personne avait sous les yeux :
     pas envoyée, pas « peut-être partie », pas déjà reprise ou annulée ailleurs. Vaut pour tous les boutons qui remettent en route. */
  window.jobelloPeutRepartir = (cur, vu) => !!cur && cur.statut === "a_envoyer" && !!cur.envoi && cur.envoi.statut === vu && !window.jobelloPasSur(cur.envoi);
  const CHANGE = "Cette candidature a changé entre-temps : regarde sa fiche.";
  /* Les réponses déjà données par l'agent (envoi.reponses), à recopier, et ce que disait la dernière page. */
  window.jobelloReponsesHTML = (e) => {
    if (!e || e.statut !== "bloquee") return "";
    if (window.jobelloPasSur(e)) return e.extrait ? `<details class="cp-reponses"><summary>Ce que disait la dernière page</summary><p style="white-space:pre-wrap;font-size:.8125rem">${esc(e.extrait)}</p></details>` : "";
    const L = (e.reponses || []).slice(0, 40);
    if (!L.length) return "";
    return `<details class="cp-reponses" open><summary>Ses réponses, à recopier (${L.length})</summary><p style="font-size:.8125rem;margin:4px 0">La page s'ouvre dans un nouveau navigateur : ce que l'agent avait tapé n'y sera sans doute plus, et un formulaire en plusieurs étapes repart parfois du début. Copie chaque réponse, et joins de nouveau ton CV et ta lettre.</p>${L.map((r) => `<div style="display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:6px"><span style="min-width:0;overflow-wrap:anywhere;font-size:.875rem"><b>${esc(r.libelle)}</b><br>${esc(r.valeur.length > 200 ? r.valeur.slice(0, 200) + "…" : r.valeur)}</span><button type="button" class="small ghost" data-copier="${esc(r.valeur)}">Copier</button></div>`).join("")}</details>`;
  };
  document.addEventListener("click", (ev) => { const b = ev.target.closest?.("[data-copier]"); if (b) { ev.preventDefault(); ev.stopPropagation(); copyText(b.dataset.copier, null, b); } }, true);
  window.jobelloReprenable = (c) => !!c && !window.jobelloPasSur(c.envoi) && c.statut === "a_envoyer" && c.envoi?.statut === "pause" && !!(c.envoi.parArret || c.envoi.exclue) && !["pause", "stop"].includes(c.decision) && !c.sansEnvoi && !enPause(c.lien) && !window.jobelloRefusee?.(c.lien) && !window.jobelloExclue?.(c);
  /* 26/12/2026 : l'agent Coach+ envoie (file ou formulaire en cours) : la fiche ne propose pas d'envoyer à la main
     (double candidature). Agent arrêté, à toi, en attente de ton OK, pass terminé : "" (le bloc « Postuler » reste). */
  // l'accueil montre déjà cette candidature dans « Mes agents » : pas une 2e fois dans « À faire » ni dans le bandeau
  // (le panneau montre 12 lignes : au-delà, la tâche reste dans « À faire »)
  window.jobelloDansMesAgents = (c) => !!(c && c.envoi && c.envoi.auto !== false && (!cpCand(c.envoi) || (window.jobelloCoachPlus && window.jobelloCoachPlus())) && document.getElementById("ag-panel") && suivi().slice(0, 12).some((x) => x.id === c.id));
  window.jobelloAgentEnvoie = (c) => {
    const e = c && c.envoi;
    if (!e || c.statut !== "a_envoyer" || !["valide", "en_cours"].includes(e.statut)) return "";
    // agents Claude du propriétaire (ou Claude dans Chrome d'un invité) : en cours, ou ordi relié / passage prévu
    if (!cpCand(e)) {
      if (e.auto === false) return "";
      if (e.statut === "en_cours") return e.debut && Date.now() - new Date(e.debut).getTime() > 90 * 60e3 && !e.attente ? "" : "en_cours";
      return relie() || chromeAuto() || (window.jobelloIsOwner && window.jobelloIsOwner()) ? "valide" : "";
    }
    if (passFini() || (window.jobelloAgentArrete && window.jobelloAgentArrete())) return "";
    // plus aucune candidature sur le pass : le serveur ne la prendra pas, « Postuler » reste
    if (e.statut === "valide" && quotaVide()) return "";
    if (e.statut === "valide" && (attendOk(e) || (retenu() && !e.parMain && !e.relanceLe))) return "";
    if (e.statut === "en_cours" && window.jobelloAgentAToi && window.jobelloAgentAToi(c)) return "";
    return e.statut;
  };
  const nextSlot = () => { const S = slots(), m = parisMin(), s = S.find((x) => x > m); return s != null ? hhmm(s) : "demain " + hhmm(S[0]); };
  const retenu = () => (window.jobelloRetenu ? window.jobelloRetenu() : "");
  const pourquoiRetenu = () => (retenu() === "arret" ? "Ton agent est arrêté" : "Tu es en veille : rien ne part tout seul");
  // 25/12/2026 4e passe : « dernier OK » coché : un envoi Coach+ pas demandé à la main attend la personne, rien ne part tout de suite
  const attendOk = (e) => cpCand(e) && !!cfg.valider && e.statut === "valide" && !e.parMain && !e.relanceLe;
  const passFini = () => !!(window.jobelloCoachPlusFini && window.jobelloCoachPlusFini());
  // pass en cours mais toutes ses candidatures utilisées (reste absent ou inconnu : on ne dit rien)
  const quotaVide = () => { const r = window.jobelloCoachPlus?.()?.reste; return typeof r === "number" && r <= 0; };
  const quand = (e) => cpCand(e) ? (passFini() ? "quand ton pass Coach+ sera renouvelé" : quotaVide() ? "quand ton pass aura de nouveau des candidatures" : window.jobelloAgentArrete && window.jobelloAgentArrete() ? "quand tu auras relancé ton agent" : attendOk(e) ? "seulement après ton OK" : retenu() && !e.parMain && !e.relanceLe ? "quand tu ne seras plus en veille" : "tout de suite par ton agent Coach+") : relie() ? "tout de suite" : lancerMode() ? (occupe() ? "pendant ce passage" : "dès que tu touches ⚡") : "vers " + nextSlot();

  /* 30/12/2026 (Tullio : « je ne vois pas mes agents travailler ») : un envoi dure souvent moins d'une minute, et son état peut arriver
     ici après coup. Dès que l'agent Coach+ prend la candidature (confiée, ou reprise par Chrome), elle est montrée au travail,
     8 minutes au plus ; ensuite, elle redevient « en attente ». Rien si l'agent est arrêté, en veille, ou attend un accord. */
  window.jobelloDemarre = (c) => {
    const e = c && c.envoi; if (!e || !cpCand(e) || c.statut !== "a_envoyer") return null;
    const chrome = e.statut === "bloquee" && e.action !== "claude" && !!window.jobelloAttendChrome?.(e);
    const debut = chrome ? e.fin : e.statut === "valide" ? [e.valideLe, e.relanceLe].filter(Boolean).sort().pop() : "", age = Date.now() - Date.parse(debut || "");
    if (!(age > -6e4 && age < 8 * 60e3) || (window.jobelloAgentArrete && window.jobelloAgentArrete()) || !/^tout de suite/.test(quand(e))) return null;
    return { debut, etape: chrome ? "Le site refuse notre serveur : ton Chrome prend le relais" : "Ton agent prend ta candidature, le détail arrive" };
  };

  /* ---------- File d'attente (écritures l'une après l'autre, pour ne rien perdre en swipant vite) ---------- */
  const queue = (fn) => enListe(fn); // index.html : même file que les autres écritures de ces listes
  async function reread(path) { try { const s = await state.db.doc(path).get(); return s.exists ? s.data() : null; } catch { return null; } }

  function offreOf(o) {
    return { titre: o.titre || "", entreprise: o.entreprise || "", ville: o.ville || "", url: o.url || "", jobId: o.jobId || "", type: o.type || "", salaire: o.salaire || "", source: o.source || "", description: String(o.description || "").slice(0, 8000), score: o.score ?? null, pourquoi: o.pourquoi || "", mode: o.mode || "", ...(o.partage ? { partage: true } : {}), ...(o.contact ? { contact: o.contact } : {}), ...(o.socConfirmee ? { socConfirmee: true } : {}), ...(o.lienPostuler ? { lienPostuler: o.lienPostuler } : {}), ...(o.lienOrigine ? { lienOrigine: o.lienOrigine } : {}), ...(o.aToi ? { aToi: true } : {}), ...(o.carriere ? { carriere: o.carriere } : {}) };
  }
  /* Langue de la candidature : "" = Claude choisit d'après le site (anglais si le site ou l'annonce est en anglais), "fr", "en" */
  const LANGS = [["", "Auto"], ["fr", "🇫🇷 Français"], ["en", "🇬🇧 English"]];
  const langueAnnonce = (o) => { const t = " " + String((o.titre || "") + " " + (o.description || "")).toLowerCase().replace(/[^a-zà-ÿ' ]+/g, " ") + " ";
    const n = (ws) => ws.reduce((a, w) => a + (t.split(" " + w + " ").length - 1), 0);
    const en = n(["the", "and", "with", "you", "your", "we", "our", "of", "to", "for", "will", "experience", "skills", "engineer", "requirements"]), fr = n(["le", "la", "les", "et", "des", "vous", "nous", "avec", "pour", "une", "du", "est", "dans", "ingénieur", "poste"]);
    return en > fr * 1.5 && en >= 4 ? "en" : "fr"; };
  const postuler = (o, lg = "") => queue(async () => {
    const cur = (await relireListe("demandes/dossiers")) || { liste: [] };
    const liste = (cur.liste || []).filter((d) => !(d.url === o.url && d.statut === "erreur"));
    const d = liste.find((x) => x.url === o.url || x.cle === offerKey(o));
    if (d) { d.auto = true; if (lg) d.langue = lg; } else liste.push({ url: o.url, cle: offerKey(o), offre: offreOf(o), statut: "en_attente", auto: true, ...(lg ? { langue: lg } : {}), demandeLe: new Date().toISOString() });
    const doc = { ...cur, liste: liste.slice(-60) };
    await state.db.doc("demandes/dossiers").set(doc); state.demandes = doc;
  });
  const annulerDemande = (o) => queue(async () => {
    const cur = (await relireListe("demandes/dossiers")) || { liste: [] };
    const liste = (cur.liste || []).filter((d) => !((d.url === o.url || d.cle === offerKey(o)) && d.statut === "en_attente" && d.auto));
    const doc = { ...cur, liste }; await state.db.doc("demandes/dossiers").set(doc); state.demandes = doc;
  });
  /* Retirer une offre swipée de la file (« Mes agents » > Retirer), même si elle est déjà en préparation */
  const retirerDemande = (url) => queue(async () => {
    const cur = (await relireListe("demandes/dossiers")) || { liste: [] };
    const liste = (cur.liste || []).filter((d) => !(d.url === url && !(d.candidature && cand(d.candidature))));
    const doc = { ...cur, liste }; await state.db.doc("demandes/dossiers").set(doc); state.demandes = doc;
  });
  const exclueDem = (d) => window.jobelloExclue?.({ ...(d.offre || {}), url: d.url }) || "";
  const pauseDemande = (url, on) => queue(async () => {
    const cur = (await relireListe("demandes/dossiers")) || { liste: [] };
    const liste = (cur.liste || []).map((d) => {
      if (d.url !== url) return d;
      const x = { ...d };
      if (on) { x.pause = true; if (x.statut === "en_attente") x.statut = "pause"; } // les agents ne prennent que « en_attente »
      else { delete x.pause; delete x.exclue; if (x.statut === "pause") x.statut = "en_attente"; }
      return x;
    });
    const doc = { ...cur, liste }; await state.db.doc("demandes/dossiers").set(doc); state.demandes = doc;
    await notePause(url, on);
  });
  async function notePause(url, on) {
    const ps = (cfg.pauses || []).filter((u) => u !== url); if (on) ps.push(url);
    cfg = { ...cfg, pauses: ps.slice(-200) };
    await state.db.doc("demandes/envois").set({ pauses: cfg.pauses }, { merge: true });
  }
  const marquerVu = (o, retirer) => queue(async () => {
    const a = (await relireListe("alertes/jour")) || state.alertes || { offres: [], vus: [] }, k = [o.url, offerKey(o)];
    a.vus = retirer ? (a.vus || []).filter((x) => !k.includes(x)) : [...(a.vus || []), ...k].slice(-400);
    await state.db.doc("alertes/jour").set(a); state.alertes = a;
  });

  /* ---------- Les offres à faire défiler ---------- */
  const isP = (o) => (o.mode || guessMode(o.entreprise, o.titre)) === "prestataire";
  const enPrep = new Set(); // offres gardées dont le dossier est en train de se préparer : on ne les repropose pas
  /* 24/12/2026 (Tullio) : « Plus tard » quand on hésite. Rien n'est écrit dans la base (ni demande, ni refus) :
     l'offre reste dans Offres et revient à la fin du tri suivant. Les adresses sont seulement gardées sur l'appareil. */
  const TARD_K = "jb-plustard";
  const tardLus = () => { try { return JSON.parse(localStorage.getItem(TARD_K) || "[]"); } catch { return []; } };
  const noteTard = (url) => { try { const l = tardLus().filter((u) => u !== url); l.push(url); localStorage.setItem(TARD_K, JSON.stringify(l.slice(-200))); } catch {} };
  // 25/12/2026 4e passe : compte neuf, il n'y a jamais eu d'offre : ne pas dire « plus »
  const rechArretee = () => !!(window.jobelloAgentArrete && ["arret", "pause"].includes(window.jobelloAgentArrete()));
  const plusRien = () => rechArretee() ? "Recherche arrêtée : relance-la pour voir les offres" : ((state.alertes?.offres || []).length ? "Plus d'offre à trier pour l'instant" : "Pas encore d'offre à trier");
  const aDefiler = () => { const t = new Set(tardLus()); return openOffers().filter((o) => !demandeOf(o) && !enPrep.has(o.url)).sort((x, y) => t.has(x.url) - t.has(y.url) || sousMin(x) - sousMin(y) || isP(x) - isP(y) || (y.score ?? 50) - (x.score ?? 50)); };
  window.jbOffresATrier = () => (ready() ? aDefiler().length : 0); // widget de l'écran d'accueil (native.js)

  /* ---------- Le deck ---------- */
  let deck = null;
  // Utilisateur sans agents (pas le propriétaire) : à droite = Claude prépare le dossier avec SON compte Claude (relais.js)
  const parRelais = () => { try { return (!!(window.jobelloParRelais && window.jobelloParRelais()) || cpMoi()) && !chromeAuto(); } catch { return false; } };
  // sans agents (mode relais sans Coach+) : on « garde » l'offre, Claude prépare le dossier et la personne envoie
  const sansAgents = () => parRelais() && !(window.jobelloCoachPlus && window.jobelloCoachPlus());
  const confiees = (n) => (window.jobelloIA && !window.jobelloIA.ok()) ? `${n} offre${n > 1 ? "s" : ""} gardée${n > 1 ? "s" : ""} : touche « Préparer » sur l'accueil quand tu veux que Claude prépare CV et lettre` : sansAgents() || parRelais() || retenu() ? `${n} offre${n > 1 ? "s" : ""} gardée${n > 1 ? "s" : ""} : Claude prépare CV et lettre${retenu() ? ", rien ne part" : ""}` : `${n} candidature${n > 1 ? "s" : ""} confiée${n > 1 ? "s" : ""} aux agents`;
  function openDeck() {
    if (!ready()) return toast("Connecte-toi d'abord");
    // propriétaire : son profil dit s'il est sur Coach+ ; pas encore lu, le swipe partirait dans la file Claude
    if (window.jobelloIsOwner && window.jobelloIsOwner() && !state.profilVu) return toast("Ton profil se charge : réessaie dans un instant");
    const list = aDefiler();
    deck = { list, i: 0, hist: [], oui: 0, langue: {}, garde: [], tard: [] };
    let ov = document.getElementById("sw-ov");
    if (!ov) { ov = document.createElement("div"); ov.id = "sw-ov"; ov.className = "sw-ov"; document.body.appendChild(ov); }
    ov.hidden = false; try { lockScroll(); } catch {}
    document.documentElement.classList.add("sw-lance"); // le panneau d'un dossier en préparation ne couvre pas les boutons du tri
    drawDeck();
  }
  /* Prépare un par un les dossiers des offres gardées, avec le Claude de la personne */
  async function preparerGardees(rester) { // rester : l'écran de fin du tri reste ouvert (préparation lancée d'elle-même)
    const liste = deck ? deck.garde.map((o) => (deck.langue[o.url] ? { ...o, langue: deck.langue[o.url] } : o)) : [];
    if (rester) { deck.lance = true; document.documentElement.classList.add("sw-lance"); /* le panneau de préparation ne couvre pas les boutons */ accepter(liste.map((o) => o.url)); } else closeDeck();
    // Coach+ : ces offres, une fois leur dossier prêt, partent chez l'agent sur serveur (coachplus.js)
    // 25/12/2026 4e passe : agent arrêté ou veille douce / « œil » : dossier seulement, rien ne partira tout seul ensuite
    const seulement = !!retenu();
    if (!seulement) try { document.dispatchEvent(new CustomEvent("jobello:gardees", { detail: liste })); } catch {}
    // 11/12 : sans clé, chaque offre part dans la file ; Claude (tâche des invités) prépare les dossiers tout seul
    if (typeof sansCle === "function" && sansCle() && typeof demanderDossier === "function") {
      for (const o of liste) { try { if (state.cands.some((c) => memeLien(c.lien, o.url)) || (await demanderDossier(o))) await oublierGardees([o]); } catch {} }
      if (liste.length) toast(`C'est envoyé à Claude : ${liste.length > 1 ? "tes dossiers arriveront" : "ton dossier arrivera"} dans Candidatures d'ici une heure environ, rien d'autre à faire.`);
      return;
    }
    liste.forEach((o) => enPrep.add(o.url));
    try { await noterGardees(liste, seulement); } catch { liste.forEach((o) => enPrep.delete(o.url)); toast("Pas de connexion : ces offres restent dans ton tri."); if (rester && deck) { deck.rate = true; drawDeck(); } return; }
    await reprendreGardees(true);
  }
  /* 24/12/2026 (1er essai Coach+ de Tullio) : la préparation se fait dans l'appli. Quand l'iPhone met l'appli en veille,
     la requête à Claude est coupée : avant, le dossier restait « Préparation interrompue » et les offres suivantes
     n'étaient jamais préparées. Maintenant, les offres gardées sont notées dans la base (demandes/gardees, partagé entre
     le site et l'appli) et la préparation reprend toute seule au retour dans l'appli, sur n'importe quel appareil.
     Jamais deux dossiers pour une offre : un appareil « prend » l'offre (4 min) avant de la préparer, prepDossier
     revérifie juste avant d'enregistrer, et coachplus.js ne confie qu'un seul dossier par offre. */
  const GK = "demandes/gardees", PRISE = 4 * 60e3;
  let gardDoc = null, reprend = false, ecrit = ""; // ecrit : offre dont Claude écrit le dossier en ce moment
  const appareil = (() => { try { let k = localStorage.getItem("jb.appareil"); if (!k) { k = Math.random().toString(36).slice(2, 10); localStorage.setItem("jb.appareil", k); } return k; } catch { return "?"; } })();
  /* 25/12/2026 4e passe : « dossier seulement » et les abandons restent sans limite de durée (sans le texte de l'offre) : un autre
     appareil garde parfois le lien bien plus longtemps, et l'offre partait après 7 jours. Le reste s'efface après 7 jours. */
  const recente = (g) => Date.now() - new Date(g.le || 0).getTime() < 7 * 864e5;
  const fraiches = (l) => (Array.isArray(l) ? l : []).filter((g) => g && g.url && (recente(g) || g.abandon || g.sansEnvoi))
    .map((g) => (recente(g) ? g : { url: g.url, le: g.le, cand: g.cand, abandon: g.abandon, sansEnvoi: g.sansEnvoi })).slice(-600);
  const aFaire = (g) => !g.cand && !g.abandon && recente(g);
  // offres gardées dans la base, triées pour coachplus.js : « oui » à envoyer (même préparées sur un autre appareil),
  // « non » à retirer de la liste d'un appareil. « sansEnvoi » : dossier demandé seulement (25/12/2026, 4e passe).
  window.jobelloTriGardees = (liste) => { const L = fraiches(liste), urls = (f) => L.filter(f).map((g) => g.url); return { oui: urls((g) => !g.abandon && !g.sansEnvoi), non: urls((g) => g.abandon || g.sansEnvoi), sansEnvoi: urls((g) => g.sansEnvoi) }; };
  const ecrireGardees = (f) => queue(async () => {
    const cur = (await relireListe(GK)) || {}, L = fraiches(cur.liste); f(L);
    const avant = gardDoc; gardDoc = { ...cur, liste: L }; try { await state.db.doc(GK).set(gardDoc); } catch (e) { gardDoc = avant; throw e; } // pas écrit = pas gardé
    setTimeout(majAttente, 0);
    if (window.jobelloCoachPlusOublie) window.jobelloCoachPlusOublie(window.jobelloTriGardees(L).non);
    L.forEach((g) => { if (aFaire(g)) enPrep.add(g.url); });
  });
  // enTri (25/12/2026, 4e passe) : noté pendant le tri ; « pris » par cet appareil, les autres attendent la fin du tri
  const noterGardees = (liste, sansEnvoi, enTri) => (accepter(liste.map((o) => o?.url)), ((le) => ecrireGardees((L) => { for (const o of liste) { if (!o || !o.url) continue; const deja = L.find((g) => g.url === o.url && aFaire(g)); if (deja) { if (!sansEnvoi) { delete deja.sansEnvoi; deja.ouiLe = le; } if (o.langue) deja.langue = o.langue; if (o.socConfirmee) deja.offre = offreOf(o); continue; } const i = L.findIndex((g) => g.url === o.url); if (i >= 0) L.splice(i, 1); L.push({ url: o.url, offre: offreOf(o), le, essais: 0, ...(o.langue ? { langue: o.langue } : {}), ...(sansEnvoi ? { sansEnvoi: true } : { ouiLe: le }), ...(enTri ? { prend: { qui: appareil, le } } : {}), ...(enTri && typeof sansCle === "function" && sansCle() ? { file: true } : {}) }); } }))(new Date().toISOString())); // heure du geste, pas de l'écriture
  // « ↶ » ou « Plus tard » : l'offre notée pendant le tri est retirée, elle reviendra dans les offres
  const oublierGardees = (liste) => ecrireGardees((L) => { for (const o of liste) { const i = L.findIndex((g) => g.url === o.url && aFaire(g)); if (i >= 0) L.splice(i, 1); enPrep.delete(o.url); } });
  /* 25/12/2026 4e passe (tour 8) : agent arrêté, « Tout arrêter », pause ou accord retiré : toute offre gardée pas encore
     confiée devient « dossier seulement ». À la reprise, rien ne part sans un geste (« Confier à mon agent »). */
  const confiee = (g) => (state.cands || []).some((c) => (c.id === g.cand || c.lien === g.url) && c.envoi && c.envoi.statut);
  const aRetenir = (g) => !g.abandon && !g.sansEnvoi && !confiee(g);
  window.jobelloRetenirGardees = async () => {
    if (!ready()) return;
    const cur = await relireListe(GK);
    if (fraiches(cur && cur.liste).some(aRetenir)) await ecrireGardees((L) => L.forEach((g) => { if (aRetenir(g)) g.sansEnvoi = true; }));
    // 25/12/2026 4e passe (tour 9) : pareil pour les fiches du chercheur Coach+ pas encore confiées (pas dans demandes/gardees)
    const libre = (c) => c.statut === "a_envoyer" && !!(c.coachplus && c.coachplus.auto) && !(c.envoi && c.envoi.statut) && !c.sansEnvoi;
    for (const c of (state.cands || []).filter(libre)) await surFiche(c, (x) => (libre(x) ? { sansEnvoi: true } : null));
  };
  /* 25/12/2026 4e passe (tour 8) : « Plus tard » / « ↶ » : si un autre appareil a repris l'offre, elle ne « reviendra » pas :
     on le dit. Pas encore confiée, elle devient « dossier seulement ». Renvoie les offres parties ailleurs. */
  const rendreAuTri = async (liste) => {
    let ailleurs = [];
    await ecrireGardees((L) => { ailleurs = []; for (const o of liste) { const i = L.findIndex((g) => g.url === o.url && !g.abandon); if (i < 0) continue; const g = L[i]; if (g.cand || (g.prend && g.prend.qui !== appareil)) { g.sansEnvoi = true; ailleurs.push({ o, cand: g.cand }); } else L.splice(i, 1); enPrep.delete(o.url); } });
    for (const a of ailleurs) {
      let c = null; if (a.cand) { const s = await relire(state.db.collection("candidatures").doc(a.cand)); if (s.exists) c = s.data(); }
      const st = (c && c.envoi && c.envoi.statut) || "";
      a.etat = c && (st === "envoyee" || !["a_envoyer", undefined].includes(c.statut)) ? "envoyee" : ["a_valider", "valide", "en_cours", "bloquee"].includes(st) ? "confiee" : "dossier";
    }
    return ailleurs;
  };
  function direAilleurs(ailleurs, total) {
    const nb = (etat) => ailleurs.filter((a) => a.etat === etat).length, m = [], e = nb("envoyee"), c = nb("confiee"), d = nb("dossier");
    if (e) m.push(e > 1 ? `${e} candidatures ne sont plus à envoyer : regarde leurs fiches.` : "Cette candidature n'est plus à envoyer : regarde sa fiche.");
    if (c) m.push(`${c > 1 ? `${c} offres sont déjà confiées` : "Offre déjà confiée"} à ton agent depuis un autre appareil : pour arrêter l'envoi, ouvre la fiche et touche « Annuler l'envoi ».`);
    if (d) m.push(`${d > 1 ? `${d} dossiers ont été repris` : "Dossier repris"} sur un autre appareil : à retrouver dans Candidatures, rien ne partira sans toi.`);
    if (total > ailleurs.length) m.push("Les autres offres reviendront dans ton prochain tri.");
    return m.join(" ");
  }
  // message long : laissé 8 s à l'écran
  const direLong = (t) => { toast(t); clearTimeout(toast.t); toast.t = setTimeout(() => { const el = document.getElementById("toast"); if (el) el.hidden = true; }, 8000); };
  // tant que le tri est ouvert, la « prise » est renouvelée : un 2e appareil ne prend pas l'offre pendant qu'on hésite
  const renouveler = () => {
    const urls = deck && ready() ? deck.garde.map((o) => o.url) : [];
    if (urls.length) ecrireGardees((L) => { const le = new Date().toISOString(); L.forEach((g) => { if (aFaire(g) && urls.includes(g.url) && g.prend && g.prend.qui === appareil) g.prend.le = le; }); }).catch(() => {});
  };
  setInterval(renouveler, 60e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renouveler(); });
  window.jobelloEnvoyerAussi = (url) => (accepter([url]), ecrireGardees((L) => L.forEach((g) => { if (g.url === url) { delete g.sansEnvoi; delete g.abandon; } })));
  /* 30/12/2026 (Tullio) : annonce illisible = rien n'est écrit. L'offre reste dans la file et l'appli relit toute seule, de moins en
     moins souvent : 24 h si un vrai navigateur peut aider (extension Chrome, appli du téléphone), 3 h sinon. Puis « colle le texte ». */
  const RELIRE = [2, 3, 5, 10, 20, 30, 60]; // minutes
  const peutLire = () => !!(window.jobelloTelephone && window.jobelloTelephone.lireAnnonce) || (state.profil?.coachplusChrome === true && Date.now() - Date.parse(state.profil.coachplusChromeVu || "") < 3 * 864e5);
  const relisible = (g) => !g || !g.lectureLe || Date.now() - Date.parse(g.lectureLe) < (peutLire() ? 24 : 3) * 3600e3;
  const pasLue = (x) => { x.lectures = (x.lectures || 0) + 1; x.lectureLe ||= new Date().toISOString(); x.relireLe = new Date(Date.now() + RELIRE[Math.min(x.lectures, RELIRE.length) - 1] * 60e3).toISOString(); delete x.prend; };
  let textesLus = new Set(); // lues entre-temps par l'extension : plus besoin d'attendre
  const majTextes = async () => { try { const d = await state.db.doc("alertes/textes").get(); textesLus = new Set(((d.exists && d.data().liste) || []).filter((t) => t.description).map((t) => t.url)); } catch {} };
  const aSonHeure = (g) => !g.relireLe || Date.parse(g.relireLe) <= Date.now() || textesLus.has(g.url);
  const majGardee = (url, f) => ecrireGardees((L) => { const g = L.find((x) => x.url === url); if (g) f(g); });
  // 25/12/2026 4e passe : sans accord pour Claude, la reprise toute seule ne lance rien (sinon la question revenait à chaque
  // ouverture). Un bouton « Préparer » reste dans « Mes agents » ; lui seul (manuel) repose la question.
  const sansAccord = () => !!(window.jobelloIA && !window.jobelloIA.ok());
  const gardeesEnAttente = () => fraiches(gardDoc && gardDoc.liste).filter((g) => aFaire(g) && !enPause(g.url)).length;
  // 25/12/2026 4e passe : « Arrêter mon agent » / « Tout arrêter » (ou pause) : plus de reprise toute seule, seulement à la main
  const arretee = async () => { const p = (await reread("profil/main")) || state.profil; return ["pause", "arret"].includes(p && p.recherche && p.recherche.mode); };
  const enTri = (url) => !!deck && !deck.lance && deck.garde.some((o) => o.url === url); // encore dans le tri (↶ possible) : pas préparée
  /* « Ne rien envoyer » (fin du tri) : les offres pas commencées reviennent dans le tri, le dossier en cours ou déjà prêt reste
     « dossier seulement » ; un envoi déjà confié mais pas parti passe en pause. */
  /* 26/12/2026 (soir) : l'intention est retenue tout de suite sur l'appareil (coupure, appli fermée), vérifiée par
     coachplus.js au moment d'écrire chaque envoi, et écrite dans la base dès que possible. Un nouveau geste explicite
     (nouveau « oui », « Confier à mon agent », « Reprendre ») la lève. */
  const annulees = new Set(), RK = "jb.rienEnvoyer";
  const rienEnAttente = () => { try { return JSON.parse(localStorage.getItem(RK) || "[]"); } catch { return []; } };
  const garderRien = (L) => { try { localStorage.setItem(RK, JSON.stringify([...new Set(L)].slice(-600))); } catch {} };
  /* 26/12/2026 : l'intention est datée. Un « oui » ou un « Envoyer / Reprendre » donné ensuite, sur un autre appareil (ouiLe,
     demandé à la main), l'emporte : au retour du réseau, on ne remet pas cet envoi en pause. */
  const DK = "jb.rienEnvoyer.le";
  const dates = () => { try { return JSON.parse(localStorage.getItem(DK) || "{}"); } catch { return {}; } };
  const dater = (urls) => { try { const d = dates(), le = new Date().toISOString(); urls.forEach((u) => (d[u] = le)); localStorage.setItem(DK, JSON.stringify(Object.fromEntries(Object.entries(d).slice(-600)))); } catch {} };
  const redit = (u, g, c) => { const le = dates()[u], e = c && c.envoi; return !!le && [g && g.ouiLe, c && c.ouiLe, e && e.parMain && e.valideLe].some((x) => !!x && x > le); };
  const accepter = (urls) => { urls.forEach((u) => annulees.delete(u)); if (rienEnAttente().some((u) => urls.includes(u))) garderRien(rienEnAttente().filter((u) => !urls.includes(u))); };
  window.jobelloAccepterEnvoi = (url) => accepter([url]);
  window.jobelloRefusee = (url) => !!url && (annulees.has(url) || rienEnAttente().includes(url));
  let file = Promise.resolve();
  const appliquerRien = (urls) => (file = file.then(() => appliquer(urls)).catch(() => false));
  window.jobelloAppliquerRien = appliquerRien;
  async function appliquer(liste) { // vrai : tout est écrit dans la base
    const urls = (liste || rienEnAttente()).filter((u) => liste || rienEnAttente().includes(u));
    if (!urls.length) return true;
    urls.forEach((u) => annulees.add(u));
    let ok = false;
    try {
      if (!ready()) return false;
      await ecrireGardees((L) => { const le = new Date().toISOString(); for (const u of urls) {
        const g = L.find((x) => x.url === u), c = state.cands.find((x) => x.lien === u);
        if (redit(u, g, c)) accepter([u]); // revalidé depuis, ailleurs
        if (!annulees.has(u)) continue; // un nouveau « oui » est arrivé entre-temps : on n'y touche plus
        if (g && !g.cand && !c && u !== ecrit) { L.splice(L.indexOf(g), 1); enPrep.delete(u); }
        else if (g) g.sansEnvoi = true; else if (c) L.push({ url: u, le, cand: c.id, sansEnvoi: true });
      } });
      if (window.jobelloCoachPlusOublie) window.jobelloCoachPlusOublie(urls.filter((u) => annulees.has(u)));
      ok = true;
      for (const c of (state.cands || []).filter((x) => urls.includes(x.lien))) {
        // fiche relue dans la base : un envoi écrit à l'instant passe en pause, et la fiche reste « dossier seulement »
        if (!annulees.has(c.lien)) continue;
        const r = await surFiche(c, (cur) => {
          if (redit(c.lien, null, cur)) accepter([c.lien]);
          if (!annulees.has(c.lien) || cur.statut !== "a_envoyer") return null;
          const copie = { ...cur }, pause = window.jobelloSuspendreEnvoi?.(copie, true);
          return pause ? { sansEnvoi: true, envoi: copie.envoi, historique: copie.historique } : cur.sansEnvoi ? null : { sansEnvoi: true };
        });
        if (r === null) ok = false;
      }
      return ok;
    } catch { ok = false; return false; } finally {
      if (ok) garderRien(rienEnAttente().filter((u) => !urls.includes(u))); else garderRien([...rienEnAttente(), ...urls.filter((u) => annulees.has(u))]);
    }
  }
  const retourRien = () => { if (!document.hidden && rienEnAttente().length) appliquerRien().then(() => { try { render(); } catch {} }); };
  addEventListener("online", retourRien);
  document.addEventListener("visibilitychange", retourRien);
  async function neRienEnvoyer() {
    const urls = deck ? deck.garde.map((o) => o.url) : []; if (deck) deck.oui = 0; closeDeck();
    if (!urls.length) return;
    urls.forEach((u) => annulees.add(u)); dater(urls); garderRien([...rienEnAttente(), ...urls]); // avant tout réseau
    urls.forEach((u) => window.jobelloAvance?.fin(u)); // 30/12/2026 (Tullio) : site ouvert en avance
    const parties = state.cands.filter((c) => urls.includes(c.lien) && (c.envoi?.statut === "envoyee" || c.statut !== "a_envoyer")).length;
    direLong(parties ? `${parties > 1 ? `${parties} candidatures étaient déjà parties` : "Une candidature était déjà partie"}. Pour les autres, rien ne sera envoyé.` : "D'accord : rien ne sera envoyé. Un dossier déjà commencé reste dans Candidatures.");
    const ok = await appliquerRien();
    drawPanel();
    if (!ok) direLong("Noté : rien ne partira. Ce sera enregistré dès que le réseau revient.");
  }
  /* 26/12/2026 (Tullio) : quand Coach+ va envoyer le dossier, pas de fiche après la préparation : on arrive sur « Mes agents ».
     « Dossier seulement », agent arrêté ou veille : la fiche s'ouvre comme avant. */
  const partira = (g) => !!(g && !g.sansEnvoi && !window.jobelloRefusee?.(g.url) && window.jobelloCoachPlus && window.jobelloCoachPlus() && !retenu() && !(window.jobelloAgentArrete && window.jobelloAgentArrete()));
  let versDirect = ""; // lien du dernier dossier prêt à montrer en direct
  /* « Mes agents » s'ouvre dès le premier dossier confié (26/12/2026) : les suivants s'y affichent « en préparation ».
     encore : d'autres dossiers suivent, une candidature pas confiée n'ouvre alors pas sa fiche. Renvoie vrai si c'est montré. */
  async function voirAgents(encore) {
    const url = versDirect; if (!url) return false;
    versDirect = "";
    try { render(); } catch {}
    if (annulees.has(url)) return false;
    if (deck) return true; // l'écran de fin du tri a son bouton « Voir mes agents »
    // « Mes agents » ne montre la candidature qu'une fois confiée (coachplus.js, une seconde ou deux après) : on attend un peu
    let c = null;
    for (let i = 0; i < 30; i++) { c = state.cands.find((x) => x.lien === url); if (c && c.envoi && c.envoi.statut) break; await new Promise((ok) => setTimeout(ok, 300)); }
    const dv = document.getElementById("dv-ov");
    if (dv && !dv.hidden) return true;
    if (!c) return false;
    const titre = `${c.annonceNonLue ? "Annonce à coller" : "Dossier prêt"} · ${c.entreprise || c.poste}`;
    // pas confiée (pas de CV, doublon…) : la fiche, comme avant, pour voir pourquoi
    if (c.envoi && c.envoi.statut && window.jobelloDirect) ouvrirSansEcraser(() => window.jobelloDirect(), titre);
    else if (encore) return false;
    else ouvrirSansEcraser(() => openCand(c.id), titre);
    return true;
  }
  // offres dont le dossier s'écrit (ou attend son tour) et partira chez l'agent : lignes « en préparation » de « Mes agents »
  const finies = new Map(); // dossier enregistré à l'instant, pas encore confié : la ligne ne disparaît pas entre les deux
  // 30/12/2026 (Tullio, sur iPhone) : dossier en train de s'écrire sur un autre appareil : montré ici aussi
  const ailleurs = (g) => !!(g.prend && g.prend.qui !== appareil && Date.now() - Date.parse(g.prend.le) < 5 * 60e3);
  const prepIci = (url) => { try { return !!live && live.url === url && live.state === "run"; } catch { return false; } };
  window.jobelloEnPreparation = () => {
    if (!ready() || (typeof sansCle === "function" && sansCle())) return [];
    const attente = sansAccord(); // gardées, mais Claude pas accepté : « en attente de ton accord »
    return fraiches(gardDoc && gardDoc.liste).filter((g) => {
      if (!g.offre || g.abandon || !partira(g) || enPause(g.url) || enTri(g.url)) return false;
      const c = state.cands.find((x) => x.lien === g.url);
      if (c) return !(c.envoi && c.envoi.statut) && c.statut === "a_envoyer" && Date.now() - (finies.get(g.url) || 0) < 15e3;
      return aFaire(g);
    }).map((g) => ({ url: g.url, offre: g.offre, encours: !attente && ((reprend && ecrit === g.url) || ailleurs(g) || prepIci(g.url)), ailleurs: ailleurs(g), attente, relire: g.relireLe || "" }));
  };
  const majDirect = () => { try { window.jobelloDirectMaj && window.jobelloDirectMaj(); } catch {} };
  async function reprendreGardees(manuel) {
    if (rienEnAttente().length) await appliquerRien();
    if (reprend || !ready() || document.hidden || typeof prepDossier !== "function") return;
    if (typeof sansCle === "function" && sansCle()) { // sans clé : la file demandes/dossiers s'en charge
      // 25/12/2026 4e passe : offres notées pendant un tri interrompu : elles rejoignent cette file
      if (!window.JB_NATIVE && (manuel === true || !(await arretee()))) { const cur = await reread(GK); for (const g of fraiches(cur && cur.liste).filter((x) => x.file && x.offre && aFaire(x) && !enTri(x.url))) { try { if (await demanderDossier({ ...g.offre, url: g.url })) await oublierGardees([g]); } catch {} } }
      return;
    }
    if (!(state.sample && state.sample.json)) return;
    if (manuel !== true && (sansAccord() || (await arretee()))) {
      const avant = gardeesEnAttente(), cur = await reread(GK);
      if (cur) { gardDoc = cur; fraiches(cur.liste).forEach((g) => { if (aFaire(g)) enPrep.add(g.url); }); if (gardeesEnAttente() !== avant) drawPanel(); majAttente(); }
      return;
    }
    if (manuel === true && sansAccord()) {
      const oui = await window.jobelloIA.demander(); // « Pas maintenant » : rien ne compte comme un essai raté
      if (deck && deck.lance && !deck.list[deck.i]) drawDeck();
      if (!oui) { drawPanel(); majDirect(); return; }
    }
    reprend = true; let montre = false;
    try {
      if (fraiches(gardDoc && gardDoc.liste).some((g) => aFaire(g) && g.relireLe)) await majTextes();
      for (let tour = 0; tour < 20; tour++) {
        if (document.hidden || prepBusy || (manuel !== true && (await arretee()))) break;
        const cur = await reread(GK); gardDoc = cur;
        const L = fraiches(cur && cur.liste), now = Date.now();
        L.forEach((g) => { if (aFaire(g)) enPrep.add(g.url); else enPrep.delete(g.url); });
        const g = L.find((x) => aFaire(x) && aSonHeure(x) && !enPause(x.url) && !enTri(x.url) && (x.sansEnvoi || !window.jobelloExclue?.({ ...x.offre, url: x.url })) && !(x.prend && x.prend.qui !== appareil && now - new Date(x.prend.le).getTime() < PRISE));
        if (!g) break;
        const deja = dejaSuivie(g.offre ? { ...g.offre, url: g.url } : { url: g.url });
        if (deja) { await majGardee(g.url, (x) => { x.cand = deja.id; delete x.prend; }); continue; }
        await majGardee(g.url, (x) => { x.prend = { qui: appareil, le: new Date().toISOString() }; });
        ecrit = g.url; majDirect();
        if (!offerByUrl(g.url) && g.offre) { try { lastOffers.push({ ...g.offre }); } catch {} }
        const reste = L.filter(aFaire).length;
        if (reste > 1) toast(`Je prépare ${reste} dossiers, un par un : ${g.offre?.entreprise || g.offre?.titre || "offre"}`);
        const direct = partira(g);
        let r = "erreur"; try { r = (await prepDossier(g.url, document.createElement("button"), { sansOuvrir: reste > 1, direct, langue: g.langue, relire: relisible(g) })) || "erreur"; } catch {}
        const c = state.cands.find((x) => x.lien === g.url);
        if (c) {
          finies.set(g.url, Date.now());
          await majGardee(g.url, (x) => { x.cand = c.id; delete x.prend; });
          if (direct && r === "ok" && !montre) { versDirect = g.url; montre = await voirAgents(reste > 1); }
          majDirect(); continue;
        }
        if (r === "nonlue") { textesLus.delete(g.url); await majGardee(g.url, pasLue); continue; } // les autres offres d'abord
        // 30/12/2026 (Tullio) : offre retirée pendant l'écriture : pas un essai raté, on passe à la suivante
        if (r === "fermee") { await majGardee(g.url, (x) => { x.abandon = "fermee"; delete x.prend; }); enPrep.delete(g.url); continue; }
        if (r === "cache") { await majGardee(g.url, (x) => { delete x.prend; }); break; } // reprend au retour dans l'appli
        if (r === "annule" && (await arretee())) { await majGardee(g.url, (x) => { delete x.prend; }); break; } // « Arrêter mon agent » : l'offre reste gardée
        if (r === "annule") { // « Arrêter » : celle-ci et les suivantes reviennent dans le tri, comme avant
          await ecrireGardees((L2) => L2.forEach((x) => { if (aFaire(x)) { x.abandon = "arret"; delete x.prend; enPrep.delete(x.url); } }));
          break;
        }
        await majGardee(g.url, (x) => { x.essais = (x.essais || 0) + (navigator.onLine === false ? 0 : 1); delete x.prend; if (x.essais >= 3) { x.abandon = "erreur"; enPrep.delete(x.url); } });
        break; // erreur : nouvel essai au prochain retour dans l'appli (3 essais au plus)
      }
    } catch {} finally { reprend = false; ecrit = ""; if (manuel === true) drawPanel(); majDirect(); majAttente();
      setTimeout(majDirect, 16e3); } // la ligne « en préparation » reste 15 s après le dossier : « Mes agents » est redessiné ensuite
  }
  window.jobelloReprendreGardees = reprendreGardees;
  /* 25/12/2026 (4e passe) : une offre notée dans demandes/gardees, préparée tout de suite (« Préparer mon dossier », Partager).
     Appli fermée ou réseau coupé en route : reprendreGardees la termine. Renvoie "ok", "attente", "cache", "annule" ou "erreur". */
  async function preparerNotee(url, btn) {
    if (reprend || prepBusy) { toast("Ton dossier sera préparé juste après celui en cours."); return "attente"; }
    reprend = true; let r = "erreur";
    try {
      const g = fraiches(gardDoc && gardDoc.liste).find((x) => x.url === url && aFaire(x));
      if (g && g.prend && g.prend.qui !== appareil && Date.now() - new Date(g.prend.le).getTime() < PRISE) { toast("Ce dossier se prépare déjà sur un autre appareil."); return "attente"; }
      try { await majGardee(url, (x) => { x.prend = { qui: appareil, le: new Date().toISOString() }; }); } catch {}
      const direct = partira(g);
      try { r = (await prepDossier(url, btn, { direct, langue: g?.langue, relire: !!g && relisible(g) })) || "erreur"; } catch {}
      const o = offerByUrl(url), c = state.cands.find((x) => x.lien === url) || (o && dejaSuivie(o));
      if (c) r = "ok";
      if (c && direct) versDirect = url;
      const arret = r === "annule" && (await arretee());
      try {
        await majGardee(url, (x) => {
          delete x.prend;
          if (c) x.cand = c.id; else if (r === "nonlue") pasLue(x); else if (r === "fermee") x.abandon = "fermee"; else if (r === "annule") { if (!arret) x.abandon = "arret"; } else if (r === "erreur" && navigator.onLine !== false) x.essais = (x.essais || 0) + 1; // coupure : pas un essai raté
        });
      } catch {}
      if (c || r === "fermee" || (r === "annule" && !arret)) enPrep.delete(url);
      return r;
    } finally { reprend = false; if (r === "ok" || r === "fermee") setTimeout(reprendreGardees, 1500); voirAgents().catch(() => {}); }
  }
  const trouverOffre = (url) => { if (offerByUrl(url)) return offerByUrl(url); const d = (state.demandes?.liste || []).find((x) => x.url === url); if (d && d.offre) lastOffers.push({ ...d.offre, url }); return offerByUrl(url); };
  // Bouton « Préparer mon dossier » (Offres, accueil) : noté avant, pour reprendre si l'appli est fermée pendant que Claude écrit
  window.jobelloPreparer = async (url, btn) => {
    const o = trouverOffre(url);
    if (!o || !ready() || prepBusy || dejaSuivie(o) || (typeof sansCle === "function" && sansCle()) || !(state.sample && state.sample.json)) return prepDossier(url, btn);
    try { await noterGardees([o], true); } catch (e) { return toast(refusEcriture(e)); }
    return preparerNotee(url, btn);
  };
  // « Préparer les N meilleures » (ciblage.js) dans l'appli : une par une, ici, sans envoi
  window.jobelloPreparerListe = async (offres) => {
    offres.forEach((o) => { if (!offerByUrl(o.url)) lastOffers.push(o); });
    try { await noterGardees(offres, true); } catch (e) { return toast(refusEcriture(e)); }
    toast(`${offres.length} dossier${offres.length > 1 ? "s" : ""} à préparer : Claude les écrit un par un tant que Jobolino reste ouvert.`);
    reprendreGardees(true); // touché par la personne : aussi quand l'agent est arrêté
  };
  /* 26/12/2026 : préparation coupée (réseau…) : l'offre reste visible « en attente », avec « Réessayer » */
  window.jobelloGardeesEnAttente = () => {
    if (!ready() || (typeof sansCle === "function" && sansCle())) return [];
    return fraiches(gardDoc && gardDoc.liste).filter((g) => g.offre && !g.cand && (aFaire(g) || g.abandon === "erreur") && g.url !== ecrit && !prepBusy && !enTri(g.url) && !enPause(g.url) && !state.cands.some((c) => c.lien === g.url));
  };
  const majAttente = () => { try { renderPrep(); } catch {} };
  window.jobelloReessayer = async (url) => {
    if (navigator.onLine === false) return toast("Pas de réseau : je reprendrai dès qu'il revient.");
    try { await ecrireGardees((L) => { const g = L.find((x) => x.url === url); if (g) { delete g.abandon; delete g.prend; g.essais = 0; } }); } catch (e) { return toast(refusEcriture(e)); }
    const g = fraiches(gardDoc && gardDoc.liste).find((x) => x.url === url);
    if (g && g.offre && !offerByUrl(url)) lastOffers.push({ ...g.offre, url });
    return offerByUrl(url) ? preparerNotee(url, document.createElement("button")).finally(majAttente) : toast("Offre introuvable : partage-la à nouveau.");
  };
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-gard]"); if (b) { b.disabled = true; Promise.resolve(window.jobelloReessayer(b.dataset.gard)).finally(() => (b.disabled = false)); } }); // hors ligne ou échec : le bouton revient
  addEventListener("online", () => setTimeout(() => reprendreGardees().then(majAttente, majAttente), 2000));
  addEventListener("jobello-ia", () => setTimeout(majAttente, 300));
  document.addEventListener("click", (e) => { if (e.target.closest("[data-gard-accepter]")) window.jobelloIA?.demander().then((oui) => { if (oui) { majAttente(); reprendreGardees(true).then(majAttente, majAttente); } }); });
  window.jobelloPreparerPartage = { noter: noterGardees, preparer: preparerNotee, demander: (o) => demanderDossier(o) };
  function closeDeck() {
    const ov = document.getElementById("sw-ov"); if (ov) { ov.hidden = true; ov.innerHTML = ""; }
    try { unlockScroll(); } catch {}
    document.documentElement.classList.remove("sw-lance");
    if (deck && deck.oui && !deck.rate) toast(confiees(deck.oui));
    deck = null; render();
  }
  // offre d'un site d'annonces, introuvable chez l'employeur (veille) : sa page carrière, sinon une recherche
  const pageEmployeur = (o) => (/^https?:\/\//i.test(o.carriere || "") ? o.carriere : "https://www.google.com/search?q=" + encodeURIComponent((o.entreprise || o.titre || "") + " carrières recrutement"));
  function cardHTML(o, back) {
    const sal = o.salaire && o.salaire !== "N/A" ? o.salaire : "";
    return `<div class="sw-card${back ? " back" : ""}">
      ${back ? "" : `<span class="sw-stamp yes">${sansAgents() ? "GARDER" : "POSTULER"}</span><span class="sw-stamp no">NON</span><span class="sw-stamp tard">PLUS TARD</span>`}
      <span class="inf">${modeTag(o.mode || guessMode(o.entreprise, o.titre) || "direct")}${o.score != null ? `<span class="fit-pill v-${esc(o.verdict || "tente")}">${o.score} % pour toi</span>` : ""}${sousMinTag(o)}${voitureTag(o)}${ageTag(o)}</span>
      <span class="ent sw-ent">${window.jbLogo && o.entreprise ? jbLogo(o.entreprise, { taille: 44 }) : ""}<span>${esc(o.entreprise || "Société non précisée")}</span></span>
      <span class="pst">${esc(o.titre || "")}</span>
      <span class="inf">${esc([o.ville, sal, o.type].filter(Boolean).join(" · "))}${window.jobelloDistTag ? window.jobelloDistTag(o) : ""}</span>
      <div class="sw-scroll">${o.aToi ? `<span class="inf sw-atoi">${/\(alerte par mail\)$/.test(o.source || "") ? "Site inconnu : l'agent cherchera l'offre chez l'employeur, sinon ce sera à toi" : "Pas trouvée chez l'employeur pour l'instant : l'agent la cherchera, sinon ce sera à toi"} <button type="button" class="small" data-sw="employeur" data-url="${esc(pageEmployeur(o))}">${o.carriere ? "Ouvrir le site de l'employeur" : "Chercher le site de l'employeur"}</button></span>` : ""}${o.pourquoi ? `<span class="why">${esc(o.pourquoi)}</span>` : ""}
      ${back || !window.jobelloChancesLigne ? "" : window.jobelloChancesLigne(o)}
      <div class="desc">${esc(String(o.description || "").slice(0, 2500)) || "<i>Description complète sur l'annonce.</i>"}</div></div>
      ${back ? "" : langRow(o)}
      <a class="lnk" href="${esc(offerHref(o))}" target="_blank" rel="noopener">Voir l'annonce ›</a>
    </div>`;
  }
  /* Offres masquées : au plus 3 candidatures par groupe sur 30 jours (index.html, limiteGroupe) */
  function masquesHTML() {
    const m = Object.values(typeof groupesMasques === "object" && groupesMasques || {}); if (!m.length) return "";
    return `<span class="muted" style="font-size:.8125rem">${m.map((g) => `${g.n} offre${g.n > 1 ? "s" : ""} ${esc(g.nom)} masquée${g.n > 1 ? "s" : ""}`).join(", ")} : 3 candidatures max par société sur 30 jours, on ne garde que les meilleures.</span>`;
  }
  /* 26/12/2026 : une offre écartée pour « entreprise exclue » le dit, sinon on croit qu'il en manque */
  function ecarteesHTML() {
    if (typeof exclu !== "function") return "";
    const vus = new Set(state.alertes?.vus || []), urls = new Set([...(state.alertes?.offres || []), ...(state.sites?.offres || [])].filter((o) => o.url && !vus.has(o.url) && !(typeof tooOld === "function" && tooOld(o)) && exclu(o)).map((o) => o.url));
    return urls.size ? `<span class="muted" data-ecartees style="font-size:.8125rem;display:block">${urls.size} offre${urls.size > 1 ? "s écartées" : " écartée"} (entreprise exclue)</span>` : "";
  }
  function langRow(o) {
    const v = (deck && deck.langue[o.url]) || "", an = langueAnnonce(o) === "en";
    return `<div class="sw-lang"><span>Postuler en :</span>${LANGS.map(([k, l]) => `<button type="button" class="${v === k ? "on" : ""}" data-sw="lang" data-lang="${k}">${l}</button>`).join("")}
      <span>${v === "en" ? "CV, lettre et formulaire en anglais" : v === "fr" ? "tout en français" : an ? "annonce en anglais : Claude postulera en anglais" : "Claude choisit d'après le site (anglais si le site est en anglais)"}</span></div>`;
  }
  function drawDeck() {
    const ov = document.getElementById("sw-ov"); if (!ov || !deck) return;
    const o = deck.list[deck.i], nx = deck.list[deck.i + 1], reste = deck.list.length - deck.i;
    const head = `<div class="sw-top"><div><h2>${sansAgents() ? "Fais glisser tes offres" : retenu() ? "Fais glisser" : "Fais glisser, ça part"}</h2><span class="n">${o ? `${reste} offre${reste > 1 ? "s" : ""} · ${deck.oui} gardée${deck.oui > 1 ? "s" : ""}` : ""}</span></div><button type="button" class="ghost" data-sw="close">${deck.list[deck.i] === undefined && deck.garde && deck.garde.length && parRelais() && !deck.rate ? "Plus tard (ils seront prêts)" : "Fermer"}</button></div>`;
    const nt = deck.tard.length, revoir = !o && nt ? `<button type="button" class="ghost" data-sw="revoir">Revoir ${nt > 1 ? `les ${nt} offres mises` : "l'offre mise"} à plus tard</button>` : "";
    if (!o && deck.rate) { // 31/12/2026 (tour 6) : hors ligne, rien n'est gardé : l'écran ne dit pas « la préparation est lancée »
      // tour 10 : un « oui » donné avant la coupure est déjà gardé : il partira tout seul, l'écran le dit et permet de l'arrêter
      const L = fraiches(gardDoc && gardDoc.liste), n = deck.garde.filter((o) => !window.jobelloRefusee(o.url) && L.some((g) => g.url === o.url && !g.sansEnvoi && !g.abandon)).length, autres = deck.garde.length - n, s = n > 1;
      const part = !sansAgents() && !retenu();
      ov.innerHTML = head + `<div class="sw-end" role="alert"><b>Pas de connexion</b><span class="muted">${n ? `${n} offre${s ? "s sont déjà gardées" : " est déjà gardée"} : ${part ? (s ? "elles partiront" : "elle partira") : s ? "leurs dossiers seront préparés" : "son dossier sera préparé"} quand le réseau revient.${autres ? ` ${autres > 1 ? "Les autres reviendront" : "L'autre reviendra"} dans ton tri si tu ne réessaies pas.` : ""}` : "Rien n'est préparé et rien ne part pour l'instant. Réessaie quand le réseau revient, sinon ces offres reviendront dans ton tri."}</span><button type="button" class="primary" data-sw="rejouer">Réessayer</button>${n && part ? `<button type="button" class="ghost" data-sw="rien">Ne rien envoyer</button>` : ""}<button type="button" class="ghost" data-sw="close">Fermer</button></div>`;
      return;
    }
    if (!o && parRelais()) {
      const n = deck.garde.length, part = !!n && !sansAgents() && !retenu(); // « ça part » : rien d'autre à toucher
      const sansOk = part && sansAccord() && !(typeof sansCle === "function" && sansCle()); // Claude pas accepté : rien ne se prépare
      if (part && !deck.lance) setTimeout(() => { if (deck && !deck.lance && !deck.list[deck.i]) preparerGardees(true); }, 0);
      const sansCv = part && !sansOk && !!window.jobelloSansCv?.();
      ov.innerHTML = head + `<div class="sw-end"><span class="big">${n ? '<svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>' : '<svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>'}</span>
        <b>${n ? `${n} offre${n > 1 ? "s" : ""} gardée${n > 1 ? "s" : ""}` : plusRien()}</b>
        <span class="muted">${sansCv ? "Il manque ton CV : ajoute-le, tes candidatures partiront." : sansOk ? "Rien n'est préparé tant que tu n'acceptes pas Claude. Tes offres sont gardées." : n ? (retenu() ? `${pourquoiRetenu()}. Claude prépare ton CV adapté et ta lettre pour chacune ; tu pourras confier chaque dossier à ton agent depuis sa fiche.` : window.jobelloCoachPlus && window.jobelloCoachPlus() ? (cfg.valider ? "Claude prépare maintenant ton CV adapté et ta lettre pour chacune, puis ton agent Coach+ attend ton OK avant d'envoyer : bouton « Envoyer » sur la fiche." : "Claude prépare maintenant ton CV adapté et ta lettre pour chacune, puis ton agent Coach+ envoie la candidature tout seul, depuis le serveur. Tu suis tout dans « Mes agents ».") : window.JB_NATIVE ? "Claude prépare maintenant ton CV adapté et ta lettre pour chacune, dans Candidatures. Ensuite tu envoies en 1 minute : « Postuler » ouvre le site, CV et lettre en PDF à joindre." : "Claude prépare maintenant ton CV adapté et ta lettre pour chacune. Ensuite, c'est toi qui envoies, depuis cet appareil, tablette ou téléphone compris (« Postuler » ouvre le site, CV et lettre en PDF à joindre), ou sur un ordinateur avec le favori « Remplir avec Jobolino ». Avec ton Claude Pro, l'envoi peut partir tout seul : CV & lettres, « Envoi automatique ».") : rechArretee() ? "Tes offres reviennent dès que tu la relances." : "De nouvelles offres arrivent 5 fois par jour d'après ta fiche. Reviens dans quelques heures !"}</span>${ecarteesHTML()}
        ${sansCv ? `<button type="button" class="primary" data-sw="cv">Ajouter mon CV</button>` : ""}
        ${sansOk ? `<button type="button" class="primary" data-sw="accepter">Accepter Claude et préparer</button><button type="button" class="ghost" data-sw="mesagents">Voir mes agents</button>` : part ? `<span class="muted" style="font-size:.8125rem">La préparation est lancée. « Plus tard » fait comme « Voir mes agents » : elle continue.</span><button type="button" class="${sansCv ? "ghost" : "primary"}" data-sw="mesagents">Voir mes agents</button>` : n ? `<span class="muted" style="font-size:.8125rem">« Plus tard (ils seront prêts) » les prépare aussi, rien n'est envoyé.</span>` : ""}
        ${n && !part ? `<button type="button" class="primary" data-sw="preparer">Préparer ${n > 1 ? "mes dossiers" : "mon dossier"}</button>` : ""}
        ${!n && !(state.profil?.fiche && (state.profil?.postes || []).length) && window.jobelloFiche ? `<button type="button" class="primary" data-sw="fiche">Remplir ma fiche (2 min)</button>` : ""}
        ${revoir}<button type="button" class="${n || !(state.profil?.fiche && (state.profil?.postes || []).length) ? "ghost" : "primary"}" data-sw="${part ? "rien" : n ? "plustard" : "close"}">${part ? "Ne rien envoyer" : n ? "Les revoir au prochain tri" : "Fermer"}</button></div>`;
      return;
    }
    if (!o) {
      const lc = !!(deck.oui && lancerMode()), lanc = lc && !lien.enCours;
      const depart = relie() ? "Ça part tout de suite." : lc && lien.enCours ? "Tes agents sont déjà au travail : ils prennent aussi ces offres." : lanc ? `Touche ⚡ ci-dessous puis « Exécuter maintenant » : c'est tout. Les agents écrivent CV et lettre, se connectent au site et postulent jusqu'au bout. Si un site te demande de te connecter, tu reçois une notification : tu te connectes sur ton ordi et l'agent continue tout seul. Sans ⚡, ils partent vers ${nextSlot()}.` : `Prochain passage vers ${nextSlot()}.`;
      ov.innerHTML = head + `<div class="sw-end"><span class="big">${deck.oui ? '<svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/></svg>' : '<svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>'}</span>
        <b>${deck.oui ? `${deck.oui} candidature${deck.oui > 1 ? "s" : ""} confiée${deck.oui > 1 ? "s" : ""} aux agents` : plusRien()}</b>
        <span class="muted">${deck.oui ? `${depart} Tu suis tout sur l'accueil, dans « Mes agents ».` : "La veille en ajoute 5 fois par jour. Reviens dans quelques heures !"}</span>${masquesHTML()}${ecarteesHTML()}
        ${lanc ? `<a class="btn primary" href="${tacheURL()}" target="_blank" rel="noopener" data-lancer><svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg> Lancer mes agents maintenant</a>` : ""}
        ${deck.oui && !parRelais() && !chromeAuto() ? `<button type="button" class="${lanc ? "" : "primary"}" data-sw="direct"><span class="dv-live${lien && lien.enCours ? "" : " off"}"><i></i>${lien && lien.enCours ? "EN DIRECT" : "VOIR"}</span> Regarder mes agents travailler</button>` : ""}
        ${revoir}<button type="button" class="${deck.oui ? "ghost" : "primary"}" data-sw="close">${deck.oui ? "Voir mes agents" : "Fermer"}</button></div>`;
      return;
    }
    ov.innerHTML = head + `<div class="sw-stack">${nx ? cardHTML(nx, true) : ""}${cardHTML(o)}</div>
      <div class="sw-btns"><button type="button" class="no" data-sw="no" aria-label="Pas pour moi">✕<span class="sw-mot">Non</span></button><button type="button" class="undo" data-sw="undo" aria-label="Annuler le dernier" ${deck.hist.length ? "" : "disabled"}>↶<span class="sw-mot">Annuler</span></button><button type="button" class="later" data-sw="tard" aria-label="Plus tard : je déciderai plus tard"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>Plus tard</button><button type="button" class="yes" data-sw="yes" aria-label="${sansAgents() ? "Garder" : "Postuler"}">✓<span class="sw-mot">Oui</span></button></div>
      <p class="sw-help">${parRelais() ? (retenu() ? `À droite : je la garde et Claude prépare CV et lettre. ${pourquoiRetenu()}.` : window.jobelloCoachPlus && window.jobelloCoachPlus() ? `À droite : je la garde, Claude prépare CV et lettre, puis ton agent Coach+ ${cfg.valider ? "attend ton OK" : "l'envoie"}. À gauche : pas pour moi.` : "À droite : je la garde, Claude prépare CV et lettre, puis tu envoies. À gauche : pas pour moi.") : (chromeAuto() ? "À droite : je postule (ton Claude dans Chrome l'envoie à son prochain passage). À gauche : pas pour moi." : "À droite : je postule (les agents envoient tout seuls). À gauche : pas pour moi.")} Vers le haut ou le bas : plus tard.</p>${ecarteesHTML()}`;
    // le milieu de la carte ne garde le geste vertical que s'il y a vraiment de quoi faire défiler
    ov.querySelectorAll(".sw-scroll").forEach((z) => z.classList.toggle("defile", z.scrollHeight > z.clientHeight + 8));
    bindSwipe(ov.querySelector(".sw-card:not(.back)"));
  }
  function bindSwipe(el) {
    if (!el) return; let x0 = null, y0 = 0, dx = 0, dy = 0, drag = false, vert = false, dansTexte = false;
    const yes = el.querySelector(".sw-stamp.yes"), no = el.querySelector(".sw-stamp.no"), tard = el.querySelector(".sw-stamp.tard");
    el.addEventListener("pointerdown", (e) => { if (e.target.closest("a,button")) return; x0 = e.clientX; y0 = e.clientY; dx = 0; dy = 0; drag = false; vert = false; dansTexte = !!e.target.closest(".sw-scroll.defile,.sw-lang"); el.style.transition = "none"; });
    el.addEventListener("pointermove", (e) => {
      if (x0 == null) return; dx = e.clientX - x0; dy = e.clientY - y0;
      if (!drag && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { drag = true; try { el.setPointerCapture(e.pointerId); } catch {} }
      // geste vertical = « Plus tard », sauf dans le texte de l'offre, qui garde son défilement
      else if (!drag && !dansTexte && Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = true; vert = true; try { el.setPointerCapture(e.pointerId); } catch {} }
      if (!drag) return;
      if (vert) { el.style.transform = `translateY(${dy}px)`; tard.style.opacity = Math.max(0, Math.min(1, Math.abs(dy) / 80)); return; }
      el.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
      yes.style.opacity = Math.max(0, Math.min(1, dx / 90)); no.style.opacity = Math.max(0, Math.min(1, -dx / 90));
    });
    const up = () => {
      if (x0 == null) return; x0 = null;
      if (drag && vert && Math.abs(dy) > 80) return later(dy < 0 ? -1 : 1, el);
      if (drag && !vert && Math.abs(dx) > 90) return decide(dx > 0, el);
      el.style.transition = "transform .2s"; el.style.transform = ""; yes.style.opacity = 0; no.style.opacity = 0; tard.style.opacity = 0;
    };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  }
  /* « Plus tard » : on passe à l'offre suivante sans rien enregistrer dans la base. Aucune demande, aucune préparation,
     aucun envoi (ni tâche Claude, ni Coach+), et ce n'est pas un refus : l'offre reste dans Offres et revient en fin de tri. */
  function later(sens, el) {
    if (!deck || deck.part) return; const o = deck.list[deck.i]; if (!o) return;
    el = el || document.querySelector("#sw-ov .sw-card:not(.back)");
    if (el) { el.style.transition = "transform .25s ease-in, opacity .25s"; el.style.transform = `translateY(${(sens || -1) * 700}px)`; el.style.opacity = "0"; }
    try { navigator.vibrate && navigator.vibrate(5); } catch {}
    deck.hist.push({ o, tard: true }); deck.tard.push(o); noteTard(o.url);
    carteSuivante();
  }
  // la carte part : une seule décision, les autres touchers sont ignorés (sinon l'offre suivante sautait sans être vue)
  function carteSuivante() { const d = deck; d.part = true; setTimeout(() => { d.part = false; if (deck !== d) return; d.i++; drawDeck(); }, 210); }
  function decide(oui, el) {
    if (!deck || deck.part) return; const o = deck.list[deck.i]; if (!o) return;
    el = el || document.querySelector("#sw-ov .sw-card:not(.back)");
    if (el) { el.style.transition = "transform .25s ease-in, opacity .25s"; el.style.transform = `translateX(${oui ? 600 : -600}px) rotate(${oui ? 25 : -25}deg)`; el.style.opacity = "0"; }
    try { navigator.vibrate && navigator.vibrate(oui ? 18 : 8); } catch {}
    deck.hist.push({ o, oui }); if (oui) deck.oui++;
    // 25/12/2026 4e passe : noté dans la base à chaque « oui » (appli rechargée ou fermée : rien n'est perdu)
    if (oui && parRelais()) { deck.garde.push(o); noterGardees([{ ...o, langue: deck.langue[o.url] || "" }], !!retenu(), true).catch(() => toast("Pas enregistré : vérifie ta connexion")); }
    else (oui ? postuler(o, deck.langue[o.url] || "") : marquerVu(o)).catch(() => toast("Pas enregistré : vérifie ta connexion"));
    carteSuivante();
  }
  function undo() {
    if (!deck || deck.part || !deck.hist.length) return; const h = deck.hist.pop();
    if (h.tard) deck.tard = deck.tard.filter((x) => x !== h.o);
    else if (h.oui && parRelais()) { deck.oui--; deck.garde = deck.garde.filter((x) => x !== h.o);
      // 31/12/2026 (tour 8) : retenu sur l'appareil AVANT tout réseau (comme « Ne rien envoyer ») : sans réseau, l'offre restait un « oui » dans la base
      const u = h.o.url; annulees.add(u); dater([u]); garderRien([...rienEnAttente(), u]);
      rendreAuTri([h.o]).then((a) => {
      if (!a.length) { if (!deck || !deck.garde.includes(h.o)) garderRien(rienEnAttente().filter((x) => x !== u)); return; } direLong(direAilleurs(a, 1));
      const k = a[0].etat !== "dossier" && deck ? deck.list.indexOf(h.o) : -1; // déjà partie chez l'agent : on ne la repropose pas
      if (k >= 0) { deck.list.splice(k, 1); if (k < deck.i) deck.i--; drawDeck(); }
    }).catch(() => toast("Annulé sur ce téléphone. Ce sera enregistré dès que le réseau revient.")); }
    else if (h.oui) { deck.oui--; annulerDemande(h.o).catch(() => {}); } else marquerVu(h.o, true).catch(() => {});
    deck.i = Math.max(0, deck.i - 1); drawDeck();
  }

  /* ---------- Où en sont les agents ---------- */
  function suivi() {
    const L = [], seen = new Set(), now = Date.now();
    (state.demandes?.liste || []).filter((d) => d.auto).forEach((d) => {
      const c = d.candidature && cand(d.candidature);
      if (c) return; // la candidature existe : on la suit plus bas
      if (["fait", "annule"].includes(d.statut)) return; // fiche supprimée ou demande annulée : plus rien en file
      if (d.statut === "pause" || d.pause || enPause(d.url)) {
        const x = exclueDem(d);
        return L.push({ k: "pause", t: d.offre?.entreprise, s: d.offre?.titre, st: x ? "Exclue par toi" : "En pause", d: x ? "Rien ne se prépare ni ne part vers cette entreprise" : d.exclue ? "Tu l'avais exclue : rien ne part si tu ne touches pas Reprendre" : "Annulée : rien ne se prépare ni ne part", reprendre: x ? "" : d.url, at: d.demandeLe });
      }
      if (d.statut === "erreur") return L.push({ k: "ko", t: d.offre?.entreprise, s: d.offre?.titre, st: "Échec", d: d.raison || "Dossier non préparé", url: d.url });
      // swipée avant le passage sur Coach+ : l'ancienne file n'est plus lue, la personne la confie d'un geste
      if (cpMoi() && d.statut === "en_attente" && d.offre) return L.push({ k: "wait", t: d.offre.entreprise, s: d.offre.titre, st: "Pas partie", d: "Restée dans l'ancienne file Claude : confie-la à ton agent Coach+", url: d.url, confier: d.url, annuler: d.url, at: d.demandeLe });
      L.push({ k: "wait", t: d.offre?.entreprise, s: d.offre?.titre, st: d.statut === "en_preparation" ? "CV et lettre…" : "En file", d: d.statut === "en_preparation" ? "Claude écrit ta lettre et adapte ton CV" : relie() ? "Les agents démarrent sur ton ordinateur" : lancerMode() ? (occupe() ? "Tes agents la prennent pendant ce passage" : "Touche ⚡ pour lancer tes agents") : `Prochain passage des agents vers ${nextSlot()}`, url: d.url, annuler: d.url, at: d.demandeLe });
    });
    state.cands.filter((c) => c.envoi && c.envoi.auto !== false).forEach((c) => {
      if (seen.has(c.id)) return; seen.add(c.id); const e = c.envoi;
      const recent = (iso) => iso && now - new Date(iso).getTime() < 864e5; // 30/12/2026 (Tullio) : une envoyée quitte « Mes agents » après 24 h ; elle reste dans Candidatures
      if (e.statut === "envoyee" || c.statut !== "a_envoyer") { if (recent(e.fin || c.dateEnvoi)) L.push({ k: "ok", id: c.id, t: c.entreprise, s: c.poste, st: "Envoyée ✓", d: `Envoyée ${e.fin ? "le " + fmt(e.fin.slice(0, 10), { day: "numeric", month: "long" }) + " à " + new Date(e.fin).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : c.dateEnvoi ? "le " + fmt(c.dateEnvoi, { day: "numeric", month: "long" }) : ""}${e.via ? " via " + e.via : ""}`, at: e.fin }); return; }
      if (e.statut === "pause" && window.jobelloExclue?.(c)) return L.push({ k: "pause", id: c.id, t: c.entreprise, s: c.poste, st: "Exclue par toi", d: "Rien n'est envoyé à cette entreprise" });
      if (e.statut === "pause") return L.push({ k: "pause", id: c.id, t: c.entreprise, s: c.poste, st: "En pause", d: e.horsFiche ? (e.raison || "Ne correspond pas à ta fiche") : e.exclue ? "Tu l'avais exclue : touche pour la reprendre ou la supprimer" : "Envoi annulé : touche pour la reprendre ou la supprimer" });
      const part = window.jobelloDemarre(c);
      if (part) return L.push({ k: "run", id: c.id, t: c.entreprise, s: c.poste, st: "Agent au travail", d: part.etape, at: part.debut });
      if (window.jobelloAttendChrome?.(e)) return L.push({ k: "wait", id: c.id, t: c.entreprise, s: c.poste, st: e.action === "claude" ? "Attend ton Claude" : window.jobelloTelephone ? "Attend ton ordinateur ou ton téléphone" : "Attend ton ordinateur", d: window.jobelloTexteNavigateur(e) });
      if (e.statut === "bloquee") return L.push({ k: "ko", id: c.id, t: c.entreprise || "Offre partagée", s: c.poste, st: window.jobelloEstProche?.(e) ? "À toi de choisir" : e.action === "inscription" ? "À toi de jouer" : e.action === "mail" ? "Mail à valider" : window.jobelloBloqueQuestion && window.jobelloBloqueQuestion(e) ? "À répondre" : window.jobelloPasSur(e) ? "Regarde tes mails" : e.parToi ? "À envoyer par toi" : e.action === "main" ? "À finir toi-même" : "À toi de jouer", d: ((e.action === "navigateur" && window.jobelloTexteNavigateur?.()) || (e.parToi && window.jobelloRaisonToi(e.raison)) || e.raison || "L'agent n'a pas pu terminer").replace(/[.\s]+$/, "") + (window.jobelloEstProche?.(e) ? " · touche pour choisir" : e.parToi && cpCand(e) ? " · touche pour relancer ton agent" : window.jobelloMainOuverte?.(c.id) ? " · touche pour prendre la main" : e.page && !window.jobelloPasSur(e) ? " · touche pour ouvrir la page à finir" : "") });
      if (e.statut === "en_cours" && e.attente) return L.push({ k: "ko", id: c.id, t: c.entreprise || "Offre partagée", s: c.poste, st: cpCand(e) ? "À toi" : e.attente.action === "compte" ? "Crée ton compte" : "Connecte-toi", d: cpCand(e) ? `Connexion ou compte à créer sur ${e.attente.site || "le site"} : touche pour voir quoi faire` : `Sur ton ordi, l'onglet ${e.attente.site || "du site"} est ouvert : ${e.attente.action === "compte" ? "écris ton mot de passe et crée ton compte" : "connecte-toi"}, ton agent continue tout seul` });
      if (e.statut === "en_cours" && e.debut && now - new Date(e.debut).getTime() > 90 * 60e3) return L.push({ k: "ko", id: c.id, t: c.entreprise, s: c.poste, st: window.jobelloPasSur(e) ? "Regarde tes mails" : "Agent arrêté", d: window.jobelloPasSur(e) ? "Elle est peut-être déjà partie : regarde tes mails avant de la refaire" : "Plus rien ne bouge depuis longtemps : touche « Réessayer ⚡ » sur la fiche ou finis-la toi-même" });
      if (e.statut === "en_cours" && cpCand(e) && window.jobelloMainOuverte?.(c.id)) return L.push({ k: "ko", id: c.id, t: c.entreprise || "Offre partagée", s: c.poste, st: "À toi", d: "Ton agent garde la page ouverte : touche pour finir l'étape" });
      if (e.statut === "en_cours") return L.push({ k: "run", id: c.id, t: c.entreprise, s: c.poste, st: "Agent au travail", d: e.etape || "Remplit le formulaire sur le site", at: e.debut });
      if (e.statut === "a_valider") return L.push({ k: "wait", id: c.id, t: c.entreprise, s: c.poste, st: "À valider", d: "Touche pour relire et lancer l'envoi" });
      L.push({ k: "wait", id: c.id, t: c.entreprise, s: c.poste, st: "Prête", d: `CV et lettre prêts${e.fichiers?.length ? "" : " (PDF en cours)"} · envoi ${quand(e)}` });
    });
    // 30/12/2026 (Tullio, Airbus) : dès le swipe, sur la même liste ; toucher ouvre le détail, qui avance tout seul
    (window.jobelloEnPreparation() || []).filter((x) => !x.attente).forEach((x) => L.push({ k: x.encours ? "run" : "wait", prep: x.url, t: x.offre.entreprise || "Offre", s: x.offre.titre, st: x.encours ? "Préparation" : "En file", d: window.jobelloPrepTexte?.(x) || "" }));
    const ord = { ko: 0, run: 1, wait: 2, ok: 3, pause: 4 }; // ce qui t'attend d'abord, puis ce qui est parti
    return L.sort((a, b) => ord[a.k] - ord[b.k]);
  }
  let toutVoir = false;
  function panelHTML() {
    // 26/12/2026 : les envois faits (3 jours) et les pauses restent dans la liste, avec « Voir tout » au-delà de 12
    const n = ready() ? aDefiler().length : 0, L = suivi(), cfgP = cfg.passage;
    const run = L.filter((x) => x.k === "run").length, ok = L.filter((x) => x.k === "ok").length, enAttente = L.filter((x) => x.k === "wait").length;
    // « en pause » : ce que « Tout reprendre » reprendrait ; le reste (mis de côté par toi, exclues) est compté à part
    const enPauseN = state.cands.filter(window.jobelloReprenable).length, deCote = L.filter((x) => x.k === "pause" && !(x.id && window.jobelloReprenable(cand(x.id)))).length;
    const go = `<button type="button" class="ag-go" data-sw="open"><span class="ic"><svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 14a8 8 0 0 1-8 8"/><path d="M18 11v-1a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V9a2 2 0 0 0-2-2a2 2 0 0 0-2 2v1"/><path d="M10 9.5V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v10"/><path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg></span><span class="tx"><b>${n ? `Fais glisser ${n} offre${n > 1 ? "s" : ""}` : retenu() || sansAgents() ? "Fais glisser tes offres" : "Fais glisser, ça part"}</b><small>${n ? (sansAgents() ? "À droite : Claude prépare CV et lettre" : retenu() ? "À droite : dossier préparé, rien ne part" : "À droite : les agents postulent pour toi") : plusRien()}</small></span><span class="ch">›</span></button>`;
    const stop = !!(window.jobelloAgentArrete && window.jobelloAgentArrete()), ng = sansAccord() || stop ? gardeesEnAttente() : 0;
    const prep = ng ? `<div class="ag-link run" style="cursor:default"><span class="tx"><b>${ng} offre${ng > 1 ? "s" : ""} gardée${ng > 1 ? "s" : ""} en attente</b><small>${stop ? "Ton agent est arrêté : " : ""}Claude prépare CV et lettre seulement quand tu le demandes</small></span><button type="button" class="small primary" data-sw="gardees">Préparer</button></div>` : "";
    const restes = stop ? [] : state.cands.filter(window.jobelloReprenable);
    const pauses = restes.length ? `<div class="ag-link run" style="cursor:default"><span class="tx"><b>${restes.length} envoi${restes.length > 1 ? "s restent" : " reste"} en pause</b><small>${esc(restes.map((c) => c.entreprise || c.poste || "Offre").join(", "))}  : ${restes.every((c) => c.envoi.parArret) ? `arrêté${restes.length > 1 ? "s" : ""} avec ton agent` : restes.every((c) => c.envoi.exclue) ? "entreprise que tu avais exclue" : "mis en pause"}. Rien ne part si tu ne le demandes pas.</small></span><button type="button" class="small primary" data-sw="relancer-pauses">Tout reprendre (${restes.length})</button></div>` : "";
    const caseOk = sansAgents() ? "" : `<label class="ag-set"><input type="checkbox" data-sw="valider" ${cfg.valider ? "checked" : ""}> Me demander un dernier OK avant chaque envoi</label>`;
    if (!L.length) return go + pauses + prep + lienHTML() + caseOk;
    // 25/12/2026 4e passe (tour 8) : tout abonné Coach+ (pas seulement le propriétaire) envoie depuis le serveur
    const serveur = cpMoi() || !!(window.jobelloCoachPlus && window.jobelloCoachPlus());
    const pc = !serveur && cfgP && cfgP.le && Date.now() - new Date(cfgP.le).getTime() < 2 * 3600e3 ? (cfgP.chrome ? `Dernier passage ${new Date(cfgP.le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} : Chrome connecté.` : `Dernier passage ${new Date(cfgP.le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} : ton ordinateur n'était pas joignable. Allume-le, ouvre Chrome et l'extension Claude.`) : "";
    const chrome = chromeAuto(), proprio = !!(window.jobelloIsOwner && window.jobelloIsOwner());
    const qui = passFini() ? (window.jobelloCoachPlusEu() ? "Ton pass Coach+ est terminé : aucun envoi ne part. Tu peux envoyer toi-même depuis chaque fiche." : "")
      : serveur ? "Ton agent Coach+ envoie depuis le serveur : pendant l’envoi, ton ordinateur et ton téléphone peuvent rester éteints."
      : relie() ? "Les agents partent dès que tu fais glisser une offre et travaillent dans Chrome sur ton ordinateur : laisse-le allumé avec Chrome ouvert."
      : chrome ? `Ton Claude dans Chrome passe à ${(chrome.heures || []).join(", ") || "l'heure que tu as choisie"} et postule depuis ton ordinateur : laisse-le allumé avec Chrome ouvert.`
      : proprio ? "Les agents passent toutes les heures (8h17-21h17) et travaillent dans Chrome sur ton ordinateur : laisse-le allumé avec Chrome ouvert." : "";
    return go + pauses + prep + lienHTML() + `<div class="row between" style="margin:4px 2px 8px"><h2 class="home-h" style="margin:0">Mes agents</h2><span class="home-more">${[run && run + " au travail", enAttente && enAttente + " en attente", enPauseN && enPauseN + " en pause", deCote && deCote + " mis de côté", ok && ok + " envoyée" + (ok > 1 ? "s" : "")].filter(Boolean).join(" · ")}</span></div>
      ${!stop && window.jobelloAgentOccupe?.() && window.jobelloCoachPlus?.() && window.jobelloArreterAgent ? `<div class="row" style="margin:0 2px 8px"><button type="button" class="small ghost danger" data-sw="arreter-agent">Arrêter mon agent</button></div>` : ""}
      <div class="ag-list">${L.slice(0, toutVoir ? L.length : 12).map((x) => `<div class="ag-it ${x.k}" ${x.id ? `data-open="${esc(x.id)}"` : x.prep ? `role="button" tabindex="0" data-dv="open" data-id="g:${esc(x.prep)}"` : ""}><span class="dot"></span><span class="t"><b>${esc(x.t || "Offre")}</b><span>${esc(x.s || "")}${x.prep ? ` · <i class="ag-pr" style="font-style:normal">${esc(x.d)}</i>` : x.d ? " · " + esc(x.d) : ""}</span></span><span class="st${x.prep ? " ag-ps" : ""}">${esc(x.st)}</span>${x.confier ? `<button type="button" class="small primary" data-sw="confier-file" data-url="${esc(x.confier)}">Confier</button>` : ""}${x.annuler ? `<button type="button" class="small ghost" data-sw="annuler" data-url="${esc(x.annuler)}">Annuler</button>` : ""}${x.reprendre ? `<button type="button" class="small" data-sw="reprendre" data-url="${esc(x.reprendre)}">Reprendre</button><button type="button" class="small ghost danger" data-sw="retirer" data-url="${esc(x.reprendre)}">Supprimer</button>` : ""}</div>`).join("")}</div>
      ${L.length > 12 ? `<button type="button" class="small ghost" data-sw="tout" style="width:100%">${toutVoir ? "Voir moins" : `Voir tout (${L.length})`}</button>` : ""}
      ${pc && !passFini() ? `<p class="ag-meta">${esc(pc)}</p>` : qui ? `<p class="ag-meta">${esc(qui)}</p>` : ""}
      ${caseOk}`;
  }
  /* ---------- Départ immédiat : relier le téléphone et l'ordi ---------- */
  const heure = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  function lienHTML() {
    if (lancerMode()) return lancerHTML();
    if (cpMoi() || !lien || !lien.disponible) return "";
    if (!relie()) return `<button type="button" class="ag-link" data-sw="lier"><span class="ic"><svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg></span><span class="tx"><b>Relier mon téléphone et mon ordi</b><small>Une seule fois : ensuite chaque offre gardée part tout de suite</small></span><span class="ch">›</span></button>`;
    const ko = lien.statut && lien.statut >= 400;
    const sub = ko ? "La clé ne marche plus : touche ici pour la remplacer" : lien.enCours ? "Les agents travaillent sur ton ordi en ce moment" : "Chaque offre gardée part tout de suite" + (lien.dernier ? " · dernier départ " + heure(lien.dernier) : "");
    return `<button type="button" class="ag-link on${ko ? " ko" : ""}" data-sw="lier"><span class="ic"><svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg></span><span class="tx"><b>Téléphone et ordi reliés</b><small>${esc(sub)}</small></span><span class="ch">›</span></button>`;
  }
  const tacheURL = () => lien && /^trig_[A-Za-z0-9]+$/.test(lien.tache || "") ? "https://claude.ai/code/routines/" + lien.tache : "https://claude.ai/code/routines";
  window.jobelloAgents = { tacheURL: () => tacheURL(), lancerMode: () => lancerMode(), occupe: () => occupe(), quand: (e) => quand(e), coachplus: (e) => cpCand(e) };
  /* Lancer les agents tout de suite : le bouton ⚡ ouvre la tâche Claude « Agents Jobello », où on touche « Exécuter maintenant » */
  const aEnvoyer = () => ready() && ((state.demandes?.liste || []).some((d) => d.auto && d.statut === "en_attente") || state.cands.some((c) => c.statut === "a_envoyer" && c.envoi && c.envoi.statut === "valide"));
  const lanceLe = () => +localStorage.getItem("jb-lance") || 0;
  function lancerHTML() {
    if (lien.enCours) return `<div class="ag-link run"><span class="ic"><svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg></span><span class="tx"><b>Tes agents sont au travail</b><small>Ils postulent sur ton ordinateur${lien.enCoursLe ? " depuis " + heure(lien.enCoursLe) : ""}</small></span></div>`;
    if (!aEnvoyer()) return "";
    const t = lanceLe(), recent = Date.now() - t < 4 * 60e3;
    return `<a class="ag-link${recent ? " on" : ""}" href="${tacheURL()}" target="_blank" rel="noopener" data-lancer><span class="ic"><svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg></span><span class="tx"><b>${recent ? "Lancement demandé à " + heure(t) : "Lancer mes agents maintenant"}</b><small>${recent ? "Les agents démarrent en une minute environ si tu as touché « Exécuter maintenant ». Sinon, touche ici." : "Sur la page qui s'ouvre, touche « Exécuter maintenant »"}</small></span><span class="ch">›</span></a>`;
  }
  function openLien() {
    const on = relie();
    openSheet(`<div class="sheet-head"><div style="min-width:0"><span class="label">Départ immédiat</span><h2>Relier mon téléphone et mon ordi</h2></div><button type="button" class="ghost" data-act="close">Fermer</button></div>
      <p>${on ? "C'est relié : chaque offre swipée à droite part tout de suite dans Chrome sur ton ordinateur, sans attendre l'heure. Pour changer de clé, refais les étapes ci-dessous." : "À faire une seule fois, sur ton ordinateur. Ensuite, chaque offre swipée à droite part tout de suite dans Chrome, sans attendre l'heure."}</p>
      <ol class="ag-steps">
        <li>Ouvre ta tâche Claude « Agents Jobello » : <a href="${tacheURL()}" target="_blank" rel="noopener">ouvrir la tâche</a></li>
        <li>Clique sur la petite flèche à côté de son nom, puis sur « Modifier ».</li>
        <li>Dans « Déclencheur », clique sur + puis sur « API ». Clique sur « Générer un token » et copie-le.</li>
        <li>Colle-le ici (Ctrl+V) :<input id="lien-tok" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-…"></li>
      </ol>
      <div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="primary" data-sw="lien-ok">Relier</button>${on ? `<button type="button" class="ghost" data-sw="lien-off">Couper le lien</button>` : ""}</div>
      <p class="ag-meta">Le jeton reste rangé dans le coffre de ta base Jobolino : l'appli ne le réaffiche jamais. Il sert seulement à réveiller tes agents.</p>`, "lien");
  }
  async function majLien() {
    if (!window.jobelloRpc) return;
    try { lien = await window.jobelloRpc("agents_status"); } catch (e) { return; }
    try { drawPanel(); } catch {}
  }
  async function lienAction(a) {
    try {
      if (a === "lien-ok") {
        const v = (document.getElementById("lien-tok")?.value || "").trim();
        if (!v) return toast("Colle d'abord le jeton");
        await window.jobelloRpc("agents_set_token", { p_token: v });
        closeSheet(); toast("C'est relié : chaque offre gardée part tout de suite sur ton ordi");
        await majLien(); reveil(true);
      } else if (a === "lien-off") {
        await window.jobelloRpc("agents_unlink");
        closeSheet(); toast("Lien coupé : les agents repassent toutes les heures"); await majLien();
      }
    } catch (e) { toast((e && e.message) || "Ça n'a pas marché : réessaie"); }
  }
  /* L'appli ouverte sur l'ordinateur réveille les agents s'il reste des candidatures en attente (ordi qui était éteint) */
  const surOrdi = () => !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) && matchMedia("(pointer: fine)").matches;
  async function reveil(force) {
    if (!relie() || !ready() || !surOrdi()) return;
    if (!aEnvoyer() || lien.enCours) return;
    const p = cfg.passage; if (!force && p && p.chrome === false && Date.now() - new Date(p.le).getTime() < 30 * 60e3) return;
    const last = +localStorage.getItem("jb-reveil") || 0; if (!force && Date.now() - last < 10 * 60e3) return;
    localStorage.setItem("jb-reveil", String(Date.now()));
    try { await window.jobelloRpc("agents_reveil"); setTimeout(majLien, 4000); } catch {}
  }

  function drawPanel() {
    const home = document.getElementById("v-accueil") || document.querySelector("#prep-panel")?.parentElement; if (!home) return;
    let p = document.getElementById("ag-panel");
    if (!p) { p = document.createElement("section"); p.id = "ag-panel"; p.className = "home-block"; const ref = document.getElementById("prep-panel"); if (ref) ref.before(p); else return; }
    p.innerHTML = ready() ? panelHTML() : "";
    // Le bloc « Dossiers demandés à Claude » ne montre pas les demandes confiées aux agents (elles sont ici)
    const pp = document.getElementById("prep-list");
    if (pp) { const autos = new Set((state.demandes?.liste || []).filter((d) => d.auto).map((d) => d.url)); if (autos.size) { pp.querySelectorAll(".prep-it").forEach((it) => { const a = it.querySelector("a[href]"); if (a && autos.has(a.getAttribute("href"))) it.remove(); }); const P = document.getElementById("prep-panel"); if (P && !pp.children.length) P.hidden = true; } }
    majDirect(); // « Voir en direct » revient sur la ligne de titre redessinée
  }

  window.jobelloDrawPanel = drawPanel; // de nouvelles offres arrivent : la carte « Fais glisser tes offres » suit (index.html)

  /* ---------- Les dossiers des agents : lien avec la candidature, validation, PDF à joindre ---------- */
  let busy = false;
  /* 25/12/2026 4e passe : la préparation des PDF (plusieurs secondes) réécrivait la fiche depuis sa copie d'avant : « Annuler
     l'envoi », « J'arrête » ou « envoyée » étaient effacés. Ici la fiche est relue au serveur juste avant d'écrire, et seuls les
     champs rendus par champs(version relue) sont changés ; null = on n'écrit rien. Renvoie true si c'est écrit. */
  async function surFiche(c, champs) {
    const f = { ...c }; noterBase(f); let ecrit = null;
    const id = await saveCand(f, { silencieux: true, sansSuite: true, si: (cur) => { const x = champs(cur); if (!x) return false; Object.assign(f, x); ecrit = x; return true; } });
    if (!id) return null; // écriture ratée (réseau)
    if (!ecrit) return false;
    Object.assign(c, ecrit); return true;
  }
  window.jobelloSurFiche = surFiche;
  /* 26/12/2026 : entreprise devenue exclue (au chargement, ou fiche / profil changés) : ses envois pas encore partis et ses
     demandes en file passent en pause, marqués « exclue ». Exclusion retirée : reproposés (« Reprendre »), jamais relancés seuls. */
  const OUVERTS = ["a_valider", "valide", "en_cours"];
  const aSuspendre = (c) => !!c && c.statut === "a_envoyer" && (OUVERTS.includes(c.envoi?.statut) || (c.envoi?.statut === "bloquee" && c.envoi.action === "claude")) && !!window.jobelloExclue?.(c);
  const demASuspendre = (d) => d.auto && ["en_attente", "en_preparation"].includes(d.statut) && !d.exclue && !(d.candidature && cand(d.candidature)) && !!exclueDem(d);
  let exBusy = false;
  async function accorderExclusions() {
    if (exBusy || !ready() || !state.profilVu) return; exBusy = true;
    try {
      let ecrit = false;
      for (const c of state.cands.filter(aSuspendre)) {
        const ok = await surFiche(c, (cur) => {
          if (!aSuspendre(cur)) return null;
          const le = new Date().toISOString(), { parArret: _r, ...e } = cur.envoi;
          return { envoi: { ...e, statut: "pause", exclue: true, avant: e.statut, pauseLe: le, annuleLe: le }, historique: [...(cur.historique || []), { date: todayISO(), texte: "Entreprise que tu as exclue : envoi mis en pause" }] };
        });
        if (ok) ecrit = true;
      }
      if ((state.demandes?.liste || []).some(demASuspendre)) await queue(async () => {
        const cur = (await relireListe("demandes/dossiers")) || { liste: [] };
        const liste = (cur.liste || []).map((d) => (demASuspendre(d) ? { ...d, pause: true, exclue: true, statut: d.statut === "en_attente" ? "pause" : d.statut } : d));
        const doc = { ...cur, liste }; await state.db.doc("demandes/dossiers").set(doc); state.demandes = doc; ecrit = true;
      });
      if (ecrit) { render(); if (editing?.id && sheetKind === "candsum") drawCandSum(); }
    } catch (e) {} // réseau : refait au prochain dessin (ou dans la minute)
    exBusy = false;
  }

  // encore à envoyer, avec un envoi (ou un mail de candidature) ouvert et sans PDF
  const attendPdf = (x) => x.statut === "a_envoyer" && !!x.envoi && (["valide", "a_valider", "en_cours"].includes(x.envoi.statut) || !!(x.mailCandidature && ["a_valider", "valide"].includes(x.mailCandidature.statut))) && !(x.envoi.fichiers || []).length;
  async function pdfDe(d) {
    const stored = d.assetId && d.pdfAJour !== false && !(d.dureesPerimees && !d.pdfGenere) && !(d.type !== "cv" && d.pdfGenere) && /\.pdf$/i.test(d.fichier || ".pdf");
    let blob = stored ? await fetch("/_blob/" + d.assetId).then((r) => r.ok ? r.blob() : null).catch(() => null) : null;
    if (!blob && (d.contenu || "").trim()) blob = await buildPdf(d);
    return blob;
  }
  const docsDe = (c) => {
    const dCv = c.cvAdapte ? state.docs.find((d) => d.id === c.cvAdapte) : state.docs.find((d) => d.id === c.cv), dL = c.lettre ? state.docs.find((d) => d.id === c.lettre) : null;
    return !dCv || (c.lettre && !dL) ? null : [["cv", dCv], ["lettre", dL]].filter(([, d]) => d); // les agents rédacteurs n'ont pas encore fini : jamais l'ancien CV à la place du CV adapté
  };
  async function fichiersDe(c, docs) {
    const fichiers = [];
    for (const [type, d] of docs) {
      try { const blob = await pdfDe(d); if (!blob) continue; const nom = docFileName(d); const url = await window.jobelloFileLink(`envois/${c.id}-${type}.pdf`, blob); fichiers.push({ type, nom, url }); } catch (e) {}
    }
    return fichiers;
  }
  // dossier prêt qui attend, dont le CV ou la lettre a été recalculé après ses PDF (jamais pendant qu'un agent le remplit)
  const aRefaire = (x) => x.statut === "a_envoyer" && ["valide", "a_valider"].includes(x.envoi?.statut) && !!(x.envoi.fichiers || []).length && !!x.envoi.fichiersLe
    && !!docsDe(x)?.some(([, d]) => d.dureesMaj && d.dureesMaj > x.envoi.fichiersLe);
  async function preparer() {
    if (busy || !ready() || !window.jobelloFileLink) return; busy = true;
    try {
      // 1. Les dossiers prêts d'une demande « agents » reçoivent leur suivi d'envoi
      for (const d of (state.demandes?.liste || []).filter((x) => x.auto && x.statut === "fait" && x.candidature)) {
        const c = cand(d.candidature); if (!c || c.envoi || c.statut !== "a_envoyer") continue;
        // annulée pendant que Claude préparait le dossier : la candidature arrive en pause, rien ne part
        const envoi = (d.pause && !d.exclue) || enPause(d.url) || enPause(c.lien) ? { statut: "pause", auto: true, demandeLe: d.demandeLe || "", pauseLe: new Date().toISOString() }
          : d.exclue || window.jobelloExclue?.(c) ? { statut: "pause", auto: true, exclue: true, demandeLe: d.demandeLe || "", pauseLe: new Date().toISOString() }
          : { statut: cfg.valider ? "a_valider" : "valide", auto: true, demandeLe: d.demandeLe || "", valideLe: cfg.valider ? "" : new Date().toISOString() };
        await surFiche(c, (cur) => (cur.statut === "a_envoyer" && !cur.envoi && !["pause", "stop"].includes(cur.decision) ? { envoi } : null));
      }
      // 2. Les PDF à joindre (CV adapté + lettre) : rangés dans tes fichiers, avec un lien temporaire pour l'agent
      // (aussi pendant qu'un agent remplit déjà le formulaire : les PDF partent dès que la lettre ET le CV adapté sont écrits)
      for (const c of state.cands.filter(attendPdf)) {
        const docs = docsDe(c); if (!docs) continue;
        const fichiers = await fichiersDe(c, docs);
        if (fichiers.length) await surFiche(c, (cur) => (attendPdf(cur) ? { envoi: { ...cur.envoi, fichiers, fichiersLe: new Date().toISOString() } } : null));
      }
      // 3. Les dossiers prêts dont une durée a changé : PDF refaits, puis remplacés d'un coup (l'état est revérifié)
      for (const c of state.cands.filter(aRefaire)) {
        const s = await relire(state.db.collection("candidatures").doc(c.id)); if (!s.exists || !aRefaire({ ...s.data(), id: c.id })) continue;
        const docs = docsDe(c), fichiers = await fichiersDe(c, docs);
        if (fichiers.length === docs.length) await surFiche(c, (cur) => (aRefaire({ ...cur, id: c.id }) ? { envoi: { ...cur.envoi, fichiers, fichiersLe: new Date().toISOString() } } : null));
      }
    } catch (e) {}
    busy = false;
  }

  /* ---------- Fiche d'une candidature suivie par les agents ---------- */
  /* Le site bloque l'agent (anti-robot, accès refusé…) : la personne finit en copiant-collant. */
  window.jobelloSiteProtege = (raison) => /robot|captcha|contr[ôo]le (d.)?acc[eè]s|acc[eè]s (refus|interdit)|interdit les agents|access denied|forbidden|\b403\b|protection|bloque l.agent/i.test(raison || "");
  /* 30/12/2026 (Tullio : « je peux pas les relancer, j'arrive pas à voir comment on fait ») : l'offre vient d'un site qui interdit les
     robots et l'agent ne l'a pas trouvée chez l'employeur. On ne garde que le constat (les consignes sont sur les boutons). */
  window.jobelloRaisonToi = (t) => String(t || "").replace(/ (Cherche « |Cherche l'offre|Ouvre le site |Ton CV et ta lettre sont prêts)[^]*$/, "").replace(/ : ton CV et ta lettre sont prêts[^]*$/, "").replace(/[.\s]+$/, "") + ".";
  const ici = {}; // candidature → adresse écrite ou relevée sur la fiche, gardée si elle se redessine
  document.addEventListener("input", (e) => { const id = e.target?.dataset?.agAdr; if (id) ici[id] = e.target.value; });
  function ouvrirOffre(id, url) {
    const garder = (u) => { try { if (SANS_ROBOT.test(new URL(u).hostname) || /(^|\.)(jooble\.org|adzuna\.(fr|com)|francetravail\.fr)$/.test(new URL(u).hostname)) return; } catch { return; }
      if (window.jobelloPageConfirmation?.(u)) { window.jobelloRetenirConfirmee?.(id, u); window.jobelloNoterConfirmation?.(id, u); return; }
      ici[id] = u; const i = document.querySelector(`#overlay [data-ag-adr="${CSS.escape(id)}"]`); if (i) i.value = u; };
    if (window.jobelloOuvrirPage) return window.jobelloOuvrirPage(url, garder);
    window.open(url, "_blank", "noopener");
  }
  // posé à chaque dessin de la fiche (pas seulement à l'ouverture) : « Pause ou arrêter » ou un enregistrement ne l'efface plus
  const _drawSum = drawCandSum;
  const etatFiche = (c) => [c.envoi?.statut || "", c.envoi?.parArret ? 1 : 0, window.jobelloAgentArrete?.() || ""].join("|");
  let ficheVue = "";
  function suivreFiche() {
    if (sheetKind !== "candsum" || !editing?.id) return;
    const c = cand(editing.id); if (!c || etatFiche(c) === ficheVue) return;
    const ov = $("#overlay"), intact = ov.__vals === undefined || valeursSheet() === ov.__vals;
    if (!intact) return; // une saisie en cours n'est pas effacée
    if (editing !== c) { editing.envoi = c.envoi; editing.historique = c.historique; }
    drawCandSum(); if (ov.__vals !== undefined) ov.__vals = valeursSheet();
  }
  drawCandSum = function () {
    const ouvertes = !!document.querySelector("#overlay .autres-choix[open]");
    const r = _drawSum.apply(this, arguments);
    try {
      const c = editing && editing.id ? cand(editing.id) || editing : null; if (!c || sheetKind !== "candsum") return r;
      ficheVue = etatFiche(c);
      // 26/12/2026 : entreprise exclue (employeur actuel…) : on le dit en haut de la fiche, aucun bouton d'envoi par l'agent
      const nomExclu = window.jobelloExclue?.(c);
      if (nomExclu && (c.statut === "a_envoyer" || c.envoi?.exclue)) {
        const sh0 = document.querySelector("#overlay .sheet .sheet-head"); if (!sh0) return r;
        const ouvert = aSuspendre(c), lancee = c.envoi?.exclue && c.envoi.avant === "en_cours" && !cpCand(c.envoi);
        const b = document.createElement("div"); b.className = "relance-box"; b.setAttribute("role", "alert");
        b.innerHTML = `<p style="margin:0"><b>C'est une entreprise que tu as exclue (${esc(nomExclu)}).</b> ${ouvert ? "Son envoi n'est pas encore arrêté : touche « Annuler l'envoi »." : lancee ? "Un agent remplissait déjà son formulaire sur ton ordinateur : il a pu aller au bout, vérifie. Elle ne repartira pas." : "Ton agent ne lui envoie rien."} Ne postule pas si tu ne veux pas qu'elle l'apprenne.</p>${ouvert ? `<div class="row"><button type="button" class="small primary" data-ag="pause" data-id="${esc(c.id)}">Annuler l'envoi</button></div>` : ""}`;
        sh0.after(b); return r;
      }
      // Coach+ : offre gardée d'un swipe dont le dossier se prépare encore (pas encore confiée à l'agent)
      const cpAttente = !c.envoi && !c.sansEnvoi && !window.jobelloJumelle?.(c) && !window.jobelloDejaSupprimee?.(c) && c.statut === "a_envoyer" && !!(window.jobelloCoachPlus && window.jobelloCoachPlus()) && ((c.coachplus && c.coachplus.auto) || !!(window.jobelloCoachPlusGarde && window.jobelloCoachPlusGarde(c.lien)));
      const e = c.envoi || (cpAttente ? { statut: "preparation" } : null);
      // 25/12/2026 4e passe : dossier « Préparer mon dossier » prêt : un abonné Coach+ peut le confier ensuite à son agent
      // en veille, rien ne la confie tout seul : le même bouton quand son dossier est prêt
      if (!e || (cpAttente && retenu() === "douce" && c.dossierPret && (c.cv || c.cvAdapte))) {
        const sh0 = document.querySelector("#overlay .sheet .sheet-head");
        if (sh0 && c.statut === "a_envoyer" && c.dossierPret && (c.cv || c.cvAdapte) && c.lien && !c.annonceNonLue && c.decision !== "pause" && c.decision !== "stop" && window.jobelloCoachPlus && window.jobelloCoachPlus() && !quotaVide() && !window.jobelloAgentArrete()) {
          const b = document.createElement("div"); b.className = "relance-box";
          b.innerHTML = `<div class="row"><button type="button" class="small primary" data-ag="confier" data-id="${esc(c.id)}">Confier à mon agent</button></div>`;
          sh0.after(b);
        }
        return r;
      }
      if (e.statut === "pause" && c.statut !== "a_envoyer") return r; // 25/12/2026 4e passe : statut changé à la main
      const sh = document.querySelector("#overlay .sheet .sheet-head"); if (!sh) return r;
      const box = document.createElement("div"); box.className = "relance-box";
      const go = lancerMode() && !occupe() && !cpCand(e), raison = (e.raison || "raison inconnue").replace(/[.\s]+$/, "");
      const cid = esc(c.id), lancer = (txt, extra) => `<a class="btn small primary" href="${tacheURL()}" target="_blank" rel="noopener" data-lancer ${extra || ""}>${txt}</a>`;
      const page = window.jobelloPageAFinir ? window.jobelloPageAFinir(e.page, c.lien) : /^https?:\/\//.test(e.page || "") ? e.page : "", site = page ? new URL(page).hostname.replace(/^www\./, "") : "le site";
      const ouvrir = page ? `<a class="btn small${e.statut === "bloquee" ? " primary" : ""}" href="${esc(page)}" target="_blank" rel="noopener">Ouvrir la page à finir ↗</a>` : "";
      const pj = (e.fichiers || []).filter((f) => f.url).map((f) => `<a class="btn small" href="${esc(f.url + (f.url.includes("?") ? "&" : "?") + "download=" + encodeURIComponent(f.nom || f.type + ".pdf"))}" target="_blank" rel="noopener">${f.type === "cv" ? '<svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg> CV' : '<svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg> Lettre'}</a>`).join("");
      const retry = (txt) => go ? lancer(txt, `data-agr="${cid}"`) : `<button type="button" class="small${e.action === "main" ? "" : " primary"}" data-ag="retry" data-id="${cid}">${txt.replace(" ⚡", "")}</button>`;
      const apres = go ? " Sur la page Claude qui s'ouvre, touche « Exécuter maintenant »." : "";
      /* 24/12/2026 (Tullio) : l'agent essaie toujours ; si le site le bloque (anti-robot, accès refusé…), on le dit et c'est la personne qui finit, en copiant-collant. */
      const protege = window.jobelloSiteProtege(raison);
      /* 26/12/2026 : agent Coach+ (sur le serveur) : ni ordinateur, ni Chrome, ni favori. Page gardée ouverte : « Faire l'étape » */
      const laMain = cpCand(e) && !!(window.jobelloMainOuverte?.(c.id) || window.jobelloEnFenetre?.(c.id));
      const quoi = e.action === "compte" || e.action === "connexion" || e.attente ? "de te connecter ou de créer un compte" : "une étape de ta part";
      const bloqueCp = laMain ? `Le site ${site} demande ${quoi}. Touche « Prendre la main » : tu le fais ici, puis il continue (ou tu finis tout toi-même).`
        : `Le site ${site} demande ${quoi}. Touche « Réessayer », ou termine-la toi-même : « Ouvrir la page à finir », envoie, puis « Je l'ai envoyée moi-même » (dans « Autres choix »).`;
      const etape = laMain ? `<button type="button" class="small primary" data-cpm="${cid}">Prendre la main</button>` : "";
      // 30/12/2026 (Tullio, Safran) : la page ouverte était une autre offre : l'agent repart de l'annonce, ou la personne dit que c'est la bonne
      const autreOffre = e.statut === "bloquee" && !!e.offreRefusee && !window.jobelloPasSur(e), pasSurE = window.jobelloPasSur(e);
      const chezEmployeur = e.statut === "bloquee" && !!e.parToi && cpCand(e) && !pasSurE;
      const proche = window.jobelloEstProche?.(e);
      const bloque = proche ? `${raison}. Rien n'est parti. Si c'est bien une autre offre, touche « Envoyer celle-ci aussi ».` : autreOffre ? `${raison}. Touche « Réessayer » : ton agent repart de l'annonce d'origine. Si c'était bien la bonne offre, touche « C'est la bonne offre », dans « Autres choix ».`
        : e.action === "inscription" ? `Le site ${site} crée ton compte avec ton CV et ta lettre. Touche « ${laMain ? "Prendre la main" : "Réessayer"} » : ton agent les joint, remplit le reste, puis te montre la page. Tu appuies toi-même sur le bouton du site (ou tu te connectes si tu as déjà un compte), puis il continue.`
        : laMain && e.statut === "bloquee" && !protege && !["mail", "navigateur", "compte", "connexion"].includes(e.action) ? `Ton agent s'est arrêté : ${raison}. Touche « Prendre la main » : tu débloques l'étape et il termine, ou tu finis tout toi-même.`
        : cpCand(e) && (e.action === "compte" || e.action === "connexion") ? bloqueCp
        : cpCand(e) && e.action === "main" && !protege ? `L'agent ne peut pas finir celle-ci tout seul : ${raison}. Ouvre la page, joins ton CV et ta lettre (boutons ci-dessous), envoie, puis touche « Je l'ai envoyée moi-même », dans « Autres choix ».`
        : {
        compte: `Le site ${site} demande de créer ton compte. L'agent a déjà rempli tes informations (nom, e-mail, téléphone, adresse…) dans l'onglet resté ouvert dans Chrome sur ton ordi. Toi, tu écris seulement ton mot de passe, tu coches les conditions et tu cliques sur « Créer un compte » (coche « Rester connecté » si on te le propose). Si l'onglet n'est plus là, touche « Ouvrir la page à finir » sur ton ordi, puis le favori « Remplir avec Jobolino ». Ensuite, touche « Réessayer » : l'agent reprend sur cette page, connecté, et envoie ta candidature.${apres}`,
        connexion: `Le site ${site} demande de te reconnecter. Sur ton ordi, touche « Ouvrir la page à finir », connecte-toi en cochant « Rester connecté », puis touche « Réessayer » : l'agent reprend sur cette page.${apres}`,
        mail: `Cette offre se postule uniquement par e-mail. Ton mail de candidature est prêt juste en dessous : relis-le et touche « ${window.jobelloIsOwner?.() || window.jobelloGmailEtat?.() !== "non" ? "Valider et envoyer" : "Ouvrir le mail prêt"} ». Rien ne part sans ton accord.`,
        main: protege
          ? `Le site ${site} ne veut pas : il a des protections qui empêchent l'agent d'opérer (${raison}). L'agent a essayé, c'est toi qui finis. Tout est prêt dans « Autres choix » : copie-colle ta lettre, ton message et tes infos sur le site, joins ton CV, envoie, puis touche « Je l'ai envoyée moi-même ».`
          : `L'agent ne peut pas finir celle-ci tout seul : ${raison}. Sur ton ordi, ouvre la page, joins ton CV et ta lettre (boutons ci-dessous), envoie, puis touche « Je l'ai envoyée moi-même », dans « Autres choix ».`
      }[e.action] || (go || (lancerMode() && !cpCand(e)) ? `L'agent a besoin de toi : ${raison}. ${page ? "Sur ton ordi, touche « Ouvrir la page à finir »" : "Va sur ce site dans Chrome sur ton ordi"} : fais ce qui manque (créer ton compte ou te reconnecter), puis touche « Réessayer ».${apres}` : `L'agent n'a pas pu finir : ${raison}. ${page ? "Ouvre la page à finir" : "Va sur le site"}, fais ce qui manque, puis touche « Réessayer », ou termine-la toi-même (« Autres choix »).`);
      // 25/12/2026 4e passe : agent arrêté ou veille douce : ne pas promettre un envoi qui n'aura pas lieu
      const arretCp = (cpCand(e) || e.statut === "preparation") && window.jobelloAgentArrete && window.jobelloAgentArrete();
      const retenue = arretCp && ["a_valider", "valide", "preparation"].includes(e.statut) ? "Ton agent est arrêté : cette candidature ne part pas. Tu peux le relancer depuis l'accueil."
        : e.statut === "preparation" && retenu() ? "Ton dossier se prépare. Tu es en veille : rien ne part tout seul. Une fois prêt, tu pourras la confier à ton agent depuis cette fiche." : "";
      const fini = passFini() && cpCand(e) && ["a_valider", "valide", "en_cours"].includes(e.statut) ? "Ton pass Coach+ est terminé : cette candidature ne part pas. Tu peux l'envoyer toi-même, avec « Postuler » plus bas." : "";
      const plein = quotaVide() && ["a_valider", "valide", "preparation"].includes(e.statut) && (cpCand(e) || e.statut === "preparation")
        ? "Tu as utilisé toutes les candidatures de ton pass : ton agent ne peut pas envoyer celle-ci. Tu peux l'envoyer toi-même, avec « Postuler » plus bas." : "";
      const pasSur = window.jobelloPasSur(e);
      const t = pasSur ? raison + ". Regarde tes mails (et les indésirables) pour voir si l'employeur a bien reçu ta candidature. Ne la refais pas avant." : fini || plein || retenue || { a_valider: "Les agents attendent ton OK pour envoyer cette candidature.",
        valide: (e.etape && /ordinateur|ordi\b/i.test(e.etape) && !cpCand(e) ? `Au dernier passage, ton ordinateur ne répondait pas. Laisse-le allumé avec Chrome ouvert : prochain essai vers ${nextSlot()}${lancerMode() && !occupe() ? ", ou touche « Lancer maintenant »" : ""}.` : (e.reprise ? "L'agent va reprendre sur la page où il s'était arrêté. " : "") + (attendOk(e) ? "Prête : ton agent Coach+ attend ton OK avant de l'envoyer." : cpCand(e) && retenu() && !e.parMain && !e.relanceLe ? "Prête, mais tu es en veille : rien ne part tout seul. Tu peux l'envoyer toi-même, avec « Postuler » plus bas." : cpCand(e) ? "Prête : ton agent Coach+ l'envoie depuis le serveur, tout de suite. Ton ordinateur peut rester éteint." : relie() ? "Prête : un agent l'envoie tout de suite si ton ordinateur est allumé avec Chrome ouvert." : occupe() ? "Prête : tes agents sont au travail sur ton ordi et la prennent pendant ce passage." : go ? `Prête : touche « Lancer maintenant » pour que tes agents l'envoient tout de suite, sinon elle partira au prochain passage (vers ${nextSlot()}).` : `Prête : un agent l'enverra au prochain passage (vers ${nextSlot()}).`)),
        en_cours: e.attente && cpCand(e) ? (laMain ? bloqueCp : `Le site ${site} demande ${quoi} : ton agent est arrêté à cette étape. Pour la finir toi-même : « Annuler l'envoi », puis « Postuler » plus bas.`) : e.attente ? `Ton agent attend que tu ${e.attente.action === "compte" ? "crées ton compte" : "te connectes"} sur ${e.attente.site || site}. Sur ton ordi, l'onglet est ouvert dans Chrome${e.attente.action === "compte" ? " avec tout rempli sauf le mot de passe" : " (Chrome remplit tes codes, coche « Rester connecté »)"}. Dès que c'est fait, il continue tout seul jusqu'à l'envoi : rien d'autre à toucher.` : e.reprise ? "Un agent reprend la candidature sur la page où il s'était arrêté." : "Un agent est en train de remplir le formulaire sur le site.",
        envoyee: `Envoyée${e.via === "toi" ? " par toi" : " par un agent"}${e.fin ? " le " + fmt(e.fin.slice(0, 10), { day: "numeric", month: "long" }) : ""}${e.via && e.via !== "toi" ? " via " + e.via : ""}.`,
        bloquee: e.action === "navigateur" || e.action === "claude" ? window.jobelloTexteNavigateur?.(e) + ". Si tu postules toi-même, touche d'abord « Annuler l'envoi »." : chezEmployeur ? window.jobelloRaisonToi(raison) + " Si tu as la page de l'offre chez l'employeur, donne-la à ton agent : il fait le reste. Sinon, il cherche encore une fois." : e.parToi ? raison + ". Joins ton CV et ta lettre sur la page de l'offre, envoie, puis touche « Je l'ai envoyée moi-même », dans « Autres choix »." : bloque,
        preparation: c.dossierPret && !c.cv && !c.cvAdapte && !aUnCV() ? "Il me manque ton CV : dès qu'il est enregistré, ton agent enverra la candidature." : "Ton dossier se prépare, puis ton agent enverra la candidature.",
        pause: laMain && ["inscription", "compte", "connexion"].includes(e.action) && !e.exclue ? "En pause : rien ne part. Le site demande un compte. Touche « Prendre la main » : tu te connectes ici (ou tu crées ton compte), puis ton agent termine." : e.exclue ? "Mise en pause quand tu avais exclu cette entreprise : elle ne part que si tu touches « Reprendre l'envoi »." : "Envoi annulé : rien ne part. Elle reste en pause ici tant que tu veux : tu peux la reprendre ou la supprimer." }[e.statut] || "";
      // 26/12/2026 (Tullio : un bouton = une utilité) : bloquée = une action selon le blocage, le reste sous « Autres choix »
      const bloquee = e.statut === "bloquee";
      let B = "", autres = "";
      // 27/12/2026 (relecture #312) : « pas sûr » (bloquée ou en pause) garde toujours une sortie : envoyée, vérifiée sans mail, supprimer
      const sortiesPasSur = `<button type="button" class="small ghost" data-ag="fait" data-id="${cid}">Je l'ai envoyée moi-même</button><button type="button" class="small ghost" data-ag="verifie" data-id="${cid}">J'ai vérifié : aucun mail, je pourrai la relancer</button>`;
      if (pasSur) autres = bloquee ? sortiesPasSur : "";
      else if (bloquee && e.action !== "mail") {
        const faite = `<button type="button" class="small ghost" data-ag="fait" data-id="${cid}">Je l'ai envoyée moi-même</button>`;
        const re = retry("Réessayer ⚡").replace(" primary", ""), aLaMain = e.parToi || e.action === "main", ouvre = e.parToi ? ouvrir.replace("à finir", "de l'offre") : ouvrir;
        const q = window.jobelloBloqueQuestion && window.jobelloBloqueQuestion(e); // la réponse se donne sur la fiche (reponses.js)
        if (e.action === "claude") autres = faite + pj; // attend ton Claude : « Annuler l'envoi » reste devant
        else if (proche) { B = retry("Envoyer celle-ci aussi").replace('class="small"', 'class="small primary"'); autres = ouvre.replace(" primary", "") + faite + pj; }
        else if (autreOffre) { B = retry("Réessayer").replace('class="small"', 'class="small primary"'); autres = `<a class="btn small" href="${esc(safeUrl(e.offreRefusee))}" target="_blank" rel="noopener">Voir la page refusée ↗</a><button type="button" class="small ghost" data-ag="bonne-offre" data-id="${cid}">C'est la bonne offre</button>` + faite + pj; }
        else if (chezEmployeur) {
          B = `<label style="display:block;width:100%;font-size:.875rem;font-weight:600">Page de l'offre chez l'employeur (facultatif)<input type="url" inputmode="url" autocapitalize="off" autocorrect="off" data-ag-adr="${cid}" value="${esc(ici[c.id] || "")}" placeholder="https://…" style="display:block;width:100%;box-sizing:border-box;margin-top:4px;font-size:16px"></label>`
            + `<button type="button" class="small primary" data-ag="relancer-ici" data-id="${cid}">Relancer l'agent</button>${page ? `<button type="button" class="small" data-ag="ouvrir-offre" data-id="${cid}" data-url="${esc(page)}">Ouvrir l'offre ↗</button>` : ""}`;
          autres = faite + pj;
        }
        else if (q) autres = ouvre.replace(" primary", "") + re + faite + pj;
        else if (laMain) { B = etape; autres = re + faite + pj; }
        else if (e.action === "inscription") { B = retry("Réessayer ⚡"); autres = ouvre.replace(" primary", "") + faite + pj; }
        else if (page) { B = ouvre + (aLaMain ? pj : ""); autres = (e.parToi ? "" : re) + faite + (aLaMain ? "" : pj); }
        else { B = e.parToi ? pj : retry("Réessayer ⚡").replace('class="small"', 'class="small primary"'); autres = faite + (e.parToi ? "" : pj); }
      }
      // 30/12/2026 (Tullio, MBDA) : déjà un compte sur ce site : l'agent repart par la connexion, jamais par l'inscription
      const compteDeja = cpCand(e) && !pasSur && !laMain && !e.dejaCompte && ["bloquee", "pause"].includes(e.statut) && ["inscription", "compte", "connexion"].includes(e.action) ? `<button type="button" class="small ghost" data-ag="deja-compte" data-id="${cid}">J'ai déjà un compte</button>` : "";
      if (bloquee) autres = compteDeja + autres;
      // 30/12/2026 (Tullio : Modifier, Abandonner, Enregistrer, pour chacune) : un seul bouton, avec « Annuler » pendant 6 s
      const laisser = bloquee && !pasSur && cpCand(e) && !["navigateur", "claude"].includes(e.action) ? `<button type="button" class="small ghost" data-ag="abandon" data-id="${cid}">Abandonner</button>` : "";
      const annuler = !pasSur && ["preparation", "a_valider", "valide", "en_cours", "bloquee"].includes(e.statut) ? `<button type="button" class="small ghost" data-ag="pause" data-id="${cid}">Annuler l'envoi</button>` : "";
      box.innerHTML = `<span class="lbl" style="font-weight:600"><svg class="jic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg> ${"Agents Jobolino"}</span><p style="margin:0">${esc(t)}</p>${window.jobelloReponsesHTML(e)}${e.statut === "preparation" && c.dossierPret && !c.cv && !c.cvAdapte && !aUnCV() ? `<div class="row" style="margin-top:8px"><button type="button" class="small primary" data-action="new-doc" data-type="cv">Ajouter mon CV</button></div>` : ""}
        <div class="row">${e.statut === "en_cours" && (e.attente || window.jobelloMainOuverte?.(c.id)) ? etape : ""}${(e.statut === "a_valider" || (attendOk(e) && !retenue)) && !plein ? `<button type="button" class="small primary" data-ag="ok" data-id="${cid}">Envoyer</button>` : ""}${e.statut === "valide" && go ? lancer("⚡ Lancer maintenant") : ""}${B}${bloquee && !["navigateur", "claude"].includes(e.action) ? laisser : annuler}${e.statut === "pause" && !pasSur ? `${laMain && !e.exclue ? etape : ""}<button type="button" class="small${laMain && !e.exclue ? "" : " primary"}" data-ag="reprendre" data-id="${cid}">Reprendre l'envoi</button>${compteDeja}<button type="button" class="small ghost danger" data-ag="suppr" data-id="${cid}">Supprimer</button>` : ""}${e.statut === "pause" && pasSur ? `${sortiesPasSur}<button type="button" class="small ghost danger" data-ag="suppr" data-id="${cid}">Supprimer</button>` : ""}</div>${bloquee ? `<details class="autres-choix"><summary>Autres choix</summary><div class="row">${autres}${e.action === "navigateur" || laisser ? "" : annuler}</div></details>` : ""}`;
      sh.after(box);
      if (bloquee) replier(box, ouvertes);
      // pas sûr : plus aucun bouton pour postuler de nouveau
      if (pasSur) sh.closest(".sheet").querySelectorAll('.apply-box, .fiche-acts [data-act="go-post"]').forEach((x) => x.remove());
    } catch (err) {}
    return r;
  };
  // « Postuler » à la main et « Pause ou arrêter » rejoignent « Autres choix » ; « Je l'ai envoyée moi-même » y est le seul « c'est envoyé »
  function replier(box, ouvertes) {
    const d = box.querySelector(".autres-choix"), sheet = box.closest(".sheet"); if (!d || !sheet) return;
    sheet.querySelector('.fiche-acts [data-act="go-post"]')?.remove();
    const stop = sheet.querySelector('.fiche-acts [data-act="go-stop"]'), panneau = sheet.querySelector("#stop-box"), post = sheet.querySelector(".apply-box");
    if (stop) d.querySelector(".row").appendChild(stop);
    if (panneau) d.appendChild(panneau);
    if (post) { post.querySelectorAll('[data-act="ap-sent"]').forEach((b) => { const li = b.closest("li"); if (li && /C.est envoyé \?/.test(li.textContent)) li.remove(); else b.remove(); }); d.appendChild(post); }
    d.open = ouvertes || !!panneau;
  }

  // lance = « Réessayer ⚡ » : la page de la tâche Claude s'ouvre en même temps (lien), la fiche repasse en « valide »
  let pourMain = false; // « Prendre la main » : l'agent relancé donne sa page dès qu'elle est ouverte (envoi.mainLe, lu par le serveur)
  const agEnCours = new Set(); // deux appuis de suite : le 2e ne fait rien
  async function agAction(a, id, lance, btn, adresse, repondu) {
    if (agEnCours.has(id)) return;
    agEnCours.add(id); try { return await agAction0(a, id, lance, btn, adresse, repondu); } finally { agEnCours.delete(id); }
  }
  // repondu : la personne vient de dire « non, je ne l'ai pas envoyée »
  async function agAction0(a, id, lance, btn, adresse, repondu) {
    const c = cand(id); if (!c) return;
    if (a === "confier") {
      const proche = window.jobelloProche?.(c) || "", meme = window.jobelloJumelle?.(c, false, true);
      if (meme) { toast(`Pas confiée : cette offre est déjà dans tes candidatures (« ${meme.poste || "Offre"}${meme.entreprise ? " · " + meme.entreprise : ""} »).`); return; }
      if (!confirm(`${proche ? proche.replace(/\.$/, "") + ". Est-ce bien une autre offre ? Sinon, l'employeur recevrait deux fois ta candidature. " : ""}Confier cette candidature à ton agent Coach+ ? ${cfg.valider ? "Il attendra ton OK avant de l'envoyer" : "Il l'enverra"}${c.entreprise ? " à " + c.entreprise : ""}, avec ton CV et ta lettre.`)) return;
      if (btn) btn.disabled = true;
      if (await window.jobelloConfierAgent(id, !!proche)) { closeSheet(); render(); preparer(); }
      else { if (btn) btn.disabled = false; if (!window.jobelloAgentArrete()) toast("Pas confiée : un envoi existe déjà pour cette offre, ou elle est en pause."); }
      return;
    }
    if (!c.envoi && a !== "pause") return;
    if (["ok", "retry", "reprendre", "deja-compte", "bonne-offre"].includes(a)) {
      let d = null; try { const s = await relire(state.db.collection("candidatures").doc(id)); d = s.exists ? s.data() : null; } catch { toast("Pas enregistré : vérifie ta connexion"); return; }
      const memeEtat = !!d && d.statut === c.statut && d.envoi?.statut === c.envoi.statut && window.jobelloPasSur(d.envoi) === window.jobelloPasSur(c.envoi);
      if (d) window.jobelloFicheRelue?.(id, d);
      if (!memeEtat) { toast(CHANGE); render(); return; }
    }
    if (a === "pause" && c.envoi && c.envoi.statut === "pause") return; // 2e toucher : déjà en pause, rien à réécrire
    // agent arrêté : « Envoyer », « Réessayer », « Reprendre » ne remettent rien en route
    if (["ok", "retry", "reprendre"].includes(a) && window.jobelloRefusArret && window.jobelloRefusArret(c.envoi)) return;
    if (["ok", "retry", "reprendre"].includes(a) && window.jobelloExclue?.(c)) { toast("C'est une entreprise que tu as exclue : rien ne part."); return; }
    // 26/12/2026 (Sodern) : page de confirmation atteinte : on redemande, et l'agent ne repart JAMAIS de cette page
    const dejaCompte = a === "deja-compte"; if (dejaCompte) a = c.envoi.statut === "pause" ? "reprendre" : "retry";
    const bonneOffre = a === "bonne-offre"; if (bonneOffre) { a = "retry"; adresse = c.envoi.offreRefusee; if (!adresse) return; }
    const relance = a === "retry" || a === "reprendre";
    if (relance && window.jobelloConfirmee?.(c) && !confirm("On dirait que ta candidature est déjà partie (page de confirmation). Relancer quand même l'agent ? Seulement si elle n'est PAS partie.")) return;
    if (relance && c.envoi.priseLe && !repondu && !confirm("Tu avais ouvert le site pour finir toi-même. Tu ne l'as PAS envoyée ? OK : ton agent la reprend. Sinon, touche Annuler : rien ne part.")) return;
    const proche = (relance || a === "ok") && window.jobelloProche?.(c);
    if (proche && !confirm(proche.replace(/\.$/, "") + ". Est-ce bien une autre offre ? OK : ton agent envoie celle-ci aussi.")) return;
    if (proche) c.envoi = { ...c.envoi, autreOffre: true };
    const propre = (u) => (u && !window.jobelloPageConfirmation?.(u) ? u : "");
    if (a === "suppr") {
      if (btn && btn.dataset.confirm !== "1") { btn.dataset.confirm = "1"; btn.textContent = "Confirmer la suppression"; return; }
      try { await supprimerCand(c.id); if (c.lien) notePause(c.lien, false).catch(() => {}); closeSheet(); render(); } catch (e) { toast(e && e.copie ? e.message : "Suppression refusée"); }
      return;
    }
    // « pas sûr » levé par la personne après avoir regardé ses mails : la relance redevient possible
    if (a === "verifie") { c.envoi = { ...c.envoi, verifie: new Date().toISOString(), etat: "pas_parti" }; if (await saveCand(c)) { toast("Noté : tu peux maintenant la relancer."); render(); } return; }
    if (["ok", "retry", "reprendre"].includes(a) && window.jobelloPasSur(c.envoi)) { toast("Pas sûr qu'elle soit partie : regarde tes mails, je ne la renvoie pas."); return; }
    const avant = c.envoi ? c.envoi.statut : "";
    let change = false; // changée pendant l'enregistrement (l'agent, l'autre appareil) : rien n'est écrit
    const enregistrer = () => saveCand(c, ["ok", "retry", "reprendre"].includes(a) ? { si: (cur) => !(change = !window.jobelloPeutRepartir(cur, avant)) } : {});
    // 25/12/2026 (audit externe) : si l'enregistrement échoue (coupure), la fiche reprend son état d'avant au lieu d'afficher « envoyée »
    const copie = structuredClone(c), remettre = () => { Object.keys(c).forEach((k) => delete c[k]); Object.assign(c, copie); try { render(); } catch {} };
    if (["ok", "retry", "reprendre"].includes(a)) { c.decision = "continuer"; c.ouiLe = new Date().toISOString(); accepter([c.lien]); if (c.sansEnvoi) c.sansEnvoi = false; } // 25/12/2026 4e passe : relancée à la main
    // 26/12/2026 : adresse collée par la personne : l'agent repartira de cette page (l'ancienne est gardée)
    if ((a === "retry" || a === "reprendre") && adresse) {
      c.lienOrigine = c.lienOrigine || c.lienPostuler || c.lien || "";
      c.lienPostuler = adresse;
      c.envoi = { ...c.envoi, page: adresse, reprise: adresse, parToi: false, ...(bonneOffre ? { offreConfirmee: adresse } : {}) };
      c.historique = [...(c.historique || []), { date: todayISO(), texte: (bonneOffre ? "Tu as confirmé que c'est la bonne offre : agent relancé à partir de " : "Agent relancé à partir de ") + new URL(adresse).hostname.replace(/^www\./, "") }];
    }
    if (relance) {
      if (c.lienPostuler && !propre(c.lienPostuler)) c.lienPostuler = propre(c.lienOrigine);
      if (c.envoi && c.envoi.lienOffre && !propre(c.envoi.lienOffre)) c.envoi.lienOffre = propre(c.lienPostuler) || propre(c.lien);
      if (c.envoi && c.envoi.confirmeePage) c.envoi = { ...c.envoi, confirmeePage: "", confirmeeLe: "" };
    }
    // Annuler l'envoi : la candidature passe en pause (l'agent du serveur s'arrête à sa prochaine étape s'il travaillait dessus)
    if (a === "pause") {
      const le = new Date().toISOString(); // annuleLe : date que la garde de synchro Coach+ compare (synchro-coachplus-garde.sql)
      const { parArret: _r, ...avantPause } = c.envoi || {};
      c.envoi = { ...avantPause, statut: "pause", auto: true, avant: avant || "preparation", pauseLe: le, annuleLe: le };
      c.historique = [...(c.historique || []), { date: todayISO(), texte: "Envoi annulé par toi (en pause)" }];
    }
    if (a === "reprendre") {
      const { avant: _a, pauseLe: _p, parArret: _r, exclue: _x, horsFiche: _h, priseLe: _l, ...e } = c.envoi;
      if (_x || _h) delete e.raison;
      c.historique = [...(c.historique || []), { date: todayISO(), texte: "Envoi repris" }];
      // Coach+ sans consigne : on rend la candidature à coachplus.js, qui la confie de nouveau à l'agent
      if (window.jobelloCoachPlus && window.jobelloCoachPlus() && !e.consigne) c.envoi = null;
      else c.envoi = { ...e, statut: cfg.valider ? "a_valider" : "valide", valideLe: cfg.valider ? "" : new Date().toISOString(), reprise: propre(e.page) || propre(e.reprise), relanceLe: new Date().toISOString() };
      // 25/12/2026 4e passe : sans consigne, on la confie tout de suite (sinon, en veille, elle était effacée sans repartir)
      if (!c.envoi) {
        if (c.lien) try { await notePause(c.lien, false); } catch {}
        if (!(await enregistrer())) return remettre();
        if (change) { remettre(); toast(CHANGE); return; }
        window.jobelloRetenirConfirmee?.(c.id, "");
        const confiee = await window.jobelloConfierAgent(c.id, !!proche);
        const double = !!window.jobelloJumelle?.(c, false, true);
        if (!confiee) toast(double ? "Pas confiée : un envoi existe déjà pour cette offre." : retenu() ? "Envoi repris, mais pas encore confié : quand le dossier est prêt, touche « Confier à mon agent » sur cette fiche." : "Envoi repris : ton agent l'enverra quand le dossier sera prêt.");
        else if (cfg.valider) toast("Envoi repris : il attend ton OK (bouton « Envoyer » sur la fiche)");
        closeSheet(); render(); preparer(); return;
      }
      if (c.lien) notePause(c.lien, false).catch(() => {});
    }
    if (a === "ok") c.envoi = { ...c.envoi, statut: "valide", valideLe: new Date().toISOString() };
    // Réessayer : on GARDE la page où l'agent s'est arrêté (reprise) : l'agent repart de là, pas de l'annonce.
    if (a === "retry") c.envoi = { ...c.envoi, statut: "valide", reprise: propre(c.envoi.page) || propre(c.envoi.reprise), relanceLe: new Date().toISOString(), essais: (c.envoi.essais || 0) + 1 };
    // « Mon Claude postule » allumé : elle attend le Claude de la personne, pas le serveur (coachplus.js)
    if (["ok", "retry", "reprendre"].includes(a) && window.jobelloVersClaude) c.envoi = window.jobelloVersClaude(c.envoi);
    // 30/12/2026 : CV ou lettre refaits depuis les PDF préparés (annonce enfin lue…) : les anciens PDF ne partent pas, ils sont refaits
    if (["ok", "retry", "reprendre"].includes(a) && (c.envoi?.fichiers || []).length) {
      const joints = [c.cvAdapte || c.cv, c.lettre].filter(Boolean).map((i) => state.docs.find((d) => d.id === i)).filter(Boolean);
      if (joints.some((d) => new Date(d.updatedAt || d.createdAt || 0) > new Date(c.envoi.fichiersLe || 0))) c.envoi = { ...c.envoi, fichiers: [], fichiersLe: "" };
    }
    // 25/12/2026 4e passe : demandé à la main (le serveur ne le retient ni en veille ni pour le « dernier OK »)
    if (["ok", "retry", "reprendre"].includes(a) && c.envoi) { c.envoi.parMain = true; if (pourMain) c.envoi.mainLe = new Date().toISOString(); else delete c.envoi.mainLe; }
    if (dejaCompte && c.envoi) { c.envoi.dejaCompte = new Date().toISOString(); c.historique = [...(c.historique || []), { date: todayISO(), texte: "Tu as déjà un compte sur ce site : ton agent passe par la connexion" }]; }
    if (relance && c.envoi) { delete c.envoi.offreRefusee; delete c.envoi.priseLe; }
    if (relance && c.envoi) delete c.envoi.relaisLe; // relancée : le serveur peut de nouveau garder la page d'inscription ouverte
    if (a === "fait") {
      const d = todayISO(); c.statut = "envoyee"; c.dateEnvoi = d; c.prochaineRelance = addDays(d, 7);
      c.historique = [...(c.historique || []), { date: d, texte: "Candidature envoyée par toi" + (c.envoi.page ? " sur " + new URL(c.envoi.page).hostname.replace(/^www\./, "") : "") }];
      c.envoi = { ...c.envoi, statut: "envoyee", fin: new Date().toISOString(), via: "toi" };
    }
    if (a === "stop") c.envoi = { ...c.envoi, statut: "annulee", auto: false, annuleLe: new Date().toISOString() };
    const ecrite = await enregistrer();
    if (change) { remettre(); toast(CHANGE); return; }
    if (ecrite) {
      if (relance) window.jobelloRetenirConfirmee?.(id, "");
      if ((cpCand(c.envoi) || (!c.envoi && window.jobelloCoachPlus && window.jobelloCoachPlus())) && (a === "ok" || a === "retry" || a === "reprendre")) { if (!pourMain) toast(c.envoi && c.envoi.statut === "a_valider" ? "Envoi repris : il attend ton OK (bouton « Envoyer » sur la fiche)" : "C'est noté : ton agent Coach+ s'en occupe depuis le serveur, rien d'autre à faire"); closeSheet(); render(); preparer(); return; }
      toast(a === "pause" ? (avant === "en_cours" ? (cpCand(c.envoi) ? "Envoi annulé : ton agent Coach+ s'arrête à sa prochaine étape. Elle reste en pause." : "Envoi annulé : l'agent qui remplit déjà le formulaire sur ton ordi peut aller au bout, mais elle ne repartira plus. Elle reste en pause.") : "Envoi annulé : rien ne part. Elle reste en pause.") : a === "fait" ? "Bravo, elle est envoyée. Je te rappelle de relancer dans 7 jours." : a === "stop" ? "D'accord, les agents n'y touchent plus" : relie() ? "C'est parti : un agent l'envoie tout de suite" : lance ? "C'est noté : sur la page Claude, touche « Exécuter maintenant »" : occupe() ? "C'est noté : ton agent la reprend dans ce passage, rien d'autre à faire" : lancerMode() ? "C'est noté : touche ⚡ « Lancer mes agents maintenant »" : `Les agents l'enverront vers ${nextSlot()}`);
      closeSheet(); render(); preparer();
      if (lancerMode() && !lance && !["stop", "fait", "pause"].includes(a)) setTimeout(() => { try { drawPanel(); document.getElementById("ag-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }); } catch {} }, 300);
    } else remettre();
  }

  // La candidature passe dans les archives, comme « Modifier, Abandonnée, Enregistrer ». Relue avant : l'agent a pu la reprendre entre-temps.
  async function abandonner(id, btn) {
    const changer = async (attendu, statut, texte) => {
      const s = await relire(state.db.collection("candidatures").doc(id)), d = s.exists ? s.data() : null, c = cand(id);
      if (!c || !d || d.statut !== attendu || (attendu === "a_envoyer" && d.envoi?.statut !== "bloquee")) { toast("Cette candidature a changé entre-temps : regarde sa fiche."); return false; }
      const avant = structuredClone(c);
      c.envoi = d.envoi; c.statut = statut; c.historique = [...(d.historique || []), { date: todayISO(), texte }];
      if (await saveCand(c)) { render(); return true; }
      Object.keys(c).forEach((k) => delete c[k]); Object.assign(c, avant); return false;
    };
    btn.disabled = true;
    try {
      if (!(await changer("a_envoyer", "abandon", "Abandonnée par toi"))) { btn.disabled = false; return; }
      closeSheet(); toastAnnuler("Abandonnée, rien ne part", () => changer("abandon", "a_envoyer", "Reprise par toi").catch(() => toast("Pas enregistré : vérifie ta connexion")));
    } catch { btn.disabled = false; toast("Pas enregistré : vérifie ta connexion"); }
  }

  /* 26/12/2026 : boutons de la fenêtre « À toi » (direct.js) quand l'agent est bloqué : "fait" (envoyée par la personne)
     ou "retry" (relancer). Renvoie vrai si c'est enregistré. Un seul clic, et la fiche est relue avant : rien ne part deux fois. */
  // même liste que le serveur (agents-serveur/src/navigateur.mjs)
  const SANS_ROBOT = /(^|\.)(indeed|glassdoor|monster|linkedin)\.((com|co)(\.[a-z]{2})?|[a-z]{2})$|(^|\.)(hellowork|meteojob|jobteaser|welcometothejungle)\.(com|fr)$|(^|\.)(apec|cadremploi)\.fr$|(^|\.)lnkd\.in$/i;
  const enBouton = new Set();
  /* 26/12/2026 : « Prendre la main sur le site » (direct.js) : même pause que « Annuler l'envoi ». Vrai seulement si la base
     la confirme (le serveur la relit avant chaque clic) : sinon le site ne s'ouvre pas, rien ne part deux fois. */
  window.jobelloPauseSite = async (id, prise = true) => {
    if (enBouton.has(id) || !cand(id)) return false;
    enBouton.add(id);
    try {
      const lue = async () => { const s = await relire(state.db.collection("candidatures").doc(id)); return s.exists ? s.data() : null; };
      let d = await lue();
      if (!d || d.statut !== "a_envoyer" || !d.envoi || !["en_cours", "valide", "a_valider", "bloquee", "pause"].includes(d.envoi.statut)) { toast("Cette candidature a changé entre-temps : regarde sa fiche."); return false; }
      if (d.envoi.statut !== "pause") {
        const c = cand(id); c.envoi = d.envoi; // la fiche de l'appli peut être en retard sur celle de l'agent
        await agAction("pause", id);
        d = await lue();
      }
      // elle va peut-être envoyer elle-même : avant toute reprise, « Tu ne l'as pas envoyée ? » (agAction)
      if (prise && d?.envoi?.statut === "pause") { const c = cand(id); await surFiche(c, (cur) => (cur.envoi?.statut === "pause" ? { envoi: { ...cur.envoi, priseLe: new Date().toISOString() } } : null)); d = await lue(); }
      const ok = !!d && d.statut === "a_envoyer" && d.envoi?.statut === "pause";
      toast(ok ? "Ton agent s'arrête à sa prochaine étape." : "Pas mis en pause : le site ne s'ouvre pas. Vérifie ta connexion et réessaie.");
      return ok;
    } catch { toast("Pas mis en pause : vérifie ta connexion"); return false; } finally { enBouton.delete(id); }
  };
  /* 26/12/2026 (Sodern) : la vue intégrée a atteint une page de confirmation : noté sur la fiche (bloquée ou en pause
     seulement, jamais pendant qu'un agent travaille). Le serveur ne relancera pas l'agent dessus. */
  window.jobelloNoterConfirmation = async (id, url) => {
    try {
      const s = await relire(state.db.collection("candidatures").doc(id)), d = s.exists ? s.data() : null, c = cand(id);
      if (!c || !d || d.statut !== "a_envoyer" || !["bloquee", "pause"].includes(d.envoi?.statut) || d.envoi.confirmeePage === url) return;
      c.envoi = { ...d.envoi, confirmeeLe: new Date().toISOString(), confirmeePage: url };
      await saveCand(c);
    } catch {} // la mémoire du téléphone suffit
  };
  /* 30/12/2026 : la fenêtre « Prendre la main » (la-main.js) quand l'agent est arrêté : il repart et rend sa page tout de suite
     (tout = vrai), ou d'abord prépare l'étape (inscription). Vrai si un agent s'en occupe ou va s'en occuper. */
  window.jobelloRouvrirPage = async (id, tout) => {
    if (enBouton.has(id) || !cand(id)) return false;
    enBouton.add(id);
    try {
      const lue = async () => { const s = await relire(state.db.collection("candidatures").doc(id)); return s.exists ? s.data() : null; };
      let d = await lue();
      if (!d || d.statut !== "a_envoyer" || !d.envoi) return false;
      if (["en_cours", "valide"].includes(d.envoi.statut)) return true;
      if (!["bloquee", "pause", "a_valider"].includes(d.envoi.statut) || !cpCand(d.envoi) || window.jobelloPasSur(d.envoi)) return false;
      cand(id).envoi = d.envoi; pourMain = !!tout;
      await agAction(d.envoi.statut === "pause" ? "reprendre" : d.envoi.statut === "bloquee" ? "retry" : "ok", id);
      d = await lue();
      // « valider avant d'envoyer » : la personne est devant, elle prend la main elle-même
      if (d?.envoi?.statut === "a_valider" && tout) { cand(id).envoi = d.envoi; await agAction("ok", id); d = await lue(); }
      return ["valide", "en_cours"].includes(d?.envoi?.statut);
    } catch { return false; } finally { pourMain = false; enBouton.delete(id); }
  };
  window.jobelloApresBlocage = async (a, id, saisie, apresPause) => {
    if (enBouton.has(id) || !cand(id)) return false;
    enBouton.add(id);
    try {
      let adresse = String((a === "retry" && saisie) || "").trim();
      const attendu = apresPause ? "pause" : "bloquee"; // « apresPause » : la personne a pris la main sur le site
      if (adresse) {
        let u = null; try { u = /^https?:\/\/\S+$/i.test(adresse) ? new URL(adresse) : null; } catch {}
        if (!u) { toast("Cette adresse n'est pas valable : elle doit commencer par https://"); return false; }
        if (SANS_ROBOT.test(u.hostname.replace(/\.+$/, ""))) { toast("Ce site n'accepte pas les robots : colle l'adresse du site de l'employeur, ou laisse vide."); return false; }
        adresse = u.href;
        if (window.jobelloPageConfirmation?.(adresse)) { // collée à la main : ce n'est pas une page d'où repartir
          window.jobelloRetenirConfirmee?.(id, adresse); window.jobelloNoterConfirmation(id, adresse); window.jobelloDirectMaj?.();
          toast("C'est une page de confirmation : ta candidature semble partie. Touche « J'ai envoyé moi-même »."); return false;
        }
      }
      let d = null; try { const s = await relire(state.db.collection("candidatures").doc(id)); d = s.exists ? s.data() : null; } catch { toast("Pas enregistré : vérifie ta connexion"); return false; }
      if (!d || d.statut !== "a_envoyer" || !d.envoi || d.envoi.statut !== attendu || (a === "retry" && window.jobelloPasSur(d.envoi))) { if (d) window.jobelloFicheRelue?.(id, d); toast(CHANGE); return false; }
      if (apresPause) cand(id).envoi = d.envoi;
      await agAction(apresPause && a === "retry" ? "reprendre" : a, id, false, null, adresse, true);
      const c = cand(id);
      return !!c && (a === "fait" ? c.statut === "envoyee" : !c.envoi || c.envoi.statut !== attendu);
    } finally { enBouton.delete(id); }
  };

  /* ---------- Branchements ---------- */
  document.addEventListener("click", (e) => {
    const s = e.target.closest && e.target.closest("[data-sw],[data-ag]"); if (!s) return;
    if (s.dataset.ag === "ouvrir-offre") { e.preventDefault(); e.stopPropagation(); return ouvrirOffre(s.dataset.id, s.dataset.url); }
    if (s.dataset.ag === "relancer-ici") { e.preventDefault(); e.stopPropagation(); s.disabled = true; const id = s.dataset.id;
      return window.jobelloApresBlocage("retry", id, ici[id] || "").then((ok) => { if (ok) delete ici[id]; else s.disabled = false; }, () => { s.disabled = false; }); }
    if (s.dataset.ag === "abandon") { e.preventDefault(); e.stopPropagation(); return abandonner(s.dataset.id, s); }
    if (s.dataset.ag) { e.preventDefault(); e.stopPropagation(); return agAction(s.dataset.ag, s.dataset.id, false, s); }
    const a = s.dataset.sw; if (a === "valider") return; e.preventDefault(); e.stopPropagation();
    // jugement du 23/12/2026 : sans fiche, l'écran vide menait à un cul-de-sac
    if (a === "cv") { closeDeck(); openDoc(null, "cv"); return; }
    if (a === "fiche") { closeDeck(); setTimeout(() => window.jobelloFiche && window.jobelloFiche(0), 200); return; }
    if (a === "lier") return openLien();
    if (a === "lien-ok" || a === "lien-off") return lienAction(a);
    if (a === "open") return openDeck();
    if (a === "employeur") return window.jobelloOuvrirPage ? window.jobelloOuvrirPage(s.dataset.url) : void window.open(s.dataset.url, "_blank", "noopener");
    if (a === "direct") { closeDeck(); if (window.jobelloDirect) window.jobelloDirect(); return; }
    if (a === "plustard") {
      const rendues = deck ? deck.garde.slice() : []; if (deck) deck.oui = 0; closeDeck();
      const revient = "D'accord : ces offres reviendront dans ton prochain tri";
      if (!rendues.length) return toast(revient);
      return rendreAuTri(rendues).then((l) => (l.length ? direLong(direAilleurs(l, rendues.length)) : toast(revient))).catch(() => toast("Pas enregistré : vérifie ta connexion"));
    }
    if (a === "rien") return neRienEnvoyer();
    if (a === "mesagents" || (a === "close" && deck && deck.lance && !deck.list[deck.i])) { closeDeck(); if (window.jobelloDirect) window.jobelloDirect(); return; }
    if (a === "close" && deck && deck.garde && deck.garde.length && parRelais()) return preparerGardees();
    if (a === "close") { const vers = deck && deck.oui; closeDeck(); if (vers) document.getElementById("ag-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (a === "accepter") return window.jobelloIA?.demander().then((oui) => { if (!oui) return; if (deck) drawDeck(); return reprendreGardees(true); });
    if (a === "rejouer") { if (deck) { deck.rate = false; return preparerGardees(true).then(() => { if (deck && !deck.rate) drawDeck(); }); } return; }
    if (a === "preparer") return preparerGardees();
    if (a === "gardees") return reprendreGardees(true);
    if (a === "confier-file") { // ancienne file Claude → agent Coach+ : gardée d'abord, retirée ensuite (rien ne se perd si le réseau coupe)
      const d = (state.demandes?.liste || []).find((x) => x.url === s.dataset.url); if (!d || !d.offre) return;
      if (exclueDem(d)) return toast("C'est une entreprise que tu as exclue : rien ne part.");
      s.disabled = true;
      return noterGardees([{ ...d.offre, url: d.url, langue: d.langue || "" }], !!retenu()).then(() => retirerDemande(d.url)).then(() => { drawPanel(); return reprendreGardees(true); }).catch(() => { s.disabled = false; toast("Pas enregistré : vérifie ta connexion"); });
    }
    if (a === "tout") { toutVoir = !toutVoir; return drawPanel(); }
    if (a === "arreter-agent") { if (window.jbTropTot?.("arreter")) return; return Promise.resolve(window.jobelloArreterAgent?.()).then(() => drawPanel()); }
    if (a === "relancer-pauses") {
      const L = state.cands.filter(window.jobelloReprenable); if (!L.length) return drawPanel();
      const noms = L.slice(0, 6).map((c) => c.entreprise || c.poste || "Offre").join(", ") + (L.length > 6 ? "…" : "");
      if (!confirm(`Reprendre ${L.length > 1 ? `les ${L.length} envois` : "l'envoi"} en pause (${noms}) ? ${cfg.valider ? "Ton agent attendra ton OK avant chaque envoi." : L.length > 1 ? "Ils repartent chez les employeurs." : "Il repart chez l'employeur."}${L.length > 1 ? " Pour n'en reprendre que certains : « Annuler », puis touche une candidature et « Reprendre l'envoi »." : ""}`)) return;
      s.disabled = true; return (async () => { for (const c of L) if (window.jobelloReprenable(c)) await agAction("reprendre", c.id); drawPanel(); })();
    }
    if (a === "retirer") { const u = s.dataset.url; s.disabled = true; return retirerDemande(u).then(() => notePause(u, false)).then(() => { toast("Supprimée : les agents n'y toucheront pas"); drawPanel(); }).catch(() => { s.disabled = false; toast("Pas enregistré : vérifie ta connexion"); }); }
    if (a === "reprendre" && (state.demandes?.liste || []).some((d) => d.url === s.dataset.url && exclueDem(d))) return toast("C'est une entreprise que tu as exclue : rien ne part.");
    if (a === "annuler" || a === "reprendre") { const u = s.dataset.url, on = a === "annuler"; s.disabled = true; return pauseDemande(u, on).then(() => { toast(on ? "Annulée : rien ne se prépare ni ne part. Elle reste en pause." : "Reprise : elle repart chez tes agents"); drawPanel(); }).catch(() => { s.disabled = false; toast("Pas enregistré : vérifie ta connexion"); }); }
    if (a === "yes") return decide(true);
    if (a === "no") return decide(false);
    if (a === "undo") return undo();
    if (a === "tard") return later(-1);
    if (a === "revoir" && deck) { deck.lance = false; deck.list = deck.tard.slice(); deck.tard = []; deck.i = 0; deck.hist = []; return drawDeck(); }
    if (a === "lang" && deck) { const o = deck.list[deck.i]; if (!o) return; deck.langue[o.url] = s.dataset.lang || ""; const row = s.closest(".sw-lang"); if (row) row.outerHTML = langRow(o); return; }
  }, true);
  document.addEventListener("click", (e) => {
    const l = e.target.closest && e.target.closest("a[data-lancer]"); if (!l) return; // le lien s'ouvre normalement (nouvel onglet)
    if (l.dataset.agr) agAction("retry", l.dataset.agr, true); // « Réessayer ⚡ » : la fiche repart, pendant que la tâche s'ouvre
    localStorage.setItem("jb-lance", String(Date.now()));
    setTimeout(() => { try { drawPanel(); } catch {} }, 400);
    setTimeout(majLien, 75e3);
  });
  document.addEventListener("change", async (e) => {
    const s = e.target.closest && e.target.closest('[data-sw="valider"]'); if (!s) return;
    cfg = { ...cfg, valider: s.checked };
    try { await state.db.doc("demandes/envois").set(cfg, { merge: true }); toast(s.checked ? "Je te demanderai ton OK avant chaque envoi" : "Glisser à droite = envoi direct"); } catch { cfg = { ...cfg, valider: !s.checked }; s.checked = !s.checked; return toast("Pas enregistré : vérifie ta connexion"); }
    if (s.checked) await window.jobelloOublierMain?.(); // 25/12/2026 4e passe : les envois en file attendent aussi ton OK
  });
  document.addEventListener("keydown", (e) => { if (!deck) return; if (e.key === "ArrowRight") decide(true); else if (e.key === "ArrowLeft") decide(false); else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); later(e.key === "ArrowUp" ? -1 : 1); } else if (e.key === "Escape") { if (!deck.lance && deck.garde && deck.garde.length && parRelais()) preparerGardees(); else closeDeck(); } });

  const _render = render;
  render = function () { const r = _render.apply(this, arguments); try { suivreFiche(); } catch (e) {} try { drawPanel(); clearTimeout(render.exT); render.exT = setTimeout(accorderExclusions, 100); clearTimeout(render.agT); render.agT = setTimeout(preparer, 1500); } catch (e) {} return r; };
  clearInterval(window.__agTick); window.__agTick = setInterval(() => { try { if (!document.hidden) { drawPanel(); accorderExclusions(); majLien().then(() => reveil()); } } catch {} }, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { majLien().then(() => reveil()); setTimeout(reprendreGardees, 2000); } });
  setInterval(() => { if (!document.hidden) reprendreGardees(); }, 90e3);
  let hooked = false;
  (function hook() {
    if (!(state && state.db)) return setTimeout(hook, 800);
    if (hooked) return; hooked = true;
    state.db.doc(GK).onSnapshot((snap) => { if (snap.exists && !reprend) { gardDoc = snap.data(); majDirect(); } }, () => {});
    state.db.doc("demandes/envois").onSnapshot((snap) => { const { parties, ...reste } = snap.exists ? snap.data() : {}; cfg = { valider: false, ...reste }; state.envoisDoc = { ...reste, parties: parties || [] }; try { drawPanel(); } catch {} }, () => {});
    if (new URLSearchParams(location.search).has("swipe")) setTimeout(() => { if (ready()) openDeck(); }, 1200);
    setTimeout(() => majLien().then(() => reveil()), 2500);
    (function repr(n) { if (state.loaded && state.sample) return reprendreGardees(); if (n < 60) setTimeout(() => repr(n + 1), 2000); })(0);
  })();
})();

/* « Partager › Jobolino » (appli iPhone / Android, menu Partager d'un site carrière, LinkedIn, Indeed…) : l'appli s'ouvre avec
   ?texte=<lien de l'offre> (native.js). L'offre devient une offre gardée, comme un swipe « Postuler » : son dossier se prépare,
   puis, avec Coach+, il part tout seul chez l'agent (coachplus.js). */
(function () {
  const q = new URLSearchParams(location.search);
  const brut = [q.get("texte"), q.get("lien"), q.get("titre")].filter(Boolean).join("\n").trim();
  if (!brut) return;
  try { history.replaceState(null, "", location.pathname + location.hash); } catch {}
  // iPhone : le partage rangé dans le trousseau n'est effacé qu'une fois traité (native.js)
  const fait = () => { window.jbPartageEnAttente = false; if (window.jbPartageFait) window.jbPartageFait(brut); };
  window.jbPartageEnAttente = true; // accueil.js : la fiche « Bienvenue » attend la réponse, elle ne passe pas par-dessus
  const m = brut.match(/https?:\/\/[^\s<>"']+/i);
  if (!m) return fait(), setTimeout(() => toast("Partage reçu sans lien d'offre : partage la page de l'offre elle-même."), 1500);
  let url = m[0]; try { const x = new URL(url); [...x.searchParams.keys()].filter((k) => /^(utm_|trk|refId|trackingId|fbclid|gclid)/i.test(k)).forEach((k) => x.searchParams.delete(k)); url = x.href; } catch {}
  // 25/12/2026 4e passe : lien coupé (« boulanger .com/jobs ») : on prévient au lieu de garder une adresse cassée
  { let h = ""; try { h = new URL(url).hostname; } catch {} if (!h.includes(".")) return fait(), setTimeout(() => toast("Ce lien est incomplet ou coupé : partage la page de l'offre elle-même."), 1500); }
  const reste = brut.replace(m[0], "").trim();
  const pret = () => !!(state && state.loaded && state.db);
  /* 26/12/2026 : le texte du partage donne souvent « Intitulé chez Société » ; la phrase d'un message (« Regarde ce poste ») n'est pas un intitulé */
  // « appelle M. Robert au 04… » : la personne à joindre, reprise sur la fiche
  function contactPartage(texte) {
    const tel = String(texte || "").match(/(?:(?:\+|00)33[\s.\-]?(?:\(0\))?[\s.\-]?|\b0)[1-9](?:[\s.\-]?\d{2}){4}\b/);
    const qui = String(texte || "").match(/(?:[Aa]ppel(?:le[rz]?|ez)?|[Cc]ontact(?:e[rz]?)?|[Dd]emande[rz]?)\s*:?\s+((?:M\.|Mme|Mr|Mlle|Madame|Monsieur)\s*[A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]+(?:\s[A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]+)?)/);
    return [qui && qui[1], tel && tel[0]].filter(Boolean).join(", ");
  }
  function lirePartage(texte) {
    const BAVARD = /^(regarde[sz]?|check|voici|voil[aà]|tiens|hello|salut|coucou|bonjour|hey|look|have a look|see this|j['’ ]ai |je |j['’]|tu |[çc]a |d[ée]couvre[sz]?|postule[sz]?|apply)/i;
    const LIEU = /^(cdi|cdd|stage|alternance|int[ée]rim|freelance|temps (plein|partiel)|t[ée]l[ée]travail|remote|hybride|france|paris|lyon|marseille|toulouse|bordeaux|nantes|lille|nice|rennes|strasbourg|montpellier|grenoble|rouen|dijon|angers|reims|tours|metz|nancy|toulon|[îi]le[- ]de[- ]france)\b|\d|\bh\s?\/\s?f\b/i;
    const net = (s) => String(s || "").replace(/^[\s:;,.!\-–—|«"]+|[\s:;,.!\-–—|»"]+$/g, "").trim();
    for (let l of String(texte || "").split(/\n+/)) {
      l = l.replace(/^\s*(urgent|[àa] pourvoir|recrutement|offre d['’]emploi|info|bonjour [àa] tous)\s*(?:[!:.]+|[\-–—]\s)\s*/i, ""); // « Urgent ! » n'est ni un poste ni une entreprise
      l = net(l.replace(/\s*[|\-–—]\s*(linkedin|indeed(\.\w+)?|welcome to the jungle|hellowork|apec|france travail)\s*$/i, ""));
      // titre de page France Travail : « … (H/F) - 93 - BOBIGNY - 189ABCD » (département, ville, numéro d'offre)
      l = net(l.replace(/\s+[-–—]\s+(\d{2,3}|2[AB])\s+[-–—]\s+[A-ZÀ-Ý0-9'’ .\-–—]+$/, "").replace(/\s+[-–—]\s+\d{3}[A-Z]{4}$/, ""));
      if (/^urgent$/i.test(l)) continue;
      l = net(l.replace(/^(regarde[sz]?|check( out)?|voici|tiens|d[ée]couvre[sz]?)\s+((ce|cette|this|l['’])\s*)?(poste|offre( d['’]emploi)?|job|annonce)\b/i, ""));
      if (!l) continue;
      // « Lyon Frais cherche chauffeur PL frigo, appelle M. Robert » : société et poste
      // « recherche » est aussi un mot d'intitulé (« Chargé de recherche clinique ») : seulement suivi d'un article
      let m = l.match(/^([A-ZÀ-Ý0-9][^,:!?]{1,40}?)\s+(?:(?:cherche|recrute)\s+(?:(?:un|une|des|son|sa|ses)(?:\(e\))?\s+)?|recherche\s+(?:un|une|des|son|sa|ses)(?:\(e\))?\s+)([^,.;!?]{3,80}?)(?=\s*(?:[,.;!?]|$|\s(?:appel|contact|urgent)))/);
      const METIER = /^(charg[ée]+|assistante?|technicien(ne)?|attach[ée]+|ing[ée]nieure?|responsable|cheff?e?|directeur|directrice)(?=[\s(·.\/\-]|$)/i;
      if (m && !/\s(de|d['’]|en|et)$/i.test(m[1]) && !METIER.test(m[1]) && !BAVARD.test(m[1]) && !/^(on|nous|elle?s?|ils?|qui|quelqu|mon|ma|mes|notre|soci[ée]t[ée]|entreprise|client)\b/i.test(m[1]) && !/^(à|de |d['’]|pour\s)/i.test(m[2])) return { titre: net(m[2]), entreprise: net(m[1]) };
      m = l.match(/^(.{2,60}?)\s+(?:recrute(?: (?:pour (?:le |un |des )?postes? (?:de |d['’])?|un |une ))?|is hiring(?: an?)?|hiring(?: an?)?)\s*:?\s*(.{3,100}?)(?:\s+in\s+.*)?$/i);
      if (m && !BAVARD.test(m[1])) return { titre: net(m[2]), entreprise: net(m[1]) };
      m = l.match(/^(.*?)(?:^|\s+)(?:chez|at|@)\s+(.{2,60})$/i);
      if (m) return { titre: BAVARD.test(m[1]) ? "" : net(m[1]).slice(0, 140), entreprise: net(m[2].split(/\s+[|\-–—(]\s*|\s*[,!?]/)[0].replace(/\s+(à|a|en)\s+[A-ZÉÎ].*$/, "")) };
      if (BAVARD.test(l) || /[?!]/.test(l)) continue;
      const p = l.split(/\s+[|\-–—]\s+/).map(net).filter(Boolean);
      // « Electricien en alternance - SPIE - Grenoble (38) » : le lieu à la fin n'est ni le poste ni la société
      const fin = p.length === 3 && (/\(\d{2,3}\)$|^\d{5}\b/.test(p[2]) || LIEU.test(p[2])) ? { ville: p[2] } : null;
      if (p.length === 2 || fin) {
        const metier = new RegExp("(^|[^\\p{L}])(" + CV_METIERS + ")(?![\\p{L}])", "iu");
        // un contrat en premier n'est pas le poste à lui seul : « Alternance - Comptable », sans société
        if (/^(cdi|cdd|stage|alternance|apprentissage|int[ée]rim|mission d['’]int[ée]rim|freelance|job|emploi)( [ée]tudiant| saisonnier| \d+ mois)?( h\s?\/\s?f)?$/i.test(p[0])) return { titre: p[0] + " - " + p[1], entreprise: "", ...fin };
        // un métier n'est pas une société ; « Carrefour - Vendeur » : la société devant, seulement si c'est clairement un nom
        if (metier.test(p[1])) return !metier.test(p[0]) && (employeurConnu(p[0]) || (!LIEU.test(p[0]) && employeurDevine(p[0])))
          ? { titre: p[1], entreprise: p[0], ...fin } : { titre: p.slice(0, 2).join(" - "), entreprise: "", ...fin };
        // société après le titre : seulement derrière un métier reconnu (ou un employeur sûr) ; dans le doute, le titre reste entier
        if (employeurConnu(p[1]) || (metier.test(p[0]) && !LIEU.test(p[1]) && employeurDevine(p[1], true))) return { titre: p[0], entreprise: p[1], ...fin };
      }
      return { titre: l.slice(0, 140), entreprise: "" };
    }
    return { titre: "", entreprise: "" };
  }
  // article de presse, encyclopédie, vidéo ou page d'accueil : on demande d'abord si c'est bien une offre
  function pasUneOffre(u) {
    try {
      const x = new URL(u), h = x.hostname.replace(/^www\./, ""), p = x.pathname.toLowerCase();
      if (/\/(offres?|jobs?|recrutement|recrute|careers?|carri[eè]res?)([-_/]|$)/.test(p)) return false;
      if (/(^|\.)(lemonde|lefigaro|liberation|lesechos|leparisien|20minutes|ouest-france|sudouest|bfmtv|francetvinfo|franceinfo|huffingtonpost|lexpress|lepoint|nouvelobs|latribune|challenges|capital|wikipedia|youtube|youtu)\.[a-z]+$/.test(h)) return true;
      return /\/(articles?|actualites?|news|blog)\//.test(p) || ((p === "/" || p === "") && !x.search && !x.hash);
    } catch { return false; }
  }
  /* « Ce que tu ne veux pas » ou des horaires contraires à la fiche : dit en une ligne avant le « oui » */
  function aPrevenir(o) {
    const f = state.profil?.fiche || {};
    const VIDES = /^(travail|travailler|de|d|des|du|la|le|les|l|un|une|en|pas|jamais|sans|eviter|surtout|horaires?|postes?)$/;
    const mots = (x) => normTxt(x).split(" ").filter((w) => w && !VIDES.test(w)).join(" ");
    const refus = String(f.eviter || "").replace(/\([^)]*\)?/g, " ").split(/[,;\n]+/).map((x) => x.trim()).filter((x) => mots(x).replace(/ /g, "").length >= 3);
    // les mentions niées (« aucun horaire de nuit », « pas de démarchage ») sont retirées, phrase par phrase : la négation ne
    // porte que sur ce qui la suit tout de suite (« sans expérience temps partiel » garde « temps partiel »)
    const nie = new RegExp("(^| )(aucune?|sans|pas( de| d)?|jamais|ni) ((de|d|du|des|la|le|les|l|en|a|un|une|travail|travailler|horaires?|astreintes?|postes?|service) )*(" + ["nuits?", "temps partiel", "mi temps", ...refus.map(mots)].join("|") + ")(?= |$)", "g");
    const t = " " + [o.titre, o.description].join("\n").split(/[.;:!?,()|•\n]+/).map((p) => normTxt(p).replace(/(boites?|tables?|chemises?|tenues?|creme) de nuit/g, " ").replace(nie, " ")).filter((p) => p.trim()).join(" ") + " ";
    // les deux sont proposés (« temps plein ou partiel ») : rien à signaler
    const ouBien = / (temps (plein|complet) (ou |et )?(a )?((temps )?partiel|mi temps)|(temps partiel|mi temps) (ou |et )?(a )?(temps )?(plein|complet)) /.test(t);
    const plein = ouBien || / temps (plein|complet) /.test(t), partiel = ouBien || / (temps partiel|mi temps) /.test(t), auChoix = plein && partiel;
    const veux = refus.filter((x) => t.includes(" " + mots(x) + " ") && !(auChoix && /partiel|mi temps|temps (plein|complet)/.test(normTxt(x))));
    const points = veux.map((x) => `« ${x} » (dans ce que tu ne veux pas)`), dit = normTxt(veux.join(" "));
    const vise = normTxt([state.profil?.titre, ...(state.profil?.postes || [])].join(" "));
    if (/ nuits? /.test(t) && !/nuit/.test(dit) && !/nuit/.test(vise)) points.push("des horaires de nuit");
    if (f.faite && !f.tempsPartiel && partiel && !plein && !/partiel|mi temps/.test(dit)) points.push("un temps partiel, que ta fiche ne demande pas");
    if (f.tempsPartiel && plein && !partiel) points.push("un temps plein, alors que tu cherches un temps partiel");
    return points.length ? "Attention, l'annonce parle de : " + points.join(" · ") + "." : "";
  }
  /* Entreprise exclue : « Ne rien faire » d'abord ; on peut au plus préparer le dossier, rien n'est envoyé */
  function confirmerPartage(o, hote, cp, rate, douteux, exclue) {
    return new Promise((fin) => {
      openSheet(exclue ? `<div class="sheet-head"><div style="min-width:0"><span class="label">Offre reçue</span><h2>C'est une entreprise que tu as exclue</h2></div></div>
        ${rate ? `<p role="alert" style="margin:0 0 10px"><b>${esc(rate)}</b></p>` : ""}
        <p role="alert" style="margin:0 0 10px">Cette offre vient de <b>${esc(exclue)}</b>, dans ta liste à ne jamais contacter. Rien ne lui sera envoyé.</p>
        <p class="muted" style="margin:0 0 14px;word-break:break-all;font-size:.875rem">${esc(o.url.slice(0, 300))}</p>
        <div class="row"><button type="button" class="primary" data-partage="non">Ne rien faire</button><button type="button" class="ghost" data-partage="oui">Préparer seulement le dossier</button></div>` : `<div class="sheet-head"><div style="min-width:0"><span class="label">Offre reçue</span><h2>${douteux ? "Est-ce bien une offre d'emploi ?" : "Postuler à cette offre ?"}</h2></div></div>
        ${rate ? `<p role="alert" style="margin:0 0 10px"><b>${esc(rate)}</b> Ton offre n'est pas encore enregistrée.</p>` : ""}
        <p style="margin:0 0 6px">Site : <b>${esc(hote || "inconnu")}</b></p>
        <p class="muted" style="margin:0 0 10px;word-break:break-all;font-size:.875rem">${esc(o.url.slice(0, 300))}</p>
        <div class="field"><label for="pa-titre">Poste</label><input id="pa-titre" maxlength="140" value="${esc(o.titre || "")}" placeholder="ex. Vendeur"></div>
        <div class="field"><label for="pa-soc">Société</label><input id="pa-soc" maxlength="80" value="${esc(o.entreprise || "")}" placeholder="Vide si tu ne sais pas"></div>
        ${aPrevenir(o) ? `<p class="tip warn-tip" role="alert" style="margin:0 0 10px">${esc(aPrevenir(o))}</p>` : ""}
        <p class="muted" style="margin:0 0 14px">Vérifie que c'est bien le site de l'entreprise ou d'un site d'emploi que tu connais. ${cp ? (window.jobelloAgentsValider && window.jobelloAgentsValider() ? "Si tu dis oui, ton dossier se prépare puis ton agent Coach+ attend ton OK avant d'envoyer." : "Si tu dis oui, ton dossier se prépare puis ton agent Coach+ envoie la candidature.") : "Si tu dis oui, ton dossier se prépare dans Candidatures."}</p>
        <div class="row"><button type="button" class="primary" data-partage="oui">${douteux ? "Oui, c'est une offre" : cp ? "Oui, je postule" : "Oui, prépare mon dossier"}</button><button type="button" class="ghost" data-partage="non">Annuler</button></div>`, "partage");
      const ov = document.getElementById("overlay");
      const clic = (e) => { const b = e.target.closest("[data-partage]"); if (!b) return; clearInterval(veille);
        // ce que la personne confirme (ou corrige) est ce qui est enregistré
        if (b.dataset.partage === "oui") for (const [id, k] of [["pa-titre", "titre"], ["pa-soc", "entreprise"]]) { const c = ov.querySelector("#" + id); if (c) { o[k] = c.value.replace(/\s+/g, " ").trim(); if (k === "entreprise") o.socConfirmee = true; } } ov.removeEventListener("click", clic, true); e.stopPropagation(); closeSheet(); fin(b.dataset.partage === "oui"); };
      ov.addEventListener("click", clic, true);
      const veille = setInterval(() => { if (ov.hidden || !ov.querySelector("[data-partage]")) { clearInterval(veille); ov.removeEventListener("click", clic, true); fin(ov.hidden ? false : null); } }, 500); // null : remplacée par une autre fenêtre, pas de réponse
    });
  }
  (async function go(k) {
    if (!pret()) {
      const garde = !!(window.jbPartageGarde && window.jbPartageGarde(brut));
      if (k === 120) toast(window.JB_FENETRE ? "Ouvre Jobolino pour te reconnecter : le lien est gardé." : garde ? "Connecte-toi à Jobolino : je te demanderai ensuite pour cette offre." : "Connecte-toi à Jobolino, puis partage l'offre à nouveau.");
      if (k < 120 || garde) setTimeout(() => go(k + 1), 500);
      return;
    }
    const dup = state.cands.find((c) => memeLien(c.lien, url));
    if (dup) { fait(); toast("Cette offre est déjà dans ton suivi : je l'ouvre."); try { openCand(dup.id); } catch {} return; }
    let hote = ""; try { hote = new URL(url).hostname.replace(/^www\./, ""); } catch {}
    const connue = typeof offerByUrl === "function" && offerByUrl(url);
    const o = connue || { url, ville: "", ...lirePartage(reste), contact: contactPartage(reste), source: hote || "Partage", description: reste.slice(0, 4000), partage: true };
    const douteux = !connue && pasUneOffre(url);
    // 2e passe du 23/12/2026 : un lien peut venir d'un message piégé. Rien ne part sans un « oui » de la personne,
    // qui voit l'adresse exacte du site.
    // 25/12/2026 (4e passe) : le partage n'est effacé (et le ✓ affiché) qu'une fois l'offre enregistrée pour de vrai.
    // Réseau coupé : la question revient avec la raison, le partage reste gardé.
    const P = window.jobelloPreparerPartage, coach = () => !!(window.jobelloCoachPlus && window.jobelloCoachPlus() && !(window.jobelloRetenu && window.jobelloRetenu()) && window.jobelloEnvoisOn?.() !== false);
    const ancienneFile = () => typeof sansCle === "function" && sansCle(); // site sans serveur seulement : jamais l'appli des stores
    // Le bouton dit ce qui va se passer (« Oui, je postule » avec Coach+, sinon « prépare mon dossier ») : on attend donc de
    // savoir si Coach+ est actif (5 s au plus ; sans réponse, on ne fait que préparer).
    for (let k = 0; k < 20 && !(window.jobelloCoachPlusFin && window.jobelloCoachPlusFin() !== undefined); k++) await new Promise((ok) => setTimeout(ok, 250));
    let rate = "", cp = false;
    for (;;) {
      // le profil arrive juste après la liste : on l'attend, pour reconnaître une entreprise exclue
      for (let k = 0; k < 40 && !state.profilVu; k++) await new Promise((ok) => setTimeout(ok, 250));
      const exclue = window.jobelloExclue?.({ entreprise: o.entreprise, titre: o.titre, url, texte: brut + " " + url }) || "";
      cp = !exclue && coach();
      const reponse = await confirmerPartage(o, hote, cp, rate, douteux, exclue);
      // Fenêtre « Partager » de l'iPhone (native.js › jbFenetreFin) : « Annuler » ferme la fenêtre.
      // société corrigée à la main : si elle est dans la liste à ne jamais contacter, la question revient avec l'avertissement
      if (reponse === true && !exclue && window.jobelloExclue?.({ entreprise: o.entreprise, titre: o.titre, url, texte: brut + " " + url })) continue;
      if (reponse !== true) { if (reponse === false) { fait(); if (window.jbFenetreFin) window.jbFenetreFin(""); } window.jbPartageEnAttente = false; return; }
      if (ancienneFile()) { if (await P.demander(o)) break; rate = "La demande n'a pas pu être envoyée."; continue; }
      try { await P.noter([o], !cp); break; } catch (e) { rate = refusEcriture(e); }
    }
    fait();
    if (ancienneFile()) {
      const dit = "Offre reçue ✓ Son dossier arrive dans Candidatures.";
      toast(dit); if (window.jbFenetreFin) window.jbFenetreFin(dit);
      return;
    }
    if (cp) try { document.dispatchEvent(new CustomEvent("jobello:gardees", { detail: [o] })); } catch {}
    // un lien hors des offres (le cas normal d'un partage) rejoint les offres en mémoire, puis se prépare comme les autres
    if (!offerByUrl(url)) lastOffers.push(o);
    // Claude, le CV et la fiche se chargent juste après la liste : on les attend (sinon un dossier sans CV)
    for (let k = 0; k < 60 && !(state.sample && state.sample.json && state.profilVu && state.docsVu); k++) await new Promise((ok) => setTimeout(ok, 500));
    const r = state.sample && state.sample.json ? await P.preparer(url, document.createElement("button")) : "erreur";
    if (r === "attente" || r === "annule") return;
    if (r === "fermee") { if (window.jbFenetreFin) window.jbFenetreFin("Cette offre n'est plus en ligne : rien n'est envoyé."); return; }
    if (r !== "ok") return toast("L'offre est gardée : Jobolino reprendra le dossier à sa prochaine ouverture.");
    const c = state.cands.find((x) => x.lien === url) || dejaSuivie(o);
    if (c && c.annonceNonLue) { if (window.jbFenetreFin) window.jbFenetreFin(NON_LUE); return; }
    // 25/12/2026 4e passe : mode relu juste avant de confier (veille posée entre-temps sur un autre appareil ; illisible = on ne confie pas)
    let veille = true; try { const s = await state.db.doc("profil/main").get(); veille = ["douce", "oeil"].includes(((s.exists && s.data().recherche) || {}).mode); } catch {}
    if (cp && !veille && c && !(c.envoi && c.envoi.statut) && window.jobelloConfierAgent) { try { await window.jobelloConfierAgent(c.id); } catch {} }
    const st = c && c.envoi && c.envoi.statut;
    if (window.jbFenetreFin) window.jbFenetreFin(st === "valide" ? "Dossier prêt ✓ Confié à ton agent." : st === "a_valider" ? "Dossier prêt ✓ Il attend ton OK." : "Dossier prêt ✓");
  })(0);
})();
