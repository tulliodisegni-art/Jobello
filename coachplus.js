/* Jobolino : Coach+ (18/12/2026). Des agents sur serveur envoient les candidatures que la personne a gardées.
   - L'abonnement est lu dans la base (fonction coachplus_etat) : la personne ne peut pas se l'attribuer elle-même.
   - Swipe à droite : l'appli prépare le dossier (CV adapté + lettre, comme avant), puis le confie à l'agent :
     envoi = { statut: "valide", auto: true, valideLe, consigne, lienOffre }. postuler.js fabrique les PDF (envoi.fichiers),
     la base réveille le serveur, l'agent remplit le formulaire et envoie (dossier agents-serveur/ du dépôt).
   - L'agent écrit son avancement dans direct/<id> : l'écran « En direct » (direct.js) le montre comme pour Tullio.
   - « Prends la main » (21/12) : quand l'agent arrive à une connexion, une création de compte, un « je ne suis pas un
     robot » ou une question sans réponse, il garde la page ouverte sur le serveur et prévient la personne (notification
     + bandeau). Elle fait l'étape elle-même dans un écran qui montre la page (toucher, taper, Entrée, défiler), appuie
     « C'est bon, continue », et l'agent finit tout seul. L'agent ne tape jamais lui-même un mot de passe.
   - Formule (21/12, Tullio) : PASS Coach+ payé une fois, 49,99 € pour 30 jours, jusqu'à 200 candidatures, seulement
     des postes où le CV correspond à 50 % ou plus. Pas d'abonnement, pas de garantie d'entretien : l'écran le dit clairement.
     Achat dans l'appli iPhone / Android (native.js, RevenueCat). Sur le site : on renvoie vers l'appli.
   - Tableau des coûts (propriétaire seul, RPC coachplus_admin) : ventes, coût IA réel, marge par pass, réglages.
   Le propriétaire (Tullio) garde ses propres agents (tâches Claude sur son ordi) : l'envoi par serveur ne change rien pour lui. */
(function () {
  let etat = null; // { actif, utilises, plafond }
  const owner = () => { try { return !!(window.jobelloIsOwner && window.jobelloIsOwner()); } catch { return false; } };
  const supa = () => { try { return window.jobelloSupa && window.jobelloSupa(); } catch { return null; } };
  const LS = "jb.coachplusGardes";
  const gardes = () => { try { return JSON.parse(localStorage.getItem(LS) || "[]"); } catch { return []; } };
  const garder = (urls) => { try { localStorage.setItem(LS, JSON.stringify([...new Set([...gardes(), ...urls])].slice(-200))); } catch {} };

  // 25/12/2026 4e passe : offre abandonnée ou « dossier seulement » : elle sort de la liste de cet appareil (postuler.js)
  window.jobelloCoachPlusOublie = (urls) => { try { localStorage.setItem(LS, JSON.stringify(gardes().filter((u) => !urls.includes(u)))); } catch {} };
  window.jobelloCoachPlusGarde = (url) => !!url && gardes().includes(url); // « Annuler l'envoi » avant que l'agent la prenne (postuler.js)
  // 24/12/2026 (Tullio) : le propriétaire peut confier SES candidatures à l'agent Coach+ du serveur, pour vivre exactement
  // ce que vivront les clients (plus de page Claude « Exécuter maintenant »). Interrupteur dans sa carte « vue propriétaire »
  // (profil/main.coachplusMoi) ; la base doit aussi avoir sa ligne dans coachplus.abonnes (écrite côté serveur).
  window.jobelloCoachPlusMoi = () => owner() && !!(typeof state !== "undefined" && state && state.profil && state.profil.coachplusMoi && state.profil.coachplusMoi.actif);
  /* 30/12/2026 : le site (base Jobello) n'a pas les fonctions Coach+, elles sont dans la base de l'appli (Jobolino). Le compte de
     Tullio est recopié entre les deux chaque minute (supabase/synchro-tullio.sql) : une candidature confiée ici, marquée
     « coachplus », est prise par le serveur. Le site ne demande donc pas l'état à une base qui ne le connaît pas. C'est le
     serveur qui vérifie l'abonnement et les plafonds (coachplus.peut_envoyer) : ici on ne fait que confier. */
  const RECOPIE = "36cd7f8d-6cb5-4dcc-8a44-b915f98212f2"; // le seul compte recopié (synchro.appliquer)
  const surSite = () => !window.JB_NATIVE && !window.JOBELLO_STORE_CONFIG;
  window.jobelloCoachPlusMiroir = () => { const s = supa(); return surSite() && !!(s && s.user && s.user.id === RECOPIE) && window.jobelloCoachPlusMoi(); };
  const MIROIR = { actif: true, miroir: true };
  window.jobelloCoachPlus = () => (window.jobelloCoachPlusMiroir() ? MIROIR : etat && etat.actif && (!owner() || window.jobelloCoachPlusMoi()) ? etat : null);
  // pass lu et terminé (pas « pas encore lu ») : l'agent du serveur n'envoie plus rien
  window.jobelloCoachPlusFini = () => !!(etat && !etat.actif && !owner());
  window.jobelloCoachPlusEu = () => !!(etat && (etat.jusqu_au || etat.passes)); // a déjà eu un pass ou un abonnement

  // Fin du pass, pour les notifications (notifs.js) : undefined tant que la base n'a pas répondu, null s'il n'y a rien à prévoir
  // (un pass déjà fini compte encore : son rappel « est terminé » part le lendemain matin)
  window.jobelloCoachPlusFin = () => (window.jobelloCoachPlusMiroir() ? null : !etat ? undefined : owner() || !etat.jusqu_au || !(etat.actif || etat.palier) ? null : { le: etat.jusqu_au, palier: etat.palier, ouvert: !!etat.ouvert });

  async function lireEtat() {
    const s = supa(); if (!s || !s.sb || window.jobelloCoachPlusMiroir()) return;
    try { const { data, error } = await s.sb.rpc("coachplus_etat"); if (error || !data) { clearTimeout(lireEtat.t); if ((lireEtat.n = (lireEtat.n || 0) + 1) <= 5) lireEtat.t = setTimeout(lireEtat, 30e3); } else lireEtat.n = 0; if (!error && data) { const avant = !!(etat && etat.actif); const fin = etat && etat.jusqu_au; etat = data; if (!!etat.actif !== avant || etat.jusqu_au !== fin) { try { render(); } catch {} } } } catch {}
  }

  // Les offres gardées d'un swipe sont mémorisées : leur dossier, une fois prêt, part chez l'agent
  document.addEventListener("jobello:gardees", (e) => { if (window.jobelloCoachPlus()) garder((e.detail || []).map((o) => o.url).filter(Boolean)); });

  /* 25/12/2026 4e passe : pause, arrêt et retrait de l'accord IA arrêtent vraiment l'agent (même règle côté serveur,
     agents-serveur/src/arret.mjs). "pause", "arret", "accord" ou "". */
  const arrete = (p) => { const m = p && p.recherche && p.recherche.mode; return m === "pause" || m === "arret" ? m : p && p.accordIA && p.accordIA.ok === false ? "accord" : ""; };
  /* 26/12/2026 : un site refuse notre serveur → l'extension Chrome « Jobolino » fait la candidature sur l'ordinateur de la
     personne. LIEN_EXTENSION : adresse de la fiche Chrome Web Store (vide tant qu'elle n'est pas publiée). */
  const LIEN_EXTENSION = "";
  // « vu » : l'extension a donné signe de vie il y a moins de 3 jours (sinon on ne promet pas qu'elle enverra)
  const profilLu = () => (typeof state !== "undefined" && state ? state.profil : null);
  // réglages de « Mes automatismes » (profil.coachplus.*) : allumés par défaut, sauf les réponses automatiques
  const reglage = (k) => profilLu()?.coachplus?.[k];
  const lectureOn = () => reglage("lectureMails") !== false;
  const contactsOn = () => reglage("contactsAuto") !== false;
  const envoisOn = () => reglage("envoisAuto") !== false;
  const chromeOn = () => reglage("chrome") !== false;
  window.jobelloEnvoisOn = envoisOn;
  const claudeOn = () => reglage("monClaude") === true;
  window.jobelloReglagesAgent = { lectureOn, contactsOn, envoisOn, chromeOn, claudeOn, chromeRelie: () => chromeRelie() };
  const chromeRelie = () => { const p = profilLu(); return !!(p && p.coachplusChrome === true && Date.now() - Date.parse(p.coachplusChromeVu || "") < 3 * 864e5); };
  const chromeVu = () => chromeOn() && chromeRelie();
  // dans l'appli (telephone.js), le téléphone peut aussi la faire
  /* « Mon Claude postule » (30/12/2026, Tullio) : le Claude payant de la personne fait ses candidatures dans SON Chrome, depuis la
     page mon-claude.html (il ne se connecte pas à Jobolino, et Jobolino pas à lui : Anthropic l'interdit aux applis tierces).
     action = "claude" : ni le serveur (« valide »), ni l'extension et le téléphone (« navigateur ») ne la prennent. */
  window.jobelloVersClaude = (e0) => {
    const e = e0 && e0.agent === "claude" ? { ...e0, agent: "coachplus" } : e0; // laissée en route par ton Claude : la marque de l'agent revient
    return claudeOn() && e && e.agent === "coachplus" && e.statut === "valide" ? { ...e, statut: "bloquee", action: "claude", parToi: false, etat: "", par: "", raison: "Attend ton Claude." } : e;
  };
  window.jobelloTexteNavigateur = (e) => (e && e.action === "claude" ? "Attend le passage de ton Claude, dans Chrome sur ton ordinateur" : window.jobelloTelephone ? "Attend ton ordinateur ou ton téléphone" : !chromeOn() || window.JB_NATIVE || (!LIEN_EXTENSION && !chromeRelie()) ? "Ce site refuse notre serveur : fais-la toi-même" : chromeVu() ? "Attend ton ordinateur (Chrome ouvert)" : "Ce site refuse notre serveur : ouvre Chrome avec l'extension Jobolino, ou fais-la toi-même");
  window.jobelloAttendChrome = (e) => !!e && e.statut === "bloquee" && (e.action === "claude" || (e.action === "navigateur" && (chromeVu() || !!window.jobelloTelephone)));
  // étape facultative : dans les réglages « Mon agent » (toujours) et dans les premières étapes (jusqu'à « Plus tard »)
  window.jobelloCarteChrome = (reglages) => {
    // jamais dans l'appli des stores, ni tant que l'extension n'est pas publiée (Apple refuse « Bientôt disponible »)
    if (window.JB_NATIVE || !LIEN_EXTENSION || chromeRelie() || !chromeOn()) return "";
    try { if (!reglages && localStorage.getItem("cp-chrome-plustard")) return ""; } catch {}
    return `<div class="cp-card jb-chrome" style="text-align:left"><p style="margin:0"><b>Facultatif</b> · Tu as un ordinateur ? Ajoute Jobolino à Chrome : tes candidatures partiront même quand un site refuse notre serveur.</p><div class="row" style="margin-top:8px"><a class="btn small" href="${LIEN_EXTENSION}" target="_blank" rel="noopener">Ajouter à Chrome</a><button type="button" class="ghost small" data-chrome-plustard>Plus tard</button></div></div>`;
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-chrome-plustard]"); if (!b) return;
    try { localStorage.setItem("cp-chrome-plustard", "1"); } catch {}
    b.closest(".jb-chrome")?.remove();
  });
  window.jobelloAgentArrete = () => arrete(typeof state !== "undefined" && state ? state.profil : null);
  /* 25/12/2026 4e passe : veille douce ou « œil » : « rien ne part tout seul » (recherche.js). "arret", "douce" ou "" (rien ne retient). */
  const discrete = (p) => ["douce", "oeil"].includes(p && p.recherche && p.recherche.mode);
  window.jobelloRetenu = () => { const p = typeof state !== "undefined" && state ? state.profil : null; return !window.jobelloCoachPlus() ? "" : arrete(p) ? "arret" : discrete(p) ? "douce" : ""; };
  // « En pause » ou « J'arrête » sur une candidature : son envoi pas encore parti passe en pause (comme « Annuler l'envoi »)
  // surFiche : la personne l'a fait elle-même sur cette candidature (pas un arrêt général)
  window.jobelloSuspendreEnvoi = (c, surFiche) => {
    let e = c && c.envoi; const le = new Date().toISOString();
    // 26/12/2026 (soir) : déjà en pause par « Arrêter mon agent », puis mise en pause exprès : « Reprendre » ne la relance plus
    if (surFiche && c.finRecherche) { const { aReprendre: _a, ...f } = c.finRecherche; c.finRecherche = f; }
    if (e && e.statut === "pause" && e.parArret) { if (!surFiche) return false; const { parArret: _r, ...x } = e; c.envoi = { ...x, pauseLe: le, annuleLe: le }; return true; }
    if (!e || !(e.statut === "valide" || (e.statut === "en_cours" && e.agent === "coachplus"))) return false;
    c.envoi = { ...e, statut: "pause", auto: true, avant: e.statut, pauseLe: le, annuleLe: le };
    c.historique = [...(c.historique || []), { date: todayISO(), texte: "Envoi mis en pause : rien ne part" }];
    return true;
  };
  /* 25/12/2026 4e passe : statut changé à la main (abandonnée, « je l'ai envoyée », entretien…) : l'envoi encore ouvert passe
     en pause, l'agent s'arrête. Tous les changements de statut passent par saveCand (index.html). */
  const ouvert = (e) => !!e && ["valide", "a_valider", "en_cours"].includes(e.statut);
  const _saveCand = saveCand;
  saveCand = async function (c, o) {
    if (c && c.statut && c.statut !== "a_envoyer" && c.envoi && c.envoi.parArret) { const { parArret: _r, ...e } = c.envoi; c.envoi = e; } // classée à la main : plus à « Reprendre »
    const id = await _saveCand.apply(this, arguments);
    if (id && !(o && o.sansSuite) && c.statut && c.statut !== "a_envoyer" && ouvert(c.envoi) && window.jobelloSurFiche) {
      await window.jobelloSurFiche(c, (cur) => {
        if (cur.statut === "a_envoyer" || !ouvert(cur.envoi)) return null;
        const le = new Date().toISOString();
        return { envoi: { ...cur.envoi, statut: "pause", avant: cur.envoi.statut, pauseLe: le, annuleLe: le }, historique: [...(cur.historique || []), { date: todayISO(), texte: "Envoi arrêté : la candidature n'est plus « à envoyer »" }] };
      });
    }
    return id;
  };
  /* Les envois pas encore partis passent en pause (comme « Annuler l'envoi ») : la personne les reprend une par une si elle veut.
     Le propriétaire garde ceux de ses tâches Claude : seuls ceux de l'agent Coach+ sont concernés. */
  async function annulerEnAttente(motif) {
    let n = 0;
    for (const c of (state.cands || []).filter((x) => x.statut === "a_envoyer")) {
      const e = c.envoi, mail = c.mailCandidature, le = new Date().toISOString();
      const env = !!e && ["valide", "a_valider", "en_cours"].includes(e.statut) && (e.agent === "coachplus" || !owner());
      const parMail = !owner() && !!mail && mail.statut === "valide";
      if (!env && !parMail) continue;
      if (env) c.envoi = { ...e, statut: "pause", auto: true, avant: e.statut, pauseLe: le, annuleLe: le, parArret: true };
      if (parMail) c.mailCandidature = { ...mail, statut: "a_valider", valide: false };
      c.historique = [...(c.historique || []), { date: todayISO(), texte: "Envoi annulé : " + motif }];
      await saveCand(c); n++;
    }
    window.jobelloAvance?.finTout(); // 30/12/2026 (Tullio) : le site ouvert en avance se ferme aussi
    try { render(); } catch {}
    return n;
  }
  window.jobelloAnnulerEnvois = annulerEnAttente;
  /* 25/12/2026 4e passe : veille douce, « œil » ou « dernier OK » choisi ensuite : « demandé à la main » (parMain, relanceLe) ne
     vaut plus pour les envois encore en file, le serveur les retient. valideLe redaté : la garde de synchro laisse passer. */
  window.jobelloOublierMain = async () => {
    for (const c of (state.cands || []).filter((x) => x.statut === "a_envoyer" && x.envoi && x.envoi.statut === "valide" && (x.envoi.parMain || x.envoi.relanceLe))) {
      const { parMain, relanceLe, ...e } = c.envoi;
      c.envoi = { ...e, valideLe: new Date().toISOString() };
      await saveCand(c, { silencieux: true, si: (cur) => !!cur.envoi && cur.envoi.statut === "valide" }); // pas si l'agent l'a prise entre-temps
    }
  };
  // La case « J'accepte… Claude » (Réglages) : le retrait est noté dans le profil, pour que le serveur le voie aussi
  addEventListener("jobello-ia", async () => {
    if (!(typeof state !== "undefined" && state && state.db && state.loaded && typeof saveProfil === "function")) return;
    const ok = !!(window.jobelloIA && window.jobelloIA.ok()), retire = !!(state.profil && state.profil.accordIA && state.profil.accordIA.ok === false);
    if (ok && !retire) return; // rien à noter : l'accord n'avait jamais été retiré
    const agent = !!window.jobelloCoachPlus();
    // 25/12/2026 4e passe (tour 8) : au retrait comme au retour de l'accord, les offres gardées restent « dossier seulement »
    if (ok) await window.jobelloRetenirGardees?.().catch(() => {});
    if (!(await saveProfil({ accordIA: { ...(ok ? state.profil?.accordIA : null), ok, le: new Date().toISOString() } }, ok ? "Accord enregistré" : agent ? "Accord retiré : ton agent Coach+ est arrêté, rien de nouveau ne part" : "Accord retiré"))) return;
    if (!ok) { await annulerEnAttente("accord pour Claude retiré"); await window.jobelloRetenirGardees?.().catch(() => {}); }
    try { render(); } catch {}
  });

  let enCours = false;
  // 26/12/2026 : sans aucun CV, rien n'est confié à l'agent (confier, ci-dessous) : on le dit, avec de quoi l'ajouter
  const unCV = () => state.docs.find((d) => d.type === "cv" && !d.adapte && d.langue !== "en" && (String(d.contenu || "").trim() || d.assetId));
  window.jobelloSansCv = () => !!(window.jobelloCoachPlus() && !arrete(state.profil) && !discrete(state.profil) && state.docsVu && !unCV());
  /* 30/12/2026 (Tullio) : le serveur peut-il ouvrir le site pendant que CV et lettre s'écrivent ? Mêmes refus que confier(),
     relus dans la base. Renvoie le CV de base, ou null. */
  window.jobelloAvancePermise = async (o) => {
    try {
      if (!window.jobelloCoachPlus() || !(state && state.db)) return null;
      const lu = async (ch) => { const s = await state.db.doc(ch).get(); return s.exists ? s.data() : {}; };
      const [profil, reglages] = await Promise.all([lu("profil/main"), lu("demandes/envois")]);
      if (arrete(profil) || discrete(profil) || profil.coachplus?.envoisAuto === false || profil.coachplus?.monClaude === true) return null;
      if (reglages.valider || window.jobelloAgentsValider?.()) return null; // « dernier OK » demandé
      if (window.jobelloExclue?.(o) || window.jobelloRefusee?.(o.url) || window.jobelloEnPause?.(o.url)) return null;
      return unCV() || null;
    } catch { return null; }
  };
  async function confier(aLaMain, autre) { // aLaMain : id demandé par la personne (« Confier à mon agent »)
    if (enCours || !window.jobelloCoachPlus() || !(state && state.loaded && state.db)) return;
    // profil relu : la pause a pu être mise sur un autre appareil ; illisible = on ne confie rien cette fois
    let profil; try { const s = await state.db.doc("profil/main").get(); profil = s.exists ? s.data() : {}; } catch { return; }
    // demandes/gardees relu aussi : « dossier seulement » (sansEnvoi) et les abandons priment sur la liste de cet appareil
    let tri; try { const s = await state.db.doc("demandes/gardees").get(); tri = window.jobelloTriGardees(s.exists ? s.data().liste : []); } catch { return; }
    // « Me demander un dernier OK » relu dans la base : coché sur un autre appareil, il compte aussi
    let reglages; try { const s = await state.db.doc("demandes/envois").get(); reglages = s.exists ? s.data() : {}; } catch { return; }
    if (arrete(profil)) { window.jobelloRetenirGardees?.().catch(() => {}); return; } // arrêt posé sur un autre appareil
    if (enCours || !window.jobelloSurFiche) return; // pas encore chargé (ancien postuler.js en cache) : plus tard
    // « Ne rien envoyer » pas encore écrit (coupure) : appliqué avant de confier quoi que ce soit
    await window.jobelloAppliquerRien?.();
    if (enCours) return;
    const refusee = (u) => !!window.jobelloRefusee?.(u);
    window.jobelloCoachPlusOublie(tri.non);
    const G = new Set([...gardes(), ...tri.oui]);
    // offres gardées d'un swipe, et offres trouvées par le chercheur Coach+ (dossier déjà prêt, CV à 50 % ou plus)
    // offre gardée sur cet appareil (G) ou dans la base (demandes/gardees, postuler.js) : le dossier a pu être fini sur un autre appareil
    const garde = (u) => G.has(u);
    // Jamais deux envois pour une offre : si deux dossiers existent pour le même lien, un seul part (le plus petit id, le même sur
    // tous les appareils), et aucun si l'un d'eux est déjà confié ou envoyé
    // 30/12/2026 (tour 2) : même société et même poste sous deux liens (alerte et partage) compte aussi, comme une offre déjà envoyée puis supprimée
    // (autre : la personne vient de dire que c'est bien une autre offre)
    const unique = (c) => c.id === aLaMain && autre ? !window.jobelloJumelle?.(c, true, true) : !window.jobelloJumelle?.(c, true) && !window.jobelloDejaSupprimee?.(c);
    // dossier préparé quand il n'y avait pas encore de CV : le CV enregistré depuis lui est rattaché, et la suite reprend
    const cvBase = unCV();
    const pretes = state.cands.filter((c) => c.statut === "a_envoyer" && (garde(c.lien) || (c.coachplus && c.coachplus.auto)) && !tri.sansEnvoi.includes(c.lien) && !c.sansEnvoi && c.decision !== "pause" && c.decision !== "stop" && !(c.envoi && c.envoi.statut) && (c.cvAdapte || c.cv || cvBase) && !(window.jobelloEnPause && window.jobelloEnPause(c.lien)) && !refusee(c.lien) && !window.jobelloExclue?.(c) && ((!discrete(profil) && profil.coachplus?.envoisAuto !== false) || c.id === aLaMain));
    const L = pretes.filter(unique);
    // même poste, même entreprise, autre lien : elle ne reste pas « en préparation » sans rien dire, la personne tranche sur la fiche
    if (!aLaMain) for (const c of pretes) {
      const proche = window.jobelloProche?.(c); if (!proche) continue;
      let consigne = ""; try { consigne = chromePrompt(c, false); } catch {}
      await window.jobelloSurFiche(c, (cur) => (cur.statut !== "a_envoyer" || cur.sansEnvoi || cur.decision === "pause" || cur.decision === "stop" || (cur.envoi && cur.envoi.statut) ? null
        : { envoi: { statut: "bloquee", auto: true, agent: "coachplus", action: "main", parToi: false, etat: "pas_parti", raison: proche, fin: new Date().toISOString(), consigne, lienOffre: c.lienPostuler || c.lien || "" }, ...(cur.cv || cur.cvAdapte ? {} : { cv: c.cv || cvBase.id }) })).catch(() => {});
    }
    if (!L.length) return;
    enCours = true;
    try {
      let n = 0, aValider = 0; const ecrites = [];
      for (const c of L) {
        if (window.jobelloAgentArrete()) break;
        let consigne = ""; try { consigne = chromePrompt(c, false); } catch {}
        if (!consigne) continue;
        // agent: "coachplus" dès le départ : les tâches Claude du propriétaire n'y touchent jamais (pas de double envoi)
        // « Me demander un dernier OK avant chaque envoi » coché : la personne valide elle-même chaque envoi (bouton « Envoyer »)
        const ok = !!(reglages.valider || (window.jobelloAgentsValider && window.jobelloAgentsValider()));
        const base = { statut: ok ? "a_valider" : "valide", auto: true, agent: "coachplus", valideLe: new Date().toISOString(), consigne, lienOffre: c.lienPostuler || c.lien || "" };
        const envoi = profil.coachplus?.monClaude === true ? window.jobelloVersClaude(base) : base;
        if (c.id === aLaMain) { envoi.parMain = true; if (autre) envoi.autreOffre = true; } // 25/12/2026 4e passe : demandé à la main, le serveur l'envoie même en veille
        // 25/12/2026 4e passe : fiche relue juste avant d'écrire : pause, « J'arrête » ou statut changé entre-temps = pas confiée
        // « Ne rien envoyer » touché entre-temps : revérifié au moment même d'écrire
        const ecrit = await window.jobelloSurFiche(c, (cur) => (refusee(cur.lien) || cur.statut !== "a_envoyer" || cur.sansEnvoi || cur.decision === "pause" || cur.decision === "stop" || (cur.envoi && cur.envoi.statut) || (window.jobelloEnPause && window.jobelloEnPause(cur.lien)) ? null
          : { envoi, ...(cur.cv || cur.cvAdapte ? {} : { cv: c.cv || cvBase.id }), historique: [...(cur.historique || []), { date: todayISO(), texte: "Confiée à ton agent Coach+" }] }));
        if (ecrit) { n++; if (ok) aValider++; ecrites.push({ lien: c.lien, ok }); }
      }
      // refusé pendant l'écriture : ce qui vient d'être confié repasse en pause
      const reprises = ecrites.filter((x) => refusee(x.lien));
      if (reprises.length) { await window.jobelloAppliquerRien(reprises.map((x) => x.lien)); n -= reprises.length; aValider -= reprises.filter((x) => x.ok).length; try { render(); } catch {} }
      if (!n) return;
      try { render(); } catch {}
      toast(aValider === n ? (n > 1 ? `${n} candidatures confiées : ton agent attend ton OK avant d'envoyer (bouton « Envoyer » sur chaque fiche)` : "Candidature confiée : ton agent attend ton OK avant d'envoyer (bouton « Envoyer » sur la fiche)")
        : n > 1 ? `${n} candidatures confiées à ton agent : regarde-le faire dans « Mes agents »` : "Candidature confiée à ton agent : regarde-le faire dans « Mes agents »");
    } finally { enCours = false; }
  }
  // Confier à la main une candidature « À envoyer » (bouton de la fiche, si on veut l'ajouter)
  window.jobelloConfierAgent = async (id, autre) => {
    const c = state.cands.find((x) => x.id === id); if (!c || !window.jobelloCoachPlus()) return false;
    if (window.jobelloRefusArret(c.envoi)) return false;
    if (window.jobelloExclue?.(c)) { toast("C'est une entreprise que tu as exclue : ton agent ne lui enverra rien."); return false; }
    // demandé à la main : l'offre n'est plus « dossier seulement »
    try { await window.jobelloEnvoyerAussi(c.lien); } catch (e) { toast(refusEcriture(e)); return false; }
    if (c.sansEnvoi) { try { c.sansEnvoi = false; await saveCand(c); } catch (e) { toast(refusEcriture(e)); return false; } }   // marque posée par le serveur (veille)
    garder([c.lien]);
    for (let k = 0; k < 25 && enCours; k++) await new Promise((ok) => setTimeout(ok, 200));
    await confier(id, autre);
    const x = state.cands.find((y) => y.id === id); return !!(x && x.envoi && x.envoi.statut);
  };
  /* Agent arrêté : on ne remet rien en « valide » (et on ne dit pas qu'il s'en occupe). Le propriétaire garde ses tâches Claude. */
  window.jobelloRefusArret = (e) => {
    const agent = (e && e.agent === "coachplus") || (!!window.jobelloCoachPlus() && (!owner() || !(e && e.consigne)));
    if (!agent || !window.jobelloAgentArrete()) return false;
    toast("Ton agent est arrêté : relance-le d'abord depuis l'accueil"); return true;
  };

  const _render = render;
  render = function () { const r = _render.apply(this, arguments); clearTimeout(render.cpT); render.cpT = setTimeout(() => confier(), 1200); return r; };

  const go = (n) => { if (!supa() || !(state && state.loaded)) return n < 120 && setTimeout(() => go(n + 1), 1000); lireEtat(); };
  go(0);
  setInterval(lireEtat, 10 * 60e3);
})();

