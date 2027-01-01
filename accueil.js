/* Jobolino : la fiche d'accueil d'un nouvel utilisateur.
   - À la première ouverture (profil vide), une fiche guidée : toi, ton métier, tes compétences, ce que tu cherches, ton portfolio (facultatif, voir portfolio.js), c'est prêt.
   - « Ajouter mon CV actuel » (PDF) : le texte est lu dans le navigateur (pdf.js, déjà utilisé par l'appli) et pré-remplit la fiche.
     Sans clé : une lecture simple (coordonnées, logiciels, compétences, langues, secteurs, diplôme, années d'expérience).
     Avec une clé Anthropic dans ⚙︎ : Claude lit le CV en plus, et peut refaire le CV au propre.
   - Tout est rangé dans profil/main (nom, titre, postes, conditions, competencesDetail… comme le profil existant) et profil/main.fiche
     (secteurs, logiciels, contrats, type d'entreprise, télétravail, à éviter…), prêt pour une recherche d'offres automatique.
   - Le CV ajouté devient « Mon CV actuel » dans Mes CV ; « Refaire mon CV » en tire un CV propre, à relire avant d'enregistrer.
   - Un profil déjà rempli (celui de Tullio) n'ouvre jamais la fiche tout seul ; « Ma fiche » la rouvre, pré-remplie, et n'efface rien.
   - Depuis la v2 (sw v70) : photo et adresse postale, comptes déjà créés sur les sites d'emploi et sites carrière (jamais de mot de passe),
     « Ton Claude » (payant + Chrome / gratuit / pas encore), puis une visite guidée « Comment marche Jobolino » adaptée à son Claude.
     Sans Claude, Jobolino ne serait qu'un carnet : CLAUDE_OBLIGATOIRE fait créer un compte Claude (gratuit) avant de finir la fiche.
   Ce fichier se charge après ciblage.js et utilise les outils de l'appli (state, esc, toast, lib, PDFJS, normTxt, editDoc…). */
