/* Jobolino : les atouts qui le distinguent des autres carnets de candidatures.
   1. Mes chances, honnêtement : pour chaque offre, trois repères lisibles (le profil colle-t-il ? l'offre est-elle fraîche ?
      as-tu un accès direct à quelqu'un chez eux ?) plutôt qu'un simple « 80 % de match ». Calculé dans l'appli, sans IA,
      à partir de la note de l'offre, de sa date, de tes contacts et de tes propres résultats passés.
      Aussi sur chaque candidature en cours (cartes du suivi, tâches de l'accueil, haut de la fiche) : une fois envoyée,
      le repère « moment » devient le délai depuis l'envoi, comparé au délai habituel de tes réponses.
      Un contact compte selon son étape : quelqu'un qui t'a répondu compte pleinement, une invitation pas encore acceptée pas encore.
   2. Qui contacter : pour chaque offre ou candidature, les trois personnes à trouver sur LinkedIn (recruteur, futur
      responsable, quelqu'un qui fait déjà ce métier chez eux) avec un message prêt à copier. Rien n'est envoyé tout seul.
   3. Mon bilan de la semaine : envois, réponses, entretiens et messages réseau, comparés à TON rythme habituel,
      avec une phrase juste et rassurante.
   Ce fichier se charge après la page de l'appli, plus.js et postuler.js : il utilise leurs données (state) et leurs outils. */