/* ====================== Prends la main · Pass Coach+ · Tableau des coûts ====================== */
(function () {
  const E = (s) => (typeof esc === "function" ? esc(s) : String(s ?? ""));
  const supa = () => { try { return window.jobelloSupa && window.jobelloSupa(); } catch { return null; } };
  const owner = () => { try { return !!(window.jobelloIsOwner && window.jobelloIsOwner()); } catch { return false; } };
  const dateFr = (iso) => { try { return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }); } catch { return ""; } };
  const usd = (n, d = 2) => (+n).toFixed(d).replace(".", ",") + " $";
  const eur = (n) => (Math.round(n * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const css = `
  .cp-bandeau{margin:0 0 12px;display:flex;gap:10px;align-items:center;padding:12px 14px;border-radius:18px;background:#105179;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.25);animation:cpin .25s ease-out}
  .cp-bandeau b{display:block}.cp-bandeau small{display:block;opacity:.85;font-size:.8125rem;line-height:1.3}
  .cp-bandeau .cp-bx{background:transparent;color:#fff;font-size:1.25rem;min-width:44px;padding:0;margin:0 -6px 0 -4px}
  .cp-bandeau button{flex:none;background:#fff;color:#105179;border:0;border-radius:12px;font-weight:800;padding:10px 14px;min-height:44px}
  .cp-ov{position:fixed;inset:0;z-index:60;background:var(--bg,#f4f8f7);color:var(--fg,#141824);display:flex;flex-direction:column;overflow-y:auto;padding:calc(10px + env(safe-area-inset-top,0px)) 12px calc(10px + env(safe-area-inset-bottom,0px));overscroll-behavior:contain}
  .cp-ov::before{content:"";position:fixed;top:0;left:0;right:0;height:env(safe-area-inset-top,0px);background:var(--bg,#f4f8f7);z-index:3;pointer-events:none}
  #toast{z-index:10000}
  .cp-autos{display:flex;flex-direction:column;gap:10px}
  .cp-auto{display:flex;gap:12px;align-items:center;justify-content:space-between;border:1px solid var(--line,#d5dbe0);border-radius:16px;padding:12px 14px;background:var(--surface,#fff)}
  .cp-auto b{display:block;font-size:1rem}.cp-auto span{display:block;font-size:.875rem;color:var(--muted,#5a6172);line-height:1.45}
  .cp-auto em{display:block;font-style:normal;font-size:.875rem;line-height:1.45;margin-top:4px;color:var(--fg,#141824);border-left:3px solid #e0a43a;padding-left:8px}
  .cp-ov button.cp-sw{flex:none;width:56px;min-width:56px;height:44px;min-height:44px;padding:0;border:0;background:transparent;display:grid;place-items:center;cursor:pointer}
  .cp-sw i{position:relative;display:block;width:52px;height:30px;border-radius:999px;background:var(--line,#d5dbe0);border:1px solid var(--muted,#5a6172)}
  .cp-sw i::after{content:"";position:absolute;top:2px;left:2px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(14,31,43,.35);transition:transform .15s}
  .cp-sw[aria-checked=true] i{background:var(--accent,#0e7a5a);border-color:var(--accent,#0e7a5a)}.cp-sw[aria-checked=true] i::after{transform:translateX(22px)}
  .cp-sw:disabled{opacity:.45;cursor:default}
  .cp-adr{border:1px dashed var(--line,#d5dbe0);border-radius:16px;padding:12px 14px;font-size:.875rem}.cp-adr p{margin:6px 0}.cp-adr .mono{font-size:1rem;font-weight:700;word-break:break-all}.cp-adr button{min-height:44px}
  .cp-ov h2{margin:0;font-size:1rem}
  .cp-card{border:1px solid var(--line,#d5dbe0);border-radius:18px;padding:14px;background:var(--surface,#fff)}
  .cp-card h3{margin:0 0 6px;font-size:1rem}
  .cp-mails p{margin:0 0 4px;font-size:.875rem;line-height:1.45;color:var(--muted,#5a6172)}.cp-mails p b{color:var(--fg,#141824)}.cp-mails button{width:100%;min-height:44px;margin-top:8px}
  .cp-mails .cp-mel{color:var(--fg,#141824);font-weight:600;overflow-wrap:anywhere}.cp-mails .cp-pied{margin:8px 0 0;font-size:.8125rem;text-align:center}
  #cp-guide{display:flex;flex-direction:column;gap:12px}
  .cp-tete{display:flex;gap:10px;align-items:center;min-height:32px;list-style:none}summary.cp-tete{cursor:pointer;min-height:44px;margin:-8px 0}.cp-tete::-webkit-details-marker{display:none}.cp-tete b{flex:1;min-width:0}
  summary.cp-tete::after{content:"";flex:none;width:8px;height:8px;margin-right:4px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);opacity:.6}.cp-pas[open]>summary.cp-tete::after{transform:rotate(-135deg)}
  .cp-num{display:grid;place-items:center;flex:none;width:28px;height:28px;border-radius:50%;border:2px solid var(--accent,#0e7a5a);font-style:normal;font-weight:700;font-size:.875rem}.cp-num.fait{background:var(--accent,#0e7a5a);color:#fff}
  .cp-corps{margin-top:12px;line-height:1.5}.cp-pas p.muted{margin:4px 0 0;font-size:.875rem}
  .cp-ok{display:inline-grid;place-items:center;width:20px;height:20px;margin-right:8px;border-radius:50%;background:var(--accent,#0e7a5a);color:#fff;font-size:.75rem;font-style:normal;vertical-align:1px}
  .cp-avert{border-left:4px solid #e0a43a;background:rgba(224,164,58,.1);padding:10px 12px;border-radius:12px;font-size:.875rem;line-height:1.45}
  .cp-ov input[type=checkbox]{flex:none;width:20px;height:20px;min-height:0;margin:0;padding:0}
  .cp-plus p{margin:6px 0;line-height:1.45}.cp-prix{font-size:1.75rem;font-weight:800}
  .cp-tab{width:100%;border-collapse:collapse;font-size:.875rem}.cp-tab td,.cp-tab th{padding:5px 4px;border-bottom:1px solid var(--line,#e3e7ea);text-align:right}.cp-tab td:first-child,.cp-tab th:first-child{text-align:left}
  .cp-neg{color:var(--t-refused)}.cp-pos{color:var(--accent)}
  @keyframes cpin{from{transform:translateY(20px);opacity:0}to{transform:none;opacity:1}}
  @keyframes cpt{from{transform:scale(.6);opacity:1}to{transform:scale(1.6);opacity:0}}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  async function jeton() { const s = supa(); if (!s) return ""; try { const { data } = await s.sb.auth.getSession(); return data?.session?.access_token || ""; } catch { return ""; } }

  /* ---------- Prends la main ---------- */
  let mains = {}; // id candidature -> { main, entreprise, poste }
  const enAttente = () => Object.entries(mains).filter(([, d]) => d.main && d.main.id && new Date(d.main.jusqua) > new Date() && !d.fin);

  const fermes = () => { try { return JSON.parse(localStorage.getItem("jb.bandeau.ferme") || "[]"); } catch { return []; } };
  document.addEventListener("click", (e) => { if (!(e.target.closest && e.target.closest("[data-cpbx]"))) return; try { localStorage.setItem("jb.bandeau.ferme", JSON.stringify([...fermes(), ...enAttente().map(([, d]) => d.main.id)].slice(-50))); } catch {} bandeau(); }, true);
  function bandeau() {
    // refermé (croix) : il ne revient qu'avec un nouveau blocage
    // rien quand l'agent est arrêté, ni sur l'accueil quand « Mes agents » montre déjà la candidature
    const acc = document.getElementById("v-accueil"), surAccueil = !!acc && acc.offsetParent !== null;
    const L = window.jobelloAgentArrete && window.jobelloAgentArrete() ? [] : enAttente().filter(([cid, d]) => !fermes().includes(d.main.id) && !(surAccueil && [...document.querySelectorAll("#ag-panel [data-open]")].some((x) => x.dataset.open === cid)));
    let b = document.getElementById("cp-bandeau");
    if (!L.length || window.jobelloMainAffichee?.()) { if (b) b.remove(); return; }
    const [cid, d] = L[0];
    if (!b) { b = document.createElement("div"); b.id = "cp-bandeau"; b.className = "cp-bandeau"; b.setAttribute("role", "alert"); }
    // dans la page, en haut : il ne recouvre ni la barre d'onglets ni un bouton ; le tri et « Mes agents » passent devant
    const haut = document.getElementById("banner"); if (haut) { if (haut.previousElementSibling !== b) haut.before(b); } else if (!b.parentNode) document.body.prepend(b);
    b.innerHTML = `<div style="flex:1;min-width:0"><b>Ton agent a besoin de toi${d.entreprise ? " · " + E(d.entreprise) : ""}</b><small>${E(String(d.main.raison || "").replace(/\s*$/, "").replace(/([^.!?])$/, "$1."))} Tu le fais, il continue tout seul.</small></div><button type="button" data-cpm="${E(cid)}">J'y vais</button><button type="button" class="cp-bx" data-cpbx aria-label="Fermer ce message">×</button>`;
  }

  // la fenêtre elle-même : la-main.js (la même partout : bandeau, fiche, « Mes agents », notification)
  function ouvrirMain(cid) {
    if (!window.jobelloFenetreMain) return;
    const d = mains[cid] || {}, c = state.cands.find((x) => x.id === cid) || {}, ici = enAttente().some(([k]) => k === cid);
    window.jobelloFenetreMain({ cid, entreprise: d.entreprise || c.entreprise, poste: d.poste || c.poste, main: ici ? d.main : null, ...(window.jobelloMainInfos?.(cid) || {}) });
    bandeau();
  }
  window.jobelloMainFermee = () => bandeau();
  // appelé aussi par la fenêtre « À toi » de « Mes agents » (direct.js), qui passe la main qu'elle a lue
  window.jobelloMainOuverte = (cid) => enAttente().some(([k]) => k === cid);
  window.jobelloPrendsLaMain = (cid, info) => { if (info && info.main && info.main.id && !(mains[cid] && mains[cid].main && mains[cid].main.id)) mains[cid] = info; return ouvrirMain(cid); };

  document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("[data-cpm]"); if (b) { e.preventDefault(); ouvrirMain(b.dataset.cpm); } }, true);
  const rBandeau = render;
  render = function () { const r = rBandeau.apply(this, arguments); clearTimeout(render.bT); render.bT = setTimeout(bandeau, 400); return r; };
  addEventListener("hashchange", () => setTimeout(bandeau, 100));
  let vues = "";
  const majAccueil = () => { const k = enAttente().map(([c]) => c).join(); if (k === vues) return; vues = k; try { render(); } catch {} };
  (function suivre() {
    if (!(typeof state !== "undefined" && state && state.db)) return setTimeout(suivre, 900);
    state.db.collection("direct").onSnapshot((snap) => {
      const m = {}; snap.docs.forEach((d) => { const x = d.data(); if (x && x.agent === "coachplus") m[d.id] = x; });
      const avant = new Set(enAttente().map(([, d]) => d.main.id)); mains = m;
      // la main en cours a été rendue (temps écoulé, ou reprise) : l'écran se ferme tout seul au prochain rafraîchissement
      bandeau(); majAccueil();
      if (enAttente().some(([, d]) => !avant.has(d.main.id))) { try { navigator.vibrate && navigator.vibrate(120); } catch {} }
    }, () => {});
    setInterval(() => { bandeau(); majAccueil(); }, 30e3);
  })();

  /* ---------- Pass Coach+ ---------- */
  // dans l'appli, on ne nomme que le magasin du téléphone (règle 2.3.10 d'Apple) ; sur le site, les deux
  window.jobelloMagasin = () => { let p = ""; try { p = window.JB_NATIVE ? window.Capacitor.getPlatform() : ""; } catch {} return p === "ios" ? "Apple" : p === "android" ? "Google" : "Apple ou Google"; };
  const profilLu = () => (typeof state !== "undefined" && state ? state.profil : null);
  const reglage = (k) => profilLu()?.coachplus?.[k];
  const { lectureOn, contactsOn, envoisOn, chromeOn, claudeOn, chromeRelie } = window.jobelloReglagesAgent;
  const PAGE_CLAUDE = "https://tulliodisegni-art.github.io/Jobello/mon-claude.html";
  let etat = null, admin = null, adminEssaye = false, adminErr = "", gmail = null, retr = null;
  /* 25/12/2026 : les mails des recruteurs sont ouverts à tous (coachplus_mails), abonnés ou non. mails = { pour_tous,
     proprio_par_appli } ; null (base pas encore à jour) = abonnés seulement, comme avant. Le propriétaire ne voit le panneau
     que si proprio_par_appli est vrai (ses tâches Claude sont alors arrêtées). */
  let mails = null;
  const mailsVisibles = () => !!(owner() ? mails && mails.proprio_par_appli : etat && (etat.actif || (mails && mails.pour_tous)));
  window.jobelloProprioParAppli = () => owner() && mailsVisibles();
  // pour la visite d'accueil : les mails sont-ils ouverts à ce compte ? (relu si pas encore connu)
  window.jobelloMailsOuverts = async () => {
    const s = supa();
    if (!mails && s && s.sb) { try { const { data, error } = await s.sb.rpc("coachplus_mails"); if (!error && data) mails = data; } catch {} }
    return mails ? !!(owner() ? mails.proprio_par_appli : mails.pour_tous) : mailsVisibles();
  };
  // lu par index.html : ne proposer « envoyer depuis mon Gmail » que si un Gmail est vraiment branché
  window.jobelloGmailOk = () => !!(gmail && gmail.email && !gmail.erreur);
  /* 26/12/2026 : « oui » (Gmail joignable), « non » (état lu : aucun Gmail, ou coupé), « inconnu » (pas encore lu, ou
     lecture en échec) : tant qu'on ne sait pas, on n'affirme rien (index.html) */
  let gmailLu = false, mailsLus = false, gmailAvant = "inconnu";
  window.jobelloGmailEtat = () => window.jobelloGmailOk() ? "oui" : gmailLu || (mailsLus && etat && !mailsVisibles()) ? "non" : "inconnu";
  async function lire() {
    const s = supa(); if (!s || !s.sb) return;
    try { const { data, error } = await s.sb.rpc("coachplus_etat"); if (!error && data) etat = data; else { clearTimeout(lire.t); if ((lire.n = (lire.n || 0) + 1) <= 5) lire.t = setTimeout(lire, 30e3); } } catch {}
    try { const { data, error } = await s.sb.rpc("coachplus_mails"); if (!error && data) { mails = data; mailsLus = true; } } catch {}
    if (mailsVisibles()) { try { const { data, error } = await s.sb.rpc("coachplus_gmail"); if (!error && data) { gmail = data; gmailLu = true; lire.g = 0; } } catch {} }
    // lecture en échec : on réessaie vite, la fiche attend la réponse
    if (window.jobelloGmailEtat() === "inconnu" && (lire.g = (lire.g || 0) + 1) <= 5) { clearTimeout(lire.t); lire.t = setTimeout(lire, 15e3); }
    annoncerGmail();
    if (etat && etat.passes > 0) { try { const { data, error } = await s.sb.rpc("coachplus_retractation"); if (!error && data) retr = data; } catch {} }
    /* Tableau des coûts (24/12/2026, Tullio ne le voyait pas) : on ne le demande qu'une fois la session prête, et on
       redemande après une erreur (session pas encore là, réseau) au lieu d'abandonner jusqu'au prochain lancement. */
    if (!adminEssaye && owner() && s.user && !window.jobelloCoachPlusMiroir()) { // sur le site : tableau dans l'appli seulement
      try {
        const { data, error } = await s.sb.rpc("coachplus_admin");
        if (!error && data) { admin = data; adminErr = ""; adminEssaye = true; }
        else { adminErr = String((error && error.message) || "pas de réponse"); if (/réservé au propriétaire/i.test(adminErr)) adminEssaye = true; }
      } catch (e) { adminErr = String((e && e.message) || e || "réseau"); }
    }
    panneau(); majGuide(); document.dispatchEvent(new CustomEvent("jobello:mails"));
    annoncerGmail();
    // tout seul pour les abonnés seulement ; les autres l'ouvrent avec le bouton (ou y reviennent après Google)
    if (mailsVisibles() && gmail && !lire.vu && (etat.actif || lire.retour)) { lire.vu = true; setTimeout(() => guide(!lire.retour), 800); }
  }
  function annoncerGmail() { const e = window.jobelloGmailEtat(); if (e !== gmailAvant) { gmailAvant = e; document.dispatchEvent(new CustomEvent("jobello:gmail")); } }
  const pass = () => (etat && etat.paliers || []).find((p) => p.type === "pass") || { id: "coach_plus_pass", prix: 49.99, envois: 200, jours: 30 };
  const recharge = () => (etat && etat.paliers || []).find((p) => p.type === "recharge");
  // bêta gratuite : proposée tant qu'il reste des places et que ce compte ne l'a jamais prise
  const betaLibre = () => !!(etat && etat.beta && etat.beta.ouverte && !etat.beta.deja && !etat.actif);

  /* ---------- Fin du pass (23/12/2026, Tullio) : prévenir 3 jours avant, puis proposer de reprendre ----------
     Un pass ou une bêta s'arrête tout seul (coachplus.abonne_actif) : ici, on le dit seulement. Le prix et le bouton
     « Reprendre un pass » ne s'affichent que si la vente est ouverte. Notification du téléphone : notifs.js. */
  const nomPass = () => (etat && etat.palier === "beta" ? "Ton essai offert" : etat && etat.palier === "testeur" ? "Ton essai" : "Ton pass");
  const joursFin = () => { if (!etat || !etat.jusqu_au) return null; const j = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); return Math.round((j(new Date(etat.jusqu_au)) - j(new Date())) / 864e5); };
  const passFini = () => !!(etat && !etat.actif && etat.palier && etat.jusqu_au && new Date(etat.jusqu_au) <= new Date() && !demandes().length);
  const prixPass = () => E(String(pass().prix).replace(".", ","));
  function bientotFini() {
    const n = etat && etat.actif ? joursFin() : null; if (n === null || n < 0 || n > 3) return "";
    const reste = etat.reste ?? 0;
    return `<div class="cp-avert" style="margin-top:10px"><b>${nomPass()} se termine ${n === 0 ? "aujourd'hui" : n === 1 ? "demain" : `dans ${n} jours`}.</b> ${reste ? `Il te reste ${reste} candidature${reste > 1 ? "s" : ""} possible${reste > 1 ? "s" : ""} d'ici là. ` : ""}Ensuite ton agent s'arrête, mais tu gardes tes fiches, tes CV et tes lettres. ${etat.ouvert ? "Tu pourras reprendre un pass si tu veux continuer : rien ne se renouvelle tout seul." : "Tu n'as rien à payer."}</div>`;
  }
  function finiCarte() {
    const n = etat.utilises || 0;
    return `<h3>${nomPass()} est terminé</h3><p style="margin:0">${n ? `Ton agent a envoyé ${n} candidature${n > 1 ? "s" : ""}. ` : ""}Il est maintenant à l'arrêt. Tu gardes tes fiches, tes CV et tes lettres, et tu peux continuer à suivre tes candidatures.${etat.ouvert ? "" : " Tu n'as rien à payer."}</p>`;
  }

  // 25/12/2026 4e passe : un bouton dans la carte pour arrêter l'agent, et le même endroit pour le relancer
  const arretAgent = () => (window.jobelloAgentArrete ? window.jobelloAgentArrete() : "");
  function etatAgent() {
    const a = arretAgent();
    if (!a) return `<div class="row" style="margin-top:8px"><button type="button" class="ghost" data-cpp="choix-arret">Arrêter…</button></div>`;
    // « pause » et « tout arrêter » : la reprise est en haut de l'accueil (bandeau « Ma recherche »), pas en double ici
    return `<div class="cp-avert" style="margin-top:10px"><b>Ton agent est arrêté.</b> Aucune candidature ne part${a === "accord" ? " : tu as retiré ton accord pour Claude" : ". Pour repartir : « ▶ Relancer mon agent », en haut de l'accueil"}.</div>${a === "accord" ? `<div class="row" style="margin-top:8px"><button type="button" data-cpp="relancer">Relancer mon agent</button></div>` : ""}`;
  }
  window.jobelloArretGroupe = () => !!(etat && etat.actif && !owner() && !arretAgent());
  function choisirArret() {
    const veille = !(typeof veilleArretee === "function" && veilleArretee());
    const choix = (attr, titre, dit) => `<div><button type="button" style="width:100%;min-height:48px" ${attr}>${titre}</button><p class="muted" style="margin:4px 0 0;font-size:.875rem">${dit}</p></div>`;
    const f = feuille(`<h2 style="font-size:1.375rem">Que veux-tu arrêter ?</h2>
      ${choix('data-arr="agent"', "Arrêter mon agent", "Plus aucune candidature ni relance ne part.")}
      ${veille ? choix('data-veille="arreter"', "Arrêter la veille", "Plus de nouvelles offres. Tes candidatures et relances continuent.") : ""}
      ${choix('data-rj="ouvrir"', "J'ai trouvé un poste 🎉", "Mettre ta recherche en pause, en veille douce ou tout arrêter.")}`);
    f.ov.addEventListener("click", (e) => { const b = e.target.closest("[data-arr],[data-veille],[data-rj]"); if (!b) return; f.fermer(); if (b.dataset.arr) arreterAgent(); });
  }
  async function arreterAgent() {
    if (!window.jobelloRecherche || !window.jobelloRecherche.arreter) return;
    if (!confirm("Arrêter ton agent ? Les candidatures pas encore parties passent en pause, plus aucune candidature ni relance ne part et la recherche d'offres s'arrête. Un formulaire déjà en cours s'arrête à sa prochaine étape. La durée de ton " + (etat && etat.palier === "beta" ? "essai" : "pass") + " continue de courir.")) return;
    if (!(await window.jobelloRecherche.arreter())) return;
    try { if (live && live.direct && live.state === "run") live.ctl?.abort(); } catch {} // le dossier en train de s'écrire s'arrête aussi : un seul bouton
    await window.jobelloAnnulerEnvois("tu as arrêté ton agent");
    panneau();
  }
  window.jobelloRelancerAgent = () => relancerAgent(); // bouton de « Mes agents » (direct.js)
  window.jobelloArreterAgent = () => arreterAgent(); // « Arrêter mon agent » dans « Mes agents » : même action, même question
  async function relancerAgent() {
    if (arretAgent() === "accord") {
      if (!confirm("Relancer ton agent ? Il enverra à nouveau ta fiche, ton CV et les offres à Claude (Anthropic), et tes candidatures aux employeurs. Tu acceptes ?")) return;
      if (window.jobelloIA) window.jobelloIA.set(true); // coachplus note l'accord dans le profil (« jobello-ia »)
      return;
    }
    if (window.jobelloRecherche && window.jobelloRecherche.reprendre) window.jobelloRecherche.reprendre();
  }
  // Accord coché à l'activation : il remplace un ancien retrait, et la question n'est pas reposée au premier tri
  const ACCORD_V = "2027-01-01";
  // Agent déjà allumé avec l'ancien texte : le mandat est demandé à part, une fois. Il pouvait déjà envoyer (accord de l'activation), donc rien n'est coupé.
  const mandatAConfirmer = () => !!(state.profil && etat && etat.actif && (!owner() || window.jobelloCoachPlusMoi()) && state.profil.accordCoachplus?.texte !== ACCORD_V);
  const carteMandat = () => (mandatAConfirmer() ? `<div class="cp-card"><h3>Un accord à confirmer</h3><p style="margin:0">Tu donnes mandat à Jobolino (Officina Disegni) d'envoyer des candidatures en ton nom, y compris pour des offres que tu n'as pas lues, selon les <a href="cgu.html" target="_blank" rel="noopener">conditions d'utilisation</a>. Tu peux l'arrêter à tout moment.</p><div class="row" style="margin-top:8px"><button type="button" data-cpp="mandat">Je confirme</button></div></div>` : "");
  async function noterAccord() {
    if (state.profil && state.profil.accordIA && state.profil.accordIA.ok === false && typeof saveProfil === "function") { await window.jobelloRetenirGardees?.().catch(() => {}); await saveProfil({ accordIA: { ...state.profil.accordIA, ok: true, le: new Date().toISOString() } }, "Accord enregistré"); }
    if (window.jobelloIA && !window.jobelloIA.ok()) window.jobelloIA.set(true);
    // 30/12/2026 : preuve de l'accord (texte et date), au changement de version seulement
    if (typeof saveProfil === "function" && state.profil && state.profil.accordCoachplus?.texte !== ACCORD_V) await saveProfil({ accordCoachplus: { texte: ACCORD_V, le: new Date().toISOString() } }, false);
  }

  /* 30/12/2026 (Tullio : « obligé d'appuyer deux fois ») : le navigateur réécrit un peu le HTML posé, donc comparer avec
     innerHTML refaisait les boutons à chaque relecture, parfois sous le doigt : l'appui était perdu. On compare la source. */
  const poser = (el, h) => { if (el.jbSource === h) return; el.innerHTML = h; el.jbSource = h; };
  function panneau() {
    majMesMails();
    const ref = document.getElementById("ag-panel") || document.getElementById("prep-panel");
    let p = document.getElementById("cp-panel");
    const montrer = admin || owner() || (!owner() && etat && (etat.actif || etat.ouvert || betaLibre() || (passFini() && joursFin() >= -14))) || mailsVisibles() || retractable() || demandes().length;
    if (!montrer || !ref) { if (p) p.remove(); return; }
    if (!p) { p = document.createElement("section"); p.id = "cp-panel"; p.className = "home-block"; }
    // « Fais glisser » et « Mes agents » d'abord, les réglages (alertes, mails) dessous
    if (ref.id === "ag-panel") { if (ref.nextElementSibling !== p) ref.after(p); } else if (p.nextSibling !== ref) ref.before(p);
    let h = "";
    if (etat && etat.actif && !owner()) {
      const reste = etat.reste ?? 0;
      h = `<div class="cp-card"><h3>Coach+ · ton agent postule pour toi</h3><p style="margin:0">${etat.jusqu_au ? `${etat.palier === "beta" ? "Essai offert" : "Pass"} jusqu'au ${E(dateFr(etat.jusqu_au))}. ` : ""}${etat.utilises || 0} candidature${(etat.utilises || 0) > 1 ? "s" : ""} envoyée${(etat.utilises || 0) > 1 ? "s" : ""}, encore ${reste} possible${reste > 1 ? "s" : ""}.</p>${bientotFini()}${etatAgent()}<div class="row" style="margin-top:8px"><button type="button" class="ghost" data-cpp="offre">${etat.palier === "beta" ? "Mon essai" : "Mon pass"}</button></div>${zone()}</div>`;
    } else if (betaLibre() && !owner()) {
      h = `<div class="cp-card"><h3>Coach+ offert pour essayer</h3><p style="margin:0">Ton agent cherche les offres qui correspondent à ton CV et envoie jusqu'à ${E(etat.beta.envois)} candidatures en ${E(etat.beta.jours)} jours. C'est offert, pour un nombre de places limité.</p><div class="row" style="margin-top:8px"><button type="button" data-cpp="offre">Essayer gratuitement</button></div></div>`;
    } else if (passFini() && !owner() && (etat.ouvert || joursFin() >= -14)) {
      h = `<div class="cp-card">${finiCarte()}${etat.ouvert ? `<div class="row" style="margin-top:8px"><button type="button" class="primary" data-cpp="offre">${etat.palier === "coach_plus_pass" ? "Reprendre" : "Prendre"} un pass · ${prixPass()} €</button></div>` : ""}</div>`;
    } else if (etat && etat.ouvert && !owner()) {
      const P = pass();
      h = `<div class="cp-card"><h3>Coach+ : ton agent postule pour toi</h3><p style="margin:0">Jusqu'à ${P.envois} candidatures en ${P.jours} jours, seulement là où ton CV correspond au poste à 50 % ou plus. ${E(String(P.prix).replace(".", ","))} €, une seule fois.</p><div class="row" style="margin-top:8px"><button type="button" data-cpp="offre">Découvrir Coach+</button></div></div>`;
    }
    h += carteMandat();
    h += lienRenoncer();
    h += mailsAccueil(); // seulement tant que ce n'est pas branché ; ensuite tout est dans Réglages › Mes mails
    // Propriétaire : Coach+ ne lui est jamais vendu, mais il doit pouvoir le trouver, voir l'offre comme un client
    // (aperçu sans achat possible) et ouvrir le tableau des coûts.
    if (owner()) h += `<div class="cp-card"><h3>Coach+ (vue propriétaire)</h3><p class="muted" style="margin:0">${etat && etat.ouvert ? "La vente est ouverte." : "La vente est fermée : les clients ne voient pas encore l'offre."}${admin ? "" : !(supa() && supa().user) ? " Connecte-toi avec ton compte pour ouvrir le tableau des coûts." : window.jobelloCoachPlusMiroir() ? " Le tableau des coûts est dans l'appli Jobolino." : adminErr ? ` Le tableau des coûts ne répond pas (${E(adminErr.slice(0, 90))}).` : " Le tableau des coûts se charge…"}</p>${moiHtml()}<div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px"><button type="button" data-cpp="apercu">Voir l'offre comme un client</button>${admin ? `<button type="button" class="ghost" data-cpp="couts">Tableau des coûts</button>` : ""}</div></div>`;
    poser(p, h);
    p.hidden = !h; // mails branchés et rien d'autre à dire : pas de bloc vide
  }

  // « Connecter mon Gmail » (22/12/2026, choix de Tullio) : comme pour Tullio, le serveur lit toutes les heures les
  // réponses des recruteurs dans le Gmail de la personne, range chaque mail dans la bonne fiche et prépare la réponse ;
  // il n'envoie depuis son Gmail QUE ce qu'elle a validé (« Valider et envoyer »). Voir agents-serveur/src/gmail.mjs.
  const SERVEUR = "https://jobolino-agents.fly.dev";
  // même condition que litSesMails côté serveur (gmail.mjs) : sans les réponses des recruteurs, aucune relance ne part
  const litMails = () => lectureOn() && !!(gmail && ((gmail.transfert && gmail.transfert.dernier) || gmail.lecture === true));
  const plafondAtteint = () => (gmail && gmail.transfert && gmail.transfert.plafond === todayISO().slice(0, 7)
    ? `<div class="cp-avert">La limite de lecture par Claude est atteinte ce mois-ci : je range les mails que je reconnais sans les analyser, à toi de les lire. Je reprends le 1er du mois prochain.</div>` : "");
  const lectureCoupee = () => (lectureOn() ? "" : `<div class="cp-avert">La lecture des mails est coupée. Tu peux la rallumer dans « Mes automatismes ».</div>`);

  /* ---------- « Mes mails » (30/12/2026, Tullio) ----------
     Sur l'accueil, une petite carte tant qu'il reste quelque chose à brancher. Une fois fait, elle disparaît : tout se
     règle dans Réglages › Mes mails (jobelloMesMails). Relances et réponses : un seul endroit, « Mes automatismes ». */
  const DEBRANCHE = "cp-mails-debranche"; // débranché exprès dans les Réglages : l'accueil ne le redemande pas
  // l'ancien accès en lecture directe (gmail.lecture) lit déjà la boîte : rien de plus à faire
  const mailsBranches = () => !(gmail && gmail.erreur) && (mailsFaits() || (gmailOk() && gmail.lecture === true));
  function resteMails() {
    if (gmail && gmail.erreur) return { t: "Ton Gmail est à reconnecter", d: "Google a coupé l'accès : tes réponses validées et tes relances ne partent plus.", b: "Reconnecter mon Gmail", a: "gmail-on" };
    if (gmailOk() || (gmail && gmail.adresse)) return { t: "Plus qu'une étape pour tes mails", d: `${gmailOk() ? "Ton Gmail est connecté. " : ""}Il reste à me faire suivre ${source() && source() !== "autre" ? `tes mails ${E(NOMS[source()])}` : "tes mails"} : je pourrai alors lire les réponses des recruteurs.`, b: "Finir le branchement", a: "guide-mails" };
    return { t: "Branche tes mails", d: "Je lis les réponses des recruteurs, je mets tes fiches à jour et je prépare tes réponses. À faire une seule fois.", b: "Brancher mes mails", a: "guide-mails" };
  }
  const carteReste = (pied) => { const x = resteMails(); return `<div class="cp-card cp-mails"><h3>📩 ${x.t}</h3><p>${x.d}</p><button type="button" class="primary" data-cpp="${x.a}">${x.b}</button>${pied ? `<p class="cp-pied">${pied}</p>` : ""}</div>`; };
  function mailsAccueil() {
    if (!mailsVisibles() || !gmailLu) return ""; // pas encore lu : on ne redemande pas à quelqu'un de déjà branché
    if (mailsBranches()) { try { localStorage.removeItem(DEBRANCHE); } catch {} return plafondAtteint(); }
    let expres = false; const rebranche = !!(gmail && (gmail.email || gmail.adresse || gmail.erreur));
    try { if (rebranche) localStorage.removeItem(DEBRANCHE); expres = !!localStorage.getItem(DEBRANCHE); } catch {}
    return expres ? "" : carteReste("Ensuite, tout se règle dans Réglages › Mes mails.");
  }
  // une ligne pour l'écran des Réglages
  window.jobelloMailsResume = () => (!gmailLu ? "Brancher ou vérifier la lecture de tes mails" : gmail && gmail.erreur ? "Ton Gmail est à reconnecter" : gmailOk() ? `Gmail connecté · ${gmail.email}` : gmail && gmail.adresse ? `Ta boîte ${NOMS[source()] || "mail"}${transfertOk() ? " est branchée" : " : une étape à finir"}` : "Pas encore branchés");
  let mesMails = null;
  function mesMailsHtml() {
    const t = (gmail && gmail.transfert) || {}, auto = lignesAuto(), dit = (k, nom) => { const x = auto.find((y) => y.k === k); return `<p>${nom} : <b>${x.on ? (/^Rien ne part/.test(x.n || "") ? "à l'arrêt" : "allumées") : "éteintes"}</b>${x.on && x.n ? `<br>${E(x.n)}` : ""}</p>`; };
    const recu = t.dernier ? `Dernier mail reçu le ${E(new Date(t.dernier).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }))}. ` : "";
    return `${mailsBranches() ? "" : carteReste("")}${plafondAtteint()}${lectureCoupee()}
      ${gmailOk() ? `<div class="cp-card cp-mails"><h3><i class="cp-ok" aria-hidden="true">✓</i>Gmail connecté</h3><p class="cp-mel">${E(gmail.email)}</p><p>Tes réponses validées et tes relances partent de cette adresse.</p><button type="button" class="ghost" data-cpp="gmail-off">Déconnecter mon Gmail</button></div>` : ""}
      ${mailsBranches() ? `<div class="cp-card cp-mails"><h3><i class="cp-ok" aria-hidden="true">✓</i>Réponses des recruteurs</h3><p>${recu}Je lis tes mails toutes les heures, de 8 h à 20 h. Claude (Anthropic) repère ceux des recruteurs, je ne garde que ceux-là.</p><button type="button" class="ghost" data-cpp="guide-mails">${gmailOk() ? "Changer de boîte mail" : "Changer de boîte ou ajouter un Gmail"}</button></div>` : ""}
      ${gmail && (gmail.email || gmail.adresse) ? `<div class="cp-card cp-mails"><h3>Relances et réponses</h3>${dit("relances", "Relances automatiques")}${dit("reponses", "Réponses automatiques")}<button type="button" class="ghost" data-cpp="automatismes">Modifier</button></div>` : ""}
      ${aideAlertes()}`;
  }
  function majMesMails() { const z = mesMails && document.body.contains(mesMails.ov) && mesMails.$("#cp-mesmails"); if (z) poser(z, mesMailsHtml()); }
  window.jobelloMesMails = async () => {
    if (!gmailLu) await lire().catch(() => {});
    if (!mailsVisibles()) return toast("Pas de réseau, réessaie");
    if (!(gmail && (gmail.email || gmail.adresse || gmail.erreur))) return guide(false); // rien de branché : droit au guide
    mesMails = feuille(`<h2 style="font-size:1.375rem">Mes mails</h2><div id="cp-mesmails" class="cp-autos"></div>`);
    majMesMails();
  };
  // Transfert (22/12/2026, choix de Tullio « sans audit Google ») : Jobolino n'a que le droit d'ENVOYER depuis Gmail ;
  // pour lire les réponses des recruteurs, la boîte de la personne (Gmail ou autre) transfère ses mails vers SON adresse
  // Jobolino (gmail.adresse), une fois. Sans Gmail : POST /gmail/adresse crée l'adresse (gmail.email reste vide).
  const NOMS = { gmail: "Gmail", icloud: "iCloud", outlook: "Outlook / Hotmail", orange: "Orange", sfr: "SFR", free: "Free", yahoo: "Yahoo", laposte: "La Poste", autre: "mail" };
  const domaineSource = () => { const m = String((state.profil && state.profil.email) || "").toLowerCase().split("@")[1] || "";
    return /gmail|googlemail/.test(m) ? "gmail" : /icloud|me\.com|mac\.com/.test(m) ? "icloud" : /outlook|hotmail|live|msn/.test(m) ? "outlook" : /orange|wanadoo/.test(m) ? "orange" : /sfr|neuf/.test(m) ? "sfr" : /free\.fr/.test(m) ? "free" : /yahoo|ymail/.test(m) ? "yahoo" : /laposte/.test(m) ? "laposte" : m ? "autre" : ""; };
  // la boîte d'où partent les mails : ce que la personne a choisi, sinon Gmail s'il est branché, sinon d'après l'e-mail du profil
  const source = () => (gmail && gmail.transfert && gmail.transfert.source) || (gmail && gmail.email ? "gmail" : "") || choixBoite || domaineSource();
  let choixBoite = (() => { try { return localStorage.getItem("cp-boite") || ""; } catch { return ""; } })();
  // les gestes du transfert, boîte par boîte (guide « Branche tes mails » et « Mes automatismes »)
  function etapes(src = source(), g = gmail) {
    const t = (g && g.transfert) || {}, li = (l) => `<ol style="margin:4px 0 0;padding-left:20px;line-height:1.5">${l.map((x) => `<li>${x}</li>`).join("")}</ol>`;
    const lien = (u, txt) => `<a href="${E(u)}" target="_blank" rel="noopener">${txt}</a>`;
    const colle = "colle ton adresse Jobolino";
    if (src === "icloud") return li([`Sur un ordinateur (ou dans Safari en « site pour ordinateur »), ouvre ${lien("https://www.icloud.com/mail", "iCloud Mail")}.`, "Touche la roue dentée (Réglages), puis « Réexpédition ».", `Coche « Réexpédier mes e-mails à », ${colle}, et laisse décochée « Supprimer les messages après réexpédition ».`, "Touche « Enregistrer ». Tes mails restent dans iCloud, j'en reçois une copie."]);
    if (src === "outlook") return li([`Ouvre ${lien("https://outlook.live.com/mail/0/options/mail/forwarding", "Outlook › Paramètres › Courrier › Transfert")}.`, `Active « Activer le transfert », ${colle}.`, "Coche « Conserver une copie des messages transférés », puis « Enregistrer ».", "Si Outlook te demande de vérifier ton compte (code par SMS), fais-le : c'est une protection de Microsoft."]);
    if (src === "yahoo") return li(["Yahoo ne fait plus suivre les mails gratuitement : il faut l'option payante Yahoo Mail Plus.", `Avec Yahoo Mail Plus : ouvre tes mails Yahoo sur un ordinateur, Paramètres › Plus de paramètres › Boîtes aux lettres › ton adresse, puis « Transfert » : ${colle}.`, "Sans payer : choisis « Gmail » plus haut. Tu crées un Gmail gratuit, tes candidatures partent de lui, et les réponses des recruteurs y arrivent."]);
    if (src === "orange") return li([`Ouvre ${lien("https://messagerie.orange.fr", "la messagerie Orange")} sur un ordinateur.`, "Va dans les Réglages (roue dentée), rubrique « Transfert » ou « Redirection des mails ».", `Active le transfert, ${colle} et garde une copie dans ta boîte.`, "Enregistre."]);
    if (src === "gmail") return li([`Ouvre ${lien("https://mail.google.com/mail/" + (gmail && gmail.email ? "?authuser=" + encodeURIComponent(gmail.email) : "u/0/") + "#settings/fwdandpop", "Gmail › Paramètres › Transfert et POP/IMAP")} (sur un ordinateur, ou dans le navigateur du téléphone en « version ordinateur »).`, `Touche « Ajouter une adresse de transfert », ${colle}, puis « Suivant » et « Continuer ».`, t.code ? `Si Gmail te demande un code, colle celui-ci : <b class="mono">${E(t.code)}</b> puis « Valider ».` : "Je confirme tout seul. Si Gmail te demande un code, il s'affichera ici dans une minute.", "Coche « Transférer une copie des messages reçus à » ton adresse Jobolino, laisse « conserver la copie dans la boîte de réception », puis « Enregistrer les modifications »."]);
    return li([`Ouvre ta messagerie ${E(NOMS[src] && src !== "autre" ? NOMS[src] : "")} sur un ordinateur, puis ses Réglages (ou Préférences).`, "Cherche « Transfert », « Redirection » ou « Réexpédition ».", `Active-le, ${colle} et garde une copie dans ta boîte.`, "Enregistre. Si ta messagerie ne sait pas transférer, choisis « Gmail » plus haut : tu crées un Gmail gratuit et c'est lui qui me fait suivre tes mails."]);
  }

  /* ---------- Guide « Branche tes mails » (22/12/2026, Tullio) ----------
     S'ouvre tout seul une seule fois après l'activation de Coach+ (bêta ou pass), et au retour de Google ; ensuite
     seulement sur demande. On demande d'abord où arrivent ses mails (Gmail, iCloud, Outlook, Orange, autre) :
     - Gmail : 1. Connecter mon Gmail (envoi des réponses validées) ; 2. le faire suivre à son adresse Jobolino (lecture).
     - autre boîte (« s'ils n'ont pas de Gmail », Tullio) : 1. leur boîte fait suivre ses mails directement à l'adresse
       Jobolino (lecture, aucun Gmail nécessaire) ; 2. facultatif : créer un Gmail et le connecter pour que les réponses
       et les relances partent toutes seules (sinon elles partent d'un geste depuis la fiche). */
  const gmailOk = () => !!(gmail && gmail.email && !gmail.erreur);
  const transfertOk = () => !!(gmail && gmail.transfert && gmail.transfert.dernier);
  const mailsFaits = () => transfertOk() && (gmailOk() || source() !== "gmail");
  let guideOuvert = null, pasChoisi = null; // étape dépliée au doigt ("" : tout replié), sinon la première à faire
  async function adresseSansGmail(src) {
    try {
      const r = await fetch(SERVEUR + "/gmail/adresse?source=" + encodeURIComponent(src), { method: "POST", headers: { authorization: "Bearer " + (await jeton()) } });
      if (!r.ok) throw 0;
      const j = await r.json(); gmail = { ...(gmail || {}), adresse: j.adresse, lecture: false, transfert: { ...((gmail && gmail.transfert) || {}), source: j.source } };
    } catch { toast("Je n'arrive pas à créer ton adresse, réessaie dans un instant"); }
    majGuide(); panneau();
  }
  async function choisirBoite(src) {
    choixBoite = src; try { localStorage.setItem("cp-boite", src); } catch {}
    if (gmail && gmail.adresse) gmail.transfert = { ...(gmail.transfert || {}), source: src };
    majGuide();
    // on garde le choix sur le serveur dès qu'il y a une adresse (et on la crée tout de suite pour une boîte sans Gmail)
    if ((gmail && gmail.adresse) || src !== "gmail") await adresseSansGmail(src);
  }
  // sans abonnement, aucun accord n'a encore été donné : on le demande avant de brancher quoi que ce soit
  const accordMails = () => !!(etat && etat.actif) || !!(state.profil && state.profil.accordIA && state.profil.accordIA.ok === true);
  const guideHtml = () => (typeof insecables === "function" ? insecables(guideTexte()) : guideTexte()); // « … » jamais coupé en bout de ligne
  function guideTexte() {
    if (!accordMails()) return `<h2 style="font-size:1.375rem">📩 Branche tes mails</h2>
      <div class="cp-card" style="font-size:.875rem"><p style="margin:0">Jobolino reçoit les mails que tu lui fais suivre et les envoie à <b>Claude (Anthropic)</b> pour repérer ceux des recruteurs, mettre tes candidatures à jour et préparer tes réponses. Les autres ne sont pas gardés. Si tu connectes ton Gmail, tes relances partent toutes seules (tu peux les couper). <a href="confidentialite.html" target="_blank" rel="noopener">En savoir plus</a></p></div>
      <label style="display:flex;gap:8px;align-items:flex-start;font-size:.875rem"><input type="checkbox" id="cp-mails-ia" style="margin-top:3px"> J'accepte que Jobolino envoie ces mails à Claude (Anthropic).</label>
      <button type="button" class="primary" data-cpg="accord">Continuer</button>`;
    /* 30/12/2026 (Tullio s'est perdu entre « faire suivre » et « envoyer pour moi ») : deux choses nommées par ce qu'elles
       font, RECEVOIR et ENVOYER, et une seule dépliée à la fois (la première pas encore faite, ou celle qu'il touche). */
    const src = source(), g1 = gmailOk(), g2 = transfertOk(), t = (gmail && gmail.transfert) || {};
    const boite = NOMS[src] && src !== "autre" ? NOMS[src] : "";
    const choix = `<div class="cp-card"><b>Où arrivent les réponses des recruteurs ?</b><div class="chips" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">${["gmail", "icloud", "outlook", "orange", "sfr", "free", "yahoo", "laposte", "autre"].map((k) => `<button type="button" class="small${k === src ? "" : " ghost"}" data-cpg-boite="${k}" aria-pressed="${k === src}">${E(k === "autre" ? "Autre" : NOMS[k])}</button>`).join("")}</div></div>`;
    const pas = {
      envoyer: { ok: g1, t: src === "gmail" ? "Envoyer tes mails" : "Envoyer tes mails (facultatif)",
        fait: `Tes réponses validées partent de ${E((gmail && gmail.email) || "")}${litMails() ? ", tes relances aussi" : ", tes relances aussi dès que je reçois tes mails"}.${src === "gmail" ? "" : " Pense à me faire suivre aussi les mails de ce Gmail (mêmes gestes, dans Gmail)."}`,
        h: `<p style="margin:0">${src === "gmail" ? "Tes réponses et tes relances partiront de ton adresse. Celles que je t'envoie sans ton « Valider » disent en haut qu'elles viennent d'un assistant IA." : `Avec un Gmail, tes réponses validées et tes relances partent toutes seules. Sans, elles t'attendent sur chaque fiche et tu les envoies d'un geste.${boite ? ` ${E(boite)} ne me laisse pas envoyer à ta place.` : ""}`}</p>
        <ol style="margin:6px 0 0;padding-left:20px;line-height:1.5">
          ${src === "gmail" ? "" : `<li>Pas encore de Gmail ? <a href="https://accounts.google.com/signup" target="_blank" rel="noopener">Crée-le gratuitement</a> (2 minutes, choisis « Pour mon usage personnel »).</li>`}
          <li>Touche « Connecter mon Gmail » et choisis ton compte.</li>
          <li>Lis les accès que Google affiche. Si un avertissement apparaît, c'est à toi de décider de continuer.</li>
          <li>Coche « Envoyer des e-mails en votre nom », puis « Continuer ».</li>
        </ol>
        <div class="row" style="margin-top:8px"><button type="button" class="primary" data-cpp="gmail-on">Connecter mon Gmail</button></div>` },
      recevoir: { ok: g2, t: "Recevoir les réponses des recruteurs",
        fait: "Je reçois tes mails, je garde seulement ceux des recruteurs et je mets tes fiches à jour. Les offres de tes alertes emploi arrivent aussi par là : active-les plus bas.",
        h: `<p style="margin:0">${E(boite || "Ta boîte")} me fait suivre une copie de tes mails. Claude (Anthropic) repère ceux des recruteurs et les offres de tes alertes, les autres ne sont pas gardés.</p>
        ${gmail && gmail.adresse ? `<p style="margin:8px 0 4px">Ton adresse Jobolino : <b class="mono" style="word-break:break-all">${E(gmail.adresse)}</b> <button type="button" class="small" data-cpp="copier-adresse">Copier</button></p>${/^https:\/\/(mail-settings|mail)\.google\.com\//.test(t.lien || "") ? `<p style="margin:8px 0"><b>Google attend ta confirmation :</b> <a href="${E(t.lien)}" target="_blank" rel="noopener">confirmer le transfert chez Google</a></p>` : ""}${etapes(src)}
        <p class="muted" style="margin:8px 0 0;font-size:.875rem">${src === "gmail" && (t.confirmeAuto || t.codeLe) ? "Gmail a bien reconnu ton adresse Jobolino. Il reste à cocher « Transférer une copie » et à enregistrer : la case se cochera au premier mail reçu." : "La case se cochera toute seule au premier mail reçu."}</p>
        <div class="row" style="margin-top:8px"><button type="button" class="ghost small" data-cpg="verifier">J'ai fini, vérifie</button></div>` : `<p class="muted" style="margin:8px 0 0">${src === "gmail" && !g1 ? "D'abord l'étape 1 : ton adresse Jobolino s'affichera ici." : "Ton adresse Jobolino arrive dans un instant…"}</p>`}` },
    };
    const ordre = !src ? [] : src === "gmail" ? ["envoyer", "recevoir"] : ["recevoir", "envoyer"];
    const ouvert = pasChoisi !== null && !(pas[pasChoisi] && pas[pasChoisi].ok) ? pasChoisi : ordre.find((k) => !pas[k].ok);
    const etapesHtml = ordre.map((k, i) => { const x = pas[k], tete = `<i class="cp-num${x.ok ? " fait" : ""}" aria-hidden="true">${x.ok ? "✓" : i + 1}</i><b>${x.t}</b>`;
      return x.ok ? `<div class="cp-card cp-pas"><div class="cp-tete">${tete}</div><p class="muted">${x.fait}</p></div>`
        : `<details class="cp-card cp-pas" data-pas="${k}"${k === ouvert ? " open" : ""}><summary class="cp-tete">${tete}</summary><div class="cp-corps">${x.h}</div></details>`; }).join("");
    const fini = mailsFaits();
    return `<h2 style="font-size:1.375rem">📩 Branche tes mails</h2>
      <p style="margin:0">Deux réglages séparés : <b>recevoir</b> les réponses des recruteurs, et <b>envoyer</b> tes mails. Chacun se fait une seule fois.</p>
      ${choix}${etapesHtml}
      ${fini ? `<div class="cp-card cp-plus"><b>${g1 ? "Tout est branché ✓" : "Tes mails sont branchés ✓"}</b><p style="margin:4px 0 0">Je lis tes mails toutes les heures, de 8 h à 20 h. Tes réponses t'attendent sur chaque fiche ${g1 ? "et ne partent qu'après ton « Valider et envoyer » (sauf si tu allumes « Réponses automatiques »)" : "et tu les envoies d'un geste"}. Pour changer quelque chose : Réglages › Mes mails.</p></div>` : `<p class="muted" style="font-size:.875rem;margin:0">Tu peux le finir plus tard, depuis l'accueil.</p>`}
      ${etat && etat.actif ? window.jobelloCarteChrome() : ""}
      <p class="muted" style="font-size:.8125rem;margin:0">Tu peux tout débrancher quand tu veux dans Réglages › Mes mails. Détails dans la <a href="confidentialite.html" target="_blank" rel="noopener">politique de confidentialité</a>.</p>`;
  }
  function guide(auto) {
    if (!etat || !mailsVisibles()) return;
    if (auto && document.querySelector(".cp-autos")) return; // « Mes automatismes » ouvert : pas par-dessus
    if (auto) { const k = "cp-guide-mails", j = todayISO(); try { if (mailsFaits() || localStorage.getItem(k)) return; localStorage.setItem(k, j); } catch {} }
    if (guideOuvert && document.body.contains(guideOuvert.ov)) return majGuide();
    document.querySelectorAll(".cp-ov").forEach((o) => o.remove());
    pasChoisi = null;
    guideOuvert = feuille(`<button type="button" class="ghost" data-cpx="fermer" style="align-self:flex-end">Plus tard</button><div id="cp-guide"></div>${aideAlertes()}`); majGuide();
    guideOuvert.ov.addEventListener("click", async (e) => {
      const bx = e.target.closest("[data-cpg-boite]"); if (bx) { e.preventDefault(); pasChoisi = null; return choisirBoite(bx.dataset.cpgBoite); }
      const so = e.target.closest("[data-pas] > summary"); if (so) { e.preventDefault(); const d = so.parentNode; pasChoisi = d.open ? "" : d.dataset.pas; return majGuide(); }
      if (e.target.closest("[data-cpg=accord]")) {
        e.preventDefault();
        if (!guideOuvert.ov.querySelector("#cp-mails-ia").checked) return toast("Coche la case pour continuer");
        const accordIA = { ...state.profil?.accordIA, ok: true, le: new Date().toISOString() };
        if (typeof saveProfil !== "function" || !(await saveProfil({ accordIA }, "Accord enregistré"))) return;
        state.profil = { ...(state.profil || {}), accordIA }; if (window.jobelloIA) window.jobelloIA.set(true);
        return majGuide();
      }
      if (!e.target.closest("[data-cpg=verifier]")) return;
      e.preventDefault(); await lire(); majGuide();
      toast(transfertOk() ? "Transfert actif ✓" : "Pas encore reçu de mail transféré : vérifie les réglages de transfert, ou attends ton prochain mail");
    });
    // boîte déjà connue (profil) mais pas encore d'adresse : on la crée tout de suite
    const s = source(); if (accordMails() && s && s !== "gmail" && !(gmail && gmail.adresse)) adresseSansGmail(s);
  }
  function majGuide() { const el = guideOuvert && document.body.contains(guideOuvert.ov) && guideOuvert.ov.querySelector("#cp-guide"); if (el) poser(el, guideHtml()); }
  window.jobelloGuideMails = () => guide(false);

  // « Réponses automatiques » (22/12/2026, Tullio) : éteint par défaut, dans « Mes automatismes ». Allumé, la réponse préparée
  // (accepter l'entretien proposé, ou proposer d'autres moments si tu as déjà un entretien ce jour-là) part sans attendre
  // ton « Valider et envoyer ». Jamais pour une proposition d'embauche. Réglage : profil.coachplus.reponsesAuto.
  const repAutoOn = () => !!(state && state.profil && state.profil.coachplus && state.profil.coachplus.reponsesAuto);
  // « Relances automatiques » (25/12/2026) : allumé par défaut. Réglage : profil.coachplus.relancesAuto.
  const relancesOn = () => !(state && state.profil && state.profil.coachplus && state.profil.coachplus.relancesAuto === false);
  async function basculerRelances(on) {
    const cp = { ...((state.profil && state.profil.coachplus) || {}), relancesAuto: !!on };
    if (typeof saveProfil === "function" && (await saveProfil({ coachplus: cp }, on ? "Je relancerai tout seul" : "Plus de relance automatique"))) state.profil.coachplus = cp;
    panneau();
  }
  // Alertes emploi (25/12/2026) : ces sites refusent les robots ; leurs alertes par mail arrivent par le transfert.
  const nomCle = (x) => String(x || "").toLowerCase().replace(/\(.*?\)/g, "").trim();
  // les sites d'emploi et les outils des sites carrières, prêts pour la règle Gmail « jamais en spam » (les réseaux sociaux : seulement leurs alertes)
  const FILTRE_GMAIL = "https://mail.google.com/mail/#create-filter/from=" + ["notification@emails.hellowork.com", "emploi@emails.hellowork.com", "contact@emails.hellowork.com", "indeed.com", "indeedemail.com", "jobalerts-noreply@linkedin.com", "jobs-noreply@linkedin.com", "jobs-listings@linkedin.com", "apec.fr", "cadremploi.fr", "welcometothejungle.com", "meteojob.com", "jobteaser.com", "glassdoor.com", "francetravail.fr", "jobijoba.com", "jooble.org", "talent.com", "monster.fr", "keljob.com", "myworkday.com", "smartrecruiters.com", "successfactors.com", "successfactors.eu", "talent-soft.com", "profils.org", "gestmax.fr", "taleez.com", "teamtailor-mail.com", "greenhouse-mail.io", "lever.co", "icims.com", "avature.net"].map(encodeURIComponent).join("+OR+");
  function aideAlertes() {
    if (!window.jbPlateformesPour) return "";
    // seulement ce qui vient d'un mail d'alerte : « recues » (posé par alertes.mjs) et les offres marquées « Reçue par ton alerte »
    const al = state.alertes || {}, recues = new Set(Object.keys(al.recues || {}).concat((al.offres || []).filter((o) => String(o.pourquoi || "").startsWith("Reçue par ton alerte")).map((o) => o.source)).map(nomCle));
    const C = window.jbPlateformesPour(state.profil);
    const ligne = (p) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px"><span>${E(p.nom)}${recues.has(nomCle(p.nom)) ? ` <b>reçue ✓</b>` : ""}</span><a class="btn small ghost" href="${E(p.alerte_url)}" target="_blank" rel="noopener">${p.alerte_mail === "oui" ? "Créer mon alerte" : "Ouvrir le site"}</a></div>`;
    // 30/12/2026 (Tullio : « faudra bien l'expliquer au moment de la connexion la première fois ») : ouvert tant qu'aucune alerte n'est arrivée
    const boite = source(), gm = boite === "gmail" || gmailOk();
    const spam = `<div style="margin-top:10px"><b>Aucune offre n'arrive ? Regarde tes spams.</b><p style="margin:4px 0">Un mail classé en spam ne m'est pas transféré. Ouvre-le dans ta boîte et touche « Signaler comme non-spam » (ou « Courrier légitime »).</p>${gm ? `<details><summary>Dans Gmail, pour tous les sites d'un coup (sur ordinateur)</summary><ol style="margin:6px 0 0;padding-left:20px;line-height:1.5"><li><a href="${E(FILTRE_GMAIL)}" target="_blank" rel="noopener">Ouvre cette recherche dans Gmail</a> : les sites y sont déjà écrits.</li><li>À droite de la barre de recherche, touche les réglages, puis « Créer un filtre ».</li><li>Coche « Ne jamais envoyer dans le dossier Spam », puis « Créer un filtre ».</li></ol></details>` : ""}</div>`;
    return `<details${Object.keys(al.recues || {}).length || alerteRecue() ? "" : " open"} style="margin-top:8px;font-size:.875rem"><summary><b>🔔 Recevoir ici les offres de tes sites d'emploi</b></summary><p style="margin:6px 0">Active l'alerte par e-mail sur chaque site où tu es inscrit, y compris les sites carrières des entreprises : ${transfertOk() ? "les offres arrivent ici, triées selon ta fiche" : "quand tu auras branché tes mails, les offres arriveront ici, triées selon ta fiche"}. Tu n'as plus qu'à swiper.</p>${C.une.map(ligne).join("")}${C.plus.length ? `<details style="margin-top:8px"><summary class="btn small ghost">Voir plus</summary>${C.plus.map(ligne).join("")}</details>` : ""}${spam}</details>`;
  }
  /* Mise en avant de l'aide ci-dessus (25/12/2026) : une étape après la visite d'accueil (une seule fois), puis une petite
     carte sur l'accueil tant qu'aucune offre n'est arrivée par une alerte. */
  const lu = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const noter = (k) => { try { localStorage.setItem(k, "1"); } catch {} };
  function alerteRecue() {
    if (lu("aideAlertes.recue")) return true;
    if (Object.keys((state.alertes && state.alertes.recues) || {}).length) { noter("aideAlertes.recue"); return true; }
    // « pourquoi » est posé par le serveur sur les seules offres lues dans une alerte (alertes.mjs)
    const oui = ((state.alertes && state.alertes.offres) || []).some((o) => String(o.pourquoi || "").startsWith("Reçue par ton alerte"));
    if (oui) noter("aideAlertes.recue");
    return oui;
  }
  // Les premières plateformes à alerte mail utiles au métier (plateformes.js) ; repli si le fichier manque (vieux cache)
  const SITES_REPLI = [["Indeed", "https://fr.indeed.com/"], ["LinkedIn", "https://www.linkedin.com/jobs/"], ["HelloWork", "https://www.hellowork.com/fr-fr/emploi/recherche.html"]]
    .map(([nom, alerte_url]) => ({ nom, alerte_url, alerte_mail: "oui" }));
  function sitesMetier() {
    const C = window.jbPlateformesPour ? window.jbPlateformesPour(state.profil) : null;
    const L = C ? C.une.concat(C.plus).filter((p) => p.alerte_mail === "oui").slice(0, 5) : [];
    return L.length ? L : SITES_REPLI;
  }
  const liensAlertes = () => `<div class="chips" style="display:flex;flex-wrap:wrap;gap:6px">${sitesMetier().map((p) => `<a class="btn small ghost" href="${E(p.alerte_url)}" target="_blank" rel="noopener">${E(p.nom)}</a>`).join("")}</div>`;
  const nomsSites = () => sitesMetier().slice(0, 3).map((p) => p.nom.replace(/\s*\(.*?\)/g, "")).join(", ");
  const titreAlertes = () => `Reçois ici les offres : ${E(nomsSites())}…`;
  const texteAlertes = () => `Crée tes alertes sur ces sites : ${transfertOk() ? "comme tes mails sont transférés à Jobolino, leurs offres arrivent ici" : "quand tu auras branché tes mails, leurs offres arriveront ici"}. Fais ta recherche sur le site, puis active l'alerte par e-mail.`;
  // lu par offres-auto.js
  window.jobelloAlertesInfo = () => ({ noms: nomsSites(), ouverts: mailsVisibles(), recus: transfertOk() });
  // renvoie false si l'étape n'a pas lieu d'être ; sinon « suite » est appelée quand la personne l'a passée
  window.jobelloEtapeAlertes = (suite) => {
    if (owner() || !mailsVisibles() || lu("aideAlertes.vue") || alerteRecue()) return false;
    noter("aideAlertes.vue");
    const e = feuille(`<h2 style="font-size:1.375rem">${titreAlertes()}</h2><p style="margin:0">${texteAlertes()}</p>${liensAlertes()}
      <button type="button" class="primary" data-al="regler">Régler le transfert de mes mails</button>
      <a href="#" data-cpx="fermer" style="text-align:center">Plus tard</a>`);
    e.ov.querySelector("button[data-cpx=fermer]").remove(); // « Plus tard » suffit
    e.ov.addEventListener("click", (ev) => {
      if (ev.target.closest("a[data-cpx=fermer]")) { ev.preventDefault(); if (suite) suite(); return; }
      if (!ev.target.closest("[data-al=regler]")) return;
      e.fermer(); guide(false);
      if (guideOuvert && suite) guideOuvert.ov.addEventListener("click", (x) => { if (x.target.closest("[data-cpx=fermer]")) suite(); });
    });
    return true;
  };
  /* ---------- « Mes automatismes » (26/12/2026, demande du propriétaire) : un interrupteur par chose ----------
     Chaque interrupteur écrit le champ que le serveur lit déjà : veille.active, coachplus.relancesAuto, coachplus.reponsesAuto ;
     ajoutés ici et respectés par agents-serveur : coachplus.lectureMails, coachplus.envoisAuto, coachplus.chrome. */
  let auto = null; // { feuille, adresse }
  const veilleOn = () => profilLu()?.veille?.active !== false && !["pause", "arret"].includes(profilLu()?.recherche?.mode);
  const delegue = () => owner() && !(mails && mails.proprio_par_appli); // ses tâches Claude s'occupent encore de ses mails
  function lignesAuto() {
    const coach = !!window.jobelloCoachPlus(), stop = arretAgent(), mode = profilLu()?.recherche?.mode;
    const calme = stop || mode === "douce" || mode === "oeil";
    const chezClaude = window.jobelloCoachPlusMiroir() ? "Réglage suivi par l'appli Jobolino. Pour relier tes mails, ouvre l'appli sur ton téléphone." : delegue() ? "Pour ton compte, tes tâches Claude s'en occupent encore : ce bouton agira quand l'appli prendra le relais." : "";
    const mailsFermes = !delegue() && !mailsVisibles() ? "Sert quand tes mails sont ouverts dans Jobolino (Coach+)." : "";
    // sans Gmail connecté, rien ne part tout seul (boîte Orange, iCloud… : seulement la lecture)
    const sansGmail = !delegue() && gmailLu && !gmailOk() ? "Rien ne part : connecte ton Gmail pour ça. Sinon, c'est toi qui envoies." : "";
    const enPause = window.jobelloReprenable ? (state.cands || []).filter(window.jobelloReprenable).length : 0;
    return [
      { k: "veille", t: "Veille des offres", d: "Je cherche de nouvelles offres pour toi chaque jour.", on: veilleOn(),
        n: ["pause", "arret"].includes(mode) ? "Ta recherche est en pause : allume pour la reprendre." : "" },
      { k: "lecture", t: "Lecture des mails des recruteurs", d: "Je lis leurs réponses et je mets tes fiches à jour.", on: lectureOn(),
        n: chezClaude || mailsFermes || (lectureOn() ? (!gmail || (!gmail.adresse && !gmail.email) ? "Branche d'abord tes mails pour que ça marche." : "") : "Coupée : les mails qui arrivent ne sont pas lus. Les candidatures d'avant ne seront plus relancées toutes seules.") },
      { k: "relances", t: "Relances automatiques", d: "Je relance les recruteurs sans réponse : après 7 jours, 2 fois au plus. Le mail dit qu'un assistant IA l'envoie pour toi.", on: relancesOn(),
        n: chezClaude || mailsFermes || (!lectureOn() ? "Rien ne part : la lecture des mails est coupée." : relancesOn() && sansGmail ? sansGmail : calme ? "Rien ne part tant que ta recherche est en pause ou en veille." : "") },
      { k: "reponses", t: "Réponses automatiques", d: "Je réponds seul aux invitations d'entretien, en disant qu'un assistant IA écrit pour toi. Le reste attend ton accord.", on: repAutoOn(),
        n: chezClaude || mailsFermes || (repAutoOn() && !lectureOn() ? "Rien ne part : la lecture des mails est coupée." : repAutoOn() && sansGmail ? sansGmail : repAutoOn() && calme ? "Rien ne part tant que ta recherche est en pause ou en veille." : "") },
      { k: "envois", t: "Envois des candidatures par l'agent", d: "Mon agent envoie tes candidatures à ta place.", on: coach && envoisOn() && !stop, off: !coach,
        n: !coach ? "Avec Coach+." : stop ? "Ton agent est arrêté : allume pour le relancer." : envoisOn() && enPause ? `${enPause} envoi${enPause > 1 ? "s" : ""} en pause : touche « Reprendre » dans « Mes agents ».` : "" },
      { k: "chrome", t: "Agent dans Chrome", d: "Si un site refuse mon serveur, ton ordinateur envoie la candidature.", on: coach && chromeOn(), off: !coach,
        n: !coach ? "Avec Coach+." : !chromeOn() ? "" : chromeRelie() ? "Ton ordinateur est relié." : "Il faut l'extension Jobolino dans Chrome, sur ton ordinateur." },
      { k: "monclaude", t: "Postuler avec mon Claude", d: (window.JB_NATIVE ? "Ton" : "Si tu as un abonnement Claude payant, ton") + " propre Claude envoie tes candidatures dans Chrome, sur ton ordinateur.", on: coach && claudeOn(), off: !coach,
        n: !coach ? "Avec Coach+." : claudeOn() ? "Il envoie quand il passe, ordinateur allumé et Chrome ouvert." : "" },
      { k: "contacts", t: "Recherche d'un contact", d: "Quand une candidature est partie, je cherche à qui écrire, sur des pages publiques. C'est toi qui écris, jamais moi.", on: coach && contactsOn(), off: !coach,
        n: !coach ? "Avec Coach+." : contactsOn() && stop ? "Rien n'est cherché tant que ta recherche ou ton agent est arrêté." : "" },
      // appli des stores : ces deux réglages se font sur l'ordinateur ; ici, seulement s'ils servent déjà (pour pouvoir les couper)
    ].filter((x) => !window.JB_NATIVE || (x.k !== "chrome" && x.k !== "monclaude") || (x.k === "chrome" ? chromeRelie() : claudeOn()));
  }
  // propriétaire avant la bascule : son adresse de réception se crée et s'affiche, rien n'est lu (proprio.mjs, reception.mjs)
  function monAdresse() {
    if (!delegue() || window.jobelloCoachPlusMiroir()) return ""; // le serveur refuse le jeton du site
    const g = auto && auto.adresse;
    if (!g) return "";
    if (!g.adresse) return `<div class="cp-adr"><b>Ton adresse de réception</b><p>Crée-la maintenant : rien ne sera lu pour l'instant.</p><button type="button" data-auto-adr="creer">Créer mon adresse</button></div>`;
    return `<div class="cp-adr"><b>Ton adresse de réception</b><p class="mono">${E(g.adresse)}</p><button type="button" class="ghost" data-auto-adr="copier">Copier</button><p>Rien n'est lu pour l'instant.</p><details><summary>Comment me faire suivre tes mails</summary>${etapes(source(), g)}</details></div>`;
  }
  // 30/12/2026 (Tullio le cherchait ici) : sans Gmail connecté, ni relance ni réponse ne part
  const relierGmail = () => (delegue() || !mailsVisibles() || !etat || !gmailLu || gmailOk() ? "" : `<div class="cp-adr"><b>${gmail && gmail.erreur ? "Ton Gmail est à reconnecter" : "Ton Gmail n'est pas connecté"}</b><p>Sans lui, aucune relance ni réponse ne part toute seule.</p><button type="button" class="primary" data-auto-gmail="1">${gmail && gmail.erreur ? "Reconnecter mon Gmail" : "Connecter mon Gmail"}</button></div>`);
  function dessinerAuto() {
    const z = auto && auto.feuille.$("#cp-autos"); if (!z) return;
    const actif = document.activeElement?.dataset?.auto;
    z.innerHTML = lignesAuto().map((x) => `<div class="cp-auto"><div><b id="cpa-${x.k}">${x.t}</b><span id="cpd-${x.k}">${x.d}</span>${x.n ? `<em id="cpn-${x.k}">${E(x.n)}</em>` : ""}</div>
      <button type="button" class="cp-sw" role="switch" aria-checked="${x.on ? "true" : "false"}" aria-labelledby="cpa-${x.k}" aria-describedby="cpd-${x.k}${x.n ? " cpn-" + x.k : ""}" data-auto="${x.k}"${x.off ? " disabled" : ""}><i></i></button></div>${x.k === "lecture" ? monAdresse() : x.k === "reponses" ? relierGmail() : x.k === "monclaude" && x.on && !window.JB_NATIVE ? `<div class="cp-adr"><b>Sur ton ordinateur</b><p>Ouvre cette page dans Chrome et suis « Installer » :</p><p class="mono">${E(PAGE_CLAUDE)}</p><button type="button" class="ghost" data-auto-adr="page-claude">Copier l'adresse</button></div>` : ""}`).join("");
    if (actif) z.querySelector(`[data-auto="${actif}"]`)?.focus();
  }
  const ecrireReglage = (patch, msg) => saveProfil({ coachplus: { ...(profilLu()?.coachplus || {}), ...patch } }, msg);
  async function basculer(k, on) {
    if ((k === "veille" && on && ["pause", "arret"].includes(profilLu()?.recherche?.mode)) || (k === "envois" && on && arretAgent())) {
      if (k === "envois" && !envoisOn()) { await window.jobelloRetenirGardees?.().catch(() => {}); await ecrireReglage({ envoisAuto: true }, false); }
      auto.feuille.fermer(); auto = null; return relancerAgent();
    }
    if (k === "veille") await window.jobelloVeille(on);
    else if (k === "lecture") {
      const coupee = Date.parse(reglage("lectureMailsCoupeeLe") || ""), le = new Date().toISOString();
      // coupure de plus de 10 minutes : des réponses ont pu passer sans être lues (le serveur ne relance plus ces fiches)
      await ecrireReglage({ lectureMails: on, ...(on ? (Date.now() - coupee > 6e5 ? { lectureMailsRepriseLe: le } : {}) : { lectureMailsCoupeeLe: le }) }, on ? "Je lis de nouveau tes mails" : "Je ne lis plus tes mails");
    } else if (k === "relances") await basculerRelances(on);
    else if (k === "reponses") await basculerAuto(on);
    else if (k === "envois") {
      if (on) { await window.jobelloRetenirGardees?.().catch(() => {}); await ecrireReglage({ envoisAuto: true }, "Ton agent peut de nouveau envoyer"); }
      else if (await ecrireReglage({ envoisAuto: false }, "Ton agent n'envoie plus rien")) { await window.jobelloAnnulerEnvois("tu as coupé les envois de ton agent"); await window.jobelloRetenirGardees?.().catch(() => {}); }
    } else if (k === "contacts") await ecrireReglage({ contactsAuto: on }, on ? "Je cherche un contact pour chaque candidature partie" : "Je ne cherche plus de contact tout seul");
    else if (k === "chrome") await ecrireReglage({ chrome: on }, on ? "L'agent dans Chrome est allumé" : "L'agent dans Chrome est éteint");
    else if (k === "monclaude") {
      if ((await ecrireReglage({ monClaude: on }, on ? "Ton Claude s'occupe de tes prochaines candidatures" : "Ton agent Jobolino reprend tes candidatures")) && !on && window.jobelloSurFiche) {
        // éteint : celles qui attendaient ton Claude retournent à l'agent du serveur (une prise en cours n'est pas touchée)
        for (const c of (state.cands || []).filter((x) => x.statut === "a_envoyer" && x.envoi?.statut === "bloquee" && x.envoi.action === "claude"))
          await window.jobelloSurFiche(c, (cur) => (cur.statut === "a_envoyer" && cur.envoi?.statut === "bloquee" && cur.envoi.action === "claude" ? { envoi: { ...cur.envoi, statut: "valide", action: "", raison: "", relanceLe: new Date().toISOString() } } : null)).catch(() => {});
      }
    }
    dessinerAuto(); panneau();
    try { render(); } catch {}
  }
  async function lireAdresse() {
    const s = supa(); if (!delegue() || window.jobelloCoachPlusMiroir() || !s || !s.sb) return;
    try { const { data, error } = await s.sb.rpc("coachplus_gmail"); if (!error && data && auto) auto.adresse = data; } catch {}
  }
  async function creerMonAdresse() {
    try {
      const src = domaineSource() || "autre";
      const r = await fetch(SERVEUR + "/gmail/adresse?source=" + encodeURIComponent(src), { method: "POST", headers: { authorization: "Bearer " + (await jeton()) } });
      if (!r.ok) throw 0;
      const j = await r.json(); if (auto) auto.adresse = { ...(auto.adresse || {}), adresse: j.adresse, transfert: { source: j.source } };
      toast("Ton adresse est créée");
    } catch { toast("Je n'arrive pas à créer ton adresse, réessaie dans un instant"); }
    dessinerAuto();
  }
  window.jobelloAutomatismes = async function () {
    if (!(typeof state !== "undefined" && state && state.db)) return toast("Connecte-toi à Jobolino pour régler tes automatismes");
    const f = feuille(`<h2 style="font-size:1.375rem">Mes automatismes</h2><p class="muted" style="margin:0">Allume ou éteins, d'un geste.</p><div id="cp-autos" class="cp-autos" aria-live="polite">Chargement…</div>`);
    const moi = (auto = { feuille: f, adresse: null });
    let occupe = false;
    f.ov.addEventListener("click", async (e) => {
      if (e.target.closest("[data-auto-gmail]")) { f.fermer(); guide(false); return; }
      const adr = e.target.closest("[data-auto-adr]");
      if (adr && adr.dataset.autoAdr === "copier") { try { await navigator.clipboard.writeText(moi.adresse.adresse); toast("Adresse copiée"); } catch { toast("Copie-la à la main"); } return; }
      if (adr && adr.dataset.autoAdr === "page-claude") { try { await navigator.clipboard.writeText(PAGE_CLAUDE); toast("Adresse copiée"); } catch { toast("Copie-la à la main"); } return; }
      const b = e.target.closest("[data-auto]"); if ((!b && !adr) || occupe) return;
      occupe = true;
      try { if (adr) await creerMonAdresse(); else await basculer(b.dataset.auto, b.getAttribute("aria-checked") !== "true"); } finally { occupe = false; }
    });
    // état lu dans la base au chargement
    try { const s = await state.db.doc("profil/main").get(); if (s.exists) state.profil = s.data(); }
    catch { const z = f.$("#cp-autos"); if (z) z.textContent = "Je n'arrive pas à lire tes réglages. Réessaie dans un instant."; return; }
    if (!etat || !mails) await lire().catch(() => {});
    await lireAdresse();
    if (auto === moi) dessinerAuto();
  };

  async function basculerAuto(on) {
    const cp = { ...((state.profil && state.profil.coachplus) || {}), reponsesAuto: !!on, reponsesAutoLe: new Date().toISOString() };
    if (typeof saveProfil === "function" && (await saveProfil({ coachplus: cp }, on ? "Je répondrai tout seul aux recruteurs" : "Je te laisse valider chaque réponse"))) state.profil.coachplus = cp;
    panneau();
  }
  // Prépa d'entretien, 5 questions, « Qui sont-ils ? » : le serveur traite demandes/ia (voir agents-serveur/src/ia.mjs)
  // Dossier de compétences : le serveur le cherche et le remplit dès que la personne a touché le bouton (voir agents-serveur/src/dossier.mjs)
  window.jobelloDossierServeur = async () => { try { await fetch(SERVEUR + "/dossier", { method: "POST", headers: { authorization: "Bearer " + (await jeton()) } }); } catch {} };
  // Offre proposée sans texte (page carrière, alerte mail) : le serveur va lire sa page avant le dossier (agents-serveur/src/lire-offre.mjs)
  // Sur le site, le serveur refuse le jeton (autre base) : c'est la fonction « offres » de la base du site qui lit (30/12/2026)
  window.jobelloLireOffre = async (url, signal) => {
    try { // déjà lue par l'extension dans le Chrome de la personne (alertes/textes)
      const d = await state.db.doc("alertes/textes").get(), t = d.exists && (d.data().liste || []).find((x) => x && x.url === url && x.description);
      if (t) return { description: t.description, ville: t.ville || "" };
    } catch {}
    try {
      const site = !window.JB_NATIVE && !window.JOBELLO_STORE_CONFIG && window.JOBELLO_CONFIG && window.JOBELLO_CONFIG.url;
      const r = await fetch(site ? site + "/functions/v1/lire-offre" : SERVEUR + "/lire-offre", { method: "POST", signal, headers: { authorization: "Bearer " + (await jeton()), "content-type": "application/json" }, body: JSON.stringify(site ? { lire: url } : { url }) });
      const j = r.ok ? await r.json() : null; if (j && j.ok && j.description) return j;
    } catch { if (signal && signal.aborted) return null; }
    // site qui refuse les serveurs : dans l'appli, la page s'ouvre quelques secondes dans le navigateur du téléphone (telephone.js)
    try { return window.jobelloTelephone && window.jobelloTelephone.lireAnnonce ? await window.jobelloTelephone.lireAnnonce(url, signal) : null; } catch { return null; }
  };
  /* 30/12/2026 (Tullio) : le site de l'employeur s'ouvre dès que la préparation commence (agents-serveur, route /avance).
     Jamais d'exception, 15 s au plus. Un serveur pas à jour répond 404 : rien ne change. Ouvrir puis fermer une même offre se
     font dans l'ordre : « fin » attend que l'ouverture soit partie. */
  window.jobelloAvance = (() => {
    const ouvertes = new Set(), suites = new Map(); // ouvertes : la demande est partie et peut avoir ouvert une page
    const borne = (p) => Promise.race([p, new Promise((ok) => setTimeout(ok, 15e3, null))]).catch(() => null);
    const aLaSuite = (url, f) => { const p = (suites.get(url) || Promise.resolve()).then(f).catch(() => false); suites.set(url, p); return p; };
    const poster = (corps, plus) => {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15e3);
      return borne((async () => {
        const r = await fetch(SERVEUR + "/avance", { method: "POST", signal: ctl.signal, ...plus, headers: { authorization: "Bearer " + (await jeton()), "content-type": "application/json" }, body: JSON.stringify(corps) });
        return { status: r.status, j: r.ok ? await r.json() : null };
      })()).finally(() => clearTimeout(t));
    };
    const fin = (url) => aLaSuite(url, async () => {
      if (!ouvertes.delete(url)) return false;
      const r = await poster({ action: "fin", url }, { keepalive: true }); // part même si l'appli passe en arrière-plan
      return !!r?.j?.ok;
    });
    return {
      ouvrir: (o, { langue } = {}) => aLaSuite(o.url, async () => {
        const cv = await borne(window.jobelloAvancePermise(o)); if (!cv) return false;
        const contrat = o.type === "Permanent" ? "CDI" : o.type || "", salaire = o.salaire && o.salaire !== "N/A" ? o.salaire : "";
        const offre = { source: o.source || "", poste: o.titre || "", entreprise: o.entreprise || "", ville: o.ville || "", contrat, salaire, mode: guessMode(o.entreprise) === "prestataire" ? "prestataire" : "", description: o.description || "", lienPostuler: o.lienPostuler || "", lienOrigine: o.lienOrigine || "" };
        const langueDocs = langue || (annonceEn({ description: offre.description }) ? "en" : "");
        const consigne = chromePrompt({ ...offre, lien: o.url, jobId: o.jobId || "", cv: cv.id, ...(langue ? { langue } : {}), ...(langueDocs ? { langueDocs } : {}) }, true, { avance: true });
        ouvertes.add(o.url);
        const r = await poster({ action: "ouvrir", url: o.url, offre, consigne });
        if (r && r.status < 500 && !r.j?.ok) ouvertes.delete(o.url); // refusé ou serveur pas à jour
        return !!r?.j?.ok;
      }),
      etat: async (url) => { const r = await poster({ action: "etat", url }); return r?.j?.ok ? r.j : null; },
      fin,
      finTout: () => [...suites.keys()].forEach(fin),
    };
  })();
  window.jobelloIaServeur = async () => { try { await fetch(SERVEUR + "/ia", { method: "POST", headers: { authorization: "Bearer " + (await jeton()) } }); } catch {} };
  /* 30/12/2026 (Tullio s'est retrouvé sur une page de Safari, « Continuer ici ») : même fenêtre que « Continuer avec Google »
     (sync.js). Google finit sur gmail-ok.html, qui renvoie vers jobolino://connexion?gmail=ok : la fenêtre se ferme et on est
     de retour dans l'appli, à l'étape suivante. */
  const RETOUR_GMAIL = "jobolino://connexion?gmail=";
  const DIT_GMAIL = { annule: "Connexion à Gmail annulée.", incomplet: "Il faut cocher la case « Envoyer des e-mails » : réessaie « Connecter mon Gmail ».", expire: "Le lien a expiré : réessaie « Connecter mon Gmail »." };
  const RATE_GMAIL = "La connexion à Gmail n'a pas marché, réessaie.";
  async function gmailNatif(url) {
    const P = window.Capacitor.Plugins || {}; let retour = "";
    try {
      if (window.Capacitor.getPlatform() === "ios") retour = (await P.ConnexionWeb.ouvrir({ url, schema: "jobolino" })).url;
      else retour = await new Promise((ok, ko) => {
        const fini = []; let rendu = false;
        const stop = (f, v) => { if (rendu) return; rendu = true; fini.forEach((h) => { try { h.remove(); } catch {} }); f(v); };
        const garder = (h) => (rendu ? h.remove() : fini.push(h));
        Promise.resolve(P.App.addListener("appUrlOpen", (e) => { if (e && e.url && e.url.startsWith(RETOUR_GMAIL)) stop(ok, e.url); })).then(garder);
        Promise.resolve(P.Browser.addListener("browserFinished", () => setTimeout(() => stop(ok, ""), 1500))).then(garder);
        P.Browser.open({ url }).catch((e) => stop(ko, e));
      });
    } catch (e) {
      if (!e || e.code !== "ANNULE") { window.open(url, "_blank"); return toast("Termine dans ton navigateur, puis reviens ici"); }
    }
    const r = (String(retour).match(/[?&]gmail=(\w+)/) || [])[1] || "";
    gmailLu = false; await lire(); // fenêtre refermée à la main : la connexion a pu aboutir quand même
    if (r === "ok" || (!r && gmailOk())) return toast("Gmail connecté ✓" + (mailsBranches() ? "" : " Reste à recevoir les réponses des recruteurs."));
    toast(r ? DIT_GMAIL[r] || RATE_GMAIL : DIT_GMAIL.annule);
  }
  let gmailEnCours = false; // double appui : un seul onglet Google
  async function gmailOn() {
    if (gmailEnCours || window.jbTropTot?.("gmail", 2000)) return;
    gmailEnCours = true;
    try {
      const r = await fetch(SERVEUR + "/gmail/lien", { method: "POST", headers: { authorization: "Bearer " + (await jeton()) } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.url) return toast("La connexion à Gmail n'est pas prête, réessaie dans un instant");
      if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) await gmailNatif(j.url);
      else { try { localStorage.setItem("gmail.site", String(Date.now())); } catch {} location.href = j.url; } // gmail-ok.html : revenir ici, pas dans l'appli
    } catch { toast("Pas de réseau, réessaie"); }
    finally { gmailEnCours = false; }
  }
  // Suppression du compte (sync.js) : le serveur révoque l'accès Gmail chez Google et efface le jeton, sans question
  // renvoie true si l'accès Gmail est coupé (ou n'existait pas), false si le serveur ou Google n'a pas répondu
  // compte supprimé : les images de ses candidatures partent tout de suite (sinon, le serveur les efface en moins de 24 h)
  window.jbCapturesOublier = async () => {
    try { const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15e3); const r = await fetch(SERVEUR + "/captures/oublier", { method: "POST", signal: ctl.signal, headers: { authorization: "Bearer " + (await jeton()) } }); clearTimeout(t); return r.ok; } catch { return false; }
  };
  window.jbGmailOublier = async () => {
    try {
      const r = await fetch(SERVEUR + "/gmail/deconnecter", { method: "POST", headers: { authorization: "Bearer " + (await jeton()) } });
      if (!r.ok) return false;
      const j = await r.json().catch(() => ({}));
      return j.revoque !== false;
    } catch { return false; }
  };
  async function gmailOff(b) {
    if (!confirm("Déconnecter ton Gmail ? Je ne lirai plus les réponses des recruteurs et je n'enverrai plus tes mails validés.")) return;
    // on montre tout de suite que l'appui est pris, et un premier échec (serveur qui se réveille) est réessayé tout seul
    const dit = b && b.textContent; if (b) { b.disabled = true; b.textContent = "Déconnexion…"; }
    const fait = (await window.jbGmailOublier()) || (await new Promise((ok) => setTimeout(ok, 1500)), await window.jbGmailOublier());
    if (!fait) { if (b) { b.disabled = false; b.textContent = dit; } toast("La déconnexion n'a pas abouti : réessaie avec du réseau."); return; }
    try { localStorage.setItem(DEBRANCHE, "1"); } catch {}
    gmail = {}; gmailLu = true; panneau(); annoncerGmail(); toast("Gmail déconnecté");
  }
  (function retourGmail() {
    const m = location.search.match(/[?&]gmail=(\w+)/); if (!m) return;
    lire.retour = "gmail=" + m[1]; // le guide « Branche tes mails » se rouvre au retour de Google
    const t = m[1] === "ok" ? "Gmail connecté ✓" : DIT_GMAIL[m[1]] || RATE_GMAIL;
    try { history.replaceState(null, "", location.pathname + location.search.replace(/[?&]gmail=\w+/, "").replace(/^&/, "?") + location.hash); } catch {}
    setTimeout(() => toast(t), 1500);
  })();

  // « Dans ta zone, j'ai trouvé seulement N offres à 50 % et plus » (21/12/2026, Tullio) : pour viser 200 candidatures,
  // il faut souvent élargir la distance, jusqu'à toute la France (profil.conditions.rayonKm, 0 = toute la France).
  // Les boutons data-rayon sont ceux du réglage « Distance maximum des offres » (index.html les enregistre).
  function zone() {
    if (!etat || !etat.debut || !etat.plafond || arretAgent()) return "";
    const depuis = (Date.now() - Date.parse(etat.debut)) / 864e5; if (!(depuis >= 2)) return "";
    const fen = Math.min(7, depuis), lim = Date.now() - fen * 864e5;
    const n = (state.cands || []).filter((c) => c.coachplus && c.coachplus.auto && Date.parse(c.coachplus.le || "") >= lim).length;
    const besoin = Math.round(etat.plafond / 30 * fen);
    if (n >= besoin * 0.6) return "";
    const cond = (state.profil && state.profil.conditions) || {}, r = Math.max(0, +(cond.rayonKm || 0) || 0);
    const defini = cond.rayonKm != null && cond.rayonKm !== "";
    const ici = defini ? (r ? `dans un rayon de ${r} km autour de chez toi` : "dans toute la France") : "dans ta zone";
    const jours = Math.round(fen) > 1 ? `ces ${Math.round(fen)} derniers jours` : "depuis hier";
    const dit = `<b>${ici.charAt(0).toUpperCase() + ici.slice(1)}, ${n ? `j'ai trouvé seulement ${n} offre${n > 1 ? "s" : ""}` : "je n'ai trouvé aucune offre"} où ton CV correspond à 50 % ou plus</b> ${jours}. Pour envoyer tes ${etat.plafond} candidatures, il en faudrait environ ${besoin}.`;
    if (defini && !r) return `<p class="muted" style="margin:10px 0 0;font-size:.875rem">${dit} Peu d'offres correspondent vraiment à ton profil en ce moment : je préfère en envoyer moins que postuler au hasard. Tu peux ajouter d'autres postes visés dans ta fiche.</p>`;
    const plus = [50, 100, 200].filter((k) => !r || k > r);
    return `<div style="margin-top:10px;font-size:.875rem"><p style="margin:0">${dit} Si tu veux plus de candidatures, élargis ta zone :</p><div class="chips" style="margin-top:6px">${plus.map((k) => `<button type="button" class="small" data-rayon="${k}">${k} km</button>`).join("")}<button type="button" class="small" data-rayon="0">Toute la France</button></div></div>`;
  }

  // Accord avant l'activation (règle Apple 5.1.2) : ce que l'agent envoie, à qui, et le droit de refuser
  const ACCORD_IA = `<div class="cp-card" style="font-size:.875rem"><b>Ce que ton agent envoie, et à qui</b>
      <p style="margin:6px 0 0">À <b>Claude (Anthropic)</b>, l'IA qui fait le travail : ta fiche, ton CV et les offres trouvées, pour trier les offres, adapter ton CV et écrire tes lettres. Il peut postuler à des offres qu'il trouve seul, pas seulement à celles que tu gardes.</p>
      <p style="margin:6px 0 0">Aussi à Claude : ton nom et tes coordonnées, les réponses que tu donnes aux questions des formulaires (handicap… si tu les remplis ; jamais le casier judiciaire) et, si tu branches tes mails, les mails que tu me fais suivre.</p>
      <p style="margin:6px 0 0">Aux <b>employeurs</b> où il postule : ton nom, ton e-mail, ton téléphone, ton CV et ta lettre, comme pour une candidature que tu ferais toi-même, et tes réponses quand leur formulaire les demande. Il coche pour toi les conditions et la politique de confidentialité obligatoires du site.</p>
      <p style="margin:6px 0 0">Tu ne veux pas que ton employeur actuel le sache ? Ajoute-le dans tes entreprises à ne jamais contacter.</p>
      <p class="muted" style="margin:6px 0 0">Tu peux refuser : ferme cette fenêtre, rien n'est envoyé, et Jobolino reste utilisable sans Coach+. <a href="confidentialite.html" target="_blank" rel="noopener">En savoir plus</a></p></div>
    <label style="display:flex;gap:8px;align-items:flex-start;font-size:.875rem"><input type="checkbox" id="cp-ia" style="margin-top:3px"> J'accepte que Jobolino envoie ces informations à Claude (Anthropic) et aux employeurs où il postule pour moi.</label>
    <label style="display:flex;gap:8px;align-items:flex-start;font-size:.875rem"><input type="checkbox" id="cp-mandat" style="margin-top:3px"> Je donne mandat à Jobolino (Officina Disegni) d'envoyer des candidatures en mon nom, y compris pour des offres que je n'ai pas lues, selon les <a href="cgu.html" target="_blank" rel="noopener">conditions d'utilisation</a>. Je peux l'arrêter à tout moment.</label>`;
  function feuille(html) {
    const ov = document.createElement("div"); ov.className = "cp-ov"; ov.style.overflowY = "auto"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
    ov.innerHTML = `<div style="max-width:560px;width:100%;margin:0 auto;display:flex;flex-direction:column;gap:12px">${html}<button type="button" class="ghost" data-cpx="fermer">Fermer</button></div>`;
    document.body.appendChild(ov); try { lockScroll(); } catch {}
    window.jbVerrouiller?.(); // le 2e toucher d'un double appui n'y coche ni ne ferme rien
    const fermer = () => { ov.remove(); try { unlockScroll(); } catch {} };
    ov.addEventListener("click", (e) => { if (e.target.closest("[data-cpx=fermer]")) fermer(); });
    return { ov, fermer, $: (s) => ov.querySelector(s) };
  }

  /* ---------- « Renoncer au contrat ici » (droit de rétractation, 14 jours) ----------
     Obligatoire depuis le 19/06/2026 pour ce qui est vendu en ligne : le bouton, puis « Confirmer la rétractation », puis
     un accusé de réception daté. La base (coachplus-retractation.sql) dit quels achats sont concernés : sans achat payé
     récent, rien ne s'affiche. Il ne dépend pas de « Paiement ouvert » : un acheteur garde le bouton si la vente ferme. */
  const retractable = () => !!(retr && (retr.achats || []).length);
  const demandes = () => (retr && retr.demandes) || [];
  const jourFr = (d) => dateFr(String(d).slice(0, 10) + "T12:00:00");
  /* ---------- Le propriétaire sur Coach+ (24/12/2026) ---------- */
  const moi = () => !!(window.jobelloCoachPlusMoi && window.jobelloCoachPlusMoi());
  function moiHtml() {
    if (moi()) {
      const u = (etat && etat.utilises) || 0, r = etat && etat.reste;
      if (window.jobelloCoachPlusMiroir()) return `<p style="margin:8px 0 0"><b>Tes candidatures partent par l'agent Coach+</b>, depuis le serveur : tu fais glisser, Claude écrit CV et lettre, et l'agent s'en occupe une ou deux minutes après. Si un site te demande de te connecter, touche « Prendre la main » : tu le fais ici, puis il continue.</p><div class="row" style="margin-top:6px"><button type="button" class="ghost small" data-cpp="moi-off">Revenir à mes agents Claude</button></div>`;
      if (!etat) return `<p style="margin:8px 0 0"><b>Coach+ est choisi pour ton compte.</b> Je vérifie ton inscription côté serveur… En attendant, tes offres sont gardées et partiront dès sa réponse.</p><div class="row" style="margin-top:6px"><button type="button" class="ghost small" data-cpp="moi-off">Revenir à mes agents Claude</button></div>`;
      return `<p style="margin:8px 0 0">${etat && etat.actif ? `<b>Tes candidatures partent par l'agent Coach+</b>, depuis le serveur, comme pour un client : tu fais glisser, tu touches « Préparer mes dossiers », et l'agent envoie. ${u} envoyée${u > 1 ? "s" : ""} ce mois-ci${r != null ? `, encore ${r} possible${r > 1 ? "s" : ""}` : ""}.` : "<b>Coach+ est choisi pour ton compte</b>, mais la base ne t'a pas encore inscrit : tes offres sont gardées, rien ne part en attendant."}</p><div class="row" style="margin-top:6px"><button type="button" class="ghost small" data-cpp="moi-off">Revenir à mes agents Claude</button></div>`;
    }
    return `<p style="margin:8px 0 0">Tes candidatures partent aujourd'hui par tes agents Claude.</p><div class="row" style="margin-top:6px"><button type="button" class="small" data-cpp="moi-on">Tester Coach+ avec mon compte</button></div>`;
  }
  function moiOn() {
    const pret = !!(etat && etat.actif);
    const f = feuille(`<div class="cp-plus"><h2 style="font-size:1.375rem;margin:0 0 6px">Tester Coach+ avec ton compte</h2>
        <p>Tes prochaines candidatures partiront exactement comme pour un client Coach+ : tu fais glisser, tu touches « Préparer mes dossiers », Claude écrit ton CV et ta lettre, puis l'agent du serveur remplit le formulaire et envoie, même ordinateur et téléphone éteints. Plus de page « Exécuter maintenant ».</p>
        <p>Tes agents Claude ne touchent plus à ces candidatures-là, il n'y a donc pas de double envoi. Ils continuent le reste (dossiers de compétences, mails à valider). Chaque candidature coûte un peu d'IA, environ 0,30 € (estimation de décembre), visible dans le tableau des coûts.</p>
        <p class="muted" style="margin-bottom:0">Tu reviens à tes agents Claude quand tu veux, d'un bouton.</p></div>
      ${pret ? "" : `<div class="cp-avert">La base ne t'a pas encore inscrit comme abonné Coach+ : le changement prendra effet dès que ce sera fait.</div>`}
      ${ACCORD_IA}
      <button type="button" class="primary" id="cp-moi" disabled>Passer mon compte sur Coach+</button>
      <p id="cp-msg" class="muted" role="status"></p>`);
    const b = f.$("#cp-moi"), L = [f.$("#cp-ia"), f.$("#cp-mandat")];
    L.forEach((x) => x.addEventListener("change", () => (b.disabled = !L.every((y) => y.checked))));
    b.addEventListener("click", async () => {
      if (b.disabled || typeof saveProfil !== "function") return; b.disabled = true;
      const ok = await saveProfil({ coachplusMoi: { actif: true, accordIA: true, depuis: new Date().toISOString() } }, "Ton compte passe sur Coach+ ✓");
      if (ok) await noterAccord();
      if (ok) { f.fermer(); try { render(); } catch {} } else b.disabled = false;
    });
  }
  async function moiOff() {
    if (typeof saveProfil !== "function" || !confirm("Revenir à tes agents Claude ? Les candidatures déjà confiées à l'agent Coach+ partent quand même ; les prochaines repasseront par tes agents Claude.")) return;
    if (await saveProfil({ coachplusMoi: { actif: false, arreteLe: new Date().toISOString() } }, "Tes candidatures repassent par tes agents Claude")) { try { render(); } catch {} }
  }

  function lienRenoncer() {
    return (retractable() ? `<div class="row" style="margin-top:8px"><button type="button" data-cpp="renoncer">Renoncer au contrat ici</button></div>` : "")
      + (demandes().length ? `<div class="row" style="margin-top:8px"><button type="button" class="ghost" data-cpp="accuses">Ma rétractation : accusé de réception</button></div>` : "");
  }
  function renoncer() {
    if (!retractable()) return;
    const L = retr.achats, s = supa(), k = (state.profil && state.profil.kit) || {}, u = (s && s.user) || {};
    const nom = (state.profil && state.profil.nom) || k.nom || "", mail = u.email || (state.profil && state.profil.email) || "";
    const f = feuille(`<h2 style="font-size:1.375rem">Renoncer au contrat</h2>
      <p style="margin:0">Tu as 14 jours après l'achat pour changer d'avis, sans donner de raison.</p>
      <label style="display:grid;gap:4px">Achat à annuler<select id="cp-r-achat">${L.map((a) => `<option value="${E(a.id)}">${E(a.nom)} · ${E(dateFr(a.achete_le))}</option>`).join("")}</select></label>
      <label style="display:grid;gap:4px">Ton nom<input id="cp-r-nom" type="text" autocomplete="name" maxlength="120" value="${E(nom)}"></label>
      <label style="display:grid;gap:4px">E-mail pour l'accusé de réception<input id="cp-r-mail" type="email" autocomplete="email" maxlength="200" value="${E(mail)}"></label>
      <div class="cp-avert" id="cp-r-effet"></div>
      <button type="button" class="primary" id="cp-r-ok">Confirmer la rétractation</button>
      <p id="cp-r-msg" class="muted" role="status" style="margin:0"></p>`);
    const choix = () => L.find((a) => a.id === f.$("#cp-r-achat").value) || L[0], msg = f.$("#cp-r-msg"), ok = f.$("#cp-r-ok");
    const effet = () => { const a = choix();
      f.$("#cp-r-effet").textContent = `Tu peux renoncer à cet achat jusqu'au ${jourFr(a.jusqu_au)}. ` + (a.type === "pass" ? "Dès que tu confirmes, ton pass s'arrête et ton agent ne postule plus. " : a.type === "coach" ? "Dès que tu confirmes, Coach s'arrête. Pense à couper aussi le renouvellement dans les abonnements de ton compte Apple ou Google. " : "Les candidatures de la recharge sont retirées au remboursement. ")
        + (a.store === "APP_STORE" ? "Apple a encaissé ton paiement et fait les remboursements : après avoir confirmé, tu auras le lien pour lui faire ta demande." : a.store === "PLAY_STORE" ? "Le remboursement passe par Google Play." : "Le remboursement passe par le magasin où tu as payé."); };
    effet(); f.$("#cp-r-achat").addEventListener("change", effet);
    ok.addEventListener("click", async () => {
      if (ok.disabled) return;
      ok.disabled = true; msg.textContent = "J'enregistre ta demande…";
      const { data, error } = await s.sb.rpc("coachplus_retracter", { p_achat: choix().id, p_nom: f.$("#cp-r-nom").value, p_email: f.$("#cp-r-mail").value }).then((x) => x, (e) => ({ error: e }));
      if (error || !data) { ok.disabled = false; msg.textContent = "Ta demande n'est pas enregistrée : " + ((error && error.message) || "réessaie") + ". Tu peux aussi écrire à contact@officinadisegni.fr."; return; }
      f.fermer(); accuse(data); lire();
    });
  }
  // L'écran Coach (coach.js) montre les mêmes boutons : un abonné Coach n'a pas forcément la carte Coach+
  window.jobelloRenoncer = {
    async charger() { const s = supa(); if (!s || !s.sb) return; try { const { data, error } = await s.sb.rpc("coachplus_retractation"); if (!error && data) retr = data; } catch {} },
    html: () => lienRenoncer(), ouvrir: () => renoncer(), accuses: () => accuses(),
  };
  function accuse(d) {
    const url = URL.createObjectURL(new Blob([d.accuse], { type: "text/plain;charset=utf-8" }));
    const f = feuille(`<h2 style="font-size:1.375rem">Rétractation bien reçue</h2>
      <div class="cp-card" style="white-space:pre-line;overflow-wrap:anywhere;font-size:.875rem;line-height:1.45">${E(d.accuse)}</div>
      <p style="margin:0">${d.mail ? `Une copie part à ${E(d.email)}.` : "Enregistre cet accusé de réception : il prouve ta demande."} Tu le retrouves aussi dans Coach+.</p>
      ${d.store === "APP_STORE" ? `<a class="btn primary" href="https://reportaproblem.apple.com" target="_blank" rel="noopener" style="text-align:center">Demander le remboursement à Apple</a>` : ""}
      <a class="btn" href="${url}" download="retractation-${E(d.reference)}.txt" style="text-align:center">Enregistrer l'accusé de réception</a>`);
    f.ov.addEventListener("click", (e) => { if (e.target.closest("[data-cpx=fermer]")) setTimeout(() => URL.revokeObjectURL(url), 1000); });
  }
  function accuses() {
    const L = demandes(); if (!L.length) return;
    if (L.length === 1) return accuse(L[0]);
    const f = feuille(`<h2 style="font-size:1.375rem">Mes rétractations</h2>${L.map((d, i) => `<button type="button" class="ghost" data-cpr="${i}">${E(d.reference)} · ${E(dateFr(d.demande_le))}</button>`).join("")}`);
    f.ov.addEventListener("click", (e) => { const b = e.target.closest("[data-cpr]"); if (b) { f.fermer(); accuse(L[+b.dataset.cpr]); } });
  }

  /* Aperçu pour le propriétaire (24/12/2026) : l'écran qu'un nouveau client verra, sans aucun achat possible. */
  const BANDE_APERCU = (autre) => `<div class="cp-avert"><b>Aperçu.</b> C'est l'écran que verra un nouveau client. Rien ne peut être acheté ni activé ici.${autre ? ` <a href="#" data-cpp="${autre[0]}">${autre[1]}</a>` : ""}</div>`;
  async function apercu(quoi) {
    await lire();
    document.querySelectorAll(".cp-ov").forEach((o) => o.remove());
    const beta = !!(etat && etat.beta && etat.beta.ouverte);
    if (quoi === "beta" || (!quoi && beta)) return offreBeta(true);
    return offre(true);
  }
  let offreEnCours = false; // double appui : une seule feuille
  async function offre(apercuSeul) {
    if (offreEnCours) return; offreEnCours = true;
    try { await offreOuvrir(apercuSeul); } finally { offreEnCours = false; }
  }
  async function offreOuvrir(apercuSeul) {
    if (!apercuSeul) await lire();
    if (!apercuSeul && betaLibre()) return offreBeta();
    // 25/12/2026 4e passe : essai en cours = écran court de l'essai, pas celui du pass à acheter
    if (!apercuSeul && (!etat || !etat.ouvert || (etat.actif && ["beta", "testeur"].includes(etat.palier)))) return offreFermee();
    const P = pass(), R = recharge(), A = apercuSeul ? null : window.jobelloAchats, actif = !apercuSeul && etat && etat.actif;
    const f = feuille(`<h2 style="font-size:1.375rem">Coach+</h2>
      ${apercuSeul ? BANDE_APERCU(etat && etat.beta ? ["apercu-beta", "Voir l'essai offert"] : null) : `${bientotFini()}${passFini() ? `<div class="cp-card">${finiCarte()}</div>` : ""}`}
      <div class="cp-card cp-plus">
        ${actif ? `<p><b>Ton pass est actif${etat.jusqu_au ? " jusqu'au " + E(dateFr(etat.jusqu_au)) : ""}.</b> ${etat.utilises || 0} candidatures envoyées, encore ${etat.reste ?? 0} possibles.</p>` : `<div class="cp-prix">${E(String(P.prix).replace(".", ","))} €</div><p style="margin-top:0">Une seule fois, pour ${P.jours} jours. Pas d'abonnement : rien ne se renouvelle tout seul.</p>`}
        <p>Ton agent cherche les offres pour toi et envoie jusqu'à <b>${P.envois} candidatures</b> en ${P.jours} jours.</p>
        <p>Il ne postule <b>que là où ton CV correspond au poste à 50 % ou plus</b>. S'il n'en trouve pas assez, il en envoie moins : pas de candidatures au hasard.</p>
        <p>Chaque candidature part avec un CV adapté au poste et une lettre écrite pour l'entreprise. Tu le regardes faire dans « Mes agents ».</p>
        <p>Plus ta zone est large, plus il trouve d'offres qui te correspondent. Pour atteindre ${P.envois} candidatures, il faut souvent chercher loin, jusqu'à toute la France. Si ta zone est petite, il en enverra moins et te proposera de l'élargir.</p>
        <p><b>Là où il ne postule pas :</b> LinkedIn, Indeed, HelloWork, l'Apec, Cadremploi, Welcome to the Jungle, Meteojob, Glassdoor, Monster et JobTeaser interdisent les robots. Pour une offre vue là-bas, il cherche la même sur le site de l'employeur ; s'il ne la trouve pas, tout est prêt et c'est toi qui envoies.</p>
        <p>Si un site demande de te connecter ou de créer un compte, ton agent te prévient : tu le fais en quelques secondes depuis ton téléphone, et il finit la candidature tout seul.</p>
        <p>Si un employeur te propose un entretien, tu as une préparation complète : la société, les questions qu'on te posera, les questions à poser, les points techniques à revoir.</p>
      </div>
      <div class="cp-avert"><b>À savoir avant d'acheter.</b> Coach+ trouve les offres, envoie tes candidatures et t'aide à préparer tes entretiens. C'est l'employeur qui décide de te rencontrer ou non. L'entretien lui-même, c'est toi, le candidat, qui le passes : Jobolino ne peut pas le faire à ta place. Coach+ ne promet donc ni un nombre d'entretiens, ni une embauche, et le pass n'est pas remboursé si tu ne trouves pas de travail.</div>
      ${A && !actif ? ACCORD_IA : ""}
      ${A ? `<label style="display:flex;gap:8px;align-items:flex-start;font-size:.875rem"><input type="checkbox" id="cp-compris" style="margin-top:3px"> Je comprends que Jobolino m'aide à postuler et à me préparer, sans garantir d'entretien ni d'embauche, et que c'est moi, le candidat, qui passe les entretiens.</label>
        <label style="display:flex;gap:8px;align-items:flex-start;font-size:.875rem"><input type="checkbox" id="cp-debut" style="margin-top:3px"> Je demande que mon agent commence tout de suite, sans attendre la fin des 14 jours pendant lesquels je peux renoncer à cet achat.</label>
        <div id="cp-boutons" class="row" style="flex-direction:column;gap:8px"><p class="muted" style="margin:0">Chargement des prix…</p></div>
        <div class="row"><button type="button" class="ghost" style="font-size:.875rem" data-cpx="restaurer">Restaurer mes achats</button></div>`
      : apercuSeul ? `<button type="button" class="primary" disabled>Prendre le pass · ${prixPass()} €</button>` : `<p class="muted">L'achat se fait dans l'appli Jobolino sur iPhone ou Android (paiement sécurisé par Apple ou Google).</p>`}
      <p class="muted" style="font-size:.8125rem">Paiement par ton compte ${window.jobelloMagasin()}. <a href="cgu.html" target="_blank" rel="noopener">Conditions d'utilisation</a> · <a href="confidentialite.html" target="_blank" rel="noopener">Confidentialité</a></p>
      ${apercuSeul ? "" : lienRenoncer()}
      <p id="cp-msg" class="muted" role="status"></p>`);
    if (!A) return;
    const msg = f.$("#cp-msg"), zone = f.$("#cp-boutons"), cases = [f.$("#cp-compris"), f.$("#cp-debut"), f.$("#cp-ia"), f.$("#cp-mandat")].filter(Boolean);
    let produits = [];
    try {
      const s = supa(); await A.preparer(etat && etat.cles, s && s.user && s.user.id);
      produits = await A.produits([P.id, ...(R ? [R.id] : [])]);
    } catch (e) { zone.innerHTML = `<p class="muted" style="margin:0">Les achats ne sont pas encore ouverts. Réessaie plus tard.</p>`; return; }
    const pp = produits.find((x) => x.id === P.id), pr = R && produits.find((x) => x.id === R.id);
    zone.innerHTML = (actif ? "" : pp ? `<button type="button" class="primary" data-cpbuy="${E(pp.id)}" disabled>${passFini() && etat.palier === "coach_plus_pass" ? "Reprendre un pass" : "Prendre le pass"} · ${E(pp.prix)}</button>` : "")
      + (actif && pr ? `<button type="button" class="primary" data-cpbuy="${E(pr.id)}" disabled>+${R.envois} candidatures · ${E(pr.prix)}</button>` : "")
      + (!pp && !pr ? `<p class="muted" style="margin:0">Produit introuvable dans le store.</p>` : "");
    const maj = () => zone.querySelectorAll("[data-cpbuy]").forEach((b) => (b.disabled = !cases.every((c) => c.checked)));
    cases.forEach((c) => c.addEventListener("change", maj));
    f.ov.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-cpbuy]");
      if (e.target.closest("[data-cpx=restaurer]")) { msg.textContent = "Je vérifie tes achats…"; try { await A.restaurer(); await attendreActif(); msg.textContent = etat && etat.actif ? "Ton pass est bien actif ✓" : "Aucun pass en cours sur ce compte."; } catch { msg.textContent = "Impossible de vérifier pour l'instant."; } return; }
      if (!b || b.disabled) return;
      const prod = produits.find((x) => x.id === b.dataset.cpbuy); if (!prod) return;
      b.disabled = true; msg.textContent = "Paiement en cours…";
      try {
        try { await supa().sb.rpc("coachplus_debut", { p_produit: prod.id }); } catch {} // preuve de la case « tout de suite »
        const ok = await A.acheter(prod);
        if (!ok) { msg.textContent = ""; b.disabled = false; return; }
        if (prod.id === P.id) await noterAccord();
        msg.textContent = "Paiement reçu, j'ouvre ton pass…";
        await attendreActif(prod.id === P.id);
        msg.textContent = etat && etat.actif ? "C'est parti ! Ton agent commence à chercher et à postuler pour toi." : "Paiement reçu. Ton pass s'ouvre dans quelques minutes.";
        panneau();
        if (etat && etat.actif) setTimeout(() => guide(false), 1500);
      } catch (err) { msg.textContent = "Le paiement n'est pas passé : " + (err && err.message ? err.message : "réessaie."); b.disabled = false; }
    });
  }
  // Paiement coupé (bêta) : l'état du pass ou de la bêta, jamais un prix ni un bouton d'achat
  function offreFermee() {
    const a = etat && etat.actif, b = a && etat.palier === "beta";
    feuille(`<h2 style="font-size:1.375rem">Coach+</h2>
      <div class="cp-card cp-plus">${a
        ? `<p style="margin-top:0"><b>${b ? "Ton essai offert est actif" : "Coach+ est actif"}${etat.jusqu_au ? " jusqu'au " + E(dateFr(etat.jusqu_au)) : ""}.</b> ${etat.utilises || 0} candidatures envoyées, encore ${etat.reste ?? 0} possibles.</p><p style="margin-bottom:0">Tu n'as rien à payer, et rien ne se renouvelle tout seul.</p>${bientotFini()}`
        : passFini() ? finiCarte() : `<p style="margin:0">Coach+ n'est pas ouvert en ce moment. Tu n'as rien à payer.</p>`}</div>${lienRenoncer()}`);
  }
  function offreBeta(apercuSeul) {
    const B = (etat && etat.beta) || { envois: 50, jours: 30 };
    const f = feuille(`<h2 style="font-size:1.375rem">Coach+ · essai offert</h2>${apercuSeul ? BANDE_APERCU(["apercu-pass", "Voir l'offre payante"]) : ""}
      <div class="cp-card cp-plus">
        <div class="cp-prix">Offert</div><p style="margin-top:0">Coach+ t'est offert pour essayer : ${E(B.envois)} candidatures pendant ${E(B.jours)} jours, une seule fois par compte et pour un nombre de places limité. Aucun paiement, rien à résilier.</p>
        <p>Il ne postule <b>que là où ton CV correspond au poste à 50 % ou plus</b>. S'il n'en trouve pas assez, il en envoie moins : pas de candidatures au hasard.</p>
        <p>Chaque candidature part avec un CV adapté au poste et une lettre écrite pour l'entreprise. Tu le regardes faire dans « Mes agents ».</p>
        <p>Plus ta zone est large, plus il trouve d'offres qui te correspondent. Pour atteindre ${E(B.envois)} candidatures, il faut souvent chercher loin, jusqu'à toute la France. Si ta zone est petite, il en enverra moins et te proposera de l'élargir.</p>
        <p><b>Là où il ne postule pas :</b> LinkedIn, Indeed, HelloWork, l'Apec, Cadremploi, Welcome to the Jungle, Meteojob, Glassdoor, Monster et JobTeaser interdisent les robots. Pour une offre vue là-bas, il cherche la même sur le site de l'employeur ; s'il ne la trouve pas, tout est prêt et c'est toi qui envoies.</p>
        <p>Si un site demande de te connecter ou de créer un compte, ton agent te prévient : tu le fais en quelques secondes depuis ton téléphone, et il finit la candidature tout seul.</p>
        <p>Si un employeur te propose un entretien, tu as une préparation complète : la société, les questions qu'on te posera, les questions à poser, les points techniques à revoir.</p>
      </div>
      <div class="cp-avert"><b>À savoir.</b> Coach+ trouve les offres, envoie tes candidatures et t'aide à préparer tes entretiens. C'est l'employeur qui décide de te rencontrer ou non. L'entretien lui-même, c'est toi, le candidat, qui le passes : Jobolino ne peut pas le faire à ta place. Coach+ ne promet donc ni un nombre d'entretiens, ni une embauche.</div>
      ${ACCORD_IA}
      <label style="display:flex;gap:8px;align-items:flex-start;font-size:.875rem"><input type="checkbox" id="cp-compris" style="margin-top:3px"> Je comprends que Jobolino m'aide à postuler et à me préparer, sans garantir d'entretien ni d'embauche, et que c'est moi, le candidat, qui passe les entretiens.</label>
      <button type="button" class="primary" id="cp-beta" disabled>Activer mon essai offert</button>
      <p class="muted" style="font-size:.8125rem"><a href="cgu.html" target="_blank" rel="noopener">Conditions d'utilisation</a> · <a href="confidentialite.html" target="_blank" rel="noopener">Confidentialité</a></p>
      <p id="cp-msg" class="muted" role="status"></p>`);
    const msg = f.$("#cp-msg"), b = f.$("#cp-beta"), compris = f.$("#cp-compris"), ia = f.$("#cp-ia"), mandat = f.$("#cp-mandat");
    if (apercuSeul) return;
    const maj = () => (b.disabled = !(compris.checked && ia.checked && mandat.checked));
    [compris, ia, mandat].forEach((x) => x.addEventListener("change", maj));
    b.addEventListener("click", async () => {
      const s = supa(); if (!s || !s.sb || b.disabled) return;
      b.disabled = true; msg.textContent = "J'active ton essai…";
      try {
        // appli : empreinte du téléphone, un seul essai par téléphone. Sur le site elle est nulle, et on n'envoie rien :
        // le serveur prend alors null par défaut (la base du site n'a pas besoin de la nouvelle fonction).
        let tel = null;
        try { tel = window.Appareil ? await window.Appareil.empreinte() : null; } catch {}
        const { data, error } = await s.sb.rpc("coachplus_beta", tel ? { p_empreinte: tel } : {});
        if (error) throw error;
        const txt = { ok: "C'est parti ! Ton agent commence à chercher et à postuler pour toi.", deja: tel ? "Essai offert déjà utilisé sur ce téléphone ou sur ce compte." : "Tu as déjà profité de l'essai offert sur ce compte.", actif: "Coach+ est déjà actif sur ton compte.", complet: "Désolé, toutes les places de l'essai offert sont prises." };
        msg.textContent = txt[data] || "Réessaie dans un instant.";
        if (data === "ok") await noterAccord();
        await lire(); panneau();
        if (data === "ok") setTimeout(() => guide(false), 1500);
        if (data !== "ok") b.disabled = false;
      } catch { msg.textContent = "Impossible d'activer l'essai pour l'instant. Réessaie plus tard."; b.disabled = false; }
    });
  }

  // la base reçoit l'achat de RevenueCat en quelques secondes : on relit l'état jusqu'à ce qu'il change
  async function attendreActif(nouveauPass) {
    const avant = etat && etat.jusqu_au;
    for (let i = 0; i < 12; i++) { await new Promise((ok) => setTimeout(ok, 2500)); await lire(); if (etat && etat.actif && (!nouveauPass || etat.jusqu_au !== avant)) return; }
  }

  /* ---------- Tableau des coûts (propriétaire) ---------- */
  // Hypothèses de départ (21/12/2026), remplacées par les vraies mesures dès qu'il y a des envois :
  // agent qui remplit le formulaire (Haiku 5.5, Sonnet 5.5 quand il bloque) ~0,03 $ ; CV + lettre ~0,04 $ ;
  // tri des offres à 50 % et plus ~0,01 $ par candidature gardée. Serveur Fly.io ~0,4 € par pass.
  const H = { tva: 0.2, store: 0.15, iaParEnvoiUsd: 0.08, serveurEur: 0.4 };
  async function couts() {
    const s = supa(); if (!s) return;
    const { data: a, error } = await s.sb.rpc("coachplus_admin");
    if (error || !a) { toast("Tableau réservé au propriétaire."); return; }
    admin = a;
    const P = pass(), usdEur = a.usd_eur || 0.92;
    const mesure = a.mois && a.mois.cout_moyen_usd ? +a.mois.cout_moyen_usd : null; // l'agent seul
    const parEnvoi = a.mois && a.mois.cout_par_envoi_usd ? +a.mois.cout_par_envoi_usd : null; // tout compris : tri, dossiers, envoi
    const iaUsd = parEnvoi != null ? parEnvoi : H.iaParEnvoiUsd;
    const netPass = (P.prix / (1 + H.tva)) * (1 - H.store);
    const ligne = (n) => { const ia = n * iaUsd * usdEur, m = netPass - ia - H.serveurEur; return `<tr><td>${n} candidatures</td><td>${eur(ia)}</td><td class="${m < 0 ? "cp-neg" : "cp-pos"}">${eur(m)}</td></tr>`; };
    const M = a.mois || {}, cfg = a.config || {};
    const venteNet = (M.ventes_eur || 0) / (1 + H.tva) * (1 - H.store), iaMois = (M.cout_usd || 0) * usdEur;
    let R = []; try { const x = await s.sb.rpc("coachplus_retractations"); if (!x.error && x.data) R = x.data; } catch {}
    const f = feuille(`<h2 style="font-size:1.375rem">Coach+ · tableau des coûts</h2>
      ${R.length ? `<div class="cp-card"><h3>Rétractations à traiter</h3>${R.map((d) => `<div style="margin:8px 0;overflow-wrap:anywhere"><b>${E(d.nom)}</b> · ${E(d.email)}<br><span class="muted">${E(d.produit)}, acheté le ${E(dateFr(d.achete_le))}, demande du ${E(dateFr(d.demande_le))} · ${E(d.reference)}. ${d.store === "PLAY_STORE" ? "À rembourser dans Play Console › Gestion des commandes." : "Apple rembourse quand la personne lui en fait la demande."}${d.mail ? "" : " Accusé non envoyé par e-mail."}</span><div class="row" style="margin-top:4px"><button type="button" class="ghost small" data-cpfait="${E(d.reference)}">Remboursement vérifié</button></div></div>`).join("")}</div>` : ""}
      <div class="cp-card"><h3>Ce mois-ci</h3><table class="cp-tab">
        <tr><td>Pass vendus</td><td>${M.passes || 0}</td></tr>
        <tr><td>Recharges vendues</td><td>${M.recharges || 0}</td></tr>
        <tr><td>Ventes (TTC)</td><td>${eur(M.ventes_eur || 0)}</td></tr>
        <tr><td>Ce qui te reste (sans TVA ni part Apple/Google)</td><td>${eur(venteNet)}</td></tr>
        <tr><td>Coût Claude des agents</td><td>${eur(iaMois)}</td></tr>
        <tr><td><b>Marge du mois</b></td><td class="${venteNet - iaMois < 0 ? "cp-neg" : "cp-pos"}"><b>${eur(venteNet - iaMois)}</b></td></tr>
        <tr><td>Candidatures envoyées · bloquées · erreurs</td><td>${M.envoyees || 0} · ${M.bloquees || 0} · ${M.erreurs || 0}</td></tr>
        <tr><td>Coût Claude par candidature envoyée (tout compris)</td><td>${parEnvoi != null ? usd(parEnvoi, 3) : "pas encore mesuré"}</td></tr>
        <tr><td>dont l'agent qui remplit le formulaire</td><td>${mesure != null ? usd(mesure, 3) : "–"}</td></tr>
        <tr><td>Remboursements Apple/Google</td><td>${M.remboursements || 0}</td></tr>
      </table></div>
      <div class="cp-card"><h3>Un pass à ${eur(P.prix)}</h3>
        <p style="margin:0 0 6px;font-size:.875rem" class="muted">Il te reste ${eur(netPass)} une fois la TVA (20 %) et la part d'Apple ou Google (15 %) retirées. Coût Claude estimé : ${usd(iaUsd, 3)} par candidature (${parEnvoi != null ? "mesuré" : "estimation"} : tri des offres, CV, lettre, envoi), serveur ${eur(H.serveurEur)}.</p>
        <table class="cp-tab"><tr><th>Si la personne envoie</th><th>Coût Claude</th><th>Marge</th></tr>${[50, 100, 150, 200].map(ligne).join("")}</table></div>
      <div class="cp-card"><h3>Mois par mois</h3><table class="cp-tab"><tr><th>Mois</th><th>Pass</th><th>Ventes</th><th>Claude</th><th>Envois</th></tr>
        ${(a.historique || []).map((h) => `<tr><td>${E(h.mois)}</td><td>${h.passes}</td><td>${eur(h.ventes_eur)}</td><td>${eur(h.cout_usd * usdEur)}</td><td>${h.envoyees}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">Rien encore.</td></tr>`}</table></div>
      <div class="cp-card"><h3>Personnes</h3><p style="margin:0">${a.personnes ? `${a.personnes.en_cours || 0} pass en cours, ${a.personnes.rachats || 0} personnes ont racheté un pass.` : ""}</p>
        ${(a.gros_couts || []).length ? `<table class="cp-tab" style="margin-top:6px"><tr><th>Compte</th><th>Envois</th><th>Claude</th><th>Budget</th></tr>${a.gros_couts.map((g) => `<tr><td>${E(g.compte)}…</td><td>${g.envoyees}</td><td>${usd(g.cout_usd)}</td><td>${usd(g.budget_usd, 0)}</td></tr>`).join("")}</table>` : ""}</div>
      <div class="cp-card"><h3>Réglages</h3>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="cp-ouvert" ${cfg.ouvert ? "checked" : ""}> Paiement ouvert : vendre Coach+ à tout le monde (décoché pendant la bêta)</label>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="cp-beta-on" ${cfg.beta ? "checked" : ""}> Bêta gratuite ouverte</label>
        <p class="muted" style="margin:0">Bêta : ${E(cfg.beta_prises ?? 0)} place${(cfg.beta_prises ?? 0) > 1 ? "s" : ""} prise${(cfg.beta_prises ?? 0) > 1 ? "s" : ""} sur <input id="cp-beta-places" type="number" min="0" max="1000" value="${E(cfg.beta_places ?? 10)}" style="width:70px">, <input id="cp-beta-envois" type="number" min="1" max="200" value="${E(cfg.beta_envois ?? 50)}" style="width:70px"> candidatures chacun pendant 30 jours.</p>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="cp-actif" ${cfg.actif ? "checked" : ""}> Agents en marche (décocher = tout s'arrête)</label>
        <label style="display:grid;gap:4px;margin-top:6px">Dépense Claude maximum par mois, tous clients (en $)<input id="cp-plafond" type="number" min="0" step="10" value="${E(cfg.plafond_mois_usd ?? 50)}"></label>
        <label style="display:grid;gap:4px;margin-top:6px">Clé publique RevenueCat iPhone (appl_…) ${cfg.cle_ios ? "✓" : ""}<input id="cp-ios" placeholder="${cfg.cle_ios ? "déjà enregistrée" : "appl_…"}" autocomplete="off"></label>
        <label style="display:grid;gap:4px;margin-top:6px">Clé publique RevenueCat Android (goog_…) ${cfg.cle_android ? "✓" : ""}<input id="cp-and" placeholder="${cfg.cle_android ? "déjà enregistrée" : "goog_…"}" autocomplete="off"></label>
        <button type="button" class="ghost" style="margin-top:6px" data-cpx="webhook">Copier l'en-tête du webhook (à coller dans RevenueCat)</button>
        <button type="button" style="margin-top:8px" data-cpx="enreg">Enregistrer</button>
        <label style="display:grid;gap:4px;margin-top:12px">Offrir un pass d'essai (adresse du compte)<input id="cp-offre" type="email" autocomplete="off"></label>
        <button type="button" class="ghost" style="margin-top:6px" data-cpx="offrir">Offrir 30 jours (30 candidatures)</button>
        <p id="cp-rmsg" class="muted" role="status"></p></div>
      <div class="cp-card"><h3>Derniers envois</h3><table class="cp-tab"><tr><th>Quand</th><th>Résultat</th><th>Coût</th></tr>
        ${(a.derniers || []).map((d) => `<tr><td>${E(new Date(d.debut).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</td><td style="text-align:left">${E(d.resultat || "en cours")}${d.raison && d.resultat !== "envoyee" ? `<br><small class="muted">${E(d.raison)}</small>` : ""}</td><td>${d.cout_usd != null ? usd(d.cout_usd, 3) : ""}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">Aucun envoi encore.</td></tr>`}</table></div>`);
    const rmsg = f.$("#cp-rmsg");
    f.ov.addEventListener("click", async (e) => {
      const fait = e.target.closest("[data-cpfait]");
      if (fait) { fait.disabled = true; const { error } = await s.sb.rpc("coachplus_retractations", { p_traitee: fait.dataset.cpfait }); fait.textContent = error ? "Pas enregistré, réessaie" : "Traité ✓"; if (error) fait.disabled = false; }
      if (e.target.closest("[data-cpx=enreg]")) {
        const p = { beta: f.$("#cp-beta-on").checked, beta_places: +f.$("#cp-beta-places").value || 0, beta_envois: +f.$("#cp-beta-envois").value || 50, ouvert: f.$("#cp-ouvert").checked, actif: f.$("#cp-actif").checked, plafond_mois_usd: +f.$("#cp-plafond").value || 0 };
        if (f.$("#cp-ios").value.trim()) p.rc_ios = f.$("#cp-ios").value.trim();
        if (f.$("#cp-and").value.trim()) p.rc_android = f.$("#cp-and").value.trim();
        const { error } = await s.sb.rpc("coachplus_reglages", { p });
        rmsg.textContent = error ? "Pas enregistré : " + error.message : "Enregistré ✓";
        if (!error) { adminEssaye = false; lire(); }
      }
      if (e.target.closest("[data-cpx=webhook]")) {
        const { data, error } = await s.sb.rpc("coachplus_webhook_entete");
        if (error || !data) { rmsg.textContent = "Pas disponible : " + (error ? error.message : "réessaie"); return; }
        try { await navigator.clipboard.writeText(data); rmsg.textContent = "Copié ✓ Colle-le dans RevenueCat › Webhooks › Authorization header, nulle part ailleurs."; }
        catch { rmsg.textContent = "La copie est bloquée par le navigateur : réessaie depuis l'ordi."; }
      }
      if (e.target.closest("[data-cpx=offrir]")) {
        const m = f.$("#cp-offre").value.trim(); if (!m) return;
        const { data, error } = await s.sb.rpc("coachplus_offrir", { p_email: m, p_mois: 1 });
        rmsg.textContent = error ? "Erreur : " + error.message : data;
      }
    });
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-cpp]"); if (!b) return;
    e.preventDefault();
    if (b.dataset.cpp === "offre" && !window.jbTropTot?.("offre", 800)) offre();
    if (b.dataset.cpp === "choix-arret") choisirArret();
    if (b.dataset.cpp === "relancer") relancerAgent();
    if (b.dataset.cpp === "couts") couts();
    if (b.dataset.cpp === "mandat") { b.disabled = true; saveProfil({ accordCoachplus: { texte: ACCORD_V, le: new Date().toISOString() } }, "Accord enregistré").then((ok) => { if (ok) panneau(); else b.disabled = false; }); }
    if (b.dataset.cpp === "apercu" && owner()) apercu();
    if (b.dataset.cpp === "moi-on" && owner()) moiOn();
    if (b.dataset.cpp === "moi-off" && owner()) moiOff();
    if (b.dataset.cpp === "apercu-beta" && owner()) apercu("beta");
    if (b.dataset.cpp === "apercu-pass" && owner()) apercu("pass");
    if (b.dataset.cpp === "renoncer") renoncer();
    if (b.dataset.cpp === "accuses") accuses();
    if (b.dataset.cpp === "gmail-on") { b.disabled = true; gmailOn().finally(() => { b.disabled = false; }); }
    if (b.dataset.cpp === "copier-adresse" && gmail && gmail.adresse) { try { navigator.clipboard.writeText(gmail.adresse).then(() => toast("Adresse copiée")); } catch { toast(gmail.adresse); } }
    if (b.dataset.cpp === "gmail-off") gmailOff(b);
    if (b.dataset.cpp === "guide-mails") guide(false);
    if (b.dataset.cpp === "automatismes") { if (mesMails) mesMails.fermer(); window.jobelloAutomatismes(); }
  }, true);
  window.jobelloCoachPlusOffre = offre;
  window.jobelloCoachPlusCouts = couts;

  const _render2 = render;
  render = function () { const r = _render2.apply(this, arguments); clearTimeout(render.cp2T); render.cp2T = setTimeout(panneau, 300); return r; };
  // On attend la session (jobelloSupa n'existe qu'une fois connecté) sans abandonner : avant, au bout de 2 minutes sans
  // connexion, Coach+ ne se chargeait plus jusqu'au prochain lancement (le tableau des coûts du propriétaire non plus).
  (function go(n) { if (!supa() || !(typeof state !== "undefined" && state && state.loaded)) return setTimeout(() => go(n + 1), n < 120 ? 1000 : 5000); lire(); if (/[?&]coachplus\b/.test(location.search)) offre(); })(0);
  setInterval(lire, 10 * 60e3);   // relit aussi le tableau des coûts s'il n'avait pas répondu
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && mailsVisibles()) lire(); });
})();