(function () {
  const css = `
  .fi-ov{z-index:60}
  .fi .fi-steps{display:flex;gap:4px;margin:2px 0 4px}.fi .fi-steps i{flex:1;height:4px;border-radius:4px;background:var(--line)}.fi .fi-steps i.on{background:var(--accent)}
  .fi .fi-lead{margin:0;color:var(--muted);font-size:.875rem}
  .fi .fi-cv{display:flex;flex-direction:column;gap:8px;padding:14px;border:1px dashed color-mix(in srgb,var(--accent) 55%,var(--line));border-radius:12px;background:var(--accent-soft)}
  .fi .fi-cv b{font-size:1rem}.fi .fi-cv p{margin:0;font-size:.875rem;color:var(--muted)}
  .fi .fi-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
  .fi .fi-chips button{font-size:.8125rem;font-weight:500;padding:5px 10px;border-radius:999px}
  .fi .fi-chips button[aria-pressed=true]{background:var(--accent-soft);border-color:color-mix(in srgb,var(--accent) 55%,var(--line))}
  .fi .fi-chips button.fi-on::after{content:" ✕";opacity:.6}
  .fi .fi-add{display:flex;gap:6px;margin-top:6px}.fi .fi-add input{flex:1}.fi .fi-add button{flex:none}
  .fi .fi-sug{margin-top:6px}.fi .fi-sug small{color:var(--muted);font-size:.75rem}
  .fi .fi-sug button{border-style:dashed;color:var(--muted)}
  .fi .fi-note{font-size:.8125rem;color:var(--muted);margin:0}
  .fi .fi-found{font-size:.875rem;padding:10px 12px;border-radius:12px;background:var(--surface-2);margin:0}
  .fi .fi-recap{display:grid;gap:6px;font-size:.875rem}.fi .fi-recap div{display:flex;gap:8px}.fi .fi-recap b{flex:none;min-width:130px;color:var(--muted);font-weight:600}
  .fi-search{display:grid;gap:8px;margin-top:8px}
  .fi-search .fi-q{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding-top:8px;border-top:1px solid var(--line)}
  .fi-search .fi-q:first-child{border-top:0;padding-top:0}
  .fi-search .fi-q b{flex:1 1 100%;font-size:.875rem}
  .fi-search a{font-size:.8125rem}
  .fi .fi-photo{display:flex;gap:12px;align-items:center;padding:12px;border:1px solid var(--line);border-radius:12px;margin-bottom:10px}
  .fi .fi-photo img,.fi .fi-photo .fi-ph0{width:54px;height:72px;object-fit:cover;border-radius:8px;border:1px solid var(--line);flex:none}
  .fi .fi-photo .fi-ph0{display:grid;place-items:center;font-size:1.4rem;color:var(--muted);background:var(--surface-2)}
  .fi .fi-photo div{flex:1;min-width:0}.fi .fi-photo p{margin:2px 0 0;font-size:.8125rem;color:var(--muted)}
  .fi .fi-cl{display:grid;gap:8px}
  .fi .fi-cl button{display:block;width:100%;text-align:left;padding:12px 14px;border-radius:12px;font-weight:400;line-height:1.35}
  .fi .fi-cl button b{display:block;font-size:1rem;margin-bottom:2px}.fi .fi-cl button span{font-size:.875rem;color:var(--muted)}
  .fi .fi-cl button[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}
  .fi .fi-cl .fi-tag{display:inline-block;font-size:.75rem;font-weight:700;color:var(--accent);margin-left:6px}
  .fi .fi-act{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .vi .vi-ic{font-size:2.4rem;line-height:1;margin:4px 0 6px;color:var(--accent)}
  .vi .vi-t{margin:0;font-size:1rem;line-height:1.5}
  .vi .vi-s{margin:14px 0 4px;font-size:1rem}.vi .vi-s:first-of-type{margin-top:4px}
  .vi ol{margin:6px 0 0;padding-left:20px;line-height:1.5}.vi li{margin:4px 0}
  .vi .vi-dots{display:flex;gap:6px;justify-content:center;margin:12px 0 0}.vi .vi-dots i{width:8px;height:8px;border-radius:50%;background:var(--line)}.vi .vi-dots i.on{background:var(--accent)}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  /* ---------- Listes proposées ---------- */
  // Jugement du 23/12/2026 : les secteurs les plus courants d'abord (une vendeuse ne doit pas tomber sur Défense et Nucléaire en premier)
  const SECTEURS = ["Commerce et distribution", "Communication, marketing, médias", "Santé", "Hôtellerie et restauration", "Banque et assurance", "Informatique et numérique", "Transport et logistique", "BTP et construction", "Industrie", "Agroalimentaire", "Éducation", "Secteur public", "Conseil", "Luxe", "Cosmétique", "Pharmacie", "Automobile", "Aéronautique", "Spatial", "Défense", "Ferroviaire", "Naval", "Énergie", "Nucléaire", "Dispositifs médicaux", "Électronique"];
  // 25/12/2026 4e passe : mots entiers seulement (« Clemenceau » ne donne plus « Nucléaire », « digital » plus « Informatique »)
  const SECTEUR_MOTS = { "Automobile": /\b(automobile|automotive|equipementier auto|constructeur auto|stellantis|renault|valeo|forvia|faurecia|plastic omnium|opmobility)\b/, "Aéronautique": /\b(aeronautique|aerospace|airbus|safran|dassault aviation|aeronefs?)\b/, "Spatial": /\b(spatiale?|satellites?|lanceurs?|ariane|thales alenia)\b/, "Défense": /\b(defense|armement|mbda|naval group|nexter|knds)\b/, "Ferroviaire": /\b(ferroviaire|alstom|sncf|ratp|materiel roulant)\b/, "Naval": /\b(navale?|navires?|chantiers? de l atlantique)\b/, "Énergie": /\b(energies?|eolien|photovoltaique|hydrogene|engie|totalenergies|edf)\b/, "Nucléaire": /\b(nucleaire|framatome|orano|cea)\b/, "Dispositifs médicaux": /\b(dispositifs? medicaux|medical devices?|iso 13485|biomedical)\b/, "Santé": /\b(sante|hopital|clinique|soins|ehpad)\b/, "Pharmacie": /\b(pharma|pharmacie|pharmaceutique|bpf|gmp)\b/, "Cosmétique": /\b(cosmetiques?|l oreal|parfums?|parfumerie)\b/, "Agroalimentaire": /\b(agroalimentaire|agro alimentaire)\b/, "Luxe": /\b(luxe|lvmh|hermes|kering|chanel|joaillerie|horlogerie)\b/, "BTP et construction": /\b(btp|batiment|genie civil|construction|chantiers?(?! de l atlantique))\b/, "Électronique": /\b(electronique|semi conducteurs?|pcb)\b/, "Informatique et numérique": /\b(informatique|developpeur|developpeuse|editeur de logiciels?|developpement (web|logiciel)|saas)\b/, "Communication, marketing, médias": /\b(marketing|publicite|medias|journalisme|relations presse|community manag\w*|charge e? de communication|chargee? de communication|agence de communication|service communication|communication digitale)\b/, "Banque et assurance": /\b(banque(?! alimentaire)|bancaire|assurances?(?! qualite)|finance)\b/, "Commerce et distribution": /\b(commerce|distribution|retail|magasins?|grande distribution)\b/, "Transport et logistique": /\b(logistique|transports?|entrepot|supply chain)\b/, "Conseil": /\b(conseil(?! municipal| departemental| regional| de classe)|consulting|cabinet de conseil)\b/, "Secteur public": /\b(fonction publique|collectivite|mairie|ministere)\b/, "Éducation": /\b(enseignante?|formateur|formatrice|education|ecole (primaire|maternelle)|college|lycee)\b/, "Hôtellerie et restauration": /\b(hotellerie|restauration(?! de)|restaurants?|hotel(?! de ville))\b/ };
  const CONTRATS = ["CDI", "CDD", "Intérim", "Freelance", "Alternance", "Stage"];
  // libellés courts : une liste déroulante ne passe pas à la ligne, le texte agrandi les coupait
  const TYPES = [["direct", "En direct, de préférence"], ["egal", "Peu importe"], ["presta", "Prestataire : oui aussi"], ["jamais", "En direct seulement"]];
  const TELE = ["", "Pas important", "1 à 2 jours par semaine", "3 jours ou plus", "Uniquement en télétravail"];
  const EXP = ["", "Débutant (moins d'1 an)", "1 à 2 ans", "3 à 5 ans", "6 à 10 ans", "Plus de 10 ans"];
  const ETUDES = ["", "Sans diplôme", "CAP / BEP", "Bac", "Bac+2 (BTS, DUT)", "Bac+3 (Licence, BUT, Bachelor)", "Bac+5 (Master, Ingénieur)", "Doctorat"];
  const DEPL = ["", "Jamais", "Occasionnels", "Fréquents"];
  const TRAJET = ["", "30 min", "45 min", "1 h", "1 h 15", "1 h 30"];
  const DISPO = ["", "Tout de suite", "Sous 1 mois", "Sous 2 mois", "Sous 3 mois (préavis)"];
  const CLAUDE_OBLIGATOIRE = false; // 11/12 : plus besoin, Claude fait le travail des invités tout seul (tâche « Claude pour les invités Jobolino »)
  const INVITE_AUTO = true; // sans Claude, Jobolino n'est qu'un carnet de suivi : la fiche fait créer un compte Claude gratuit
  const URL_CLAUDE = "https://claude.ai/", URL_CHROME = "https://claude.com/claude-in-chrome";
  const CLAUDES = [["chrome", "J'ai Claude payant (Pro ou plus) et un ordinateur avec Chrome", "Le plus complet. Claude écrit ta lettre, adapte ton CV, puis remplit la candidature à ta place dans Chrome. Tu t'occupes seulement des codes reçus par e-mail.", "Recommandé"],
    ["gratuit", "J'ai un compte Claude gratuit", "Claude écrit tes lettres, adapte ton CV à chaque offre et prépare tes entretiens. Tu envoies toi-même, avec le favori « Remplir avec Jobolino » qui remplit les formulaires.", ""],
    ["non", "Je n'ai pas encore Claude", "Crée ton compte gratuit en 2 minutes, une adresse e-mail suffit. Ensuite, choisis « J'ai un compte Claude gratuit ».", ""]];
  const plats = () => (typeof PLATS !== "undefined" ? PLATS : []).filter((x) => !x.nocompte);
  const LANGUES = ["Anglais", "Allemand", "Espagnol", "Italien", "Portugais", "Néerlandais", "Arabe", "Chinois", "Japonais", "Russe", "Polonais", "Turc", "Roumain", "Coréen", "Hindi"];
  // Logiciels et compétences reconnus dans un CV (nom affiché, motif cherché dans le texte normalisé)
  const LOGICIELS = [["SolidWorks", "solidworks|solid works"], ["CATIA", "catia"], ["Creo", "creo|pro engineer|pro e"], ["Siemens NX", "siemens nx|unigraphics|\\bnx\\b"], ["Inventor", "inventor"], ["AutoCAD", "autocad"], ["Fusion 360", "fusion 360"], ["SolidEdge", "solid edge|solidedge"], ["TopSolid", "topsolid"], ["Revit", "revit"], ["SketchUp", "sketchup"], ["ArchiCAD", "archicad"], ["ANSYS", "ansys"], ["Abaqus", "abaqus"], ["COMSOL", "comsol"], ["Nastran", "nastran|patran"], ["HyperMesh", "hypermesh|hyperworks"], ["MATLAB", "matlab"], ["Simulink", "simulink"], ["LabVIEW", "labview"], ["Python", "python"], ["C++", "c\\+\\+|\\bcpp\\b"], ["C#", "c#|c sharp"], ["Java", "\\bjava\\b"], ["JavaScript", "javascript|\\bjs\\b|typescript"], ["SQL", "\\bsql\\b|mysql|postgresql"], ["R", "\\blangage r\\b|\\brstudio\\b"], ["VBA", "\\bvba\\b"], ["Excel", "excel"], ["Word", "\\bword\\b"], ["PowerPoint", "powerpoint"], ["Pack Office", "pack office|microsoft office|suite office|ms office"], ["Power BI", "power bi|powerbi"], ["Tableau", "\\btableau software\\b|\\btableau desktop\\b"], ["SAP", "\\bsap\\b"], ["Salesforce", "salesforce"], ["HubSpot", "hubspot"], ["Jira", "\\bjira\\b"], ["Confluence", "confluence"], ["Git", "\\bgit\\b|github|gitlab"], ["Docker", "docker"], ["AWS", "\\baws\\b|amazon web services"], ["Azure", "azure"], ["Photoshop", "photoshop"], ["Illustrator", "illustrator"], ["InDesign", "indesign"], ["Figma", "figma"], ["Canva", "canva"], ["WordPress", "wordpress"], ["Sage", "\\bsage\\b"], ["Cegid", "cegid"], ["MS Project", "ms project|microsoft project"], ["Primavera", "primavera"], ["Minitab", "minitab"], ["Windchill", "windchill"], ["Teamcenter", "teamcenter"], ["Enovia", "enovia|3dexperience"], ["Altium", "altium"], ["KiCad", "kicad"], ["Arduino", "arduino"], ["TIA Portal", "tia portal|step 7|step7"], ["Odoo", "odoo"]];
  const SAVOIRS = [["Gestion de projet", "gestion de projets?|chef de projet|pilotage de projets?|project management"], ["Conception mécanique", "conception mecanique|conception de pieces|conception d ensembles"], ["Reconception", "reconception"], ["Rétroconception", "retroconception|reverse engineering"], ["Mise en plan", "mise en plan|plans? de definition"], ["Cotation fonctionnelle", "cotation|iso gps|gd t|tolerancement"], ["Dimensionnement", "dimensionnement|calculs? de structure|rdm|resistance des materiaux"], ["Calcul par éléments finis", "elements finis|\\bfea\\b|\\bmef\\b"], ["Analyse fonctionnelle", "analyse fonctionnelle"], ["Cahier des charges", "cahier des charges|specifications?"], ["AMDEC", "amdec|fmea"], ["Essais et validation", "essais|validation|plan de validation|banc d essai"], ["Qualification", "qualification"], ["Prototypage", "prototyp"], ["Impression 3D", "impression 3d|fabrication additive"], ["Plasturgie et injection", "plasturgie|injection plastique|moules? d injection"], ["Usinage", "usinage|fraisage|tournage"], ["Tôlerie", "tolerie"], ["Industrialisation", "industrialisation"], ["Métrologie", "metrologie"], ["Qualité", "qualite|\\biso 9001\\b|\\b8d\\b|ishikawa"], ["ISO 13485", "iso 13485"], ["Lean / amélioration continue", "lean|amelioration continue|kaizen|5s|six sigma"], ["Maintenance", "maintenance"], ["Automatisme", "automatisme|automates?|plc"], ["Électricité", "electricite|electrotechnique"], ["Achats", "achats?|acheteur|sourcing"], ["Supply chain", "supply chain|approvisionnement"], ["Logistique", "logistique"], ["Management d'équipe", "management|encadrement|manager une equipe"], ["Relation client", "relation client|service client"], ["Vente", "vente|commercial|business developer"], ["Négociation", "negociation"], ["Marketing digital", "marketing digital|webmarketing|seo|sea|reseaux sociaux"], ["Communication", "communication"], ["Comptabilité", "comptabilite|comptable"], ["Contrôle de gestion", "controle de gestion"], ["Paie", "\\bpaie\\b"], ["Recrutement", "recrutement|talent acquisition"], ["Ressources humaines", "ressources humaines|\\brh\\b"], ["Juridique", "juridique|droit des"], ["Développement web", "developpement web|front end|back end|full stack"], ["Analyse de données", "analyse de donnees|data analys|business intelligence"], ["Formation", "formateur|animation de formations?"], ["Rédaction technique", "redaction technique|documentation technique|notices?"], ["Veille technologique", "veille technologique|veille technique"], ["Réglementation", "reglementation|marquage ce|normes?"]];

  /* ---------- Outils ---------- */
  const ls = window.jobelloStore || { get: (k, d) => d, set() {} };
  // 16/12/2026 : vrai dès que Claude répond tout de suite dans l'appli (serveur de Jobolino, ou clé Anthropic en secours)
  const aiKey = () => !!(window.jobelloIADirecte ? window.jobelloIADirecte() : ls.get("aiKey", ""));
  const nt = (s) => " " + normTxt(s) + " ";
  const uniq = (xs) => { const seen = new Set(); return xs.map((x) => String(x || "").trim()).filter((x) => x && !seen.has(normTxt(x)) && seen.add(normTxt(x))); };
  const opts = (xs, v) => xs.map((o) => `<option value="${esc(o)}"${(v || "") === o ? " selected" : ""}>${esc(o || "À préciser")}</option>`).join("");
  const owner = () => { try { return !!(window.jobelloIsOwner && window.jobelloIsOwner()); } catch { return false; } };
  const fiche = () => state.profil?.fiche || null;
  const PE = () => window.jobelloPeriodes || null; // etudiant.js
  const etu = () => !!F && F.objectif && F.objectif !== "emploi";
  const titreSur = (t) => window.jbPoste ? window.jbPoste.sur(t) : String(t || "");
  /* 26/12/2026 : métier écrit comme un SMS : on propose un intitulé propre, la personne le valide avant l'enregistrement */
  const douteux = () => { if (!window.jbPoste) return []; const ok = state.profil?.fiche?.postesValides || []; return uniq([F.titre, ...(F.postes || [])]).filter((x) => x && window.jbPoste.phrase(x) && !ok.includes(x.trim())); };
  const boiteIntitule = () => F.intitule === undefined || !douteux().length ? "" : `<div class="fi-found" id="fi-intitule-box"><label for="fi-intitule" style="font-weight:600">« ${esc(douteux()[0])} » ressemble à une phrase. Quel intitulé écrire dans tes messages ?</label><input id="fi-intitule" data-fi="intitule" value="${esc(F.intitule)}" placeholder="ex. Électricien en alternance" style="width:100%;margin-top:6px"><p class="fi-note" style="margin:6px 0 0">Corrige-le si besoin, puis touche « Enregistrer ma fiche ».</p></div>`;
  const vide = (p) => !p || (!(p.postes || []).length && !(p.competencesDetail || []).length && !p.titre);

  // 30/12/2026 : un savoir-faire n'est pas un logiciel ; « CATIA » et « CATIA V5 » ne font qu'un
  const METHODE = /^(retroconception|reverse engineering|reconception|(cao|dao)( [23]d)*|conception( .*)?|modelisation( .*)?|mises? en plans?|cotation( .*)?|prototypage( .*)?|impression 3d)$/;
  const VERSION = /^( (v ?\d+|r ?\d+|20\d\d|\d{2,3}))+$/;
  function rangerOutils(F) {
    const cle = (x) => normTxt(String(x).replace(/\(.*?\)/g, "")) || normTxt(x);
    F.competences = sansDoublons(uniq([...F.competences, ...F.logiciels.filter((x) => METHODE.test(cle(x)))]));
    const L = sansDoublons(F.logiciels.filter((x) => !METHODE.test(cle(x))));
    F.logiciels = L.filter((x) => !L.some((y) => y !== x && cle(y).startsWith(cle(x)) && VERSION.test(cle(y).slice(cle(x).length))));
    const pris = new Set(F.logiciels.map(cle)); F.competences = F.competences.filter((x) => !pris.has(cle(x)));
  }
  // « notions d'Ansys », « Abaqus (débutant) » : pas une compétence acquise, retiré du texte où l'on cherche outils et savoir-faire
  const sansNotions = (text) => String(text).replace(/(^|[\n•·;|,.(])[^\n•·;|,.(]*\((notions?|d[ée]butante?|initiation)\)/gi, "$1 ").replace(/\b(notions?|initiation)\s*:[^\n]*/gi, " ").replace(/\b(notions?|initiation)\s+(de|d['’]|en|[àa]u?x?|sur)\s*[^\n•·;|,.]*/gi, " ");

  /* Brouillon de la fiche, pré-rempli avec ce qui existe déjà */
  let F = null, step = 0, cvFile = null, cvText = "", busy = false, found = "", scan = false;
  function depart() {
    const p = state.profil || {}, f = p.fiche || {}, c = p.conditions || {};
    const comp = (p.competencesDetail || []).filter((x) => x && x.nom && x.niveau !== 0 && x.niveau !== 1); // jamais une compétence notée « jamais fait » ou « notions » ; sans note, on la garde
    const brouillon = ls.get("fiche.brouillon", null);
    const base = {
      nom: p.nom || "", email: p.email || "", telephone: p.telephone || "", linkedin: p.linkedin || "", ville: f.ville || p.mobilite || "", villeRecherche: f.villeRecherche || "",
      titre: p.titre || "", postes: [...(p.postes || [])], experience: f.experience || "", etudes: f.etudes || "", secteurs: [...(f.secteurs || [])],
      competences: f.competences ? [...f.competences] : comp.filter((x) => (METHODE.test(normTxt(x.nom)) || !/logiciel|cao|outil|langue/i.test(x.categorie || ""))).map((x) => x.nom).slice(0, 40),
      logiciels: f.logiciels ? [...f.logiciels] : comp.filter((x) => !METHODE.test(normTxt(x.nom)) && /logiciel|cao|outil/i.test(x.categorie || "")).map((x) => x.nom).slice(0, 30),
      langues: [...(f.langues || [])], contrats: [...(f.contrats || ["CDI"])], typeEntreprise: p.prestataires === "non" ? "jamais" : p.prestataires === "oui" && f.typeEntreprise === "jamais" ? "direct" : f.typeEntreprise || "direct", teletravail: f.teletravail || "",
      adresse: p.adresse || "", codePostal: p.codePostal || "", comptes: Object.keys(p.comptes || {}), sites: [...(f.sitesCarriere || [])], claude: f.claude || "",
      jobs: (f.jobs || []).map((j) => ({ ...j })), trajetMax: c.trajetMax || "", permis: f.permis || "", voiture: typeof f.voiture === "boolean" ? f.voiture : undefined, deplacements: c.deplacements || "", salaire: p.salaire || "", disponibilite: f.disponibilite || "", eviter: f.eviter || "", tempsPartielPct: f.tempsPartielPct || "", jamaisContacter: [].concat(f.jamaisContacter || []).join("\n"), tempsPartiel: f.tempsPartiel === true, interruption: f.interruption || "",
      // alternants et stagiaires (17/12/2026, etudiant.js)
      reconversion: f.reconversion === true, metierActuel: f.metierActuel || "", genre: f.genre || "",
      objectif: PE() ? PE().objectif(f) : "emploi", ecole: f.ecole || "", diplome: f.diplome || "", diplomeObtenu: f.diplomeObtenu ? "oui" : "", periodes: JSON.parse(JSON.stringify(p.periodes || [])),
    };
    // 25/12/2026 4e passe : un brouillon (fiche fermée avant « Enregistrer ») est repris, même pour une fiche déjà faite,
    // sauf si elle a été enregistrée depuis. Il ne contient que ce qui a été changé.
    BASE = JSON.parse(JSON.stringify(base));
    const faite = f.faite && (f.version || 1) >= 2;
    const { _le, ...chg } = brouillon || {};
    return brouillon && (!faite || (_le && _le > String(f.maj || f.faite))) ? { ...base, ...chg } : base;
  }
  let BASE = {};
  const garder = () => { try {
    const chg = Object.fromEntries(Object.entries(F).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(BASE[k])));
    ls.set("fiche.brouillon", Object.keys(chg).length ? { ...chg, _le: new Date().toISOString() } : null);
  } catch {} };

  /* ---------- Lecture du CV ---------- */
  let enColonnes = false; // le dernier PDF lu a 2 colonnes : on le dit, et le PDF d'origine reste le CV envoyé
  // morceaux d'un bloc → lignes, de haut en bas
  function lignesPdf(items) {
    const out = [];
    items = items.slice().sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);
    let line = [], y = null;
    // les morceaux d'un même mot (lettres espacées, crénage) sont recollés ; un vrai blanc entre deux morceaux donne une espace
    const flush = () => {
      if (!line.length) return;
      line.sort((a, b) => a.transform[4] - b.transform[4]);
      let s = "", fin = null;
      for (const it of line) {
        const fs = Math.hypot(it.transform[0], it.transform[1]) || it.height || 10, x = it.transform[4];
        if (fin !== null && x - fin > fs * 0.22 && !/\s$/.test(s) && !/^\s/.test(it.str)) s += " ";
        s += it.str.replace(/[\uE000-\uF8FF]/g, " "); fin = x + (it.width || 0); // signes dessinés par la police (puces, tirets) : un blanc
      }
      out.push(s.replace(/\s+/g, " ").trim()); line = [];
    };
    for (const it of items) { const yy = it.transform[5]; if (y !== null && Math.abs(yy - y) > 3) flush(); if (!line.length) y = yy; line.push(it); }
    flush();
    return out;
  }
  /* 26/12/2026 : CV en 2 colonnes (2 blocs de x de départ distincts) : lu colonne par colonne, gauche puis droite, au lieu
     de mélanger les deux à la même hauteur. Une colonne de dates à côté des expériences n'en est pas une. */
  function colonnesPdf(items) {
    const x0 = (it) => it.transform[4], x1 = (it) => it.transform[4] + (it.width || 0), y = (it) => it.transform[5];
    if (items.length < 16) return null;
    const min = Math.min(...items.map(x0)), W = Math.max(...items.map(x1)) - min;
    const DATE = /(19|20)\d{2}|aujourd|présent/i;
    let best = null;
    for (const g of new Set(items.map((it) => Math.round(x0(it))))) {
      if (g < min + W * 0.2 || g > min + W * 0.8) continue;
      const D = items.filter((it) => x0(it) >= g - 1), G = items.filter((it) => x1(it) <= g - 4), T = items.filter((it) => !D.includes(it) && !G.includes(it));
      if (T.length > 6 || T.length > items.length * 0.1) continue;
      const lg = lignesPdf(G), ld = lignesPdf(D);
      if (lg.length < 8 || ld.length < 8) continue;
      if ([lg, ld].some((L) => L.filter((l) => DATE.test(l) && l.length <= 24).length > L.length * 0.4 || L.join("").length < L.length * 6)) continue;
      if (!best || T.length < best.T.length) best = { G, D, T };
    }
    return best;
  }
  async function textePdf(file) {
    await lib(PDFJS + "pdf.min.js"); await lib(PDFJS + "pdf.worker.min.js");
    const P = window.pdfjsLib; P.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js";
    const pdf = await P.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    const out = [];
    enColonnes = false;
    for (let n = 1; n <= Math.min(pdf.numPages, 4); n++) {
      const items = (await (await pdf.getPage(n)).getTextContent()).items.filter((it) => it.str && it.str.trim());
      const col = colonnesPdf(items);
      if (col) {
        enColonnes = true;
        // ce qui traverse la page : en haut (le nom en grand) d'abord, le reste à la fin
        const haut = Math.max(...col.G.concat(col.D).map((it) => it.transform[5]));
        for (const bloc of [col.T.filter((it) => it.transform[5] >= haut), col.G, col.D, col.T.filter((it) => it.transform[5] < haut)]) if (bloc.length) out.push(...lignesPdf(bloc), "");
      } else out.push(...lignesPdf(items), "");
    }
    // titres aux lettres espacées (« F O R M A T I O N ») recollés
    return recoller(out.map((l) => (/^([A-ZÀ-Ý&'’]\s){3,}[A-ZÀ-Ý&'’]$/.test(l) ? l.replace(/\s/g, "") : l)).join("\n").replace(/\n{3,}/g, "\n\n").trim());
  }
  /* 26/12/2026 : une ligne coupée par la mise en page (elle commence par une minuscule, et la précédente est longue ou
     s'arrête au milieu d'une phrase) est recollée : sinon « facturation. » devenait un titre en gras */
  // une liste de mots courts sans puces (« archivage / excel / word », 2 mots au plus par ligne) n'est jamais collée
  const court = (l) => /^\p{Ll}/u.test(l) && l.split(/\s+/).length <= 2 && !/[.,;:]$/.test(l);
  const recoller = (text) => String(text || "").split("\n").reduce((out, l, k, L) => {
    const t = l.trim(), av = (out[out.length - 1] || "").trim();
    const liste = court(t) && (court((L[k - 1] || "").trim()) || court((L[k + 1] || "").trim()));
    if (!liste && /^\p{Ll}/u.test(t) && !/@|^(www\.|https?:|linkedin)/i.test(t) && av && !(av === av.toUpperCase() && /[A-ZÀ-Ý]{3}/.test(av)) && !/@/.test(av)
      && (av.length >= 45 || /(,|(^|\s)(de|des|du|la|le|les|et|à|en|pour|avec|sur|d['’]|l['’]))$/i.test(av))) out[out.length - 1] = av + " " + t;
    else out.push(l);
    return out;
  }, []).join("\n");
  const TITRES = /^(profil|a propos|resume|objectif|experiences?( professionnelles?)?|parcours( professionnel)?|formations?|etudes|diplomes?|competences?( techniques| cles)?|savoir faire|logiciels?|informatique|outils|langues?|centres? d interets?|loisirs|interets|certifications?|projets?|references?|contact|coordonnees|qualites|soft skills|atouts)$/;
  // « INFORMATIQUE ET LANGUES », « Loisirs / Centres d'intérêt », « Compétences informatiques » : des titres aussi
  const estTitre = (k) => TITRES.test(k) || /^competences? (informatiques?|bureautiques?|linguistiques?)$/.test(k) || (k.split(/ et | /).length > 1 && k.split(/ et /).every((x) => TITRES.test(x.trim())));
  function sections(text) {
    const res = { _haut: [] }; let cur = "_haut";
    text.split("\n").forEach((l) => {
      const k = normTxt(l), maj = l.length <= 50 && l === l.toUpperCase() && /[A-ZÀ-Ý]{2}/.test(l) && !/@|\d/.test(l), kc = k.replace(/ /g, "");
      if (k && l.length <= 50 && (estTitre(l.includes("/") ? normTxt(l.split("/")[0]) : k) || (maj && /^(profil|apropos|resume|objectif|experience|parcours|formation|etude|diplome|competence|savoirfaire|logiciel|informatique|outil|langue|centre|loisir|interet|certification|projet|reference|qualite|atout)/.test(kc)))) {
        cur = /^projet/.test(kc) && !/exper/.test(kc) ? "autre:" + kc : /langue/.test(kc) && /informatique|logiciel|outil|competen/.test(kc) ? "mixte" : /exper|parcours/.test(kc) ? "experience" : /formation|etude|diplome/.test(kc) ? "formation" : /^langue/.test(kc) ? "langues" : /competen|savoir|logiciel|informatique|outil/.test(kc) ? "competences" : /profil|propos|resume|objectif/.test(kc) ? "profil" : "autre:" + kc;
        res[cur] = res[cur] || []; return;
      }
      (res[cur] = res[cur] || []).push(l);
    });
    return res;
  }
  // une phrase de profil (« Je cherche… », « Rigoureuse et motivée, … ») n'est pas un métier
  const PHRASE = (l) => l.split(/\s+/).length > 8 || /[.!?…]\s*$/.test(l) || /(^|\s)(je\s|j['’]|mon\s|ma\s|mes\s)/i.test(l) || /(^|\s)(à la recherche|souhaite)|^(passionn|motiv|rigoureu|dynamique)|^recherche (un|une|d['’])/i.test(l);
  function lireTexte(text) {
    const r = {}, n = nt(text), lignes = text.split("\n").map((l) => l.trim()).filter(Boolean), sec = sections(text);
    const mail = text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/); if (mail) r.email = mail[0];
    const tel = text.match(/(?:\+33\s?\(?0?\)?\s?|\b0)[1-9](?:[\s.\-]?\d{2}){4}\b/); if (tel) r.telephone = tel[0].trim();
    const li = text.match(/linkedin\.com\/in\/[\w\-%éèà]+/i); if (li) r.linkedin = "https://www." + li[0];
    const haut = lignes.slice(0, 12).map((l) => l.replace(/^(madame|monsieur|mme\.?|mr\.?|m\.)\s+/i, ""));
    const SIGLE = /(^|\s)(BTS|CAP|BEP|DUT|BUT|BAC|SAP|CV|CDI|CDD|SQL|RH|QHSE|HSE|BTP|IUT|DEUG|VAE|TP|PL|SPL|CACES)(\s|$)/i;
    const motNom = (l) => !SIGLE.test(l) && /^[A-Za-zÀ-ÿ'’\- ]{4,40}$/.test(l) && l.split(/\s+/).length >= 2 && l.split(/\s+/).length <= 4 && !TITRES.test(normTxt(l)) && !/curriculum|vitae|\bcv\b/i.test(l);
    // une ligne avec un mot en majuscules d'abord (un titre de métier peut ouvrir le CV), sinon la 1re qui ressemble à un nom
    const nom = haut.find((l) => motNom(l) && l.split(/\s+/).some((w) => w.length > 1 && w === w.toUpperCase())) || haut.find(motNom);
    if (nom) r.nom = casseNom(nom.split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "));
    const iNom = nom ? haut.indexOf(nom) : -1;
    // le métier s'écrit en tête : jamais une adresse, une mention personnelle, ni ce qui suit la 1re rubrique
    const iRub = haut.findIndex((l, i) => i > iNom && TITRES.test(normTxt(l)));
    const titre = haut.find((l, i) => i !== iNom && (iRub < 0 || i < iRub) && !cvAdresse(l) && !/^(n[ée]e?(\(e\))? le |permis |nationalit|situation |date de naissance|\d{2} ans|âge)/i.test(l) && l.length >= 6 && l.length <= 90 && !/@|\d{2}[\s.]\d{2}|linkedin|http|^(tel|tél|e-?mail|adresse|lieu)/i.test(l) && !TITRES.test(normTxt(l)) && /[a-zà-ÿ]{3}/i.test(l) && (iNom < 0 || i > iNom) && !PHRASE(l));
    if (titre) { const P = titre.split(/\s*[|·•]\s*|\s{2,}/).map(casseTitre); r.titre = P.join(" · "); // « Magasinier cariste, 8 ans d'expérience » : le métier seul, sinon la recherche exige « ans » et « expérience »
      r.postes = [casseTitre(titre.split(/\s[|·•–—-]\s|\s{2,}|,|\s\(?\d+\s?(?:ans?|ann[ée]es?)\b/i)[0].trim())]; }
    const cp = text.match(/\b(\d{5})\s+([A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]+(?:[ \-][A-Za-zÀ-ÿ'’]+){0,3})/);
    const lieu = text.match(/\b(?:lieu|adresse|ville|domicile)\b\s*:\s*([^\n·|]{3,50})/i);
    if (lieu) r.ville = lieu[1].split(/\s+(?:nationalit|t[ée]l[ ée.:]|e-?mail|linkedin|permis|n[ée]e? le|[âa]ge)/i)[0].replace(/[\s,]+(\d{2})$/, " ($1)").replace(/[\s,·]+$/, "").trim();
    else if (cp) r.ville = `${cp[2].trim()} (${cp[1].slice(0, 2)})`;
    else { const v = text.match(/^[ \t]*([A-ZÀ-Ý][A-Za-zÀ-ÿ'’\- ]{2,40}?)[ \t]*\((\d{2}|2[AB])\)[ \t]*$/m); if (v) r.ville = `${v[1].trim()} (${v[2]})`; } // « Créteil (94) » seul sur sa ligne
    if (cp) r.codePostal = cp[1];
    const rue = text.match(/\b(\d{1,4}\s?(?:bis|ter)?,?\s+(?:rue|avenue|av\.|boulevard|bd|all[ée]e|place|chemin|impasse|route|quai|cours|square|villa|r[ée]sidence)\s[^\n,·|]{2,45})/i);
    if (rue) r.adresse = rue[1].replace(/\s+\d{5}.*$/, "").trim();
    const nAcquis = nt(sansNotions(text));
    r.logiciels = LOGICIELS.filter(([, m]) => new RegExp(m).test(nAcquis)).map(([x]) => x);
    if (r.logiciels.includes("Pack Office")) r.logiciels = r.logiciels.filter((x) => !["Word", "PowerPoint"].includes(x));
    r.competences = SAVOIRS.filter(([, m]) => new RegExp(m).test(nAcquis)).map(([x]) => x);
    const NIV = /\b(bilingue|courant|natif|maternelle|professionnel|intermediaire|notions|scolaire|[abc][12]|toeic \d{3}|toefl \d{2,3}|ielts \d)\b/;
    r.langues = LANGUES.filter((l) => n.includes(" " + normTxt(l) + " ")).map((l) => {
      const m = " " + normTxt(l) + " "; let lv = null;
      for (let i = n.indexOf(m); i >= 0 && !lv; i = n.indexOf(m, i + 1)) lv = n.slice(i + m.length - 1, i + m.length + 30).match(NIV);
      const niv = lv ? lv[1].replace(/^([abc])([12])$/, (x) => x.toUpperCase()).replace(/intermediaire/, "intermédiaire") : "";
      return niv ? `${l} (${niv})` : l;
    });
    // 25/12/2026 4e passe : les secteurs viennent des emplois (et du titre), pas de l'école ni du bénévolat
    const nSec = nt(Object.keys(sec).length > 1 ? [r.titre || "", ...(sec.experience || [])].join(" ") : text);
    r.secteurs = Object.entries(SECTEUR_MOTS).filter(([, m]) => m.test(nSec)).map(([s]) => s).slice(0, 6);
    r.etudes = /doctorat|\bphd\b|these de/.test(n) ? ETUDES[7] : /diplome d ingenieur|ecole d ingenieurs?|ingenieur diplome|\bmaster\b|mastere|bac 5|\bmba\b|\bm2\b/.test(n) ? ETUDES[6] : /licence|bachelor|\bbut\b|bac 3/.test(n) ? ETUDES[5] : /\bbts\b|\bdut\b|bac 2/.test(n) ? ETUDES[4] : /\bbac\b|baccalaureat/.test(n) ? ETUDES[3] : "";
    const exp = (sec.experience || []).join(" "), ans = (exp.match(/\b(19[7-9]\d|20[0-4]\d)\b/g) || []).map(Number).filter((y) => y <= new Date().getFullYear());
    if (ans.length) { const a = new Date().getFullYear() - Math.min(...ans); r.experience = a < 1 ? EXP[1] : a <= 2 ? EXP[2] : a <= 5 ? EXP[3] : a <= 10 ? EXP[4] : EXP[5]; }
    // étudiant, alternance ou stage (haut du CV et profil) : ni années d'expérience déduites des dates, ni Bac+5 « fini »
    const tete = nt([...(Object.keys(sec).length > 1 ? sec._haut : lignes.slice(0, 8)), ...(sec.profil || [])].join(" "));
    // seulement si la personne en cherche une ou y est aujourd'hui : « un BTS en alternance » passé ou « encadre des apprentis » ne comptent pas
    const alt = /\b(recherch\w*|cherch\w*|souhaite|en quete)\b(?:(?!\b(?:diplome\w*|titulaire|apres|obtenu\w*|cdi|profils|candidats|candidates|talents|alternants|apprentis)\b).){0,50}?\b(alternance|apprentissage(?! automatique)|contrat (d apprentissage|de professionnalisation))\b|\b(alternante?|apprentie?) (en|chez)\b|\b(je suis|actuellement) (en alternance|en apprentissage|alternante?|apprentie?)\b|\b(etudiante?) en alternance\b/.test(tete), stage = /\b(recherche|cherche) (d un |un |de )?stage\b|\bstage de fin d etudes\b/.test(tete);
    const etudie = /\betudiante? (en|a|au|chez|de)\b|\b(actuellement|je suis) (etudiante?|en (\w+ annee (de |d )?)?(master|licence|bts|but|bachelor|dut))\b|\ben (1re|1ere|2e|2eme|3e|3eme|premiere|deuxieme|troisieme|derniere) annee (de |d )(master|licence|bts|but|bachelor|dut)\b/.test(tete)
      || (Object.keys(sec).length > 1 ? [...sec._haut, ...(sec.profil || [])] : lignes.slice(0, 8)).some((l) => /^ (etudiante?|en (master|licence|bts|bachelor))\b/.test(nt(l)));
    if (etu() || alt || stage || etudie) { delete r.experience; if (r.etudes === ETUDES[6]) r.etudes = ""; }
    // apprentie qui cherche un CDI pour la suite : c'est le CDI qu'elle vise
    const viseCdi = /\b(recherch\w*|cherch\w*) (\w+ ){0,3}?cdi\b/.test(tete);
    if ((alt && !viseCdi) || stage) r.contrat = alt && !viseCdi ? "Alternance" : "Stage";
    return r;
  }
  async function lireIA(text) {
    const r = await state.sample.json(`Voici le texte d'un CV. Remplis la fiche du candidat. Réponds uniquement en JSON :
{"nom":"","email":"","telephone":"","ville":"","adresse":"","codePostal":"","linkedin":"","titre":"son métier en quelques mots","postes":["3 à 6 intitulés de poste qu'il peut viser, d'après son parcours"],"experience":"${EXP.slice(1).join("|")}","etudes":"${ETUDES.slice(1).join("|")}","secteurs":["parmi : ${SECTEURS.join(", ")}"],"competences":["savoir-faire métier, 4 mots max chacun"],"logiciels":["logiciels seulement, jamais une méthode ; une seule fois chacun, avec sa version"],"langues":["Anglais (courant)"]}
Adresse = numéro et rue seulement. N'invente rien : laisse vide ce qui n'est pas dans le CV. Ne mets ni en compétence ni en logiciel ce que le CV donne comme « notions », « initiation » ou « débutant ».

${text.slice(0, 12000)}`, { cache: false });
    return r && typeof r === "object" ? r : {};
  }
  // « Paie » / « Paie (contrôle) », « Management » / « Management d'équipe » : une seule fois, la plus précise
  function sansDoublons(xs) {
    const vus = new Map();
    xs.forEach((x) => { const k = normTxt(String(x).replace(/\(.*?\)/g, "")).replace(/^management d equipe$/, "management") || normTxt(x); if (!vus.has(k) || String(x).length > vus.get(k).length) vus.set(k, x); });
    return [...vus.values()];
  }
  function fusion(r, remplacer) {
    let n = 0; const avant = { competences: [...F.competences], logiciels: [...F.logiciels] };
    // tout en majuscules (CV ou réponse de Claude) : écrit normalement, pour les messages et les lettres
    r = { ...r, ...(r.nom ? { nom: casseNom(r.nom) } : {}), ...(r.titre ? { titre: casseTitre(r.titre) } : {}), ...(Array.isArray(r.postes) ? { postes: r.postes.map(casseTitre) } : {}) };
    // 25/12/2026 4e passe : en reconversion, le métier lu dans le CV est le métier actuel, pas le métier visé
    // 25/12/2026 4e passe (tour 8) : ce que le CV dit est gardé, pour le cas où la case est cochée après l'import
    const t = String(r.titre || "").trim(), lus = Array.isArray(r.postes) ? r.postes : [];
    if (t || lus.length) F.duCV = { titre: t || F.duCV?.titre || "", postes: uniq([...(F.duCV?.postes || []), ...lus]) };
    if (F.reconversion) { if (t && !F.metierActuel) { F.metierActuel = t; n++; } r = { ...r, titre: "", postes: [] }; }
    ["nom", "email", "telephone", "linkedin", "ville", "adresse", "codePostal", "titre", "experience", "etudes"].forEach((k) => { const v = String(r[k] || "").trim(); if (v && (remplacer || !F[k])) { if (F[k] !== v) n++; F[k] = v; } });
    if (F.experience && !EXP.includes(F.experience)) F.experience = "";
    if (F.etudes && !ETUDES.includes(F.etudes)) F.etudes = "";
    ["postes", "secteurs", "competences", "logiciels", "langues"].forEach((k) => { const a = F[k].length; F[k] = uniq([...F[k], ...(Array.isArray(r[k]) ? r[k] : [])]); n += F[k].length - a; });
    // 30/12/2026 : un outil que la personne a noté « jamais fait » ou « notions » n'est pas ajouté par la lecture du CV
    const faibles = new Set((state.profil?.competencesDetail || []).filter((x) => x && x.nom && (x.niveau === 0 || x.niveau === 1)).map((x) => normTxt(x.nom)));
    ["competences", "logiciels"].forEach((k) => { F[k] = F[k].filter((x) => avant[k].includes(x) || !faibles.has(normTxt(x))); });
    rangerOutils(F);
    // CV d'alternance ou de stage : le « CDI » coché par défaut ne convient pas
    if (r.contrat && !fiche()?.contrats && F.contrats.join() === "CDI") F.contrats = [r.contrat];
    if (F.secteurs.length) F.secteurs = F.secteurs.map((s) => SECTEURS.find((x) => normTxt(x) === normTxt(s)) || s);
    return n;
  }
  /* 25/12/2026 4e passe (tour 8) : « Je me reconvertis » coché après coup : le métier lu dans le CV (ou déjà enregistré) devient
     le métier actuel, ses postes sont retirés des postes visés. Décocher remet tout comme avant. */
  function reconvertir(oui) {
    if (!oui) { if (F.avantReco) Object.assign(F, F.avantReco); delete F.avantReco; delete F.viseAjoute; return; }
    F.avantReco = { titre: F.titre, metierActuel: F.metierActuel, postes: [...F.postes] };
    const f = fiche() || {}, ancien = F.duCV?.titre || (f.faite && !f.reconversion ? BASE.titre : "") || "";
    const court = (x) => String(x || "").split(/\s[|·•–—-]\s|\s{2,}/)[0].trim();
    if (ancien && !String(F.metierActuel).trim()) F.metierActuel = ancien;
    if (ancien && normTxt(F.titre) === normTxt(ancien)) F.titre = "";
    const exerces = new Set([...(F.duCV?.postes || []), ...(f.postesCV || []), ancien, court(ancien)].filter(Boolean).map(normTxt));
    F.postes = F.postes.filter((x) => !exerces.has(normTxt(x)) || normTxt(x) === normTxt(F.titre));
    if (ancien) viser();
  }
  // le métier visé entre dans les postes (une fois : retiré à la main, il ne revient pas ; corrigé, l'ancien est remplacé)
  function viser() {
    const v = String(F.titre || "").trim();
    if (!F.reconversion || etu() || !v || v === F.viseAjoute) return;
    F.postes = uniq([v, ...F.postes.filter((x) => x !== F.viseAjoute)]); F.viseAjoute = v;
  }
  // un poste visé déjà ajouté (autre que le métier exercé) vaut réponse : on ne le redemande pas
  const viseManque = () => {
    if (!F.reconversion || etu() || String(F.titre || "").trim()) return false;
    const deja = F.postes.find((x) => normTxt(x) !== normTxt(F.metierActuel));
    if (deja) { F.titre = deja; F.viseAjoute = deja; }
    return !deja;
  };
  function demanderVise() {
    const k = PAGES.findIndex((pg) => pg.includes(2)); if (k >= 0) step = k;
    else { PAGES = [[1, 2], [8]]; step = 0; }
    draw(); toast("Écris d'abord le métier que tu vises"); ovEl.querySelector("#fi-titre")?.focus();
  }

  /* 25/12/2026 4e passe : le CV importé est rangé dans « Mes CV » dès sa lecture (« Plus tard » ne le perd plus).
     Le même texte n'est jamais rangé deux fois ; « Enregistrer » reprend ce document. */
  let rangement = Promise.resolve("");
  function rangerCV() {
    const file = cvFile, contenu = cvText, colonnes = !!file && enColonnes;
    if (!state.db || (!contenu && !file)) return;
    rangement = rangement.then(async () => {
      // PDF sans texte (scan) : reconnu à son nom de fichier ; le texte collé ensuite le complète
      const deja = state.docs.find((d) => d.type === "cv" && !d.adapte && (contenu ? d.contenu === contenu || (file && !d.contenu && d.fichier === file.name) : !d.contenu && d.fichier === file.name));
      if (deja && (deja.assetId || !file) && deja.contenu === contenu) return deja.id;
      const now = new Date().toISOString(), doc = { type: "cv", nom: "Mon CV actuel", domaine: "", contenu, source: "fiche", createdAt: now, updatedAt: now, ...(colonnes ? { colonnes: true } : {}) };
      if (file && state.assets) { try { const up = await state.assets.upload(file); Object.assign(doc, { assetId: up.id, fichier: file.name, pdfAJour: true, pdfGenere: false }); } catch {} }
      const ref = deja ? state.db.collection("documents").doc(deja.id) : state.db.collection("documents").doc();
      // on ajoute seulement le PDF à un CV déjà là : son nom et son domaine restent ceux de la personne
      if (deja) { const { id, ...d0 } = deja; const complete = !d0.contenu && contenu; Object.assign(doc, d0, { assetId: doc.assetId || d0.assetId, fichier: doc.fichier || d0.fichier, pdfAJour: true, pdfGenere: false, updatedAt: now, ...(complete ? { contenu } : {}) }); if (!doc.assetId) return deja.id; }
      await ref.set(doc);
      state.docs = state.docs.filter((d) => d.id !== ref.id).concat({ id: ref.id, ...doc });
      return ref.id;
    }).catch(() => "");
  }
  // « pas obligatoire en France » : date de naissance ou situation familiale dans l'en-tête du CV
  const PRIVE = (text) => /date de naissance|\bn[ée](e|\(e\))? le\b|situation (familiale|de famille)/i.test(text) || /\b(mari[ée]e?|c[ée]libataire|pacs[ée]e?|divorc[ée]e?)\b/i.test(String(text).split("\n").slice(0, 12).join("\n"));
  let conseil = "";
  async function ajouterCV(file) {
    if (!file) return;
    if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) return toast("Choisis ton CV en PDF");
    busy = true; found = "Je lis ton CV…"; draw();
    try {
      const text = await textePdf(file);
      if (text.replace(/\s/g, "").length < 80) { busy = false; cvFile = file; cvText = ""; scan = true; rangerCV(); found = ""; step = 0; draw(); return; }
      scan = false;
      cvFile = file; cvText = text; rangerCV();
      conseil = [enColonnes && "Ton CV est en colonnes : vérifie le texte lu (dans « Mes CV »). C'est ton PDF d'origine qui sera envoyé.", PRIVE(text) && "Ton CV indique ta date de naissance ou ta situation familiale : ce n'est pas obligatoire en France, tu peux l'enlever."].filter(Boolean).join(" ");
      const avant = JSON.stringify(F), avantF = JSON.parse(avant), devine = lireTexte(text);
      fusion(devine);
      let ia = false;
      if (aiKey()) { found = "Claude lit ton CV…"; draw(); try {
        const r = await lireIA(text);
        // Claude a répondu : ses postes visés et ses langues remplacent ceux devinés par la lecture rapide
        // (sinon une ligne d'expérience entière devenait un « poste visé », et « Espagnol » apparaissait 2 fois avec 2 niveaux)
        ["postes", "langues", "secteurs"].forEach((k) => { if (Array.isArray(r[k]) && (r[k].length || k === "secteurs")) F[k] = F[k].filter((x) => avantF[k].includes(x) || !(devine[k] || []).includes(x)); });
        fusion(r, true); ia = true; } catch {} }
      found = `${ia ? "Claude a lu ton CV" : "J'ai lu ton CV"} : ${[F.nom && "tes coordonnées", F.titre && "ton métier", F.competences.length && `${F.competences.length} compétence${F.competences.length > 1 ? "s" : ""}`, F.logiciels.length && `${F.logiciels.length} logiciel${F.logiciels.length > 1 ? "s" : ""}`, F.langues.length && `${F.langues.length} langue${F.langues.length > 1 ? "s" : ""}`, F.secteurs.length && "tes secteurs"].filter(Boolean).join(", ") || "peu d'informations"}. Vérifie et complète chaque étape.`;
      if (JSON.stringify(F) === avant && !ia) found = "J'ai lu ton CV mais je n'y ai rien trouvé de nouveau. Remplis la fiche à la main.";
      garder(); busy = false; step = 1; draw(); window.mesure && mesure("cv_importe", { ia: ia });
    } catch { busy = false; found = "Ton CV n'a pas pu être lu ici (connexion ?). Réessaie, ou remplis la fiche à la main."; draw(); }
  }
  function collerTexte(text) {
    if (String(text || "").trim().length < 80) return toast("Colle tout le texte de ton CV");
    cvText = recoller(text.trim()); if (!scan) cvFile = null; rangerCV(); scan = false; conseil = PRIVE(cvText) ? "Ton CV indique ta date de naissance ou ta situation familiale : ce n'est pas obligatoire en France, tu peux l'enlever." : ""; fusion(lireTexte(cvText)); found = "Texte lu : vérifie et complète chaque étape."; garder(); step = 1; draw();
  }

  /* ---------- La fiche ---------- */
  const ETAPES = ["Bienvenue", "Toi", "Ton métier", "Tes compétences", "Ce que tu cherches", "Tes comptes", "Ton Claude", "Ton portfolio (facultatif)", "C'est prêt"];
  const I_COMPTES = 5, I_CLAUDE = 6, I_PORTFOLIO = 7;
  const claudeOk = () => !CLAUDE_OBLIGATOIRE || owner() || F.claude === "chrome" || F.claude === "gratuit";
  const connecteLe = () => (INVITE_AUTO && !owner() ? "auto" : "") || (window.jobelloClaudeConnecte && window.jobelloClaudeConnecte()) || "";
  const blocConnexion = () => { const le = connecteLe();
    return `<div class="fi-cv fi-co"><b>${le ? "Ton Claude est connecté ✓" : "Connecter mon Claude"}</b><p>${le ? `Connecté le ${esc(fmt(String(le).slice(0, 10)) || "")}. Chaque fois que Jobolino aura besoin de Claude, la page Claude s'ouvrira avec ton compte.` : "Une page Claude va s'ouvrir : connecte-toi avec ton compte claude.ai (le même que d'habitude), puis reviens ici. On fait un petit essai pour vérifier que tout marche."}</p>
      <div class="row"><button type="button" class="${le ? "small" : "primary"}" data-fi-connect>${le ? "Refaire l'essai" : "Connecter mon Claude"}</button></div></div>`; };
  let ovEl = null;
  function chips(key, sug, placeholder) {
    const on = F[key] || [], reste = (sug || []).filter((s) => !on.some((x) => normTxt(x) === normTxt(s)));
    return `<div class="fi-chips">${on.map((x, i) => `<button type="button" class="fi-on" data-fi-del="${key}:${i}" aria-label="Retirer ${esc(x)}">${esc(x)}</button>`).join("") || `<span class="fi-note">Rien pour l'instant.</span>`}</div>
      ${placeholder ? `<div class="fi-add"><input data-fi-new="${key}" placeholder="${esc(placeholder)}"><button type="button" class="small" data-fi-add="${key}">Ajouter</button></div>` : ""}
      ${reste.length ? `<div class="fi-chips fi-sug"><small>Suggestions :</small>${reste.map((s) => `<button type="button" data-fi-sug="${key}" data-v="${esc(s)}">+ ${esc(s)}</button>`).join("")}</div>` : ""}`;
  }
  const toggles = (key, list) => `<div class="fi-chips" role="group">${list.map((x) => `<button type="button" data-fi-tog="${key}" data-v="${esc(x)}" aria-pressed="${F[key].includes(x)}">${esc(x)}</button>`).join("")}</div>`;
  // 25/12/2026 4e passe : numéro français à 10 chiffres ; sinon on le dit, sans bloquer (un +indicatif passe)
  const telDouteux = (v) => { const t = String(v || "").trim(), n = t.replace(/\D/g, ""); return !!t && !/^(\+|00)/.test(t) && !(n.length === 10 && n[0] === "0"); };
  const mailDouteux = (v) => { const t = String(v || "").trim(); return !!t && !/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(t); };
  const champ = (k, label, ph, type) => `<div class="field"><label for="fi-${k}">${label}</label><input id="fi-${k}" data-fi="${k}" value="${esc(F[k])}"${ph ? ` placeholder="${esc(ph)}"` : ""}${type ? ` type="${type}"` : ""}>${k === "telephone" ? `<p class="fi-note" id="fi-tel-note" role="status"${telDouteux(F[k]) ? "" : " hidden"}>Vérifie ce numéro : un numéro français a 10 chiffres.</p>` : k === "email" ? `<p class="fi-note" id="fi-mail-note" role="status"${mailDouteux(F[k]) ? "" : " hidden"}>Vérifie cette adresse e-mail : il manque quelque chose.</p>` : ""}${k === "ville" ? propZone(1) : ""}</div>`;
  const choix = (k, label, list) => `<div class="field"><label for="fi-${k}">${label}</label><select id="fi-${k}" data-fi="${k}">${opts(list, F[k])}</select></div>`;
  /* 25/12/2026 4e passe : expériences, jobs, bénévolat (quoi, où, quand), recopiés tels quels par « Refaire mon CV » */
  const lignesJobs = (l) => (l || []).filter((j) => j && (String(j.quoi || "").trim() || String(j.ou || "").trim())).map((j) => [j.quoi, j.ou, j.quand].map((x) => String(x || "").trim()).filter(Boolean).join(" · "));
  const blocJobs = () => `<div class="field"><span class="lbl">Expériences, jobs, bénévolat (si tu en as)</span><p class="fi-note">Seulement ce que tu as vraiment fait : « Refaire mon CV » l'écrit dans la rubrique Expérience.</p>
      ${[0, 1, 2].map((i) => { const j = (F.jobs || [])[i] || {}, c = (k, label, ph) => `<input data-fi-job="${i}:${k}" value="${esc(j[k] || "")}" placeholder="${ph}" aria-label="${label} (expérience ${i + 1})"${k === "quoi" ? ' style="grid-column:1/-1"' : ""}>`;
        return `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px">${c("quoi", "Quoi", ["Quoi (ex. vendeur, job d'été)", "Quoi (ex. trésorier d'un club)", "Quoi (ex. stage d'observation)"][i])}${c("ou", "Où", "Où")}${c("quand", "Quand", "ex. été 2025")}</div>`; }).join("")}</div>`;
  const cvDonne = () => !!(cvFile || cvText || state.docs.some((d) => d.type === "cv" && d.source === "fiche"));
  function corpsEtape(st) {
    if (st === 0) return `<p class="fi-lead">Quelques questions pour que Jobolino te propose les bons postes${owner() || (window.jobelloCoachPlus && window.jobelloCoachPlus()) ? ", prépare tes candidatures avec Claude et les envoie pour toi" : " et prépare tes candidatures avec Claude"}. Ça prend 5 minutes, et tout reste modifiable.</p>
      <div class="fi-cv"><b>Ajouter mon CV actuel</b><p>Je le lis et je remplis la fiche pour toi : tu n'as plus qu'à vérifier. Ton CV est aussi rangé dans « Mes CV ».</p>
        <div class="row"><label class="btn primary" for="fi-file">${busy ? "Lecture…" : "Choisir mon CV (PDF)"}</label><input type="file" id="fi-file" accept="application/pdf,.pdf" hidden></div></div>
      ${found ? `<p class="fi-found" role="status">${esc(found)}</p>` : state.docs.some((d) => d.type === "cv" && d.source === "fiche") ? `<p class="fi-found">Ton CV est déjà rangé dans « Mes CV » : pas besoin de le redonner.</p>` : ""}
      ${scan ? `<p class="fi-found" role="status">Ton CV est une image : il est gardé et envoyé tel quel ; pour que Claude l'adapte, colle son texte ici.</p>` : ""}
      <details${scan ? " open" : ""}><summary class="fi-note" style="cursor:pointer">${scan ? "Le texte de mon CV" : "Mon CV n'est pas en PDF : coller son texte"}</summary><textarea id="fi-paste" rows="6" placeholder="Colle ici tout le texte de ton CV"></textarea><div class="row" style="margin-top:6px"><button type="button" class="small" data-fi-paste>Lire ce texte</button></div></details>
      ${cvDonne() || F.nom || F.postes.length ? "" : `<p class="fi-note">Pas de CV sous la main ? Appuie sur « Remplir à la main ».</p>`}`;
    if (st === 1) { const ph = state.profil?.photoAssetId;
      return `${found ? `<p class="fi-found">${esc(found)}</p>` : ""}${conseil ? `<p class="fi-note">${esc(conseil)}</p>` : ""}
      <div class="fi-photo">${ph ? `<img src="/_blob/${esc(ph)}" alt="Ta photo">` : `<span class="fi-ph0" aria-hidden="true">+</span>`}<div><b>Ta photo pour les CV</b><p>${ph ? "Elle sera sur tous les CV que Jobolino prépare." : "Facultative, mais appréciée. Une photo nette, de face, sur fond clair."}</p></div>
        <label class="btn small${ph ? "" : " primary"}" for="fi-photo-in">${busy === "photo" ? "Envoi…" : ph ? "Changer" : "Ajouter"}</label><input type="file" id="fi-photo-in" accept="image/png,image/jpeg" hidden></div>
      <div class="grid2">${champ("nom", "Prénom et nom", "ex. Camille Martin")}<div>${champ("ville", "Ta ville", "ex. Vincennes (94)")}${champ("villeRecherche", "Autre ville où tu cherches (facultatif)", "ex. Bordeaux")}</div>${champ("email", "E-mail", "", "email")}${champ("telephone", "Téléphone", "", "tel")}${champ("adresse", "Adresse postale (n° et rue)", "ex. 12 rue de Fontenay")}${champ("codePostal", "Code postal", "ex. 94300")}</div>
      ${champ("linkedin", "Ton profil LinkedIn (si tu en as un)", "linkedin.com/in/…")}
      ${champ("permis", "Permis et CACES (si tu en as)", "ex. permis B, CACES 3")}
      <div class="field"><label for="fi-voiture">As-tu une voiture ?</label><select id="fi-voiture" data-fi="voiture">${[["", "Pas précisé"], ["oui", "Oui"], ["non", "Non"]].map(([v, l]) => `<option value="${v}"${(F.voiture === true ? "oui" : F.voiture === false ? "non" : "") === v ? " selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="field"><label for="fi-genre">Pour les textes (facultatif)</label><select id="fi-genre" data-fi="genre">${[["", "À préciser"], ["f", "au féminin"], ["m", "au masculin"], ["n", "neutre"]].map(([v, l]) => `<option value="${v}"${F.genre === v ? " selected" : ""}>${l}</option>`).join("")}</select></div>
      <p class="fi-note">Les formulaires de candidature demandent souvent l'adresse : Claude la recopie pour toi. Elle n'est jamais montrée ailleurs.</p>`; }
    if (st === 2) return `${!owner() && PE() ? PE().choixHTML(F.objectif || "emploi") : ""}
      <div class="grid2">${etu() ? `${champ("titre", "Le métier que tu prépares", "ex. Assistant RH")}${champ("diplome", "Ton diplôme (préparé ou obtenu)", "ex. BTS CPRP, BUT GMP")}<div class="field"><label for="fi-diplomeObtenu">Ce diplôme</label><select id="fi-diplomeObtenu" data-fi="diplomeObtenu"><option value="">Je le prépare</option><option value="oui"${F.diplomeObtenu === "oui" ? " selected" : ""}>Je l'ai déjà obtenu</option></select></div>${champ("ecole", "Ton école ou ton CFA", "ex. IUT de Créteil")}${choix("etudes", "Ton niveau d'études actuel", ETUDES)}` : `${F.reconversion ? champ("metierActuel", "Ton métier actuel ou ton dernier métier", "ex. Serveuse") + champ("titre", "Le métier que tu vises", "ex. Assistante dentaire") : champ("titre", "Ton métier", "ex. Comptable")}${choix("experience", F.reconversion ? "Ton expérience dans ton métier actuel" : "Ton expérience", EXP)}${choix("etudes", "Ton niveau d'études", ETUDES)}`}</div>
      ${etu() ? "" : `<label style="display:flex;gap:10px;align-items:center;min-height:44px;cursor:pointer"><input type="checkbox" data-fi-coche="reconversion"${F.reconversion ? " checked" : ""} style="width:auto;min-height:0;flex:none"> Je me reconvertis (je vise un autre métier que le mien)</label>`}
      <div class="field"><span class="lbl">Les postes que tu vises</span><p class="fi-note">Écris les intitulés tels qu'ils apparaissent dans les annonces : c'est avec eux que l'appli cherche les offres.</p>${chips("postes", F.titre && !F.postes.length ? [F.titre] : [], "ex. Vendeuse")}</div>
      ${propZone(2)}
      ${blocJobs()}
      <div class="field"><label for="fi-interruption">Une pause dans ton parcours ? (congé parental, maladie, voyage…)</label><input id="fi-interruption" data-fi="interruption" value="${esc(F.interruption)}" placeholder="ex. congé parental"><p class="fi-note">Si tu l'écris, tes lettres et tes entretiens en tiennent compte.</p></div>
      <div class="field"><span class="lbl">Les secteurs qui t'intéressent</span>${chips("secteurs", SECTEURS, "Autre secteur")}</div>`;
    if (st === 3) return `<p class="fi-lead">Garde seulement ce que tu sais vraiment faire : l'appli ne t'attribuera jamais une compétence que tu n'as pas. Tu pourras préciser ton niveau dans « Mes compétences ».</p>
      <div class="field"><span class="lbl">Ce que tu sais faire</span>${chips("competences", [], "ex. Accueil des clients")}</div>
      <div class="field"><span class="lbl">Les logiciels et outils que tu utilises</span>${chips("logiciels", [], "ex. Excel, SAP")}</div>
      <div class="field"><span class="lbl">Tes langues</span>${chips("langues", ["Anglais (courant)", "Anglais (notions)", "Espagnol (notions)", "Allemand (notions)"], "ex. Italien (courant)")}</div>`;
    if (st === 4) return `<div class="field"><span class="lbl">Type de contrat</span>${toggles("contrats", CONTRATS)}
        <label style="display:flex;gap:10px;align-items:center;margin-top:10px;min-height:44px;cursor:pointer"><input type="checkbox" data-fi-coche="tempsPartiel"${F.tempsPartiel ? " checked" : ""} style="width:auto;min-height:0;flex:none"> Je cherche un temps partiel</label>${F.tempsPartiel ? champ("tempsPartielPct", "Pourcentage du temps partiel (facultatif)", "ex. 80 %") : ""}</div>
      <div class="field"><label for="fi-typeEntreprise">Type d'employeur</label><select id="fi-typeEntreprise" data-fi="typeEntreprise">${TYPES.map(([v, l]) => `<option value="${v}"${F.typeEntreprise === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
      ${etu() && PE() ? `<div class="field"><span class="lbl">${F.objectif === "stage" ? "Ton stage" : "Ton alternance"} : quand, combien de temps, à quel rythme</span><p class="fi-note">Tes CV et tes lettres le diront tout seuls, et se mettront à jour si tu changes les dates.</p>${PE().html(F.periodes, () => { garder(); draw(); }, F.objectif)}</div>` : ""}
      <div class="grid2">${choix("trajetMax", "Trajet maximum depuis chez toi", F.trajetMax === "40 min à 1 h" ? ["", F.trajetMax, ...TRAJET.slice(1)] : TRAJET)}${choix("deplacements", "Déplacements", DEPL)}${choix("teletravail", "Télétravail", TELE)}${etu() ? champ("salaire", "Rémunération visée (facultatif)", "ex. gratification légale, % du SMIC") : choix("disponibilite", "Disponible", DISPO) + champ("salaire", "Salaire visé", "ex. 1 900 € net par mois")}</div>
      ${etu() ? "" : `<p class="fi-note" id="fi-salaire-dit" role="status">${esc(window.jbSalaireDit?.(F.salaire) || "")}</p>`}
      ${champ("eviter", "Ce que tu ne veux pas (métiers, secteurs, mots dans les annonces)", "ex. travail de nuit, démarchage")}
      <div class="field"><label for="fi-jamaisContacter">Entreprises à ne jamais contacter</label><textarea id="fi-jamaisContacter" data-fi="jamaisContacter" rows="2" placeholder="ex. une société à éviter">${esc(F.jamaisContacter)}</textarea><p class="fi-note">Une par ligne, ou séparées par des virgules. Leurs offres ne te seront pas proposées, et ton agent ne leur enverra rien. Ton employeur actuel n'est pas exclu tout seul : ajoute-le ici si tu veux.</p></div>`;
    if (st === I_COMPTES) return `<p class="fi-lead">${appliMobile() ? "Coche les sites où tu as déjà un compte : Jobolino s'en sert pour te proposer les bonnes offres et te rappeler où postuler. Il ne te demande jamais tes mots de passe." : "Coche les sites où tu as déjà un compte. Jobolino ne te demande jamais tes mots de passe : quand Claude postule, il passe par les connexions déjà ouvertes dans ton navigateur."}</p>
      <div class="field"><span class="lbl">Sites d'emploi</span><div class="fi-chips" role="group">${plats().map((x) => `<button type="button" data-fi-cpt="${esc(x.id)}" aria-pressed="${F.comptes.includes(x.id)}">${esc(x.nom)}</button>`).join("")}</div></div>
      <div class="field"><span class="lbl">Sites carrière d'entreprises</span><p class="fi-note">Les grandes entreprises ont leur propre espace candidat (Décathlon, L'Oréal, Safran…). Note celles où tu as un compte : Claude s'y connectera avant de postuler.</p>${chips("sites", [], "ex. Safran, Airbus")}</div>
      ${appliMobile() ? "" : `<p class="fi-found">Le bon réflexe : sur ton ordinateur, connecte-toi une fois à chacun de ces sites dans Chrome en cochant « Rester connecté ». C'est ce qui permet à Claude d'aller jusqu'au bout sans t'attendre.</p>`}`;
    if (st === I_CLAUDE && INVITE_AUTO && !owner()) return `<p class="fi-lead">Rien à faire ici : si tu l'acceptes, Claude refait ton CV, écrit tes lettres et prépare tes entretiens, sans compte ni clé à créer. Tu touches un bouton Claude dans l'appli, le résultat arrive tout de suite.</p>`;
    if (st === I_CLAUDE) return `<p class="fi-lead">Jobolino travaille avec Claude, l'assistant d'Anthropic, et avec ton propre compte : rien à payer à Jobolino. C'est Claude qui écrit tes lettres, adapte ton CV à chaque offre et prépare tes entretiens.</p>
      <div class="fi-cl" role="group" aria-label="Ton Claude">${CLAUDES.map(([v, t, d, tag]) => `<button type="button" data-fi-claude="${v}" aria-pressed="${F.claude === v}"><b>${esc(t)}${tag ? `<span class="fi-tag">${esc(tag)}</span>` : ""}</b><span>${esc(d)}</span></button>`).join("")}</div>
      ${(F.claude === "chrome" || F.claude === "gratuit") && !owner() ? blocConnexion() : ""}
      ${F.claude === "chrome" ? `<div class="fi-act"><a class="btn small" href="${URL_CHROME}" target="_blank" rel="noopener">Installer Claude dans Chrome</a></div><p class="fi-note">Sur ordinateur seulement. Ouvre Chrome, ajoute l'extension, épingle-la et connecte-toi avec ton compte Claude.</p>` : ""}
      ${F.claude === "non" ? `<div class="fi-act"><a class="btn small primary" href="${URL_CLAUDE}" target="_blank" rel="noopener">Créer mon compte Claude gratuit</a></div>${CLAUDE_OBLIGATOIRE ? `<p class="fi-found">Sans Claude, Jobolino ne serait qu'un carnet de suivi. Crée ton compte (c'est gratuit), puis reviens ici et choisis « J'ai un compte Claude gratuit ».</p>` : ""}` : ""}
      ${F.claude === "gratuit" ? `<p class="fi-note">Plus tard, avec un abonnement Claude payant et Chrome sur ordinateur, Claude pourra aussi remplir et envoyer tes candidatures à ta place.</p>` : ""}`;
    if (st === I_PORTFOLIO) return window.jobelloPortfolioEtape ? window.jobelloPortfolioEtape() : `<p class="fi-lead">Tu pourras ajouter ton portfolio dans « CV & lettres ».</p>`;
    // le métier tapé dans la case de la ville (« Cariste ») : la recherche partait autour de « Cariste » au lieu de sa ville
    const vr = normTxt(F.villeRecherche || ""); if (vr && [...(F.postes || []), F.titre, F.metierActuel].some((x) => normTxt(x || "") === vr)) F.villeRecherche = "";
    const L = (l, v) => v ? `<div><b>${l}</b><span>${esc(v)}</span></div>` : "";
    return `<p class="fi-lead">Voici ta fiche. Enregistre-la : l'appli s'en sert pour te proposer les offres qui te correspondent et pour refaire ton CV.</p>
      ${propZone(0)}
      ${boiteIntitule()}
      <div class="fi-recap">${L("Toi", [F.nom, F.ville].filter(Boolean).join(" · "))}${L("Tu cherches à", F.villeRecherche)}${L("Adresse", [F.adresse, F.codePostal].filter(Boolean).join(", "))}${L("Photo", state.profil?.photoAssetId ? "Ajoutée" : "")}${F.reconversion && !etu() ? L("Métier actuel", [F.metierActuel, F.experience].filter(Boolean).join(" · ")) + L("Métier visé", F.titre) + L("Études", F.etudes) : F.titre ? L("Métier", [F.titre, F.experience, F.etudes].filter(Boolean).join(" · ")) : L("Expérience", F.experience) + L("Études", F.etudes)}${L("Postes visés", F.postes.join(", ") || F.titre.trim())}${L("Secteurs", F.secteurs.join(", "))}${L("Expériences, jobs, bénévolat", lignesJobs(F.jobs).join(" ; "))}${L("Pause dans le parcours", F.interruption)}${L("Compétences", F.competences.join(", "))}${L("Logiciels", F.logiciels.join(", "))}${L("Langues", F.langues.join(", "))}${L("Permis et CACES", F.permis)}${L("Voiture", F.voiture === true ? "Oui" : F.voiture === false ? "Non" : "")}${L("Contrat", [F.contrats.join(", "), F.tempsPartiel && "temps partiel" + (String(F.tempsPartielPct || "").trim() ? " à " + String(F.tempsPartielPct).trim().replace(/\s*%$/, "") + " %" : "")].filter(Boolean).join(" · "))}${L("Employeur", (TYPES.find(([v]) => v === F.typeEntreprise) || [])[1])}${L("Trajet max", F.trajetMax)}${L("Déplacements", F.deplacements)}${L("Télétravail", F.teletravail)}${etu() ? "" : L("Disponible", F.disponibilite)}${L("Salaire", F.salaire)}${L("À éviter", F.eviter)}${L("Jamais contacter", String(F.jamaisContacter || "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).join(", "))}${L("Mes comptes", [...plats().filter((x) => F.comptes.includes(x.id)).map((x) => x.nom), ...F.sites].join(", "))}${L("Portfolio", (() => { const q = state.profil?.portfolio || {}, n = (q.fichiers || []).length; return [n && `${n} fichier${n > 1 ? "s" : ""}`, q.lien && "1 lien"].filter(Boolean).join(" · "); })())}${L("Mon Claude", (CLAUDES.find(([v]) => v === F.claude) || [])[1])}</div>
      ${!claudeOk() ? `<p class="fi-found">Il te manque Claude (étape « Ton Claude ») : c'est lui qui prépare et envoie tes candidatures.</p>` : ""}
      ${!F.postes.length && !F.titre.trim() ? `<p class="fi-found">Ajoute au moins un poste visé (écran « Toi et ton métier ») : c'est ce qui sert à chercher les offres.</p>` : ""}
      ${cvFile || cvText ? `<p class="fi-note">Ton CV est rangé dans « Mes CV ».</p>` : ""}`;
  }
  /* Choix de Tullio (24/12/2026) : la fiche en 4 écrans au lieu de 9. « Tes comptes » et « Portfolio » sortent du parcours
     (ils restent dans Plateformes et dans Moi) ; « Ton Claude » n'apparaît que s'il n'est pas encore branché ;
     les compétences lues du CV sont sur l'écran « Ce que tu cherches », repliées. Aucune question supprimée. */
  let PAGES = [[0], [1, 2], [4, 3], [8]];
  let plusOuvert = null; // « Tes compétences » reste ouvert ou fermé comme la personne l'a laissé
  const TITRE = (pg) => pg.length === 1 ? ETAPES[pg[0]] : pg[0] === 1 ? "Toi et ton métier" : "Ce que tu cherches";
  function corps() {
    const pg = PAGES[step] || [8];
    if (pg[0] === 4 && pg[1] === 3) return corpsEtape(4) + `<details class="fi-plus"${(plusOuvert ?? !(F.competences.length || F.logiciels.length || F.langues.length)) ? " open" : ""}><summary class="fi-note" style="cursor:pointer;font-weight:600">Tes compétences${cvFile || cvText ? " (lues de ton CV)" : ""} : à vérifier</summary>${corpsEtape(3)}</details>`;
    return pg.map(corpsEtape).join("");
  }
  function draw() {
    if (!ovEl) return;
    const sc = ovEl.querySelector(".sheet"), y = sc ? sc.scrollTop : 0;
    ovEl.innerHTML = `<div class="sheet fi" role="dialog" aria-modal="true" aria-label="Ma fiche">
      <div class="sheet-head"><div style="min-width:0;flex:1"><span class="label">Ma fiche · ${step + 1} / ${PAGES.length}</span><h2>${TITRE(PAGES[step])}</h2><div class="fi-steps" aria-hidden="true">${PAGES.map((_, i) => `<i class="${i <= step ? "on" : ""}"></i>`).join("")}</div></div><button type="button" class="ghost" data-fi-go="fermer">Plus tard</button></div>
      ${corps()}
      <div class="sheet-foot"><div class="row">${PAGES[step][0] === 0 ? `<button type="button" class="ghost" data-fi-go="+1"${busy ? " disabled" : ""}>${cvDonne() ? "Reprendre" : F.nom || F.postes.length ? "Continuer sans CV" : "Remplir à la main"}</button>` : `<button type="button" class="ghost" data-fi-go="-1">Retour</button>`}
        ${PAGES[step][0] !== 0 && step < PAGES.length - 1 ? `<button type="button" class="primary" data-fi-go="+1"${PAGES[step].includes(I_CLAUDE) && !claudeOk() ? " disabled" : ""}>Continuer</button>` : ""}${step === PAGES.length - 1 ? `<button type="button" class="primary" data-fi-go="enregistrer"${claudeOk() ? "" : " disabled"}>Enregistrer ma fiche</button>` : ""}</div></div></div>`;
    const ns = ovEl.querySelector(".sheet"); if (ns && y) ns.scrollTop = y;
    if ((PAGES[step] || []).includes(2)) metiersEcrits().forEach(verifierMetier);
  }
  function ouvrir(etape) {
    if (ovEl) return;
    F = depart(); found = ""; busy = false; plusOuvert = null;
    // 25/12/2026 4e passe : sans e-mail dans la fiche, celui du compte (pas l'adresse masquée d'Apple)
    const mc = window.jobelloSupa?.()?.user?.email || ""; if (!F.email && mc && !/@privaterelay\.appleid\.com$/i.test(mc)) F.email = mc;
    PAGES = [[0], [1, 2], [4, 3], ...(claudeOk() ? [] : [[I_CLAUDE]]), [8]];
    const e0 = etape || 0, i0 = PAGES.findIndex((pg) => pg.includes(e0));
    if (i0 >= 0) step = i0; else { PAGES = [[e0], [8]]; step = 0; } // « Tes comptes » ou « Portfolio » ouverts seuls
    ovEl = document.createElement("div"); ovEl.className = "overlay fi-ov"; document.body.appendChild(ovEl);
    lockScroll(); draw();
    ovEl.addEventListener("toggle", (e) => { if (e.target.classList && e.target.classList.contains("fi-plus")) plusOuvert = e.target.open; }, true);
    ovEl.addEventListener("click", clic); ovEl.addEventListener("input", saisie); ovEl.addEventListener("change", saisie);
    ovEl.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset?.fiNew) { e.preventDefault(); ajout(e.target.dataset.fiNew); } });
  }
  function fermer() { if (!ovEl) return; garder(); ovEl.remove(); ovEl = null; unlockScroll(); }
  // le champ en cours de frappe est gardé sans attendre qu'on le quitte (appli rechargée)
  let minuterie = 0;
  const garderBientot = () => { clearTimeout(minuterie); minuterie = setTimeout(() => { if (ovEl) garder(); }, 400); };
  addEventListener("pagehide", () => { if (ovEl) garder(); });
  function saisie(e) {
    const t = e.target;
    if (t.id === "fi-file" && e.type === "change") return ajouterCV(t.files[0]);
    if (t.id === "fi-photo-in" && e.type === "change") return photo(t.files[0]);
    if (t.dataset?.fi === "email" && e.type === "change") t.value = t.value.trim().toLowerCase();
    if (t.dataset?.fi) { F[t.dataset.fi] = t.dataset.fi === "voiture" ? (t.value === "oui" ? true : t.value === "non" ? false : null) : t.value; if (e.type === "change") { garder(); if (["titre", "metierActuel"].includes(t.dataset.fi)) verifierMetier(t.value); majProps(); } }
    if (t.dataset?.fi === "salaire") { const n = ovEl.querySelector("#fi-salaire-dit"); if (n) n.textContent = window.jbSalaireDit?.(t.value) || ""; }
    if (t.dataset?.fi === "email") { const n = ovEl.querySelector("#fi-mail-note"); if (n && (e.type === "change" || !mailDouteux(t.value))) n.hidden = !mailDouteux(t.value); }
    if (t.dataset?.fi === "telephone") { const n = ovEl.querySelector("#fi-tel-note"); if (n && (e.type === "change" || !telDouteux(t.value))) n.hidden = !telDouteux(t.value); }
    if (t.dataset?.fiCoche) { F[t.dataset.fiCoche] = t.checked; garder(); if (t.dataset.fiCoche === "reconversion" && e.type === "change") { reconvertir(t.checked); garder(); draw(); } if (t.dataset.fiCoche === "tempsPartiel" && e.type === "change") draw(); }
    if (e.type === "input" && (t.dataset?.fi || t.dataset?.fiJob)) garderBientot();
    if (t.dataset?.fiJob) { const [i, k] = t.dataset.fiJob.split(":"), L = [0, 1, 2].map((n) => ({ ...(F.jobs || [])[n] })); L[+i][k] = t.value; F.jobs = L; if (e.type === "change") garder(); }
  }
  async function photo(file) {
    if (!file) return;
    if (!/^image\/(png|jpe?g)$/i.test(file.type)) return toast("Choisis une photo en JPG ou PNG");
    if (!state.assets || !state.db) return toast("Connecte-toi à Jobolino pour ajouter ta photo");
    busy = "photo"; draw();
    try { const up = await state.assets.upload(file); await saveProfil({ photoAssetId: up.id }, "Photo enregistrée : elle sera sur tes CV"); } catch { toast("La photo n'a pas pu être envoyée, réessaie."); }
    busy = false; draw();
  }
  function ajout(key) {
    const i = ovEl.querySelector(`[data-fi-new="${key}"]`); if (!i) return;
    const vs = i.value.split(/[,;]\s*/).map((x) => x.trim()).filter(Boolean); if (!vs.length) return i.focus();
    F[key] = uniq([...F[key], ...vs]); if (key === "postes") vs.forEach(verifierMetier); garder(); draw(); const j = ovEl.querySelector(`[data-fi-new="${key}"]`); if (j) j.focus();
  }
  function clic(e) {
    const t = e.target.closest("button,[data-fi-go]"); if (!t) return;
    const d = t.dataset;
    if (d.fiProp) return repondreProp(d);
    if (d.fiGo) {
      // 26/12/2026 : le 2e appui d'un double appui ne saute pas l'étape suivante (ni n'enregistre sans la voir)
      if (d.fiGo !== "fermer" && window.jbTropTot?.("fiche")) return;
      if (d.fiGo === "fermer") { fermer(); ls.set("fiche.plusTard", todayISO()); return toast(!window.JB_NATIVE && innerWidth >= 820 ? "Ta fiche t'attend dans CV & lettres" : "Ta fiche t'attend dans l'onglet Moi"); }
      if (d.fiGo === "enregistrer") return enregistrer(t);
      ovEl.querySelectorAll("[data-fi-new]").forEach((i) => { if (i.value.trim()) ajout(i.dataset.fiNew); });
      if (Number(d.fiGo) > 0 && PAGES[step].includes(2)) { if (viseManque()) return demanderVise(); viser(); }
      // une proposition pas encore vue retient une fois « Continuer » ; la 2e fois, on garde ce qui est écrit
      if (Number(d.fiGo) > 0 && PAGES[step].some((x) => x === 1 || x === 2)) {
        const neuves = propositions(0).filter((p) => !montrees.has(p.k + p.de));
        if (neuves.length) { neuves.forEach((p) => montrees.add(p.k + p.de)); garder(); draw(); ovEl.querySelector("[data-fi-prop]")?.scrollIntoView({ block: "center" }); return toast("Vérifie ce que je te propose, puis continue"); }
      }
      step = Math.max(0, Math.min(PAGES.length - 1, step + Number(d.fiGo))); garder(); draw(); const s = ovEl.querySelector(".sheet"); if (s) s.scrollTop = 0; return;
    }
    if (d.fiDel) { const [k, i] = d.fiDel.split(":"); F[k].splice(+i, 1); garder(); return draw(); }
    if (d.fiSug) { F[d.fiSug] = uniq([...F[d.fiSug], d.v]); garder(); return draw(); }
    if (d.fiCpt) { F.comptes = F.comptes.includes(d.fiCpt) ? F.comptes.filter((x) => x !== d.fiCpt) : [...F.comptes, d.fiCpt]; garder(); return draw(); }
    if (d.fiClaude) { F.claude = d.fiClaude; garder(); return draw(); }
    if (d.fiObj) { // l'objectif coche le bon contrat (et rend le CDI à qui revient à « Un emploi »)
      F.objectif = d.fiObj;
      if (d.fiObj === "alternance") F.contrats = ["Alternance"]; else if (d.fiObj === "stage") F.contrats = ["Stage"];
      else if (!F.contrats.some((x) => x !== "Alternance" && x !== "Stage")) F.contrats = ["CDI"];
      if (d.fiObj !== "emploi") { F.periodes = (F.periodes || []).filter((x) => x.debut || x.rythme); if (!F.periodes.length && PE()) F.periodes.push(PE().vide(d.fiObj)); F.experience = EXP[1]; } // (champ masqué en alternance / stage : rien de déduit du CV n'y reste)
      garder(); return draw();
    }
    if ("fiConnect" in d) { return window.jobelloConnecterClaude && window.jobelloConnecterClaude().then(() => { if (ovEl) draw(); panneaux(); }); }
    if (d.fiTog) { const k = d.fiTog;
      F[k] = F[k].includes(d.v) ? F[k].filter((x) => x !== d.v) : [...F[k], d.v]; garder(); return draw(); }
    if (d.fiAdd) return ajout(d.fiAdd);
    if ("fiPaste" in d) return collerTexte(ovEl.querySelector("#fi-paste")?.value);
  }

  /* ---------- Enregistrement : profil/main (+ Mon CV actuel dans Mes CV) ---------- */
  async function enregistrer(btn) {
    if (!state.db) return toast("Connecte-toi à Jobolino pour enregistrer");
    if (viseManque()) return demanderVise();
    viser();
    let valide = "";
    if (douteux().length) {
      if (F.intitule === undefined || !ovEl.querySelector("#fi-intitule")) {
        F.intitule = window.jbPoste.propose(douteux()[0], F.genre, F.objectif); garder(); draw();
        ovEl.querySelector("#fi-intitule-box")?.scrollIntoView({ block: "center" });
        return toast("Vérifie l'intitulé de ton métier avant d'enregistrer");
      }
      valide = ovEl.querySelector("#fi-intitule").value.trim();
      if (valide) { const faux = douteux(), rempl = (x) => faux.includes(x) ? valide : x; F.titre = rempl(F.titre); F.postes = uniq((F.postes || []).map(rempl)); }
      delete F.intitule;
    }
    clearTimeout(minuterie); btn.disabled = true; btn.textContent = "Enregistrement…";
    const now = new Date().toISOString(), p = state.profil || {}, f0 = p.fiche || {};
    try {
      // le CV importé est déjà rangé (rangerCV) ; on le relance si le rangement avait échoué
      if (cvFile || cvText) rangerCV();
      const range = await rangement;
      const cvDocId = (cvFile || cvText ? range : f0.cvDocId) || f0.cvDocId || (state.docs.find((d) => d.type === "cv" && !d.adapte && d.source === "fiche") || {}).id || "";
      // compétences : on ajoute seulement celles qui manquent, sans toucher aux niveaux déjà donnés
      const comp = (p.competencesDetail || []).filter((x) => x && x.nom).map((x) => ({ ...x })), deja = new Set(comp.map((x) => normTxt(x.nom)));
      const src = cvFile || cvText ? "d'après ton CV" : "ta fiche";
      const add = (nom, categorie) => { if (deja.has(normTxt(nom))) return; deja.add(normTxt(nom)); comp.push({ nom, categorie, niveau: null, source: src, aConfirmer: false }); };
      F.logiciels.forEach((x) => add(x, "Logiciels et outils")); String(F.permis || "").split(/[,;]\s*/).filter(Boolean).forEach((x) => add(x.trim(), "Permis et CACES")); F.competences.forEach((x) => add(x, "Savoir-faire")); F.langues.forEach((x) => add(x, "Langues"));
      const fiche = { version: 2, faite: f0.faite || now, maj: now, source: cvFile ? "cv" : cvText ? "texte" : "main", cvDocId,
        ville: F.ville, villeRecherche: String(F.villeRecherche || "").trim(), experience: F.experience, etudes: F.etudes, secteurs: F.secteurs, competences: F.competences, logiciels: F.logiciels, langues: F.langues, permis: F.permis || "", ...(typeof F.voiture === "boolean" ? { voiture: F.voiture } : {}),
        jobs: (F.jobs || []).filter((j) => lignesJobs([j]).length), contrats: F.contrats, typeEntreprise: F.typeEntreprise, teletravail: F.teletravail, disponibilite: F.disponibilite, eviter: F.eviter, jamaisContacter: String(F.jamaisContacter || "").trim(), tempsPartiel: !!F.tempsPartiel, tempsPartielPct: F.tempsPartiel ? String(F.tempsPartielPct || "").trim() : "", interruption: String(F.interruption || "").trim(),
        sitesCarriere: F.sites, claude: F.claude, genre: F.genre || "", reconversion: !etu() && !!F.reconversion, metierActuel: String(F.metierActuel || "").trim(), postesCV: F.duCV?.postes || f0.postesCV || [], objectif: owner() ? "emploi" : F.objectif || "emploi", ecole: F.ecole || "", diplome: F.diplome || "", diplomeObtenu: F.diplomeObtenu === "oui",
        postesValides: uniq([...(f0.postesValides || []), valide]).slice(-10) };
      // comptes cochés : même format que « Plateformes » (id → date de création notée)
      const comptes = { ...(p.comptes || {}) };
      plats().forEach((x) => { if (F.comptes.includes(x.id)) comptes[x.id] = comptes[x.id] || todayISO(); else delete comptes[x.id]; });
      const patch = { fiche, comptes, prestataires: F.typeEntreprise === "jamais" ? "non" : "oui", competencesDetail: comp, postes: F.postes.length ? F.postes : (F.titre || "").trim() ? [F.titre.trim().split(/\s[|·•–—-]\s/)[0].trim()] : [], conditions: { ...(p.conditions || {}), trajetMax: F.trajetMax, deplacements: F.deplacements } };
      // ce qui est tapé n'est jamais retouché, sauf écrit tout en majuscules ; l'e-mail en minuscules
      if (F.nom === String(F.nom).toUpperCase()) F.nom = casseNom(F.nom);
      F.titre = casseTitre(F.titre); F.email = String(F.email || "").trim().toLowerCase();
      [["nom", "nom"], ["email", "email"], ["telephone", "telephone"], ["linkedin", "linkedin"], ["titre", "titre"], ["salaire", "salaire"], ["adresse", "adresse"], ["codePostal", "codePostal"]].forEach(([k, pk]) => { if (String(F[k] || "").trim() || !p[pk]) patch[pk] = String(F[k] || "").trim(); });
      if (F.ville && !p.mobilite) patch.mobilite = F.ville;
      if (F.ville && !p.ville) patch.ville = F.ville.replace(/\s*\(.*\)\s*/g, "").trim();
      const phraseDispo = (v) => !v ? "" : v === "Tout de suite" ? "Disponible immédiatement" : "Disponible " + v.toLowerCase();
      if (F.disponibilite && !p.disponibilite) patch.disponibilite = phraseDispo(F.disponibilite);
      // 25/12/2026 4e passe : changée ou remise à « À préciser » dans la fiche : la phrase qui en venait suit
      else if (f0.disponibilite && F.disponibilite !== f0.disponibilite && p.disponibilite === phraseDispo(f0.disponibilite)) patch.disponibilite = phraseDispo(F.disponibilite);
      if (!(await saveProfil(patch, "Ta fiche est enregistrée"))) { btn.disabled = false; btn.textContent = "Enregistrer ma fiche"; return; }
      if (etu() && PE()) await PE().enregistrer(F.periodes); // périodes de stage / alternance → profil, disponibilité, CV et lettres
      cvFile = null; cvText = "";
      const premiere = !f0.version || f0.version < 2, cl = F.claude;
      fermer(); ls.set("fiche.brouillon", null);
      // Jugement du 23/12/2026 : sans ça, l'onglet Offres était vide en arrivant. Première recherche lancée tout de suite.
      // on attend que la fiche soit bien revenue dans state.profil (sinon « Remplis d'abord ta fiche »), 15 s au plus
      if (premiere && !owner() && window.jobelloOffresAuto) { let k = 0; const essai = () => { const p = state.profil || {}; if (p.fiche && (p.postes || []).length) { try { window.jobelloOffresAuto(); } catch {} } else if (++k < 30) setTimeout(essai, 500); }; setTimeout(essai, 800); }
      if (premiere) visite(cl); else { location.hash = "#documents"; setTimeout(() => document.getElementById("fi-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }), 400); }
    } catch { toast("Enregistrement refusé, réessaie."); btn.disabled = false; btn.textContent = "Enregistrer ma fiche"; }
  }

  /* ---------- Chercher des offres avec la fiche (liens directs, sans clé) ---------- */
  function liens(q, ville) {
    const e = encodeURIComponent, v = String(ville || "").replace(/\s*\(.*\)\s*/g, "").trim(), cdi = (fiche()?.contrats || []).length === 1 && fiche().contrats[0] === "CDI";
    const obj = PE() ? PE().objectif() : "emploi";
    if (obj !== "emploi") { // alternants et stagiaires : le mot « alternance » ou « stage » dans la recherche, et les sites faits pour eux
      const alt = obj === "alternance", qq = new RegExp(alt ? "alternan|apprenti" : "stage", "i").test(q) ? q : `${q} ${alt ? "alternance" : "stage"}`;
      return [["Indeed", `https://fr.indeed.com/jobs?q=${e(qq)}&l=${e(v)}&fromage=14`],
        alt ? ["La bonne alternance", "https://labonnealternance.apprentissage.beta.gouv.fr/recherche"] : ["1jeune1solution", `https://www.1jeune1solution.gouv.fr/stages?offre-de-stage%5Bquery%5D=${e(q)}`],
        ["LinkedIn", `https://www.linkedin.com/jobs/search/?keywords=${e(qq)}&location=${e(v || "France")}&f_TPR=r1209600${alt ? "" : "&f_JT=I"}`],
        ["HelloWork", `https://www.hellowork.com/fr-fr/emploi/recherche.html?k=${e(qq)}&l=${e(v)}`],
        ["France Travail", `https://candidat.francetravail.fr/offres/recherche?motsCles=${e(qq)}&offresPartenaires=true&tri=1`],
        ["JobTeaser", `https://www.jobteaser.com/fr/job-offers?q=${e(q)}`],
        ["Welcome to the Jungle", `https://www.welcometothejungle.com/fr/jobs?query=${e(qq)}`]];
    }
    return [["Indeed", `https://fr.indeed.com/jobs?q=${e(q)}&l=${e(v)}&fromage=7${cdi ? "&sc=0kf%3Ajt%28permanent%29%3B" : ""}`],
      ["LinkedIn", `https://www.linkedin.com/jobs/search/?keywords=${e(q)}&location=${e(v || "France")}&f_TPR=r604800`],
      ["France Travail", `https://candidat.francetravail.fr/offres/recherche?motsCles=${e(q)}&offresPartenaires=true&tri=1`],
      ...(estCadre() ? [["APEC", `https://www.apec.fr/candidat/recherche-emploi.html/emploi?motsCles=${e(q)}`]] : []),
      ["Welcome to the Jungle", `https://www.welcometothejungle.com/fr/jobs?query=${e(q)}`]];
  }
  const recherche = () => { const p = state.profil || {}; return `<div class="fi-search">${(p.postes || []).slice(0, 6).map((q) => `<div class="fi-q"><b>${esc(q)}</b>${liens(q, p.fiche?.villeRecherche?.split(/[,;\/]| ou | et /)[0] || p.fiche?.ville || p.mobilite).map(([n, u]) => `<a class="btn small" href="${esc(u)}" target="_blank" rel="noopener">${n}</a>`).join("")}</div>`).join("")}</div>`; };

  /* ---------- Refaire le CV ---------- */
  /* 25/12/2026 4e passe : le CV refait ne contient que ce que la personne a écrit. Jamais de poste, d'employeur ni de date
     inventés : une rubrique sans contenu est omise. Les anciens exemples « à trous » sont retirés s'ils traînent dans un CV. */
  const TROUS = /^(Poste · Entreprise · 2020 - 2024|Stage, projet d'école ou job · Entreprise ou école · 2025|\(ce que tu as fait\))$/;
  const cvBase = () => { const f = fiche() || {}; return state.docs.find((d) => d.id === f.cvDocId) || state.docs.find((d) => d.type === "cv" && !d.adapte && d.langue !== "en" && d.contenu); };
  // le niveau d'études, écrit comme une ligne (« CAP / BEP » seul, en majuscules, faisait un titre de rubrique vide)
  const niveau = (v) => !v || v === "Sans diplôme" ? "" : "Niveau : " + v; // « Sans diplôme » : la rubrique est omise
  function cvPropre() {
    const p = state.profil || {}, f = p.fiche || {}, base = cvBase();
    const sec = base && base.contenu ? sections(base.contenu.replace(/\*\*|^_|_$/gm, "")) : {};
    const bloc = (k) => (sec[k] || []).filter((l) => l && !TROUS.test(l.trim())).join("\n");
    const rub = (titre, corps) => String(corps || "").trim() ? ["", titre, corps] : [];
    const contact = [p.telephone && "Tél. : " + p.telephone, p.email && "E-mail : " + p.email, (f.ville || p.mobilite) && "Lieu : " + (f.ville || p.mobilite), p.linkedin && "LinkedIn : " + p.linkedin.replace(/^https?:\/\/(www\.)?/, "")].filter(Boolean).join(" · ");
    // une rubrique « INFORMATIQUE ET LANGUES » est gardée telle quelle : la fiche ne la redit pas
    const mixte = bloc("mixte");
    const comp = [f.competences?.length && "Savoir-faire : " + f.competences.join(", "), !mixte && f.logiciels?.length && "Logiciels : " + f.logiciels.join(", "), f.permis && "Permis et CACES : " + f.permis].filter(Boolean).join("\n");
    // la rubrique Compétences écrite dans le CV prime sur celle déduite de la fiche (on n'y ajoute que logiciels et permis absents)
    const cvComp = bloc("competences"), dejaDit = normTxt([cvComp, mixte].join(" "));
    const logAbsents = (f.logiciels || []).filter((x) => !dejaDit.includes(normTxt(x)));
    const compAbsentes = (f.competences || []).filter((x) => !dejaDit.includes(normTxt(x)));
    const competences = !cvComp ? comp : [cvComp, compAbsentes.length && "Savoir-faire : " + compAbsentes.join(", "), !mixte && logAbsents.length && "Logiciels : " + logAbsents.join(", "), f.permis && !/permis|caces/.test(dejaDit) && "Permis et CACES : " + f.permis].filter(Boolean).join("\n");
    const langues = mixte ? "" : (f.langues || []).join(" · ") || bloc("langues");
    const exp = bloc("experience"), experiences = [exp, ...lignesJobs(f.jobs).filter((l) => !exp.includes(l))].filter(Boolean).join("\n");
    // la rubrique Projets du CV (le site fait en formation…) est gardée
    const projets = Object.keys(sec).filter((k) => /^autre:projet/.test(k)).map(bloc).filter(Boolean).join("\n");
    const loisirs = Object.keys(sec).filter((k) => /^autre:(loisir|centre|interet)/.test(k)).map(bloc).filter(Boolean).join("\n");
    const tete = [p.nom || "Prénom Nom", titreSur((p.postes || [])[0] || p.titre || "")];
    if (PE() && PE().etudiant()) { // CV étudiant : la formation d'abord, puis les projets et les stages, sur une page
      const forma = bloc("formation") || [f.diplome && f.diplome + (f.diplomeObtenu ? " (obtenu)" : ""), f.ecole].filter(Boolean).join(" · ") || niveau(f.etudes);
      const g = typeof genreMoi === "function" ? genreMoi() : "";
      const etudiante = g === "f" ? "Étudiante en " : g === "m" ? "Étudiant en " : "En formation : ";
      const profil = bloc("profil") || (f.diplome && f.diplomeObtenu ? "Titulaire d'un " + f.diplome : [f.diplome ? etudiante + f.diplome : titreSur(p.titre), f.ecole].filter(Boolean).join(", "));
      return [...tete, PE().ligneCV(), contact, ...rub("PROFIL", profil && profil.replace(/\.?$/, ".")), ...rub("FORMATION", forma),
        ...rub("PROJETS ET EXPÉRIENCES", [projets, experiences].filter(Boolean).join("\n")), ...rub("COMPÉTENCES", competences), ...rub("INFORMATIQUE ET LANGUES", mixte), ...rub("LANGUES", langues), ...rub("LOISIRS", loisirs)].join("\n").replace(/\n{3,}/g, "\n\n").trim();
    }
    // 25/12/2026 4e passe : en reconversion, l'expérience reste attachée au métier exercé (et l'ancienne phrase « métier visé, expérience » est retirée)
    const rc = typeof reconversion === "function" ? reconversion() : null;
    const profil = rc ? [`${recoPhrase(rc).replace(/^e/, "E")}.`, rc.actuel && `Métier exercé jusqu'ici : ${rc.actuel}${rc.exp ? ` (${rc.exp})` : ""}.`,
        // phrase par phrase (sans « lookbehind », iOS 15) : sinon « En reconversion… » au milieu d'une ligne était dit deux fois
        ...bloc("profil").replace(/([.!?])\s+/g, "$1\n").split("\n").filter((l) => l && !/, expérience : |^\s*En reconversion[^,;\d]{0,70}$|^\s*Métier exercé jusqu/i.test(l))].filter(Boolean).join(" ")
      : bloc("profil") || [casseTitre(titreSur(p.titre)), f.experience ? "expérience : " + f.experience.toLowerCase() : ""].filter(Boolean).join(", ");
    return [...tete, contact, ...rub("PROFIL", profil && profil.replace(/\.?$/, ".")), ...rub("EXPÉRIENCE PROFESSIONNELLE", experiences), ...rub("PROJETS", projets),
      ...rub("FORMATION", bloc("formation") || niveau(f.etudes)), ...rub("COMPÉTENCES", competences), ...rub("INFORMATIQUE ET LANGUES", mixte), ...rub("LANGUES", langues), ...rub("LOISIRS", loisirs)].join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  /* 26/12/2026 : ville ou métier mal écrits : on propose la bonne forme, rien ne change sans le « Oui » de la personne */
  const VILLES = "Paris,Marseille,Lyon,Toulouse,Nice,Nantes,Montpellier,Strasbourg,Bordeaux,Lille,Rennes,Reims,Toulon,Saint-Étienne,Le Havre,Grenoble,Dijon,Angers,Nîmes,Villeurbanne,Saint-Denis,Aix-en-Provence,Clermont-Ferrand,Le Mans,Brest,Tours,Amiens,Limoges,Annecy,Perpignan,Boulogne-Billancourt,Metz,Besançon,Orléans,Rouen,Argenteuil,Mulhouse,Montreuil,Caen,Nancy,Roubaix,Tourcoing,Nanterre,Vitry-sur-Seine,Avignon,Créteil,Dunkerque,Poitiers,Asnières-sur-Seine,Versailles,Colombes,Aubervilliers,Aulnay-sous-Bois,Courbevoie,Cherbourg,Rueil-Malmaison,Pau,Champigny-sur-Marne,Antibes,La Rochelle,Cannes,Calais,Béziers,Saint-Maur-des-Fossés,Drancy,Mérignac,Saint-Nazaire,Colmar,Issy-les-Moulineaux,Noisy-le-Grand,Évry,Cergy,Levallois-Perret,La Seyne-sur-Mer,Antony,Troyes,Neuilly-sur-Seine,Sarcelles,Les Abymes,Vénissieux,Clichy,Lorient,Pessac,Ivry-sur-Seine,Cannes,Quimper,Valence,Chambéry,Montauban,Niort,Villejuif,Hyères,Beauvais,Cholet,Bourges,La Roche-sur-Yon,Charleville-Mézières,Meaux,Fontenay-sous-Bois,Vannes,Arles,Laval,Épinay-sur-Seine,Clamart,Chelles,Évreux,Belfort,Annemasse,Blois,Brive-la-Gaillarde,Bayonne,Châteauroux,Saint-Brieuc,Narbonne,Albi,Angoulême,Bastia,Salon-de-Provence,Chalon-sur-Saône,Tarbes,Arras,Ajaccio,Mâcon,Compiègne,Gap,Melun,Alès,Bourg-en-Bresse,Châlons-en-Champagne,Saint-Malo,Castres,Carcassonne,Boulogne-sur-Mer,Valenciennes,Douai,Lens,Saint-Quentin,Soissons,Laon,Chartres,Dreux,Nevers,Moulins,Vichy,Montluçon,Aurillac,Le Puy-en-Velay,Périgueux,Bergerac,Agen,Mont-de-Marsan,Dax,Rodez,Cahors,Auch,Foix,Lourdes,Sète,Lunel,Martigues,Aubagne,Istres,Fréjus,Draguignan,Grasse,Menton,Digne-les-Bains,Privas,Montélimar,Romans-sur-Isère,Vienne,Villefranche-sur-Saône,Roanne,Saint-Chamond,Thonon-les-Bains,Pontarlier,Dole,Lons-le-Saunier,Vesoul,Épinal,Saint-Dié,Bar-le-Duc,Verdun,Thionville,Forbach,Sarreguemines,Haguenau,Sélestat,Saint-Dizier,Chaumont,Sens,Auxerre,Fontainebleau,Montargis,Vendôme,Saumur,Alençon,Saint-Lô,Lisieux,Dieppe,Fécamp,Vernon,Abbeville,Cambrai,Maubeuge,Béthune,Saint-Omer,Morlaix,Pontivy,Guingamp,Dinan,Fougères,Vitré,Saint-Herblain,Rezé,Les Sables-d'Olonne,Thouars,Châtellerault,Rochefort,Saintes,Royan,Cognac,Libourne,Arcachon,Biarritz,Anglet,Saint-Priest,Caluire-et-Cuire,Bron,Vaulx-en-Velin,Meyzieu,Échirolles,Vincennes,Pantin,Bobigny,Bondy,Saint-Ouen,Suresnes,Puteaux,Malakoff,Montrouge,Massy,Palaiseau,Les Ulis,Corbeil-Essonnes,Sartrouville,Saint-Germain-en-Laye,Poissy,Mantes-la-Jolie,Pontoise,Franconville,Villeneuve-d'Ascq,Marcq-en-Barœul,Wattrelos,Hénin-Beaumont,Liévin,Saint-Martin-d'Hères,Sotteville-lès-Rouen,Saint-Étienne-du-Rouvray,Fort-de-France,Cayenne,Saint-Pierre,Mamoudzou,Saint-Paul,Le Tampon,Pointe-à-Pitre,Nouméa,Monaco,Bruxelles,Genève,Lausanne,Luxembourg".split(",");
  window.jbVilles = VILLES; // index.html : une ville n'est pas prise pour une société
  const cleVille = (s) => normTxt(s).replace(/\b(st)\b/g, "saint").replace(/\b(ste)\b/g, "sainte");
  function distEdit(a, b) { // lettres à changer, ajouter, retirer ou intervertir
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  function villeProche(v) {
    const brut = String(v || "").trim(), nom = brut.replace(/\(.*?\)|\b\d{2,5}\b/g, " ").split(",")[0].trim(), n = cleVille(nom);
    if (n.length < 4 || VILLES.some((x) => cleVille(x) === n)) return null;
    let mieux = null, dist = n.length > 7 ? 3 : 2;
    VILLES.forEach((x) => { const k = cleVille(x), dd = Math.abs(k.length - n.length) < dist ? distEdit(n, k) : 99; if (dd < dist) { dist = dd; mieux = x; } });
    return mieux ? { de: brut, vers: brut.replace(nom, mieux) } : null;
  }
  const corriges = new Map(), refusees = new Set(), montrees = new Set(); // métier écrit → forme proposée par Claude
  const metiersEcrits = () => uniq([F.titre, ...(F.postes || []), F.metierActuel]).slice(0, 6);
  function verifierMetier(v) {
    v = String(v || "").trim();
    if (v.length < 4 || v.length > 70 || corriges.has(v) || !(aiKey() && state.sample && window.jobelloIA?.ok())) return;
    corriges.set(v, "");
    state.sample(`Intitulé de métier écrit par une personne : « ${v} ». S'il contient des fautes d'orthographe ou d'accents, réponds par le même intitulé bien écrit (même métier, rien d'ajouté). Sinon recopie-le tel quel. Réponds uniquement par l'intitulé.`, { cache: false, modelTier: "quick" }).then(({ text }) => {
      const t = String(text || "").trim().replace(/^[«"\s]+|[»".\s]+$/g, "");
      if (t && !/\n/.test(t) && t.toLowerCase() !== v.toLowerCase() && distEdit(normTxt(t), normTxt(v)) <= Math.max(3, Math.round(v.length / 4))) { corriges.set(v, t); if (ovEl) majProps(); }
    }).catch(() => corriges.delete(v));
  }
  function propositions(page) {
    const L = [];
    if (page !== 2) { const p = villeProche(F.ville); if (p && !refusees.has(p.de)) L.push({ k: "ville", ...p }); }
    if (page !== 1) metiersEcrits().forEach((v) => { const t = corriges.get(v); if (t && !refusees.has(v)) L.push({ k: "metier", de: v, vers: t }); });
    return L;
  }
  const propHTML = (page) => propositions(page).map((p) => `<p class="fi-found" role="status">Tu veux dire « <b>${esc(p.vers)}</b> » ? (tu as écrit « ${esc(p.de)} ») <button type="button" class="small primary" data-fi-prop="oui" data-k="${p.k}" data-de="${esc(p.de)}" data-vers="${esc(p.vers)}">Oui</button> <button type="button" class="small ghost" data-fi-prop="non" data-de="${esc(p.de)}">Non</button></p>`).join("");
  const propZone = (page) => `<div data-fi-zone="${page}">${propHTML(page)}</div>`;
  function majProps() { ovEl.querySelectorAll("[data-fi-zone]").forEach((z) => { const h = propHTML(+z.dataset.fiZone); if (z.innerHTML !== h) z.innerHTML = h; }); }
  function repondreProp(d) {
    if (d.fiProp === "non") refusees.add(d.de);
    else if (d.k === "ville") F.ville = d.vers;
    else { ["titre", "metierActuel"].forEach((k) => { if (String(F[k]).trim() === d.de) F[k] = d.vers; }); F.postes = uniq(F.postes.map((x) => x === d.de ? d.vers : x)); if (F.viseAjoute === d.de) F.viseAjoute = d.vers; }
    garder(); draw();
  }
  // la correction ne doit rien ajouter : mêmes lignes à peu près, même longueur, aucun chiffre nouveau, presque aucun mot nouveau
  function seulementCorrige(avant, apres) {
    const mots = (s) => normTxt(s).split(/[^a-z0-9]+/).filter((m) => m.length > 2);
    const A = mots(avant), B = mots(apres);
    if (!B.length || apres.length > avant.length * 1.12 + 20 || apres.length < avant.length * 0.85) return false;
    if ((apres.match(/\d+/g) || []).some((x) => !(avant.match(/\d+/g) || []).includes(x))) return false;
    const neufs = B.filter((m) => !A.some((a) => a === m || (Math.abs(a.length - m.length) <= 2 && distEdit(a, m) <= (m.length > 6 ? 2 : 1))));
    return neufs.length <= 1;
  }
  let cvDem = null;
  async function demandeCV() { try { const sn = await state.db.doc("demandes/cv").get(); cvDem = sn.exists ? sn.data() : null; } catch {} return cvDem; }
  const cvDemLigne = () => cvDem && (cvDem.statut === "en_attente" || cvDem.statut === "en_cours") ? `<p class="muted" style="margin:8px 0 0;font-size:.875rem">⏳ Claude refait ton CV : il arrivera dans Mes CV, sous le nom « CV refait », d'ici une heure environ.</p>`
    : cvDem && cvDem.statut === "fait" && cvDem.faitLe && Date.now() - new Date(cvDem.faitLe).getTime() < 3 * 864e5 ? `<p class="muted" style="margin:8px 0 0;font-size:.875rem">✓ Ton CV refait est prêt dans Mes CV.</p>` : "";
  async function refaireCV(btn) {
    if (!state.db) return toast("Connecte-toi à Jobolino pour enregistrer");
    if (!String(state.profil?.nom || "").trim()) return toast("Ajoute d'abord ton nom dans « Ma fiche »");
    // 11/12 : invité sans clé = Claude refait le CV tout seul (tâche des invités), sans copier-coller
    if (!aiKey() && !owner()) {
      const d = await demandeCV();
      if (d && (d.statut === "en_attente" || d.statut === "en_cours")) return toast("C'est déjà demandé : ton nouveau CV arrive dans Mes CV d'ici une heure environ.");
      const et = PE() && PE().etudiant() ? { etudiant: { objectif: PE().objectif(), diplome: fiche()?.diplome || "", ecole: fiche()?.ecole || "", ligne3: PE().ligneCV(), periode: PE().phrase() },
        consigne: "CV d'étudiant : ligne 3 = la ligne « ligne3 », puis les coordonnées ; rubriques dans l'ordre PROFIL, FORMATION, PROJETS ET EXPÉRIENCES, COMPÉTENCES, LANGUES ; une page." } : {};
      et.regle = "N'invente aucun poste, employeur, date, diplôme ni compétence : ce qui manque n'apparaît pas."; // 25/12/2026 4e passe
      et.regle += " Si le CV a une rubrique Projets, garde-la (rubrique PROJETS).";
      et.jobs = lignesJobs(fiche()?.jobs);
      const rc = reconversion(); if (rc) et.reconversion = { metierVise: rc.vise, metierActuel: rc.actuel, experienceMetierActuel: rc.exp };
      et.genre = genreMoi(); et.regle += genreIA().replace(/\n- /g, " ");
      et.tempsPartiel = fiche()?.tempsPartiel === true; if (et.tempsPartiel && fiche().tempsPartielPct) et.regle += " Temps partiel souhaité : " + fiche().tempsPartielPct + "."; et.interruption = String(fiche()?.interruption || "").trim();
      if (et.jobs.length || et.interruption) et.regle += " Expériences, jobs, bénévolat et pause dans le parcours : en parler honnêtement, sans s'excuser, ne rien inventer.";
      try { await state.db.doc("demandes/cv").set({ statut: "en_attente", demandeLe: new Date().toISOString(), ...et }); }
      catch { return toast("La demande n'a pas pu partir. Réessaie."); }
      cvDem = { statut: "en_attente" }; panneaux(); window.jobelloIaServeur?.();
      return toast("C'est envoyé à Claude : ton CV refait arrive dans Mes CV d'ici une heure environ. Tu n'as rien d'autre à faire.");
    }
    let texte = cvPropre(), echec = "";
    if (aiKey() && state.sample) {
      const p = state.profil || {}, f = p.fiche || {}, base = state.docs.find((d) => d.id === f.cvDocId) || state.docs.find((d) => d.type === "cv" && !d.adapte && d.langue !== "en" && d.contenu);
      if (base) {
        btn.disabled = true; btn.textContent = "Claude refait ton CV…";
        try {
          const { text } = await state.sample(`Réécris ce CV au propre, en français, pour qu'il passe les logiciels de tri (ATS) et tienne sur une page.
${PE() && PE().etudiant() ? `C'est le CV d'un étudiant qui cherche ${PE().objectif() === "stage" ? "un stage" : "une alternance"}${f.diplome ? " (" + f.diplome + (f.diplomeObtenu ? ", diplôme déjà obtenu : ne l'écris pas « en formation »" : "") + (f.ecole ? ", " + f.ecole : "") + ")" : ""}.
Format exact, en texte brut : ligne 1 le prénom et le nom ; ligne 2 l'intitulé visé ; ligne 3 exactement « ${PE().ligneCV()} » ; ligne 4 les coordonnées séparées par « · » (Tél. : …, E-mail : …, Lieu : …, LinkedIn : …) ; puis les rubriques en MAJUSCULES, dans cet ordre : PROFIL, FORMATION, PROJETS ET EXPÉRIENCES, COMPÉTENCES, LANGUES.
La formation en premier (diplôme préparé, école, années). Chaque stage, projet d'école ou job : une ligne « Intitulé · Entreprise ou école · AAAA », puis des lignes de réalisations commençant par un verbe. Pas de tableau, pas de symbole, pas de flèche.` : `Format exact, en texte brut : ligne 1 le prénom et le nom ; ligne 2 l'intitulé visé ; ligne 3 les coordonnées séparées par « · » (Tél. : …, E-mail : …, Lieu : …, LinkedIn : …) ; puis les rubriques en MAJUSCULES : PROFIL, EXPÉRIENCE PROFESSIONNELLE, PROJETS (si le CV en a), FORMATION, COMPÉTENCES, LANGUES.
Chaque expérience : une ligne « Intitulé · Société · AAAA - AAAA », puis des lignes de réalisations commençant par un verbe. Pas de tableau, pas de symbole, pas de flèche.`}
Garde toutes les expériences, tous les projets et tous les faits. N'ajoute aucune compétence, aucun chiffre ni aucun fait absent du CV ou de la fiche.
N'invente jamais un poste, un employeur ni une date : si l'un manque, écris la ligne sans lui. Une rubrique sans contenu est omise.${genreIA()}
Réponds uniquement par le texte du CV.

FICHE : ${reconversion() ? recoFaits(reconversion()) : "métier " + titreSur(p.titre)} ; postes visés ${(p.postes || []).join(", ")} ; compétences ${(f.competences || []).join(", ")} ; logiciels ${(f.logiciels || []).join(", ")} ; langues ${(f.langues || []).join(", ")} ; permis et CACES ${f.permis || ""} ; expériences, jobs, bénévolat ${lignesJobs(f.jobs).join(" | ")} ; pause dans le parcours ${f.interruption || ""} (en parler honnêtement, sans s'excuser, ne rien inventer ; rien si vide)${f.tempsPartiel ? " ; je cherche un temps partiel" : ""} ; lieu ${f.ville || p.mobilite || ""} ; e-mail ${p.email || ""} ; téléphone ${p.telephone || ""} ; LinkedIn ${p.linkedin || ""}

CV ACTUEL :
${texteDurees(base).slice(0, 12000)}`, { cache: false, modelTier: "complex" });
          if (String(text || "").trim().length > 200) texte = String(text).replace(/^```\w*\n?|```$/g, "").trim();
          else echec = "Claude n'a pas répondu";
        } catch (e) { echec = ["ai_refused", "rate_limited", "session_expired", "cancelled"].includes(e?.code) ? aiError(e).replace(/\.$/, "") : "Claude n'a pas répondu"; }
        btn.disabled = false; btn.textContent = "Refaire mon CV";
      } else {
        // 26/12/2026 : sans CV de départ, Claude corrige seulement l'orthographe de ce que la personne a écrit (avec son accord)
        btn.disabled = true; btn.textContent = "Claude corrige les fautes…";
        try {
          const { text } = await state.sample(`Voici un CV. Corrige UNIQUEMENT l'orthographe, les accents, les majuscules et la ponctuation. N'ajoute rien, ne retire rien, ne reformule rien : mêmes lignes, mêmes rubriques, mêmes faits, mêmes chiffres. Une phrase ou une information absente reste absente. Réponds uniquement par le texte du CV.

${texte}`, { cache: false });
          const t = String(text || "").replace(/^```\w*\n?|```$/g, "").trim();
          if (seulementCorrige(texte, t)) texte = t; else echec = "La correction de Claude changeait trop de choses";
        } catch (e) { echec = ["ai_refused", "rate_limited", "session_expired", "cancelled"].includes(e?.code) ? aiError(e).replace(/\.$/, "") : "Claude n'a pas répondu"; }
        btn.disabled = false; btn.textContent = "Refaire mon CV";
      }
    }
    editDoc(null, "cv");
    const nom = $("#d-nom"), ct = $("#d-contenu"); if (nom) nom.value = echec ? "CV mis au propre" : "CV refait"; if (ct) ct.value = texte;
    $("#cv-fab")?.remove();
    // 25/12/2026 4e passe : un CV écrit par l'appli n'est pas enregistré : fermer demande « Fermer sans enregistrer ? »
    setTimeout(() => { if ($("#d-nom")) $("#overlay").__vals = "non enregistré"; }, 0);
    // 25/12/2026 4e passe : sans emploi écrit, on le demande au lieu d'en inventer
    const sansEmploi = !/^(EXPÉRIENCE|EXPERIENCE|PROJETS)/m.test(texte);
    if (sansEmploi && ct) ct.closest(".field").insertAdjacentHTML("beforebegin", `<p class="tip" role="status">Il manque tes emplois. Ajoute dans le texte un titre EXPÉRIENCE PROFESSIONNELLE, puis pour chacun : le métier, l'employeur, les années et ce que tu y faisais. Jobolino n'en invente aucun.</p>`);
    // Claude en échec : dit clairement et gardé à l'écran (le message passager seul était remplacé aussitôt)
    const rate = echec && `${echec.replace(/\.$/, "")} : voici une mise au propre simple de ton CV, à relire.`;
    if (rate && ct) ct.closest(".field").insertAdjacentHTML("beforebegin", `<p class="tip" id="cv-sans-claude" role="alert">${esc(rate)}</p>`);
    toast(sansEmploi ? "Ajoute tes emplois avant d'enregistrer" : rate || "Relis et corrige : en enregistrant, l'appli en fait un PDF propre");
  }

  /* ---------- Panneaux : « Ma fiche » (CV & lettres) et « Chercher avec ma fiche » (Offres) ---------- */
  function panneaux() {
    const anchor = document.getElementById("photo-panel"); if (!anchor) return;
    let el = document.getElementById("fi-panel");
    if (!el) { anchor.insertAdjacentHTML("beforebegin", `<div class="panel" id="fi-panel"></div>`); el = document.getElementById("fi-panel"); }
    // Choix de Tullio (24/12/2026) : « Mes CV » et « Mes lettres » juste sous « Ma fiche » (c'est ce qu'on vient chercher dans Moi)
    const cvP = document.getElementById("cv-panel"), ltP = document.getElementById("lettres-panel");
    if (cvP && ltP && (el.nextElementSibling !== cvP || cvP.nextElementSibling !== ltP)) el.after(cvP, ltP);
    const p = state.profil || {}, f = p.fiche;
    const nb = f ? [f.competences?.length && `${f.competences.length} compétence${f.competences.length > 1 ? "s" : ""}`, f.logiciels?.length && `${f.logiciels.length} logiciel${f.logiciels.length > 1 ? "s" : ""}`, (p.postes || []).length && `${p.postes.length} poste${p.postes.length > 1 ? "s" : ""} visé${p.postes.length > 1 ? "s" : ""}`].filter(Boolean).join(" · ") : "";
    el.innerHTML = `<h2 style="margin:0">Ma fiche</h2><p class="muted" style="margin:2px 0 0;font-size:.875rem">${f ? `${/^\d{4}-\d\d-\d\d/.test(String(f.maj || f.faite || "")) ? "Remplie le " + esc(fmt(String(f.maj || f.faite).slice(0, 10))) : "Remplie"}${nb ? " · " + esc(nb) : ""}. Elle sert à trouver tes offres et à refaire ton CV.` : "Ton métier, les postes que tu vises, tes compétences, ton trajet maximum… Avec ton CV, elle se remplit presque toute seule."}</p>
      <div class="row" style="gap:6px;margin-top:10px">${f && (f.version || 1) < 2 && !owner() ? `<button type="button" class="small primary" data-fi-open="1">Compléter ma fiche (photo, comptes, Claude)</button>` : `<button type="button" class="small${f ? "" : " primary"}" data-fi-open>${f ? "Modifier ma fiche" : "Remplir ma fiche"}</button>`}${f ? `<button type="button" class="small" data-fi-cv>Refaire mon CV</button>` : ""}<button type="button" class="small ghost" data-vi-open>Comment marche Jobolino ?</button>${!owner() ? `${window.JB_NATIVE ? "" : `<button type="button" class="small ghost" data-ordi-open>💻 Jobolino sur mon ordi</button>`}${window.JB_NATIVE && !state.profil?.envoiChrome?.actif ? "" : `<button type="button" class="small ghost" data-ec-open>Envoi automatique${state.profil?.envoiChrome?.actif ? " ✓" : ""}</button>`}` : ""}</div>`;
    if (!owner() && !aiKey() && INVITE_AUTO) el.insertAdjacentHTML("beforeend", cvDemLigne());
    else if (!owner() && !aiKey()) { const le = connecteLe();
      el.insertAdjacentHTML("beforeend", `<p class="muted" style="margin:10px 0 0;font-size:.875rem">${le ? `<b>Mon Claude :</b> connecté ✓ <button type="button" class="small ghost" data-cl-connect>Refaire l'essai</button>` : `<b>Mon Claude :</b> pas encore connecté. C'est lui qui écrit tes lettres et adapte ton CV, avec ton propre compte.`}</p>${le ? "" : `<div class="row" style="margin-top:6px"><button type="button" class="small primary" data-cl-connect>Connecter mon Claude</button></div>`}`); }
    // Sur l'accueil, tant que son Claude n'est pas connecté : une carte bien visible
    const home = document.getElementById("kpis");
    if (home) { let c = document.getElementById("cl-home"); const voir = !owner() && !aiKey() && !connecteLe();
      if (voir && !c) { home.insertAdjacentHTML("afterend", `<section class="home-block" id="cl-home"><h2 class="home-h">Connecte ton Claude</h2><p class="muted" style="margin:4px 0 10px;font-size:.875rem">Jobolino écrit tes lettres, adapte ton CV et prépare tes entretiens avec ton propre compte Claude (gratuit ou payant). Une page claude.ai s'ouvre : connecte-toi avec ton compte, puis reviens ici.</p><div class="row"><button type="button" class="primary" data-cl-connect>Connecter mon Claude</button><button type="button" class="ghost" data-cl-deja>C'est déjà fait</button></div></section>`); }
      else if (!voir && c) c.remove(); }
    const off = document.getElementById("v-plateformes"); if (!off) return;
    let s = document.getElementById("fi-offres");
    if (!s) { off.insertAdjacentHTML("afterbegin", `<details class="fold" id="fi-offres"><summary><span class="fold-t">Chercher avec ma fiche</span><span class="fold-s" id="fi-offres-s"></span></summary><div class="fold-b" id="fi-offres-b"></div></details>`); s = document.getElementById("fi-offres"); }
    const montrer = !!f && !owner() && (p.postes || []).length;
    s.hidden = !montrer; if (!montrer) return;
    $("#fi-offres-s").textContent = PE() && PE().objectif() !== "emploi" ? (PE().objectif() === "stage" ? "Stages, 14 derniers jours" : "Alternances, 14 derniers jours") : "7 derniers jours";
    $("#fi-offres-b").innerHTML = `<p class="muted" style="margin:0;font-size:.875rem">Les recherches toutes prêtes pour chacun de tes postes visés, autour de ${esc(f.villeRecherche || f.ville || p.mobilite || "chez toi")}. Quand une offre te plaît, ajoute-la dans « Candidatures ».</p>${recherche()}`;
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-fi-open]")) return ouvrir(fiche() ? 1 : 0);
    // Une fois Claude connecté : la suite tout de suite (sa fiche si elle n'est pas faite, sinon la visite « Comment marche Jobolino »)
    if (e.target.closest("[data-cl-deja]")) { ls.set("claudeConnecte", new Date().toISOString()); try { panneaux(); } catch {} return toast("C'est noté : ton Claude est connecté"); }
    if (e.target.closest("[data-cl-connect]")) return window.jobelloConnecterClaude && window.jobelloConnecterClaude().then((ok) => { try { panneaux(); } catch {} if (!ok) return; const f = fiche(); setTimeout(() => { if (f && (f.postes || state.profil?.postes || []).length !== 0) visite(f.claude || "gratuit"); else ouvrir(f ? 1 : 0); }, 600); });
    if (e.target.closest("[data-vi-open]")) return visite(fiche()?.claude || (owner() ? "chrome" : ""));
    const r = e.target.closest("[data-fi-cv]"); if (r) return refaireCV(r);
  });

  /* ---------- Visite guidée : comment marche Jobolino (après la fiche, ou « Comment marche Jobolino ? ») ---------- */
  let viEl = null, viStep = 0, viSlides = [], autoOk = null, mailsOuverts = false;
  async function lireAuto() {
    if (autoOk !== null || owner()) return;
    try { const s = window.jobelloSupa && window.jobelloSupa(); const { data } = s ? await s.sb.rpc("offres_etat") : {}; autoOk = !!(data && data.cle); } catch { autoOk = false; }
  }
  // Appli des stores, pour un testeur : pas d'ordinateur, pas de favori, pas de Claude dans Chrome (22/12/2026)
  const appliMobile = () => !!window.JB_NATIVE && !owner();
  const coachPlus = () => !!(window.jobelloCoachPlus && window.jobelloCoachPlus());
  function slides(cl) {
    const appli = appliMobile(), chrome = cl === "chrome" && !appli, auto = owner() || autoOk;
    return [
      ["👋", "Ta fiche est prête", `<p class="vi-t">Voici comment Jobolino va travailler pour toi. Tu peux revoir cette visite quand tu veux depuis « Moi › CV & lettres », bouton « Comment marche Jobolino ? ».</p>`],
      ['<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>', "1. Les offres viennent à toi", `<p class="vi-t">${auto ? "5 fois par jour, Jobolino cherche les offres publiées ces derniers jours pour tes postes visés, autour de chez toi, et les range dans « Offres pour toi » sur l'accueil." : "Dans « Offres », Jobolino te prépare les recherches de la semaine pour chacun de tes postes visés (Indeed, LinkedIn, France Travail…). Une offre te plaît : ajoute-la, Jobolino s'occupe du reste."} Chaque offre a sa note « Mes chances », honnête, pour savoir où mettre ton énergie.</p>`],
      ["👉", "2. Tu fais glisser", `<p class="vi-t">À droite, je la garde. À gauche, je passe. C'est le seul choix que tu as vraiment à faire.</p>`],
      ['<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>', "3. Claude prépare ton dossier", `<p class="vi-t">Pour chaque offre gardée, Claude écrit la lettre et adapte ton CV au poste${!owner() && INVITE_AUTO ? ", si tu l'acceptes, tant que Jobolino reste ouvert : rien à copier, rien à coller. Tu le retrouves dans Candidatures." : ", avec ton compte Claude. Jobolino ouvre Claude, tu valides, et le dossier revient tout seul dans l'appli."} Il n'invente jamais une compétence que tu n'as pas.</p>`],
      appli ? (coachPlus() ? ["📨", "4. Coach+ postule pour toi", `<p class="vi-t">Ton dossier prêt, les agents de Coach+ remplissent le formulaire du site et envoient ta candidature, même téléphone éteint. Tu suis tout en direct dans Candidatures.</p>`] : ["📨", "4. Tu envoies en 1 minute", `<p class="vi-t">Dans la fiche de l'offre, tout est prêt : « Postuler » ouvre le site, ton CV et ta lettre sont en PDF à joindre, ton message est prêt à copier. Puis touche « C'est envoyé » : Jobolino s'occupe des relances.</p>`])
        : chrome ? ["💻", "4. Claude postule à ta place", `<p class="vi-t">Sur ton ordinateur, dans la fiche de l'offre : « Copier la consigne pour Chrome », puis colle-la dans Claude (l'icône en haut à droite de Chrome). Il ouvre l'offre, se connecte avec ta session, remplit tout et joint ton CV. Toi, tu tapes seulement les codes reçus par e-mail.</p>`]
        : ["📨", "4. L'envoi : toi en 1 minute, ou ton Claude Pro tout seul", owner() ? `<p class="vi-t">Dans la fiche de l'offre, tout est prêt : CV et lettre à télécharger, message à copier, et le favori « Remplir avec Jobolino » qui remplit le formulaire du site d'un seul geste (Offres, « Kit d'inscription »).</p>` : `<p class="vi-t">Sans Claude Pro, c'est toi qui envoies, et tu peux le faire depuis cet appareil, tablette ou téléphone compris : « Postuler » ouvre le site, tu joins CV et lettre et tu touches « Envoyer ». Sur un ordinateur, le favori « Remplir avec Jobolino » remplit le formulaire à ta place. Avec ton Claude Pro, son Claude dans Chrome envoie tout seul aux heures que tu choisis (CV & lettres, « Envoi automatique »). Dans les deux cas, tes comptes sur les sites, c'est toi qui les crées.</p>`],
      ['<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>', "5. Jobolino suit tout", `<p class="vi-t">Relance proposée au bon moment, réponses des recruteurs, entretiens dans l'agenda, préparation d'entretien avec Claude, et « Qui contacter » pour écrire au bon recruteur sur LinkedIn. Tu vois où tu en es d'un coup d'œil.</p>`],
      ["✅", "Pour bien démarrer", `<ol><li>Ouvre « Offres » et garde tes 5 premières offres.</li>${appli ? "" : chrome ? `<li>Sur ton ordinateur, installe Claude dans Chrome et connecte-toi à tes sites d'emploi.</li>` : `<li>Sur ton ordinateur, installe le favori « Remplir avec Jobolino » (Offres, « Kit d'inscription »).</li>`}${!owner() && mobile() && !window.JB_NATIVE ? `<li>Installe aussi Jobolino sur ton ordinateur : je te donne le lien juste après.</li>` : ""}<li>Ajoute les candidatures que tu as déjà envoyées : Jobolino te dira quand relancer.</li></ol>`],
    ];
  }
  /* Choix de Tullio (24/12/2026) : la visite en 3 écrans au lieu de 7. « Ta fiche est prête » disparaît (la fiche vient de le dire),
     chaque écran réunit deux étapes, chacune garde sa phrase. */
  /* Demande de Tullio (24/12/2026) : la visite dit aussi ce que fait Jobolino avec les mails. La lecture des mails, les relances
     et les réponses préparées (coachplus.js, guide « Brancher mes mails ») sont dans Coach+, sauf quand les
     mails sont ouverts à tous (mails.pour_tous) : « Avec Coach+ » ne se dit que s'ils ne le sont pas. */
  function mailsVisite() {
    if (coachPlus() || mailsOuverts) return `<h3 class="vi-s">Tes mails</h3><p class="vi-t">Branche tes mails une fois (Gmail, iCloud, Outlook…) : toutes les heures, de 8 h à 20 h, Jobolino lit les réponses des recruteurs, met tes candidatures à jour et te prépare chaque réponse. Avec un Gmail, il relance aussi ceux qui ne répondent pas après 7 jours. Une réponse ne part qu'après ton accord, sauf si tu coches « Répondre tout seul aux recruteurs ».</p>${window.jobelloGuideMails ? `<div class="row"><button type="button" data-vi="mails">📩 Brancher mes mails</button></div>` : ""}`;
    return `<h3 class="vi-s">Tes mails</h3><p class="vi-t">Avec Coach+, Jobolino lit aussi tes mails toutes les heures : il met tes candidatures à jour, relance les recruteurs qui ne répondent pas (avec un Gmail) et te prépare chaque réponse.</p>`;
  }
  function slides3(cl) {
    const S = slides(cl), sans = (t) => String(t).replace(/^\d+\.\s*/, "");
    const duo = (a, b, titre, apres) => [a[0], titre, `${sans(a[1]) === titre ? "" : `<h3 class="vi-s">${esc(sans(a[1]))}</h3>`}${a[2]}<h3 class="vi-s">${esc(sans(b[1]))}</h3>${b[2]}${apres || ""}`];
    const ou = !window.JB_NATIVE && innerWidth >= 820 ? "« CV & lettres »" : "« Moi »";
    return [duo(S[1], S[2], "Les offres viennent à toi"), duo(S[3], S[4], "Ton dossier se prépare"),
      duo([S[5][0], S[5][1], S[5][2] + mailsVisite()], S[6], "Jobolino suit tout", `<p class="fi-note">Tu peux revoir cette visite quand tu veux dans ${ou}, bouton « Comment marche Jobolino ? ».</p>`)];
  }
  function viDraw() {
    if (!viEl) return;
    const [ic, t, body] = viSlides[viStep], last = viStep === viSlides.length - 1;
    viEl.innerHTML = `<div class="sheet fi vi" role="dialog" aria-modal="true" aria-label="Comment marche Jobolino">
      <div class="sheet-head"><div style="min-width:0;flex:1"><span class="label">Comment marche Jobolino</span></div><button type="button" class="ghost" data-vi="fin">Fermer</button></div>
      <div class="vi-ic" aria-hidden="true">${ic}</div><h2 style="margin:0 0 6px">${esc(t)}</h2>${body}
      <div class="vi-dots" aria-hidden="true">${viSlides.map((_, i) => `<i class="${i === viStep ? "on" : ""}"></i>`).join("")}</div>
      <div class="sheet-foot"><div class="row">${viStep ? `<button type="button" class="ghost" data-vi="-1">Retour</button>` : ""}<button type="button" class="primary" data-vi="${last ? "go" : "+1"}">${last ? "C'est parti" : "Suivant"}</button></div></div></div>`;
  }
  async function visite(cl) {
    if (viEl) return;
    await lireAuto();
    mailsOuverts = !!(window.jobelloMailsOuverts && await window.jobelloMailsOuverts());
    viSlides = slides3(cl); viStep = 0;
    viEl = document.createElement("div"); viEl.className = "overlay fi-ov"; document.body.appendChild(viEl); lockScroll(); viDraw();
    viEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-vi]"); if (!b || !viEl) return; // double appui : déjà fermée
      const v = b.dataset.vi;
      if (v === "mails") { viEl.remove(); viEl = null; unlockScroll(); ls.set("visite.vue", todayISO()); window.jobelloGuideMails && window.jobelloGuideMails(); return; }
      if (v === "fin" || v === "go") { viEl.remove(); viEl = null; unlockScroll(); ls.set("visite.vue", todayISO()); const suite = () => ordiAuto() || guideClaude(); setTimeout(() => { if (!(window.jobelloEtapeAlertes && window.jobelloEtapeAlertes(suite))) suite(); }, 400); if (v === "go") location.hash = "#plateformes"; return; }
      viStep = Math.max(0, Math.min(viSlides.length - 1, viStep + Number(v))); viDraw();
    });
  }
  window.jobelloVisite = visite;
  document.addEventListener("jobello:claude-connecte", () => { try { panneaux(); } catch {} });

  /* ---------- Jobolino sur mon ordi (17/12/2026) ----------
     Pour les invités : après la fiche (et une fois pour ceux déjà inscrits), l'appli propose de l'installer aussi sur l'ordinateur.
     Le lien porte le code de l'invitation de ce téléphone (Gate.lienAppareil → app_add_device, 3 appareils max) : l'ordi entre sans redemander de code.
     Rien de promis qui n'existe pas : l'envoi tout seul après le swipe (agents dans Chrome) reste réservé au propriétaire. */
  const mobile = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (window.matchMedia && matchMedia("(pointer:coarse)").matches && innerWidth < 900);
  let ordiEl = null, ordiLien = null, installEvt = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; });
  function ordiAuto() {
    // appli des stores : le site est sur invitation et a d'autres comptes, on ne le propose pas
    if (window.JB_NATIVE || owner() || ordiEl || ovEl || viEl || !mobile() || ls.get("ordi.vu", "")) return false;
    ordi(); return true;
  }
  function ordiCorps() {
    const mail = (state.profil?.email || "").trim(), l = ordiLien;
    const bloque = l && l.erreur === "max" ? `<p class="fi-found">Ton invitation est déjà ouverte sur 3 appareils. Si tu as changé d'ordinateur, demande une nouvelle invitation à la personne qui t'a invité.</p>` : l && l.erreur === "revoked" ? `<p class="fi-found">Ton invitation n'est plus valable.</p>` : "";
    if (!mobile()) return `<p class="fi-lead">Tu es déjà sur ton ordinateur. Pour garder Jobolino à portée de clic, installe-le comme une appli.</p>
      ${installEvt ? `<div class="row"><button type="button" class="primary" data-ordi="installer">Installer Jobolino sur cet ordi</button></div>` : `<p class="fi-note">Dans Chrome ou Edge : clique sur l'icône « Installer » au bout de la barre d'adresse. Sur Mac avec Safari : menu Fichier, « Ajouter au Dock ».</p>`}
      ${ordiPlus()}`;
    return `<p class="fi-lead">Installe aussi Jobolino sur ton ordinateur. Tu retrouves tout, avec le même compte, et c'est sur grand écran que tu postules le plus vite. Tu peux aussi envoyer depuis ta tablette ou ton téléphone.</p>
      <ul style="line-height:1.5;padding-left:20px;margin:0 0 10px"><li>Tu fais glisser tes offres et Claude prépare ton CV et ta lettre, comme sur le téléphone.</li><li>Tes CV et lettres se téléchargent d'un clic, prêts à joindre.</li><li>Le favori « Remplir avec Jobolino » remplit les formulaires des sites en un seul geste.</li></ul>
      ${bloque}
      <div class="row" style="gap:6px;flex-wrap:wrap">${mail ? `<button type="button" class="primary" data-ordi="mail"${l ? "" : " disabled"}>M'envoyer le lien par e-mail</button>` : ""}<button type="button" class="${mail ? "" : "primary"}" data-ordi="copier"${l ? "" : " disabled"}>Copier le lien</button>${navigator.share ? `<button type="button" class="ghost" data-ordi="partager"${l ? "" : " disabled"}>Envoyer autrement</button>` : ""}</div>
      ${l ? "" : `<p class="fi-note" role="status">Préparation du lien…</p>`}
      <ol style="line-height:1.5;padding-left:20px;margin:12px 0 10px"><li>Sur ton ordi, ouvre le lien dans Chrome (ou Edge, ou Safari).</li><li>Connecte-toi avec le même compte que sur tes autres appareils.</li><li>Clique sur l'icône « Installer » au bout de la barre d'adresse : Jobolino s'ouvre alors comme une vraie appli.</li></ol>
      ${ordiPlus()}`;
  }
  const ordiPlus = () => `<h3 style="margin:14px 0 4px;font-size:1rem">Avec ou sans Claude Pro : ce qui change</h3>${window.jobelloNuance ? window.jobelloNuance(false) : ""}
      <div class="fi-act"><button type="button" class="small" data-ec-open>J'ai Claude Pro : activer l'envoi automatique</button></div>`;
  function ordiDraw() {
    if (!ordiEl) return;
    ordiEl.innerHTML = `<div class="sheet fi" role="dialog" aria-modal="true" aria-label="Jobolino sur ton ordi">
      <div class="sheet-head"><div style="min-width:0;flex:1"><span class="label">Encore plus simple</span><h2>💻 Jobolino sur ton ordi</h2></div><button type="button" class="ghost" data-ordi="fermer">${mobile() ? "Plus tard" : "Fermer"}</button></div>
      ${ordiCorps()}</div>`;
  }
  async function ordi() {
    if (ordiEl || owner() || window.JB_NATIVE) return;
    ls.set("ordi.vu", todayISO());
    ordiEl = document.createElement("div"); ordiEl.className = "overlay fi-ov"; document.body.appendChild(ordiEl); lockScroll(); ordiDraw();
    ordiEl.addEventListener("click", ordiClic);
    if (mobile() && !ordiLien) { const base = (window.GATE_CFG && GATE_CFG.link) || location.origin + location.pathname;
      try { ordiLien = window.Gate && Gate.lienAppareil ? await Gate.lienAppareil() : { url: base }; } catch { ordiLien = { url: base }; }
      ordiDraw(); }
  }
  async function ordiClic(e) {
    const b = e.target.closest("[data-ordi]"); if (!b || !ordiEl) return; // double appui : déjà fermée
    const a = b.dataset.ordi, url = ordiLien?.url || "";
    const texte = `Mon lien pour installer Jobolino sur mon ordinateur : ouvre-le dans Chrome, connecte-toi avec le même compte, puis clique sur « Installer » au bout de la barre d'adresse.\n\n${url}`;
    if (a === "fermer") { ordiEl.remove(); ordiEl = null; unlockScroll(); return; }
    if (a === "installer" && installEvt) { installEvt.prompt(); try { await installEvt.userChoice; } catch {} installEvt = null; ordiDraw(); return; }
    if (!url) return;
    if (a === "mail") { location.href = `mailto:${encodeURIComponent((state.profil?.email || "").trim())}?subject=${encodeURIComponent("Jobolino sur mon ordinateur")}&body=${encodeURIComponent(texte)}`; return toast("Envoie le mail à toi-même, puis ouvre-le sur ton ordi"); }
    if (a === "copier") { try { await navigator.clipboard.writeText(url); toast("Lien copié : ouvre-le sur ton ordi"); } catch { prompt("Copie ce lien :", url); } return; }
    if (a === "partager") { try { await navigator.share({ title: "Jobolino sur mon ordi", text: texte }); } catch {} return; }
  }
  window.jobelloOrdi = ordi;
  document.addEventListener("click", (e) => { if (e.target.closest("[data-ordi-open]")) ordi(); if (ordiEl && e.target.closest("[data-ec-open]")) { ordiEl.remove(); ordiEl = null; unlockScroll(); } });

  /* ---------- Première ouverture : la fiche s'ouvre seule si le profil est vide ---------- */
  const _render = render;
  render = function () { _render.apply(this, arguments); try { panneaux(); } catch {} auto(); };
  let vu = false;
  /* Parcours guidé des nouveaux comptes : 1. la fiche, 2. « Connecter mon Claude » (proposé tout seul, une fois par jour, tant que ce n'est pas fait) */
  let guideEl = null;
  function guideClaude() {
    if (guideEl || ovEl || viEl || owner() || aiKey() || connecteLe()) return;
    if (ls.get("claude.plusTard", "") === todayISO()) return;
    guideEl = document.createElement("div"); guideEl.className = "overlay fi-ov"; document.body.appendChild(guideEl); lockScroll();
    guideEl.innerHTML = `<div class="sheet fi" role="dialog" aria-modal="true" aria-label="Connecter mon Claude">
      <div class="sheet-head"><div style="min-width:0;flex:1"><span class="label">Dernière étape</span><h2>Connecte ton Claude</h2></div></div>
      <p class="fi-lead">C'est Claude, avec ton propre compte, qui écrit tes lettres, adapte ton CV et prépare tes entretiens. On le relie à Jobolino en une minute, une seule fois.</p>
      <ol style="line-height:1.5;padding-left:20px;margin:0 0 10px"><li>Touche « Connecter mon Claude », puis « 1. Copier la demande » et « 2. Ouvrir Claude ».</li><li>Sur la page Claude, appuie longuement dans le cadre vert puis « Coller ».</li><li>Touche « Copier la réponse », reviens ici et « Coller la réponse de Claude ».</li></ol>
      ${/iPhone|iPad|iPod/.test(navigator.userAgent) ? `<p class="fi-found">Sur iPhone, la 1re fois : si la page dit « Claude n'est pas disponible », touche ••• puis « Ouvrir dans Safari » et connecte-toi à ton compte Claude.</p>` : ""}
      <div class="sheet-foot"><div class="row"><button type="button" class="ghost" data-g="tard">Plus tard</button><button type="button" class="ghost" data-g="deja">C'est déjà fait</button><button type="button" class="primary" data-g="go">Connecter mon Claude</button></div></div></div>`;
    const fermerG = () => { if (!guideEl) return; guideEl.remove(); guideEl = null; unlockScroll(); };
    guideEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-g]"); if (!b) return; const g = b.dataset.g;
      if (g === "tard") { ls.set("claude.plusTard", todayISO()); fermerG(); return; }
      if (g === "deja") { ls.set("claudeConnecte", new Date().toISOString()); fermerG(); try { panneaux(); } catch {} return toast("C'est noté : ton Claude est connecté"); }
      fermerG(); document.querySelector("#cl-home [data-cl-connect]")?.click() || (window.jobelloConnecterClaude && window.jobelloConnecterClaude());
    });
  }
  window.jobelloGuideClaude = guideClaude;
  function auto() {
    if (vu || ovEl || !state.db || !state.profilVu || !state.loaded) return;
    vu = true;
    const p = state.profil;
    if (!owner()) demandeCV().then(() => { try { panneaux(); } catch {} });
    if (!owner() && fiche()) { setTimeout(() => { if (!document.querySelector(".gt-ov,.jb-ov")) ordiAuto() || guideClaude(); }, 1500); return; }
    if (owner() || fiche() || !vide(p) || state.cands.length > 3) return;
    if (ls.get("fiche.plusTard", "") === todayISO()) return;
    // attendre que les écrans d'invitation et de connexion soient fermés
    // 25/12/2026 (4e passe) : un lien partagé attend « oui » ou « non » : la fiche s'ouvre après
    const essai = (n) => setTimeout(() => { if (ovEl || fiche() || !vide(state.profil)) return; if (window.jbPartageEnAttente) return n < 600 && essai(n + 1); if (document.querySelector(".gt-ov,.jb-ov")) return n < 200 && essai(n + 1); ouvrir(0); }, 900);
    essai(0);
  }
  window.jobelloFiche = ouvrir;
  try { panneaux(); } catch {}
})();