(function () {
  const css = `
  .ch-pill{display:inline-flex;align-items:center;gap:5px;font:inherit;font-size:.75rem;font-weight:600;padding:2px 8px;border-radius:999px;border:1px solid transparent;background:var(--surface-2);color:var(--fg);cursor:pointer;white-space:nowrap;line-height:1.5}
  .ch-pill i{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
  .ch-pill.n4{background:var(--accent-soft);color:var(--accent)} .ch-pill.n3{background:color-mix(in srgb,var(--s-sent) 14%,var(--surface));color:color-mix(in srgb,var(--t-sent) 80%,var(--fg))}
  .ch-pill.n2{background:color-mix(in srgb,var(--s-follow) 14%,var(--surface));color:var(--t-follow)} .ch-pill.n1{background:var(--surface-2);color:var(--muted)}
  .ch-line{display:flex;flex-direction:column;gap:2px;font-size:.8125rem;padding:7px 10px;border-radius:12px;border:1px solid var(--line)}
  .ch-line b{font-size:.875rem} .ch-line span{color:var(--muted)}
  .ch-head{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:var(--surface)}
  .ch-head .ch-big{flex:none;width:46px;height:46px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:1.05rem}
  .ch-head .ch-big.n4{background:var(--accent-soft);color:var(--accent)} .ch-head .ch-big.n3{background:color-mix(in srgb,var(--s-sent) 14%,var(--surface));color:var(--t-sent)}
  .ch-head .ch-big.n2{background:color-mix(in srgb,var(--s-follow) 14%,var(--surface));color:var(--t-follow)} .ch-head .ch-big.n1{background:var(--surface-2);color:var(--muted)}
  .ch-head b{display:block;font-size:1rem} .ch-head span{color:var(--muted);font-size:.875rem}
  .ch-f{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;align-items:baseline;padding:8px 0;border-bottom:1px solid var(--line)}
  .ch-f:last-child{border-bottom:0} .ch-f .ch-t{font-weight:600;font-size:.875rem} .ch-f p{grid-column:1/-1;margin:0;font-size:.875rem;color:var(--muted)}
  .ch-dots{display:inline-flex;gap:3px;justify-self:end} .ch-dots i{width:9px;height:9px;border-radius:50%;background:var(--surface-2);border:1px solid var(--line)}
  .ch-dots i.on{background:var(--accent);border-color:var(--accent)}
  .ch-tip{margin:0;padding:10px 12px;border-radius:12px;background:var(--accent-soft);font-size:.875rem}
  .ch-note{margin:0;font-size:.8125rem;color:var(--muted)}
  .rs-who{display:flex;flex-direction:column;gap:6px;padding:10px 0;border-bottom:1px solid var(--line)} .rs-who:last-of-type{border-bottom:0}
  .rs-who .rs-t{font-weight:600} .rs-who .rs-s{font-size:.875rem;color:var(--muted);margin:0}
  .rs-who .ch-note a{color:var(--accent)}
  .rs-who textarea{width:100%;box-sizing:border-box;font:inherit;font-size:.875rem}
  .rs-cnt{font-size:.75rem;color:var(--muted)} .rs-cnt.over{color:var(--t-refused)}
  .bil{display:flex;flex-direction:column;gap:10px}
  .bil-msg{margin:0;font-size:1rem;line-height:1.45}
  .bil-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
  .bil-k{display:flex;flex-direction:column;align-items:center;gap:1px;padding:8px 4px;border-radius:12px;background:var(--surface-2);text-align:center}
  .bil-k b{font-size:1.125rem;line-height:1.1} .bil-k span{font-size:.75rem;color:var(--muted)}
  .bil-obj{display:grid;grid-template-columns:auto 1fr auto;gap:4px 10px;align-items:center;font-size:.8125rem}
  .bil-obj .bar{height:7px;border-radius:8px;background:var(--surface-2);overflow:hidden} .bil-obj .bar i{display:block;height:100%;background:var(--accent);border-radius:8px}
  .bil-hist{display:flex;align-items:flex-end;gap:8px;height:74px;margin-top:6px}
  .bil-hist div{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:.75rem;color:var(--muted)}
  .bil-hist .col{width:100%;max-width:34px;display:flex;flex-direction:column-reverse;border-radius:8px 8px 4px 4px;overflow:hidden;background:var(--surface-2);height:48px}
  .bil-hist .col i{display:block;background:var(--s-sent)} .bil-hist .col i.r{background:var(--accent)}
  .bil-hist div.cur{color:var(--fg);font-weight:600}
  .cc-top .ch-pill{margin-left:auto;cursor:inherit;font-size:.75rem;padding:1px 7px}
  .task-txt .ch-mini{display:inline-flex;align-items:center;gap:5px;font-size:.75rem;font-weight:600;color:var(--muted)}
  .task-txt .ch-mini i{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
  .task-txt .ch-mini.n4{color:var(--accent)} .task-txt .ch-mini.n3{color:var(--t-sent)} .task-txt .ch-mini.n2{color:var(--t-follow)}
  .ch-brief{display:flex;flex-direction:column;gap:4px;padding:9px 11px;border-radius:12px;border:1px solid var(--line);background:var(--surface)}
  .ch-brief .ch-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .ch-brief p{margin:0;font-size:.875rem;color:var(--muted)}
  .ch-brief .ch-why{all:unset;cursor:pointer;font-size:.8125rem;color:var(--accent);text-decoration:underline;text-underline-offset:3px}
  .bil-leg{display:flex;gap:12px;font-size:.75rem;color:var(--muted)} .bil-leg i{display:inline-block;width:8px;height:8px;border-radius:4px;margin-right:4px;background:var(--s-sent)} .bil-leg i.r{background:var(--accent)}
  `;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const ready = () => typeof state !== "undefined" && state && state.loaded;
  const today = () => todayISO();
  const pl = (n, w, ws) => `${n} ${n > 1 ? (ws || w + "s") : w}`;

  /* ========== Outils communs ========== */
  const posteCourt = (p) => String(p || "").replace(/\s*\(?\b[FH]\s*\/\s*[FHX]\b\)?/gi, "").replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+[-–|].*$/, "").replace(/\s+/g, " ").trim();
  const capNom = (n) => String(n || "").trim().split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
  const moi = () => {
    const p = state.profil || {}, f = p.fiche || {};
    // 25/12/2026 4e passe : en reconversion, pas de « assistante dentaire, 3 ans d'expérience » dans les messages
    const rc = typeof reconversion === "function" ? reconversion() : null;
    if (rc) return { reco: true, titre: recoPhrase(rc), ans: "", nom: capNom(p.nom), prenom: capNom(firstName(p.nom)) };
    const brutT = String(p.titre || (p.postes || [])[0] || ""), titre = (window.jbPoste ? window.jbPoste.sur(brutT) : brutT).split(/\s*[·|,;]\s*/)[0].trim();
    const ans = (String(p.pitch || "").match(/(\d{1,2})\s*ans/) || [])[1] || (/moins d/i.test(f.experience || "") ? [] : String(f.experience || "").match(/(\d{1,2})/) || [])[1] || "";
    return { titre, ans, nom: capNom(p.nom), prenom: capNom(firstName(p.nom)) };
  };
  // Le mot qui décrit le métier, pour chercher le futur responsable (« responsable essais », « responsable bureau d'études »…)
  const METIERS = [[/essai|validation|qualification|test/, "essais"], [/bureau d.?etude|conception|etudes|design/, "bureau d'études"], [/industrialisation|methode|process/, "industrialisation"],
    [/qualite|quality/, "qualité"], [/r ?& ?d|recherche|developpement|r d/, "R&D"], [/projet|project/, "projets"], [/maintenance/, "maintenance"], [/production|fabrication/, "production"], [/achat/, "achats"]];
  const metierDe = (poste) => { const t = normTxt(poste); const m = METIERS.find(([re]) => re.test(t)); return m ? m[1] : posteCourt(poste).replace(/^(ing[ée]nieur|ingenieur|responsable|charg[ée] d'?)\S*\s*/i, "").split(/\s+/).slice(0, 2).join(" "); };
  const societe = (x) => String(x.groupe && x.groupe.length < (x.entreprise || "").length ? x.groupe : x.entreprise || x.groupe || "").trim();
  /* Même société : même nom, ou l'un commence par l'autre (« Thales » et « Thales France »), jamais juste le premier mot
     (Crédit Agricole et Crédit Mutuel, Air France et Air Liquide sont différentes) */
  const cles = new Map();
  const cleSoc = (s) => { let k = cles.get(s); if (k === undefined) cles.set(s, k = normTxt(s).replace(/\b(sas|sa|sarl|group|groupe)\b/g, "").replace(/\s+/g, " ").trim()); return k; };
  const sameSoc = (a, b) => { const x = cleSoc(a), y = cleSoc(b); return !!x && !!y && (x === y || x.startsWith(y + " ") || y.startsWith(x + " ")); };
  /* Table société -> candidatures et contacts, faite une fois par dessin (et non à chaque carte) */
  let table = null;
  function parSociete() {
    if (table) return table;
    const ranger = (liste) => { const m = new Map(); liste.forEach((x) => { const k = cleSoc(x.entreprise); if (!k) return; const w = k.split(" ")[0]; if (!m.has(w)) m.set(w, []); m.get(w).push(x); }); return m; };
    table = { cands: ranger(state.cands), contacts: ranger(state.contacts.filter((p) => !archivedC(p))), delai: null };
    queueMicrotask(() => { table = null; }); // valable le temps du dessin en cours
    return table;
  }
  const chez = (m, ent) => (m.get(cleSoc(ent).split(" ")[0]) || []).filter((x) => sameSoc(x.entreprise, ent));

  /* ========== 1. Mes chances ========== */
  // Tes propres résultats : sur les candidatures envoyées il y a plus de 3 semaines (le temps qu'une réponse arrive)
  function mesChiffres() {
    const lim = addDays(today(), -21);
    const mures = state.cands.filter((c) => c.dateEnvoi && c.dateEnvoi <= lim && c.statut !== "a_envoyer");
    const rep = (L) => L.filter((c) => answered(c) || !!c.dateReponse && !c.refusAuto).length;
    const par = (f) => { const L = mures.filter(f); return { n: L.length, r: rep(L) }; };
    return { tout: par(() => true), site: par((c) => c.canal === "site"), plateforme: par((c) => c.canal === "plateforme"), contact: par((c) => !!c.relancePar),
      haut: par((c) => (c.analyse?.score ?? 0) >= 65), bas: par((c) => c.analyse && c.analyse.score < 65) };
  }
  const pct = (x) => Math.round(x.r / x.n * 100);

  // Délai habituel des réponses : 3 réponses sur 4 arrivent avant ce nombre de jours (tes chiffres dès 6 réponses datées, sinon 21 jours)
  function delaiReponse() {
    const d = state.cands.filter((c) => c.dateEnvoi && c.dateReponse && !c.refusAuto).map((c) => daysBetween(c.dateEnvoi, c.dateReponse)).filter((x) => x >= 0).sort((a, b) => a - b);
    if (d.length < 6) return { j: 21, perso: false };
    return { j: Math.min(30, Math.max(7, d[Math.ceil(d.length * 0.75) - 1])), perso: true };
  }
  // Date de publication d'une candidature à envoyer : celle de l'offre d'origine si on la retrouve dans les alertes
  function dateAnnonce(c) {
    if (!c || !c.statut) return "";
    const L = [...(state.alertes?.offres || []), ...(state.sites?.offres || [])];
    const o = L.find((x) => (c.lien && x.url === c.lien) || offerKey(x) === offerKey(c));
    return o ? o.date || "" : "";
  }
  /* 25/12/2026 4e passe : diplôme ou titre exigé (réglementé) que la fiche ne mentionne pas. Prudent : « souhaité », « apprécié »,
     « ou expérience », « sans diplôme », alternance et stage ne comptent pas ; un niveau scolaire (Bac+2…) se compare à la fiche. */
  const NIVEAUX = [[/\bcap\b|\bbep\b/, 2], [/\bbac\b(?! ?\+)/, 3], [/bac ?\+ ?2|\bbts\b|\bdut\b/, 4], [/bac ?\+ ?[34]|licence|bachelor|\bbut\b(?= )/, 5], [/bac ?\+ ?5|master|ingénieur/, 6], [/doctorat/, 7]];
  const RANG_ETUDES = [[/^cap/i, 2], [/^bac$/i, 3], [/^bac\+2/i, 4], [/^bac\+3/i, 5], [/^bac\+5/i, 6], [/^doctorat/i, 7], [/^sans/i, 1]];
  function diplomeManque(o) {
    const titre = String(o.titre || o.poste || ""), brut = [titre, o.description].filter(Boolean).join(".\n").replace(/’/g, "'");
    if (/alternan|apprenti|\bstage\b/i.test(titre + " " + (o.type || "") + " " + (o.contrat || ""))) return false;
    const f = state.profil?.fiche || {};
    const phrases = brut.split(/[.!?;\n•]+/).map((x) => x.trim()).filter((x) => x && !/sans (aucun )?dipl|(aucun|pas de) dipl|(non|pas) (obligatoire|exigé|requis|nécessaire)|jeunes? dipl|souhaité|apprécié|serait un plus|un atout|ou (une )?expérience|préparer|préparez|obtenir|obtiendrez|formation (assurée|financée|au |menant)|titres?[- ]restaurant|de séjour|certificat médical/i.test(x));
    const exige = phrases.filter((x) => {
      const t = x.toLowerCase();
      return /dipl[ôo]me d'[ée]tat/.test(t) || /\b(DEAS|DEAES|DEAP|DEES|DEASS|BPJEPS|DEJEPS)\b|\(D\.?E\.?\)/.test(x)
        || /(infirmi|aide[- ]soignant|éducat|auxiliaire|ambulanci|kinésith|sage[- ]femme|assistante? (de )?service social)[^,]{0,30}\bDE\b(?! [A-ZÀ-Ý]{3})/i.test(x) && /\bDE\b/.test(x) && x !== x.toUpperCase()
        || (x === titre.trim() ? /dipl[ôo]mée?(?![a-zà-ÿ])/.test(t) : /(vous êtes|être|impérativement|obligatoirement)[^,]{0,50} dipl[ôo]mée?(?![a-zà-ÿ])|(assistante? dentaire|infirmi[eè]re?|aide[- ]soignante?|préparat(eur|rice) en pharmacie) dipl[ôo]mée?(?![a-zà-ÿ])/.test(t))
        || /(titulaire|détenteur|détentrice) (du|d'un|d'une|de la|de l') ?(dipl[ôo]me|titre|certificat|certification)/.test(t)
        || /(dipl[ôo]me|certificat|certification|titre (de|d'|professionnel))[^,]{0,60}(obligatoire|exigée?|indispensable|requise?)(?![a-zà-ÿ])/.test(t);
    });
    if (!exige.length) return false;
    // un simple niveau scolaire : on compare avec « Ton niveau d'études » (non rempli : on ne dit rien)
    const rang = (RANG_ETUDES.find(([re]) => re.test(f.etudes || "")) || [])[1];
    const reste = exige.filter((x) => {
      const t = x.toLowerCase(), niv = /d'[ée]tat/.test(t) ? null : NIVEAUX.find(([re]) => re.test(t));
      return niv ? !!rang && rang < niv[1] : true;
    });
    if (!reste.length) return false;
    // la personne le mentionne-t-elle ? mots du métier de l'annonce, sur une ligne qui parle de diplôme ou d'un emploi vraiment exercé
    const vides = /^(dipl|assist|aide|agent|chef|respon|techni|consei|employ|charge|adjoin|etat|poste|recher|urgent|cdi|cdd|pour|avec|dans|temps|plein|partie)/;
    const mots = normTxt(titre.replace(/\([^)]*\)|\b[HF]\s*\/\s*[HF]\b/g, " ").split(/\s+[-–|]\s+/)[0]).split(" ").filter((w) => w.length > 3);
    const cles = (mots.filter((w) => !vides.test(w)).length ? mots.filter((w) => !vides.test(w)) : mots).slice(0, 2).map((w) => w.slice(0, 6));
    const parle = (l) => cles.length && cles.every((k) => normTxt(l).includes(k));
    const preuve = /dipl[ôo]m|\bD\.?E\b|d'état|titre |certifi|DEAS|DEAES|DEAP|BPJEPS|DEJEPS/i, pasEncore = /sans dipl|stage|observation|bénévol|en cours|préparation|vise|reconversion|recherche/i;
    // 26/12/2026 : « Infirmier diplômé d'État » (métier exercé, diplôme saisi) répond à « Infirmier DE - addictologie »
    const METIERS = /infirmi|aide[- ]soignant|educat|auxiliaire de puericult|ambulanci|kinesith|sage[- ]femme|assistant[e]? (de )?service social|assistant[e]? dentaire/;
    const sansAccents = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""), pro = (sansAccents(titre).match(METIERS) || [])[0];
    if (pro && [f.reconversion ? f.metierActuel : state.profil?.titre, f.diplome].some((x) => { const t = sansAccents(x); return t.includes(pro) && /diplome|\bde\b.{0,3}$|d'etat|\(d\.?e\.?\)/.test(t.replace(/’/g, "'")) && !/sans dipl|stage|en cours|preparation|vise|eleve|etudiant/.test(t); })) return false;
    const jobs = (f.jobs || []).map((j) => `${j.quoi || ""} ${j.ou || ""}`);
    const cv = state.docs.filter((d) => d.type === "cv" && !d.adapte && d.contenu).flatMap((d) => d.contenu.split("\n"));
    const dits = [...(f.competences || []), ...(f.logiciels || []), f.permis || "", f.diplome || "", ...(state.profil?.competencesDetail || []).map((c) => c.nom || ""), ...jobs, ...cv].map((l) => String(l).replace(/’/g, "'"));
    const exerce = [...jobs, ...cv.filter((l) => /\b(19|20)\d\d\b/.test(l)), f.reconversion ? f.metierActuel || "" : ""];
    return !(dits.some((l) => preuve.test(l) && !pasEncore.test(l) && parle(l)) || exerce.some((l) => !pasEncore.test(l) && parle(l)));
  }
  // règle horaire : début (copie identique dans atouts.js et agents-serveur/src/chercheur.mjs, essai-horaire.mjs le vérifie)
  // 25/12/2026 4e passe : "plein" = clairement à temps plein ; "partiel" = clairement à temps partiel ; "" = ouvert aux deux, ou pas dit
  function horaire(o) {
    const norme = (x) => String(x || "").toLowerCase().replace(/\s+/g, " ").trim();
    const courts = [o.titre, o.poste, o.type, o.contrat].map(norme).filter(Boolean), desc = norme(o.description);
    const t = [...courts, desc].join(" · ");
    const H35 = "(?:35|37|39)(?:[,.]5)? ?(?:h(?:00|30)?|heures)(?![a-zà-ÿ0-9])";
    const H = "(?:[89]|1\\d|2\\d|3[0-4])(?:[,.]\\d)? ?(?:h(?:00|30)?|heures)(?![a-zà-ÿ0-9])"; // moins de 35 h
    const B = "(?:^|[^\\d,.])", BS = "(?:^|[^\\d,.\\/])"; // rien de collé devant (pas de « lookbehind » : iPhone avant iOS 16.4)
    const SEMAINE = "(?: ?\\/ ?(?:sem|hebdo)| par sem| hebdo| per week| annualis| ?(?:avec|\\+) ?rtt)";
    const AVANT = "(?:base|hebdomadaires? ?:?|semaine de|cdi|cdd|contrat(?: de| à)?|poste (?:à|de)|horaires? ?:|(?:durée|temps) (?:de|du) travail ?:?) ?(?:de |à )?";
    const a = (r, x = t) => new RegExp(r).test(x);
    // 35 h ne compte que comme durée de la semaine (« 35 heures de formation », « réponse sous 35 h » ne disent rien)
    const plein = a("temps[ -](?:plein|complet)|full[ -]?time", t.replace(/non[ -]complet/g, "")) || a(B + H35 + SEMAINE) || a(AVANT + H35)
      || courts.some((x) => a(B + H35 + "(?! de )", x.replace(/(sous |\/|à )(?=3[579])/g, "$1_"))) || a("^" + H35 + "\\.?$", desc);
    const nonComplet = a("non[ -]complet");
    const PC = "(?:50|60|70|80|90) ?%";
    const reduit = a("temps[ -]partiel|mi[ -]temps|part[ -]?time|quotité") || a(BS + "4 ?\\/ ?5 ?(?:e|è|ème|eme)?(?![\\d\\/a-zà-ÿ]| ans| années)")
      // « 80 % » seulement s'il parle du temps de travail (pas la mutuelle prise en charge à 80 %)
      || a("(?:temps(?: de travail)?|poste|contrat|cdi|cdd|activité|possibilité(?: de| d'un)?(?: travailler)?) ?:? ?(?:de |à )?" + PC)
      || a(PC + " ?(?:ou (?:à )?temps (?:plein|complet)|possible|envisageable|accepté|d'activité)|temps (?:plein|complet) (?:ou|\\/) (?:à )?" + PC)
      || courts.some((x) => a("\\b" + PC, x) || a(BS + "(?:1[5-9]|2\\d|3[0-4]) ?h(?![a-zà-ÿ0-9\\/])", x))
      || a(B + H + SEMAINE + "(?! de )") || a("(?:contrat|cdi|cdd|poste)(?: de| à)? " + H + "(?! de )");
    const plage = a(B + "(?:1[5-9]|2\\d|3[0-4]) ?(?:h|heures)? ?(?:\\/|-|–|à|et) ?(?:35|37|39) ?(?:h|heures)"); // « 24h/35h », « de 24 à 35 heures »
    const ouvert = reduit || nonComplet || plage || a("(?:plein|complet) ?(?:ou|\\/|et) ?(?:à )?partiel");
    if (!ouvert) return plein ? "plein" : "";
    const auChoix = a("(?:temps[ -]partiel|mi[ -]temps|4 ?\\/ ?5\\w*|%) ?(?:est )?(?:possible|envisageable|accepté)|possibilité (?:de |d')?(?:un |travailler )?(?:à )?(?:temps[ -]partiel|mi[ -]temps|4|[5-9]0)|\\bou (?:à |en )?(?:temps[ -]partiel|mi[ -]temps)|(?:temps[ -]partiel|mi[ -]temps) ou ");
    const partiel = (nonComplet && !a("temps[ -](?:plein|complet)", t.replace(/non[ -]complet/g, ""))) || (reduit && !plein && !auChoix);
    return partiel ? "partiel" : "";
  }
  // règle horaire : fin
  function chances(o) {
    const ent = o.entreprise || o.groupe || "", isCand = !!o.statut;
    const score = o.score ?? o.analyse?.score ?? null, verdict = o.verdict || o.analyse?.verdict || "";
    const mode = o.mode || (isCand ? modeOf(o) : guessMode(o.entreprise, o.titre)) || "direct";
    // 1. Correspondance avec ton profil
    let A, At;
    if (score == null) { A = 2; At = "Offre pas encore notée : ouvre l'annonce pour juger si ton profil colle."; }
    else if (score >= 75) { A = 4; At = `Ton profil colle bien à l'annonce (${score} %).`; }
    else if (score >= 60) { A = 3; At = `Profil proche de l'annonce (${score} %), avec un ou deux points à rassurer dans ta lettre.`; }
    else if (score >= 45) { A = 2; At = `Correspondance partielle (${score} %) : plusieurs attentes de l'annonce ne sont pas dans ton parcours.`; }
    else { A = 1; At = `Écart important avec l'annonce (${score} %).`; }
    // 2. Le moment. Avant l'envoi : fraîcheur de l'annonce (plus on postule tôt, plus le dossier est lu avec attention).
    //    Après l'envoi : depuis combien de temps tu attends, comparé au délai habituel des réponses.
    const sent = isCand && ["envoyee", "relancee"].includes(o.statut) && !!o.dateEnvoi;
    const age = sent ? null : offerAge({ date: o.date || o.datePublication || dateAnnonce(o) });
    let F, Ft, Fl = sent ? "Le délai de réponse" : "Le moment";
    if (sent) {
      const D = Math.max(0, daysBetween(o.dateEnvoi, today())), dl = parSociete().delai || (parSociete().delai = delaiReponse());
      const hab = dl.perso ? `chez toi, 3 réponses sur 4 arrivent en moins de ${dl.j} jours` : `la plupart des réponses arrivent en moins de ${dl.j} jours`;
      const relance = o.statut === "relancee" ? " Tu as déjà relancé, c'est bien." : "";
      if (D <= dl.j) { F = 3; Ft = `${D === 0 ? "Envoyée aujourd'hui" : D === 1 ? "Envoyée hier" : `Envoyée il y a ${D} jours`} : ${hab}.${relance}`; }
      else if (D <= Math.min(2 * dl.j, 35)) { F = 2; Ft = `Pas de nouvelles depuis ${D} jours, plus que d'habitude (${hab}). Ce n'est pas un non, mais un signe de ta part aide.${relance}`; }
      else { F = 0; Ft = `Sans nouvelles depuis ${D} jours, bien plus que d'habitude (${hab}) : une réponse reste possible, mais devient rare.`; }
    }
    else if (age === null) { F = 2; Ft = "Date de publication inconnue : si l'annonce a plus de deux semaines, le tri a sans doute commencé."; }
    else if (age <= 2) { F = 4; Ft = `Publiée ${age === 0 ? "aujourd'hui" : age === 1 ? "hier" : "il y a 2 jours"} : tu fais partie des premiers dossiers.`; }
    else if (age <= 6) { F = 3; Ft = `Publiée il y a ${age} jours : c'est encore le bon moment.`; }
    else if (age <= 10) { F = 2; Ft = `Publiée il y a ${age} jours : le recruteur a déjà des candidats, il faut sortir du lot.`; }
    else if (age <= 14) { F = 1; Ft = `Publiée il y a ${age} jours : les premiers entretiens ont peut-être commencé.`; }
    else { F = 0; Ft = `Publiée il y a ${age} jours : le poste est sûrement en voie d'être pourvu.`; }
    // 3. Accès à quelqu'un chez eux. Une personne qui t'a répondu compte vraiment ; une invitation pas encore acceptée, pas encore.
    const RANG = { repondu: 4, rdv: 4, connecte: 3, message: 3, relance: 3, invitation: 2, a_contacter: 1 };
    const rang = (p) => RANG[p.etape || "a_contacter"] || 1;
    const via = isCand && typeof viaContact === "function" ? viaContact(o) : null;
    const contact = [via, ...chez(parSociete().contacts, ent)].filter(Boolean).sort((a, b) => rang(b) - rang(a))[0] || null;
    const lien = contact ? rang(contact) : 0; // 4 t'a répondu, 3 en lien, 2 invitation envoyée, 1 à inviter, 0 personne
    const nom = contact ? contact.nom || "ton contact" : "", pre = contact ? firstName(contact.nom) || "ton contact" : "";
    const meme = chez(parSociete().cands, ent);
    const refus = meme.filter((c) => c !== o && c.id !== o.id && c.statut === "refus" && !c.refusAuto && (c.dateReponse || c.dateEnvoi || "") >= addDays(today(), -90));
    const enCours = meme.filter((c) => c.id !== o.id && !archivedCand(c) && c.statut !== "a_envoyer");
    let R, Rt;
    if (lien === 4) { R = 4; Rt = `${nom} t'a déjà répondu : un mot de sa part fait souvent passer ton dossier en haut de la pile.`; }
    else if (lien === 3) { R = 3; Rt = `Tu es en lien avec ${nom} chez eux, sans réponse pour l'instant : dès qu'un échange démarre, un mot de sa part peut tout changer.`; }
    else {
      const attente = lien === 2 ? `Invitation envoyée à ${nom}, pas encore acceptée : elle comptera dès que vous serez en lien.` : lien === 1 ? `${nom} est dans ta liste à inviter : tant que l'invitation n'est pas partie, ça ne compte pas encore.` : "";
      if (mode === "prestataire") { R = 3; Rt = "Société de prestation : elles recrutent en continu et répondent plus souvent, mais c'est ton deuxième choix." + (attente ? " " + attente : ""); }
      else { R = 2; Rt = attente || "Pas encore de contact chez eux : une candidature en ligne seule se perd facilement dans la masse."; }
    }
    if (refus.length) { R = Math.max(1, R - 1); Rt += ` Refus chez eux le ${fmt(refus[0].dateReponse || refus[0].dateEnvoi)} : vise un poste vraiment différent ou passe par une personne.`; }
    const total = Math.round((A * 0.5 + F * 0.3 + R * 0.2) * 25);
    let n = total >= 80 ? 4 : total >= 60 ? 3 : total >= 42 ? 2 : 1;
    if (n === 4 && lien < 4) n = 3; // sans une personne qui t'a répondu chez eux, on ne promet pas « très bonnes chances »
    if (sent && F === 0) n = Math.min(n, 2); // un long silence pèse plus lourd que la note de l'offre
    // 25/12/2026 4e passe : qui cherche un temps partiel n'a pas de « Bonnes chances » sur une annonce clairement à temps plein
    // et dans l'autre sens : annonce clairement à temps partiel, pour qui n'a pas coché temps partiel
    // une offre gardée n'a plus la description : on relit l'offre d'origine dans les alertes (comme dateAnnonce)
    let h = horaire(o);
    if (!h && o.statut) { const L = [...(state.alertes?.offres || []), ...(state.sites?.offres || [])]; const og = L.find((x) => (o.lien && x.url === o.lien) || offerKey(x) === offerKey(o)); if (og) h = horaire(og); }
    const veutPartiel = state.profil?.fiche?.tempsPartiel === true;
    const plein = veutPartiel && h === "plein", partiel = !veutPartiel && h === "partiel";
    if (plein || partiel) n = Math.min(n, 2);
    let od = o; // une offre gardée : la description est sur l'offre d'origine
    if (!od.description && o.statut) { const L = [...(state.alertes?.offres || []), ...(state.sites?.offres || [])]; const og = L.find((x) => (o.lien && x.url === o.lien) || offerKey(x) === offerKey(o)); if (og) od = { ...o, titre: og.titre, description: og.description }; }
    const sansDiplome = diplomeManque(od);
    if (sansDiplome) n = Math.min(n, 2);
    const sansVoiture = window.jobelloExigeVoiture?.(od);
    if (sansVoiture) n = Math.min(n, 2);
    const label = ["", "Chances faibles", "Chances moyennes", "Bonnes chances", "Très bonnes chances"][n];
    // Ce qui ferait monter tes chances, le levier le plus fort d'abord (tournures sans il/elle : on ne devine pas le genre d'un contact)
    let conseil;
    if (sent) {
      if (typeof isDue === "function" && isDue(o)) conseil = lien >= 3 ? `C'est le moment de relancer : passe par ${pre}.` : "C'est le moment de relancer : touche « Relancer » plus bas sur cette fiche.";
      else if (lien >= 3) conseil = `Demande à ${pre} de glisser un mot à l'équipe qui recrute.`;
      else if (F === 0) conseil = o.statut === "relancee" ? "Tu as déjà relancé : garde-la en tête, mais mise surtout sur tes nouvelles candidatures." : "Relance une fois, puis mise surtout sur tes nouvelles candidatures.";
      else if (lien === 2) conseil = `Dès que ${pre} accepte ton invitation, demande-lui de glisser un mot à l'équipe qui recrute.`;
      else if (lien === 1) conseil = `Invite ${pre} sur LinkedIn : sur une candidature déjà envoyée, c'est ce qui fait le plus bouger les choses.`;
      else if (mode !== "prestataire" && !window.jobelloExclue?.(o)) conseil = `Écris à une personne de chez ${ent || "eux"} : sur une candidature déjà envoyée, c'est ce qui fait le plus bouger les choses.`;
      else conseil = "Laisse-leur quelques jours, puis relance si tu n'as pas de nouvelles.";
    }
    else if (A <= 1) conseil = "Garde ton énergie pour les offres mieux notées, sauf si cette société t'attire vraiment.";
    else if (lien >= 3) conseil = `Préviens ${pre} quand tu postules et demande-lui de transmettre ton CV.`;
    else if (lien === 2) conseil = `Postule ${F >= 3 ? "dans les 48 heures" : "vite"}, et dès que ${pre} accepte ton invitation, demande-lui de transmettre ton CV.`;
    else if (lien === 1 && mode !== "prestataire") conseil = `Postule ${F >= 3 ? "dans les 48 heures" : "vite"} et invite ${pre} sur LinkedIn : un contact sur place peut aider.`;
    else if (mode !== "prestataire" && F >= 2) conseil = `Postule ${F >= 3 ? "dans les 48 heures" : "vite"} et envoie un message à une personne de chez ${ent || "eux"} : un contact sur place peut aider.`;
    else if (mode !== "prestataire") conseil = `L'annonce n'est plus toute neuve : un message à une personne de chez ${ent || "eux"} est ta meilleure carte.`;
    else conseil = "Postule tant que l'annonce est fraîche, puis relance au bout d'une semaine.";
    if (plein) { At = "Annonce à temps plein, alors que tu cherches un temps partiel. " + At; if (!sent) conseil = "Avant de postuler, demande si le poste est possible à temps partiel."; }
    if (partiel) { At = "Annonce à temps partiel. " + At; if (!sent) conseil = "Avant de postuler, vérifie que les heures proposées te conviennent."; }
    if (window.jobelloExclue?.(o)) conseil = "C'est une entreprise que tu as exclue : Jobolino ne la contacte pas.";
    if (sansDiplome) { At = "Diplôme demandé, et ta fiche ne le mentionne pas. " + At; if (!sent) conseil = "Diplôme demandé : si tu l'as, ajoute-le dans « Ma fiche ». Sinon, vérifie qu'on peut postuler sans."; }
    if (sansVoiture) { At = "Annonce qui demande une voiture, et tu n'en as pas. " + At; if (!sent) conseil = "Voiture demandée : vérifie le trajet avant de postuler."; }
    return { n, label, total, A, At, F, Ft, Fl, R, Rt, conseil, enCours, contact, lien, ent, mode, sent };
  }
  const dots = (k) => `<span class="ch-dots" aria-label="${k} sur 4">${[1, 2, 3, 4].map((i) => `<i class="${i <= k ? "on" : ""}"></i>`).join("")}</span>`;
  function chiffresHTML(c) {
    const M = mesChiffres(), out = [];
    const canal = c.statut ? c.canal : /site carri|careers|jobs\.|recrutement\./i.test(`${c.source || ""} ${c.url || ""}`) || /site/i.test(c.source || "") ? "site" : "plateforme";
    const g = M[canal];
    if (g && g.n >= 8) out.push(`Sur tes ${g.n} candidatures ${canal === "site" ? "par site carrière" : "par plateforme (Indeed, LinkedIn…)"}, ${pct(g)} % ont eu une réponse.`);
    if (M.contact.n >= 3) out.push(`Quand tu avais un contact, ${pct(M.contact)} % ont répondu (${M.contact.r} sur ${M.contact.n}).`);
    if (M.haut.n >= 5 && M.bas.n >= 5) out.push(`Tes offres notées 65 % ou plus ont eu ${pct(M.haut)} % de réponses, contre ${pct(M.bas)} % pour les autres.`);
    if (!out.length) return `<p class="ch-note">Tes propres chiffres s'afficheront ici dès que tu auras assez de candidatures envoyées depuis plus de 3 semaines (${M.tout.n} pour l'instant).</p>`;
    return `<p class="ch-note"><b>Tes chiffres :</b> ${esc(out.join(" "))}</p>`;
  }
  function chancesBody(x, ch) {
    return `<div class="ch-head"><span class="ch-big n${ch.n}">${ch.n}/4</span><div><b>${esc(ch.label)}</b><span>Une estimation honnête, pas une promesse</span></div></div>
      <div><div class="ch-f"><span class="ch-t">Ton profil et l'annonce</span>${dots(ch.A)}<p>${esc(ch.At)}</p></div>
      <div class="ch-f"><span class="ch-t">${esc(ch.Fl)}</span>${dots(ch.F)}<p>${esc(ch.Ft)}</p></div>
      <div class="ch-f"><span class="ch-t">Ton accès à l'entreprise</span>${dots(ch.R)}<p>${esc(ch.Rt)}</p></div></div>
      <p class="ch-tip">${esc(ch.conseil)}</p>
      ${ch.enCours.length && !ch.sent ? `<p class="ch-note">Déjà en cours chez eux : ${ch.enCours.slice(0, 3).map((c) => esc(c.poste || "candidature")).join(", ")}. Cite-le dans ta lettre, ça montre ta motivation pour la société.</p>` : ""}
      ${chiffresHTML(x)}
      <p class="ch-note">Calculé dans Jobolino à partir de la note de l'offre, de sa date de publication, de tes contacts et de tes résultats passés. Aucune donnée n'est envoyée ailleurs.</p>`;
  }
  // Pastille dans les listes d'offres ; un toucher ouvre le détail
  window.jobelloChancesPill = (o) => { try { if (!ready()) return ""; const ch = chances(o); return `<button type="button" class="ch-pill n${ch.n}" data-chances="${esc(o.url || "")}" title="Voir le détail de mes chances"><i></i>${esc(ch.label)}</button>`; } catch (e) { return ""; } };
  // Une ligne lisible sur la carte du swipe (pas de fenêtre par-dessus le swipe)
  window.jobelloChancesLigne = (o) => { try { if (!ready()) return ""; const ch = chances(o); return `<span class="ch-line"><b class="ch-pill n${ch.n}" style="cursor:default;align-self:flex-start"><i></i>${esc(ch.label)}</b><span>${esc(ch.conseil)}</span></span>`; } catch (e) { return ""; } };
  window.jobelloChances = chances;

  /* ========== 2. Qui contacter sur LinkedIn ========== */
  const MAXI = 200; // sans abonnement payant, LinkedIn limite la note d'invitation à 200 caractères
  function couper(t, max) { if (t.length <= max) return t; return t.slice(0, max - 1).replace(/\s+\S*$/, "") + "…"; }
  function messages(x) {
    const m = moi(), ent = societe(x) || "votre société", poste = posteCourt(x.poste || x.titre).replace(/^[A-ZÉ](?=[a-zéèà])/, (c) => c.toLowerCase()) || "ce poste", fait = x.statut && x.statut !== "a_envoyer";
    const low = (t) => t ? t.charAt(0).toLowerCase() + t.slice(1) : "";
    const qui = [low(m.titre), m.ans && `${m.ans} an${m.ans > 1 ? "s" : ""} d'expérience`].filter(Boolean).join(", ");
    const jeSuis = qui ? `Je suis ${qui}.` : "";
    const quiCourt = m.reco ? "en reconversion" : low(m.titre).split(/\s+/).slice(0, 3).join(" "), jeSuisCourt = quiCourt ? `Je suis ${quiCourt}${m.ans ? ` (${m.ans} an${m.ans > 1 ? "s" : ""})` : ""}.` : "";
    const sig = m.prenom || "";
    // Une invitation tient en 200 caractères : on essaie la version complète, puis des versions plus courtes, sans jamais couper une phrase
    const inv = (f) => {
      const essais = [[poste, jeSuis, ent], [poste, jeSuisCourt, ent], [couper(poste, 45), jeSuisCourt, ent], [couper(poste, 45), "", ent], [couper(poste, 35), "", ""]];
      for (const [po, js, en] of essais) { const t = f(po, js, en).replace(/\s+/g, " ").replace(/ \./g, ".").trim(); if (t.length <= MAXI) return t; }
      return f(couper(poste, 30), "", "").replace(/\s+/g, " ").trim();
    };
    // premier = un message à quelqu'un qui n'a rien accepté de moi (contact trouvé par le serveur)
    const suite = (role, premier, mention = "") => `Bonjour,\n\n${premier ? "" : "Merci d'avoir accepté mon invitation. "}${fait ? `J'ai postulé ${x.dateEnvoi ? "le " + fmt(x.dateEnvoi, { day: "numeric", month: "long" }) + " " : ""}au poste ${dePoste(poste)}` : `Je prépare ma candidature au poste ${dePoste(poste)}`} chez ${ent}. ${mention ? mention + " " : ""}${jeSuis}\n\n${role === "rh"
      ? "Pourriez-vous me dire où en est ce recrutement et à qui transmettre mon dossier ? Je vous envoie volontiers mon CV ici."
      : role === "manager" ? "Les projets de votre équipe m'intéressent vraiment. Auriez-vous un quart d'heure, au téléphone ou en visio, pour m'en dire un peu plus ? Ce serait précieux pour moi."
        : "Comme vous faites ce métier chez eux, j'aimerais beaucoup avoir votre regard : comment se passent le travail et l'équipe au quotidien ? Dix minutes d'échange m'aideraient beaucoup."}\n\nBonne journée,\n${m.nom || ""}`.trim();
    return {
      rh: { t: "Le recruteur ou la personne RH", s: "Elle peut te dire où en est le recrutement et sortir ton dossier du lot.",
        q: `"${ent}" talent acquisition OR recrutement OR recruteur OR RH`,
        inv: inv((po, js) => `Bonjour, ${fait ? "j'ai postulé" : "je postule"} à votre offre ${dePoste(po)}. ${js} J'aimerais beaucoup échanger avec vous à son sujet. Merci, ${sig}`), suite: suite("rh"), premier: (mention) => suite("rh", true, mention), type: "Recruteur / RH" },
      manager: { t: "Ton futur responsable", s: "C'est souvent lui qui décide : un échange avec lui vaut plus qu'une lettre.",
        q: `"${ent}" responsable ${metierDe(x.poste || x.titre)}`,
        inv: inv((po, js, en) => `Bonjour, ${fait ? "j'ai postulé" : "je postule"} au poste ${dePoste(po)}${en ? " chez " + en : " dans votre équipe"}. ${js} Vos projets m'intéressent vraiment : pourrions-nous en parler ? ${sig}`), suite: suite("manager"), premier: (mention) => suite("manager", true, mention), type: "Manager" },
      pair: { t: "Quelqu'un qui fait ce métier chez eux", s: "Les collègues répondent le plus volontiers et peuvent te recommander en interne (cooptation).",
        q: `"${ent}" ${posteCourt(x.poste || x.titre).split(/\s+/).slice(0, 3).join(" ")}`,
        inv: inv((po, js, en) => `Bonjour, je m'intéresse au poste ${dePoste(po)}${en ? " chez " + en : ""}. ${js} Accepteriez-vous de me dire en deux mots comment ça se passe chez vous ? Merci, ${sig}`), suite: suite("pair"), type: "Ingénieur / collègue" },
    };
  }
  /* Le contact trouvé par le serveur (candidature.contactTrouve, agents-serveur/src/contact.mjs), avec sa preuve.
     Nom, fonction et adresse de la page viennent du web : toujours échappés. */
  const OPPOSITION = "https://tulliodisegni-art.github.io/Jobello/opposition.html";
  const brouillons = new Map(); // message retouché, gardé quand la fiche se redessine
  const age = (le) => Date.now() - Date.parse(le || 0);
  const candDe = (id) => state.cands.find((c) => c.id === id);
  const domaine = (u) => { try { return new URL(safeUrl(u)).hostname.replace(/^www\./, ""); } catch (e) { return "une page publique"; } };
  const jourDe = (le) => fmt(String(le || "").slice(0, 10), { day: "numeric", month: "long" });
  const trouveRecent = (c) => c && c.contactTrouve && c.contactTrouve.nom && age(c.contactTrouve.le) < 30 * 864e5 ? c.contactTrouve : null;
  const genre = (t) => !/recrut|talent|\brh\b|\bdrh\b|\bhr\b|ressources humaines|people|acquisition/i.test(t.fonction || "") && /responsable|manager|chef|directeur|directrice|director|head|lead|g[ée]rant|pr[ée]sident|fondat|\bceo\b|\bcto\b/i.test(t.fonction || "") ? "manager" : "rh";
  function messageContact(x, t) {
    const page = t.source === "page";
    const m = messages(x)[genre(t)].premier(page ? "" : "Votre nom est indiqué dans l'annonce.");
    return page ? `${m}\n\nJ'ai trouvé votre nom sur ${domaine(t.url)} avec l'appli Jobolino. Pour ne plus y être proposé : ${OPPOSITION}` : m;
  }
  const chercheSeul = (c) => c.statut === "envoyee" && !c.contactCherche && !!c.dateEnvoi && age(c.dateEnvoi) < 3 * 864e5 && state.profil?.coachplus?.contactsAuto !== false
    && !["pause", "stop"].includes(c.decision) && !["pause", "arret"].includes(state.profil?.recherche?.mode) && state.profil?.accordIA?.ok !== false && !(window.jobelloExclue && window.jobelloExclue(c));
  // sous le titre du tiroir : on voit sans l'ouvrir si quelqu'un est trouvé
  const sousTitre = (c) => { if (iaTache() !== "trig_coachplus") return "messages prêts"; const t = trouveRecent(c); return t ? `trouvé : ${t.nom}` : iaDemande(c.id, "contact") || chercheSeul(c) ? "recherche en cours, messages prêts" : "trouver la bonne personne, messages prêts"; };
  function contactHTML(x) {
    const c = x.id && x.statut && candDe(x.id);
    if (!c || iaTache() !== "trig_coachplus") return "";
    const bloc = (h, cls) => `<div class="rs-who ct-bloc${cls ? " " + cls : ""}" data-ct-id="${esc(c.id)}">${h}</div>`;
    const bouton = (label) => `<div class="row"><button type="button" class="primary" data-ct="chercher">${label}</button></div>`;
    const d = iaDemande(c.id, "contact");
    if (d) return bloc(`<p class="ch-note">Je cherche. Ça s'affiche ici tout seul.</p>${age(d.demandeLe) > 36e5 ? `<p class="ch-note">C'est plus long que prévu.</p><div class="row"><button type="button" class="small" data-ct="chercher">Réessayer</button></div>` : ""}`, "ct-wait");
    const t = trouveRecent(c);
    if (t) {
      const msg = brouillons.get(c.id + t.nom) ?? messageContact(c, t);
      return bloc(`<span class="rs-t">${esc(t.nom)}</span>${t.fonction ? `<p class="rs-s">${esc(t.fonction)}</p>` : ""}
        <p class="ch-note">${t.source === "page" ? `<a href="${esc(safeUrl(t.url))}" target="_blank" rel="noopener">Vu sur ${esc(domaine(t.url))}</a>` : "Nommée dans l'annonce"}${t.pageLe ? ` · page du ${esc(fmt(t.pageLe, { day: "numeric", month: "long", year: "numeric" }))}` : ""} · trouvé le ${esc(jourDe(t.le))}</p>
        ${t.mail ? `<p class="ch-note" style="overflow-wrap:anywhere">${t.mailDe === "societe" ? "Adresse de recrutement de la société" : "E-mail publié sur cette page"} : <b>${esc(t.mail)}</b></p>` : ""}
        <p class="ch-note">Trouvé par une IA : vérifie que cette personne est toujours en poste avant d'écrire.</p>
        <textarea class="ct-msg" id="ct-msg" rows="9">${esc(msg)}</textarea>
        <div class="row">${copyBtn("ct-msg")}</div>
        <div class="row"><button type="button" class="primary" data-ct="garder">Garder ce contact</button><button type="button" class="ghost" data-ct="refuser">Ce n'est pas la bonne personne</button></div>`);
    }
    const cherche = c.contactCherche || {};
    const rate = (state.ia?.liste || []).filter((e) => e.cand === c.id && e.type === "contact").pop();
    if (rate && rate.statut === "erreur" && age(rate.faitLe) < 3 * 864e5 && !(cherche.le > rate.faitLe))
      return bloc(`<p class="ch-note">La recherche n'a pas abouti : ${esc(rate.raison || "problème passager")}.</p>${bouton("Réessayer")}`);
    if (cherche.le && age(cherche.le) < 7 * 864e5)
      return cherche.trouve ? "" : bloc(`<p class="ch-note">Je n'ai trouvé personne de sûr. Cherche plutôt sur LinkedIn avec les boutons ci-dessous.</p>`);
    // 01/01/2027 : candidature partie depuis 3 jours au plus : le serveur cherche tout seul (agents-serveur/src/contact.mjs)
    if (chercheSeul(c)) return bloc(`<p class="ch-note">Ta candidature est partie : Jobolino cherche tout seul une personne à qui écrire, et l'affiche ici. Rien au bout d'une heure ? Touche « Chercher maintenant ».</p><div class="row"><button type="button" class="small" data-ct="chercher">Chercher maintenant</button></div>`);
    return bloc(`${bouton("Trouver la bonne personne")}<p class="ch-note">Jobolino cherche dans l'annonce et sur des pages publiques (pas LinkedIn) une personne à qui écrire. Sans preuve, il ne propose personne.</p>`);
  }
  async function actionContact(b) {
    const id = b.closest("[data-ct-id]")?.dataset.ctId, c = id && candDe(id), quoi = b.dataset.ct;
    if (!c || b.disabled) return;
    if (quoi === "garder") {
      const t = trouveRecent(c); if (!t) return redessinerFiche();
      const r = messages(c)[genre(t)], mail = t.mail && t.mailDe === "personne" ? t.mail : "";
      const message = document.getElementById("ct-msg")?.value || messageContact(c, t);
      const notes = [`Pour ${c.statut !== "a_envoyer" ? "ma candidature" : "l'offre"} « ${posteCourt(c.poste)} ».`,
        t.source === "page" ? `Contact trouvé sur ${safeUrl(t.url)} le ${jourDe(t.le)}.` : "Contact : personne nommée dans l'annonce.",
        t.mail && t.mailDe === "societe" ? `Adresse de recrutement de la société : ${t.mail}` : ""].filter(Boolean).join("\n");
      closeSheet();
      // l'adresse reste dans la fiche contact : jamais dans la candidature, que les relances automatiques lisent
      return openContact(null, { nom: t.nom, entreprise: societe(c), type: genre(t) === "manager" ? "Manager / responsable d'équipe" : "Recruteur / RH", role: t.fonction || "",
        email: mail, canal: mail ? "E-mail" : "LinkedIn", etape: "a_contacter", inviteTexte: r.inv, messageTexte: message, notes, _forCand: c.id, _trouve: true });
    }
    b.disabled = true;
    try {
      if (quoi === "refuser") {
        if (await majContactCand(c.id, {}, true)) toast("D'accord, je l'oublie");
      } else {
        if (window.jobelloIA && !window.jobelloIA.ok() && !(await window.jobelloIA.demander())) return toast("Rien n'a été envoyé à Claude.");
        // une proposition périmée ferait croire au serveur qu'il a déjà répondu
        if (c.contactTrouve && !(await majContactCand(c.id, {}))) return;
        if (!(await demanderIA("contact", c))) return;
      }
      redessinerFiche();
    } finally { b.disabled = false; }
  }
  let cible = null; // l'offre ou la candidature dont on cherche les contacts
  function reseauHTML(x) {
    cible = x;
    const M = messages(x), ent = societe(x), deja = contactsOf(x.entreprise).concat(x.groupe ? contactsOf(x.groupe) : []).filter((p) => !archivedC(p));
    const n = sentToday();
    return contactHTML(x) + (deja.length ? `<p class="ch-note">Déjà dans tes contacts chez ${esc(ent)} : ${deja.slice(0, 3).map((p) => `<button type="button" class="small" data-contact="${esc(p.id)}">${esc(p.nom || "Contact")}</button>`).join(" ")}</p>` : "")
      + Object.entries(M).map(([k, r]) => `<div class="rs-who"><span class="rs-t">${esc(r.t)}</span><p class="rs-s">${esc(r.s)}</p>
        <textarea class="rs-ta" id="rs-${k}" rows="3" data-max="${MAXI}">${esc(r.inv)}</textarea><span class="rs-cnt">${r.inv.length} / ${MAXI} caractères</span>
        <div class="row">${copyBtn("rs-" + k, "Copier l'invitation")}<a class="btn small primary" href="${esc(liPeople(r.q))}" target="_blank" rel="noopener">Chercher sur LinkedIn</a><button type="button" class="small" data-rs-found="${k}">J'ai trouvé la personne</button></div></div>`).join("")
      + `<p class="ch-note">Choisis la personne et touche « J'ai trouvé la personne » : le mail de suite est prêt dans sa fiche contact. Aujourd'hui : ${n} / ${LI_LIMIT} messages envoyés${n >= LI_LIMIT ? ", garde la suite pour demain" : ""}.</p>`;
  }
  function trouve(k) {
    const x = cible; if (!x) return;
    const r = messages(x)[k], ent = societe(x), cand = x.statut ? x : state.cands.find((c) => (x.url && c.lien === x.url) || offerKey(c) === offerKey(x));
    closeSheet();
    openContact(null, { entreprise: ent, type: r.type, role: k === "manager" ? "Responsable " + metierDe(x.poste || x.titre) : "", canal: "LinkedIn", etape: "a_contacter",
      inviteTexte: (document.getElementById("rs-" + k)?.value || r.inv), messageTexte: r.suite, ...(cand && cand.id ? { _forCand: cand.id } : {}),
      notes: `Pour ${cand && cand.statut !== "a_envoyer" ? "ma candidature" : "l'offre"} « ${posteCourt(x.poste || x.titre)} »${x.source ? " (" + x.source + ")" : ""}.` });
  }

  /* Fenêtre « Mes chances » d'une offre, avec qui contacter */
  function ouvrirOffre(url) {
    const o = offerByUrl(url); if (!o) return;
    const ch = chances(o);
    openSheet(`<div class="sheet-head"><div style="min-width:0"><span class="label">Mes chances</span><h2>${esc(o.entreprise || "Société ?")} · ${esc(posteCourt(o.titre))}</h2></div><button type="button" class="ghost" data-act="close">Fermer</button></div>
      ${chancesBody(o, ch)}
      <details class="sec"><summary>Qui contacter chez ${esc(societe(o) || "eux")} <small>3 personnes, messages prêts</small></summary><div class="body">${reseauHTML({ ...o, poste: o.titre })}</div></details>
      <div class="sheet-foot"><div class="row">${typeof prepBtn === "function" ? prepBtn(o) : ""}<a class="btn" href="${esc(offerHref(o))}" target="_blank" rel="noopener">Voir l'annonce</a><button type="button" class="ghost" data-act="close">Fermer</button></div></div>`, "chances");
  }

  /* Sur la fiche d'une candidature en cours : mes chances (en haut, avec « Pourquoi ? ») et qui contacter */
  const _draw = drawCandSum;
  drawCandSum = function () {
    const r = _draw.apply(this, arguments), c = editing, sh = document.querySelector("#overlay .sheet");
    if (!c || !sh || sheetKind !== "candsum") return r;
    try {
      const brief = sh.querySelector(".brief"); if (!brief) return r;
      // 17/12 : fiche rangée en tiroirs : « Mes chances » va dans « Préparer l'entretien », « Qui contacter » a le sien
      const poser = (sel, html) => { const el = sh.querySelector(sel); if (el) el.insertAdjacentHTML("beforeend", html); else brief.insertAdjacentHTML("afterend", html); };
      if (avecChances(c) && !window.jobelloExclue?.(c)) {
        const ch = chances(c);
        brief.querySelector(".fiche-acts") ? brief.querySelector(".fiche-acts").insertAdjacentHTML("beforebegin", `<div class="ch-brief"><div class="ch-row"><span class="ch-pill n${ch.n}" style="cursor:default"><i></i>${esc(ch.label)}</span><button type="button" class="ch-why" data-ch-why="1">Pourquoi ?</button></div><p>${esc(ch.conseil)}</p></div>`)
          : brief.insertAdjacentHTML("beforeend", `<div class="ch-brief"><div class="ch-row"><span class="ch-pill n${ch.n}" style="cursor:default"><i></i>${esc(ch.label)}</span><button type="button" class="ch-why" data-ch-why="1">Pourquoi ?</button></div><p>${esc(ch.conseil)}</p></div>`);
        poser("#tir-prepa-plus", `<details class="sec" id="sec-chances"><summary>Mes chances <small>${esc(ch.label)}</small></summary><div class="body">${chancesBody(c, ch)}</div></details>`);
      }
      // 31/12 : son propre tiroir, visible dès l'ouverture (il était tout en bas de « Le poste et la société », personne ne le trouvait)
      if (!archivedCand(c) && !viaContact(c) && c.entreprise && !["offre"].includes(c.statut)) {
        const html = `<details class="sec tir" id="sec-reseau"><summary><span class="tir-t">👤 Qui contacter chez ${esc(societe(c))}<small>${esc(sousTitre(c))}</small></span><span class="tir-c" aria-hidden="true">›</span></summary><div class="body">${reseauHTML(c)}</div></details>`;
        const tiroirs = sh.querySelector(".tiroirs"), avant = c.statut === "entretien" && tiroirs?.querySelector("#sec-poste");
        if (avant) avant.insertAdjacentHTML("beforebegin", html); else if (tiroirs) tiroirs.insertAdjacentHTML("afterbegin", html); else brief.insertAdjacentHTML("afterend", html);
      }
    } catch (e) {}
    return r;
  };

  // les droits Coach+ arrivent parfois après l'ouverture de la fiche : le bouton de recherche s'ajoute alors sans tout redessiner
  document.addEventListener("jobello:mails", () => {
    if (sheetKind !== "candsum" || !editing) return;
    const d = document.querySelector("#overlay #sec-reseau"), body = d && d.querySelector(".body");
    if (!body || body.querySelector(".ct-bloc")) return;
    const h = contactHTML(editing); if (!h) return;
    body.insertAdjacentHTML("afterbegin", h);
    const s = d.querySelector("summary small"); if (s) s.textContent = sousTitre(candDe(editing.id) || editing);
  });

  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-chances],[data-rs-found],[data-ch-why],[data-ct]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.dataset.chWhy) { const f = document.getElementById("sec-chances"); if (f) { for (let d = f; d; d = d.parentElement && d.parentElement.closest("details")) d.open = true; f.scrollIntoView({ behavior: "smooth", block: "start" }); } return; }
    if (b.dataset.chances != null) return ouvrirOffre(b.dataset.chances);
    if (b.dataset.rsFound) return trouve(b.dataset.rsFound);
    if (b.dataset.ct) return actionContact(b);
  }, true);
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "ct-msg") { const c = candDe(t.closest("[data-ct-id]")?.dataset.ctId); if (c?.contactTrouve) brouillons.set(c.id + c.contactTrouve.nom, t.value); return; }
    if (!t.classList || !t.classList.contains("rs-ta")) return;
    const c = t.nextElementSibling, max = +t.dataset.max || MAXI; if (!c) return;
    c.textContent = `${t.value.length} / ${max} caractères${t.value.length > max ? " : trop long pour une invitation" : ""}`; c.classList.toggle("over", t.value.length > max);
  });

  /* ========== 1 bis. Mes chances là où tu passes : suivi, accueil ========== */
  // annonce non lue : ni chances ni « Postule vite » (rien n'a été comparé)
  const avecChances = (c) => !!c && !c.annonceNonLue && !archivedCand(c) && ["a_envoyer", "envoyee", "relancee"].includes(c.statut);
  // Suivi : une pastille sur chaque carte de candidature en cours (la carte ouvre la fiche, où tout est expliqué)
  const _item = itemHTML;
  itemHTML = function (c) {
    const h = _item.apply(this, arguments);
    try {
      if (!ready() || !avecChances(c)) return h;
      const ch = chances(c);
      return h.replace(/(<span class="cc-top">[\s\S]*?)(<\/span>\s*<span class="cc-po">)/, `$1<span class="ch-pill n${ch.n}" title="${esc(ch.conseil)}"><i></i>${esc(ch.label)}</span>$2`);
    } catch (e) { return h; }
  };
  // Accueil : sous chaque tâche liée à une candidature en cours (« Postuler chez… », « Relancer… », « Trouver un contact… »)
  function chancesAccueil() {
    document.querySelectorAll("#todo .task[data-open]").forEach((row) => {
      const c = state.cands.find((x) => x.id === row.dataset.open), tx = row.querySelector(".task-txt");
      if (!tx || tx.querySelector(".ch-mini") || !avecChances(c)) return;
      const ch = chances(c);
      tx.insertAdjacentHTML("beforeend", `<span class="ch-mini n${ch.n}"><i></i>${esc(ch.label)}</span>`);
    });
  }

  /* ========== 3. Mon bilan de la semaine ========== */
  const OBJ_ENVOIS = 5, OBJ_RESEAU = 3;
  function semaine(debut, fin) {
    const dans = (d) => !!d && d >= debut && d <= fin;
    const envois = state.cands.filter((c) => dans(c.dateEnvoi)).length;
    const reps = state.cands.filter((c) => dans(c.dateReponse) && !c.refusAuto);
    const refus = reps.filter((c) => c.statut === "refus").length;
    const ent = new Set();
    state.cands.forEach((c) => { if (dans(c.dateEntretien)) ent.add(c.id + c.dateEntretien); (c.entretiens || []).forEach((r) => { if (dans(r.date)) ent.add(c.id + r.date); }); });
    const reseau = state.contacts.reduce((n, p) => n + (p.historique || []).filter((h) => dans(h.date) && LI_SENT_RE.test(h.texte)).length, 0);
    const relances = state.cands.reduce((n, c) => n + (c.historique || []).filter((h) => dans(h.date) && /^Relance envoyée/.test(h.texte)).length, 0);
    return { envois, reponses: reps.length, refus, entretiens: ent.size, reseau, relances };
  }
  function bilan() {
    const t = today(), lun = mondayOf(t), S = semaine(lun, t);
    const passees = [1, 2, 3, 4].map((k) => { const d = addDays(lun, -7 * k); return { debut: d, ...semaine(d, addDays(d, 6)) }; });
    const actives = passees.filter((w) => w.envois || w.reponses || w.reseau);
    const moy = actives.length ? Math.round(actives.reduce((n, w) => n + w.envois, 0) / actives.length * 10) / 10 : 0;
    const enLecture = state.cands.filter((c) => ACTIVE.includes(c.statut) && c.dateEnvoi && c.dateEnvoi >= addDays(t, -21)).length;
    const totEnv = state.cands.filter((c) => c.dateEnvoi).length, totEnt = state.cands.filter((c) => typeof eueEntretien === "function" ? eueEntretien(c) : ((c.entretiens || []).length || ["entretien", "offre"].includes(c.statut))).length;
    const jour = (new Date(t + "T12:00:00").getDay() + 6) % 7; // 0 = lundi
    // La phrase juste : on part de ce qui s'est vraiment passé
    const P = [];
    if (S.entretiens) P.push(`${pl(S.entretiens, "entretien")} cette semaine : c'est exactement ce que tes envois devaient produire.`);
    if (S.envois >= OBJ_ENVOIS) P.push(`${pl(S.envois, "candidature envoyée", "candidatures envoyées")} : c'est un très bon rythme, pas besoin d'en faire plus.`);
    else if (S.envois && moy && S.envois > moy) P.push(`${pl(S.envois, "envoi")}, au-dessus de ton rythme habituel (${String(moy).replace(".", ",")} par semaine).`);
    else if (S.envois) P.push(`${pl(S.envois, "envoi")} pour l'instant. Mieux vaut quelques dossiers soignés que beaucoup d'envois à la chaîne.`);
    else if (jour <= 1) P.push("La semaine commence : deux ou trois candidatures soignées suffisent pour avancer.");
    else P.push("Pas encore d'envoi cette semaine. Une seule candidature bien ciblée aujourd'hui, et la semaine est lancée.");
    if (S.refus) P.push(`${pl(S.refus, "refus")} : ça fait partie d'une recherche d'emploi. Ce n'est pas un jugement sur toi.`);
    if (totEnt && totEnv >= 5) { const k = Math.max(1, Math.round(totEnv / totEnt)); P.push(`Jusqu'ici, tu as eu en moyenne un entretien pour ${k} candidature${k > 1 ? "s" : ""}. C'est ton rythme passé, pas une promesse pour la suite.`); }
    else if (enLecture) P.push(`${pl(enLecture, "candidature")} ${enLecture > 1 ? "sont" : "est"} encore en lecture : les réponses arrivent souvent en une à trois semaines.`);
    return { S, passees, moy, P, lun };
  }
  function bilanHTML() {
    const { S, passees, P, lun } = bilan();
    const k = (n, l) => `<div class="bil-k"><b>${n}</b><span>${l}</span></div>`;
    const bar = (n, obj) => `<span class="bar"><i style="width:${Math.min(100, Math.round(n / obj * 100))}%"></i></span>`;
    const weeks = [...passees].reverse().concat([{ debut: lun, ...S, cur: true }]), mx = Math.max(1, ...weeks.map((w) => w.envois));
    const hist = weeks.map((w) => `<div class="${w.cur ? "cur" : ""}"><span class="col" title="${w.envois} envois, ${w.reponses} réponses"><i style="height:${Math.round((w.envois - Math.min(w.reponses, w.envois)) / mx * 100)}%"></i><i class="r" style="height:${Math.round(Math.min(w.reponses, w.envois) / mx * 100)}%"></i></span>${w.cur ? "cette sem." : fmt(w.debut, { day: "numeric", month: "short" }).replace(".", "")}</div>`).join("");
    return `<div class="bil"><p class="bil-msg">${esc(P.slice(0, 3).join(" "))}</p>
      <div class="bil-grid">${k(S.envois, S.envois > 1 ? "envois" : "envoi")}${k(S.reponses, S.reponses > 1 ? "réponses" : "réponse")}${k(S.entretiens, S.entretiens > 1 ? "entretiens" : "entretien")}${k(S.reseau, "réseau")}</div>
      <details class="sec"><summary>Mon objectif et mes 4 dernières semaines <small>${S.envois}/${OBJ_ENVOIS} envois · ${S.reseau}/${OBJ_RESEAU} messages</small></summary><div class="body">
        <div class="bil-obj"><span>Candidatures</span>${bar(S.envois, OBJ_ENVOIS)}<b>${S.envois} / ${OBJ_ENVOIS}</b><span>Messages réseau</span>${bar(S.reseau, OBJ_RESEAU)}<b>${S.reseau} / ${OBJ_RESEAU}</b>${S.relances ? `<span>Relances</span><span></span><b>${S.relances}</b>` : ""}</div>
        <div class="bil-hist">${hist}</div><div class="bil-leg"><span><i></i>envois</span><span><i class="r"></i>dont réponses</span></div>
        <p class="ch-note">Objectif conseillé : ${OBJ_ENVOIS} candidatures soignées et ${OBJ_RESEAU} messages à des personnes par semaine. Le réseau compte autant que les envois.</p></div></details></div>`;
  }
  function renderBilan() {
    if (!ready()) return;
    let sec = document.getElementById("bilan-panel");
    const grid = document.querySelector("#accueil .home-grid") || document.querySelector(".home-grid");
    if (!grid) return;
    if (!state.cands.length) { if (sec) sec.hidden = true; return; }
    if (!sec) { sec = document.createElement("section"); sec.className = "home-block"; sec.id = "bilan-panel"; (document.getElementById("picks-panel") || grid).after(sec); }
    sec.hidden = false;
    sec.innerHTML = `<div class="row between"><h2 class="home-h">Mon bilan de la semaine</h2><span class="home-more">depuis lundi</span></div>${bilanHTML()}`;
  }
  window.jobelloBilan = bilan;
  const _rh = renderHome;
  renderHome = function () { const r = _rh.apply(this, arguments); try { chancesAccueil(); } catch (e) {} try { renderBilan(); } catch (e) {} return r; };
  if (ready()) { try { renderBientot(); } catch (e) {} } // seul l'onglet visible est redessiné
})();
