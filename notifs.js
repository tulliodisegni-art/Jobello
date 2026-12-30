/* Jobolino : notifications et « Ajouter au calendrier ».
   - Chaque appareil choisit les notifications qu'il veut recevoir (un interrupteur par type).
   - L'appli prépare la liste des rappels à venir et la range dans Supabase ; le serveur (fonction « notifications »)
     les envoie à l'heure dite, même quand l'appli est fermée.
   - Les nouvelles offres sont signalées par le serveur dès qu'elles arrivent (voir supabase/notifications.sql).
   Ce fichier se charge après la page de l'appli : il utilise ses données (state) et ses outils (todayISO, openCand…). */
(function () {
  const APP = "jobello", FN = "https://vvxkkqcmjrwytagbxdfg.supabase.co/functions/v1/notifications";
  const ls = window.jobelloStore;
  const supa = () => (window.jobelloSupa ? window.jobelloSupa() : null);

  /* ---------- Les types de notifications ---------- */
  const KINDS = [
    { k: "envoi", g: "Candidatures", ic: "✉️", c: "var(--s-sent)", t: "Candidatures à envoyer", d: "Le matin, quand un dossier est prêt mais pas encore envoyé, ou qu'une réponse à un mail attend." },
    { k: "dossier", g: "Candidatures", ic: "🗂️", c: "#d9a21b", t: "Dossiers à finir", d: "Le matin, quand une candidature n'a pas encore son CV ni sa lettre." },
    { k: "relance", g: "Candidatures", ic: "🔔", c: "var(--s-follow)", t: "Relances", d: "Le matin du jour où il faut relancer une société ou passer par un contact." },
    { k: "bilan", g: "Candidatures", ic: "📊", c: "var(--accent)", t: "Bilan du lundi", d: "Le lundi matin : ce que tu as fait la semaine passée et ce qui t'attend cette semaine." },
    { k: "coachplus", g: "Candidatures", ic: "⏳", c: "var(--accent)", t: "Fin de Coach+", d: "Trois jours avant la fin de ton pass ou de ton essai Coach+, puis quand c'est terminé." },
    { k: "entretien", g: "Entretiens", ic: "📅", c: "var(--s-interview)", t: "Rappels d'entretien", d: "La veille à 19 h, puis 1 h avant, avec le lien visio ou l'adresse." },
    { k: "apres", g: "Entretiens", ic: "💬", c: "#e0559b", t: "Après l'entretien", d: "Une heure après un entretien au téléphone, en visio ou sur place : comment ça s'est passé ?" },
    { k: "merci", g: "Entretiens", ic: "🙏", c: "var(--s-offer)", t: "Remerciement", d: "Le lendemain matin, si le mail de remerciement n'est pas encore parti." },
    { k: "offres", g: "Offres", ic: "🔎", c: "var(--accent)", t: "Nouveaux postes", d: "Dès que de nouvelles offres qui te correspondent sont repérées (jamais la nuit)." },
    { k: "reseau", g: "Réseau", ic: "🤝", c: "#0a66c2", t: "Messages LinkedIn", d: "Le matin, quand des messages à ton réseau sont prévus.", off: true },
  ];
  const CLIENT_KINDS = ["envoi", "dossier", "relance", "entretien", "apres", "merci", "bilan", "reseau", "coachplus"]; // "offres" vient du serveur
  const prefs = () => { const p = ls.get("notifPrefs", {}), o = {}; KINDS.forEach((x) => (o[x.k] = p[x.k] ?? !x.off)); o.discret = !!ls.get("notifDiscret", false); return o; }; // « discret » : lu par supabase/mode-discret.sql
  /* 26/12/2026 : « Mode discret » est rangé dans le profil synchronisé (profil/main) : un 2e appareil ne réécrit plus les rappels
     avec les noms. La copie de cet appareil (notifDiscret) suit le profil ; elle sert au widget et à l'écran des Réglages. */
  let discretEnvoye = false;
  function majDiscret() {
    const v = state.profil && state.profil.notifDiscret;
    if (typeof v === "boolean") {
      if (v !== !!ls.get("notifDiscret", false)) { ls.set("notifDiscret", v); lastHash = ""; currentSub().then((s) => s && enregistrer(s)).catch(() => {}); }
    } else if (!discretEnvoye && state.loaded && state.profil && state.db && ls.get("notifDiscret", false)) { discretEnvoye = true; saveProfil({ notifDiscret: true }, false); }
  }
  const heure = () => ls.get("notifHeure", "09:00");

  /* ---------- Calcul des rappels à venir ---------- */
  const at = (iso, hhmm, plusMin = 0) => { const [h, m] = String(hhmm || "09:00").split(":").map(Number); const d = new Date(iso + "T00:00:00"); d.setHours(h || 0, (m || 0) + plusMin, 0, 0); return d; };
  const typeOf = (c) => { const t = String(c.typeEntretien || "").toLowerCase(); return /t[ée]l[ée]phone/.test(t) ? { adj: "téléphonique", nom: "cet entretien téléphonique" } : /visio|teams|zoom|meet|webex/.test(t) || c.lienVisio ? { adj: "en visio", nom: "cet entretien en visio" } : /place|physique|locaux/.test(t) || c.lieuEntretien ? { adj: "sur place", nom: "cet entretien sur place" } : { adj: "", nom: "cet entretien" }; };
  const hh = (h) => String(h).replace(/^0(\d)/, "$1").replace(":", " h ").replace(/ h 00$/, " h");
  const names = (l, f = (c) => c.entreprise || "l'offre partagée") => { const n = [...new Set(l.map(f))]; return n.slice(0, 3).join(", ") + (n.length > 3 ? ` et ${n.length - 3} autre${n.length > 4 ? "s" : ""}` : ""); };
  const link = (c, t) => `./?ouvrir=${encodeURIComponent(c.id)}${t ? "&tache=" + t : ""}`;

  function planifier() {
    const now = Date.now(), today = todayISO(), H = heure(), items = [];
    // « Mode discret » (Réglages) : le titre « cache » remplace le texte, sans société ni nom (l'écran verrouillé est lisible par d'autres)
    majDiscret();
    const discret = !!ls.get("notifDiscret", false);
    const add = (kind, key, date, title, body, url, cache) => { if (date.getTime() > now + 30000) items.push({ kind, key, send_at: date.toISOString(), title: discret && cache ? cache : title, body: discret && cache ? "" : body || "", url: url || "./" }); };
    const first = at(today, H).getTime() > now ? today : addDays(today, 1);
    const mornings = (n) => Array.from({ length: n }, (_, i) => addDays(first, i));
    // 26/12/2026 : entreprise exclue après coup (employeur actuel…) : plus de rappel pour postuler, relancer ou remercier
    const exc = (c) => !!(window.jobelloExclue && window.jobelloExclue(c));
    const cands = (state.cands || []).filter((c) => !archivedCand(c) && !exc(c));
    const actif = (c) => c.decision !== "stop" && c.decision !== "pause";

    // Candidatures prêtes à envoyer, réponses à envoyer
    // (une candidature confiée à Claude n'est plus « prête à envoyer » : on demande une fois si elle est partie)
    const lancees = cands.filter((c) => c.statut === "a_envoyer" && actif(c) && c.claudeLe && !tenuParAgent(c));
    if (lancees.length) add("envoi", "lancee:" + first, at(first, H), lancees.length === 1 ? lancees[0].entreprise ? `Ta candidature chez ${lancees[0].entreprise} est partie ?` : "Ta candidature à l'offre partagée est partie ?" : `${lancees.length} candidatures lancées avec Claude`,
      lancees.length === 1 ? "Tu l'as lancée avec Claude. Si elle est partie, touche « C'est envoyé » sur sa fiche." : `${names(lancees)} : tu les as lancées avec Claude. Touche « C'est envoyé » sur celles qui sont parties.`, lancees.length === 1 ? link(lancees[0]) : "./#accueil", "Une candidature est-elle partie ?");
    const pretes = cands.filter((c) => c.statut === "a_envoyer" && actif(c) && (c.cv || c.lettre) && !c.claudeLe && !c.annonceNonLue && !tenuParAgent(c));
    const reps = cands.filter((c) => c.reponseMail && !c.reponseMail.envoye && !(typeof repAuto === "function" && repAuto(c.reponseMail)));
    if (pretes.length || reps.length) mornings(3).forEach((d, i) => {
      const seul = pretes.length + reps.length === 1 ? (pretes[0] || reps[0]) : null;
      add("envoi", "envoi:" + d, at(d, H), seul ? (reps.length ? `Réponds à ${seul.entreprise || "la société"}` : seul.entreprise ? `Ta candidature chez ${seul.entreprise} est prête` : "Ta candidature à l'offre partagée est prête") : `${pretes.length + reps.length} envois t'attendent`,
        [reps.length && `Réponse prête pour ${names(reps)}.`, pretes.length && `Dossier prêt : ${names(pretes)}.`, i ? "Toujours en attente : un petit envoi aujourd'hui ?" : "Il ne reste qu'à l'envoyer."].filter(Boolean).join("\n"),
        seul ? link(seul) : "./#candidatures", "Une candidature t'attend");
    });
    // Dossiers à finir
    const afaire = cands.filter((c) => c.statut === "a_envoyer" && actif(c) && (c.annonceNonLue || (!c.cv && !c.lettre)) && !c.claudeLe && !tenuParAgent(c));
    if (afaire.length) mornings(2).forEach((d) => add("dossier", "dossier:" + d, at(d, H, 1), afaire.length === 1 ? afaire[0].entreprise ? `Le dossier ${afaire[0].entreprise} est à finir` : "Le dossier de l'offre partagée est à finir" : `${afaire.length} dossiers à finir`,
      `${names(afaire)} : choisis le CV et la lettre, Claude t'aide à les adapter.`, afaire.length === 1 ? link(afaire[0]) : "./#candidatures", "Un dossier à finir"));
    // Relances (par toi ou via un contact), jour par jour sur deux semaines
    for (let i = 0; i < 14; i++) {
      const d = addDays(first, i), l = [];
      cands.forEach((c) => {
        const pc = viaContact(c);
        const due = pc ? actif(c) && pc.prochaineAction : ownRelance(c) ? c.prochaineRelance : "";
        if (due && (i === 0 ? due <= d : due === d)) l.push({ c, pc });
      });
      if (l.length) add("relance", "relance:" + d, at(d, H, 2), l.length === 1 ? `Relance ${l[0].c.entreprise || "la société"} aujourd'hui` : `${l.length} relances aujourd'hui`,
        l.length === 1 ? (l[0].pc ? `Via ${l[0].pc.nom || "ton contact"}. ` : "") + "Le message de relance est prêt dans Jobolino." : `${names(l.map((x) => x.c))}. Les messages sont prêts dans Jobolino.`, l.length === 1 ? link(l[0].c) : "./#accueil", "Une relance à faire aujourd'hui");
    }
    // Entretiens : la veille, 1 h avant, après, puis le remerciement
    // un rendez-vous déjà pris reste rappelé, même si l'entreprise a été exclue depuis ; pas le remerciement
    (state.cands || []).filter((c) => !archivedCand(c)).forEach((c) => {
      if (!c.dateEntretien || c.dateEntretien < addDays(today, -1)) return;
      const d = c.dateEntretien, h = /^\d{1,2}:\d{2}$/.test(c.heureEntretien || "") ? c.heureEntretien : "", ty = typeOf(c), e = c.entreprise || "la société", id = `${c.id}:${d}${h}`;
      const deja = (c.entretiens || []).some((x) => x.date === d);
      const ou = c.lieuEntretien ? `📍 ${c.lieuEntretien}` : c.lienVisio ? "Le lien de la visio est dans Jobolino." : "";
      add("entretien", "ent-veille:" + id, at(addDays(d, -1), "19:00"), `Demain : entretien ${ty.adj ? ty.adj + " " : ""}chez ${e}`,
        [`${h ? "À " + hh(h) : "Heure à confirmer"}${c.avecQui ? " avec " + c.avecQui : ""}.`, ou, "Ton antisèche t'attend dans Jobolino."].filter(Boolean).join("\n"), link(c, "antiseche"), "Rappel d'entretien demain" + (h ? " à " + hh(h) : ""));
      add("entretien", "ent-avant:" + id, h ? at(d, h, -60) : at(d, "08:00"), `Entretien ${ty.adj ? ty.adj + " " : ""}chez ${e} ${h ? "à " + hh(h) : "aujourd'hui"}`,
        [c.poste, ou || "Bonne chance !"].filter(Boolean).join("\n"), link(c, "antiseche"), "Rappel d'entretien " + (h ? "à " + hh(h) : "aujourd'hui"));
      // le matin même, l'antisèche, si l'entretien est assez tard dans la journée
      if (h && at(d, h).getTime() - at(d, H).getTime() >= 3 * 3600000) add("entretien", "ent-matin:" + id, at(d, H), `Ton antisèche pour ${e}`,
        `Entretien ${ty.adj ? ty.adj + " " : ""}à ${hh(h)}. L'essentiel à relire en 2 minutes.`, link(c, "antiseche"), `Entretien aujourd'hui à ${hh(h)}`);
      if (!deja) add("apres", "apres:" + id, h ? at(d, h, 120) : at(d, "18:30"), `Alors, ${ty.nom} chez ${e} ?`,
        "Note comment ça s'est passé et ce qui suit, tant que c'est frais.", link(c, "suite"), "Comment s'est passé ton entretien ?");
      if (!exc(c) && !c.remerciement && !(c.mailAuto && ["a_envoyer", "envoye"].includes(c.mailAuto.statut))) add("merci", "merci:" + id, at(addDays(d, 1), H, 3), `Remercie ${e} pour l'entretien`,
        "Un mail de remerciement court fait la différence. Il est prêt dans Jobolino.", link(c), "Un remerciement à envoyer");
    });
    // Offre reçue avec une date limite : rappel la veille
    cands.forEach((c) => {
      const l = limiteOffre(c);
      if (l && !c.sansReponse) add("envoi", `limite:${c.id}:${l}`, at(addDays(l, -1), H), c.entreprise ? `Demain : dernier jour pour répondre à ${c.entreprise}` : "Demain : dernier jour pour répondre à l'offre",
        `La réponse est attendue avant le ${jourMois(l)}.`, link(c), "Demain : dernier jour pour répondre à une offre");
    });
    // Bilan du lundi : la semaine passée et celle qui commence
    const lundi = mornings(8).find((d) => new Date(d + "T12:00:00").getDay() === 1);
    if (lundi) {
      const avant = addDays(lundi, -7), dans = (x) => x && x >= avant && x < lundi, sem = (x) => x && x >= lundi && x <= addDays(lundi, 6);
      const tous = state.cands || [], pl = (n, a, b) => `${n} ${n > 1 ? b || a + "s" : a}`;
      const env = tous.filter((c) => dans(c.dateEnvoi)).length, rep = tous.filter((c) => dans(c.dateReponse)).length;
      const entP = tous.filter((c) => (c.entretiens || []).some((x) => dans(x.date)) || (dans(c.dateEntretien) && !entretienAnnule(c))).length;
      const rel = cands.filter((c) => { const pc = viaContact(c), due = pc ? actif(c) && pc.prochaineAction : ownRelance(c) ? c.prochaineRelance : ""; return due && due <= addDays(lundi, 6); }).length;
      const entS = cands.filter((c) => sem(c.dateEntretien) && !["refus", "abandon"].includes(c.statut)).length, aEnv = cands.filter((c) => c.statut === "a_envoyer" && actif(c) && !tenuParAgent(c)).length;
      const passe = env || rep || entP ? `La semaine dernière : ${[env && pl(env, "envoyée"), rep && pl(rep, "réponse"), entP && pl(entP, "entretien")].filter(Boolean).join(", ")}.` : "La semaine dernière a été calme côté candidatures.";
      const futur = rel || entS || aEnv ? `Cette semaine : ${[entS && pl(entS, "entretien"), rel && pl(rel, "relance"), aEnv && pl(aEnv, "dossier") + " à envoyer"].filter(Boolean).join(", ")}.` : "Cette semaine : rien d'urgent, c'est le moment de repérer de nouvelles offres.";
      add("bilan", "bilan:" + lundi, at(lundi, H, 5), env >= 3 ? "Belle semaine, on continue ?" : "Ta semaine en bref", passe + "\n" + futur, "./#accueil");
    }
    // Réseau LinkedIn
    for (let i = 0; i < 7; i++) {
      const d = addDays(first, i), l = (state.contacts || []).filter((p) => !exc(p) && p.prochaineAction && (i === 0 ? p.prochaineAction <= d : p.prochaineAction === d) && contactDue({ ...p, prochaineAction: "0000-00-00" }));
      if (l.length) add("reseau", "reseau:" + d, at(d, H, 4), l.length === 1 ? `Un message LinkedIn à envoyer` : `${l.length} messages LinkedIn à envoyer`, names(l, (p) => p.nom || p.entreprise || "Contact"), "./#contacts", "Un message LinkedIn à envoyer");
    }
    // Coach+ : 3 jours avant la fin du pass, puis le lendemain de la fin
    const fin = window.jobelloCoachPlusFin && window.jobelloCoachPlusFin();
    if (fin) {
      const f = new Date(fin.le), jour = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
      const nom = fin.palier === "beta" ? "Ton essai Coach+" : "Ton pass Coach+", e = "";
      add("coachplus", "cp-3j:" + jour, at(addDays(jour, -3), H, 6), `${nom} se termine dans 3 jours`, "Ton agent continue jusque-là. Tu gardes ensuite tes fiches, tes CV et tes lettres.", "./?coachplus=1");
      add("coachplus", "cp-fin:" + jour, at(addDays(jour, 1), H, 6), `${nom} est terminé${e}`, fin.ouvert ? "Ton agent est à l'arrêt. Tu peux reprendre un pass quand tu veux." : "Ton agent est à l'arrêt. Tu n'as rien à payer.", "./?coachplus=1");
    }
    return items.sort((a, b) => a.send_at.localeCompare(b.send_at)).slice(0, 150);
  }
  window.jobelloPlanifier = planifier;

  /* ---------- Envoi de la liste au serveur ---------- */
  let timer = 0, hasSubs = null, lastHash = "";
  async function syncNow() {
    const s = supa(); if (!s || !state.loaded) return;
    if (hasSubs === null) { const r = await s.sb.from("push_subs").select("endpoint", { count: "exact", head: true }).eq("app", APP); hasSubs = !r.error && r.count > 0; }
    if (!hasSubs && !ls.get("notifOn", false)) return;
    const items = planifier(), h = JSON.stringify(items);
    // tant que l'état de Coach+ n'est pas lu, on ne touche pas à ses rappels déjà prévus
    const kinds = window.jobelloCoachPlusFin && window.jobelloCoachPlusFin() === undefined ? CLIENT_KINDS.filter((k) => k !== "coachplus") : CLIENT_KINDS;
    if (h + kinds.length === lastHash) return;
    const { error } = await s.sb.rpc("push_sync", { p_app: APP, p_kinds: kinds, p_items: items });
    if (!error) lastHash = h + kinds.length;
  }
  let timerP = 0;
  const programmer = () => { clearTimeout(timer); timer = setTimeout(() => syncNow().catch(() => {}), 2500); if (window.JB_NATIVE) { clearTimeout(timerP); timerP = setTimeout(() => proposer().catch(() => {}), 4000); } };
  const _render = render;
  render = function () { majDiscret(); const r = _render.apply(this, arguments); programmer(); return r; };
  // 25/12/2026 (audit externe) : appli mise de côté juste après un changement (entretien ou fiche supprimés) : les rappels du serveur suivent tout de suite
  document.addEventListener("visibilitychange", () => { if (!document.hidden) programmer(); else if (timer) { clearTimeout(timer); timer = 0; syncNow().catch(() => {}); } });

  /* ---------- Abonnement de cet appareil ---------- */
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const pushOK = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
  const appareil = () => isIOS ? (/ipad/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && !/iphone/i.test(navigator.userAgent) ? "iPad" : "iPhone") : /android/i.test(navigator.userAgent) ? "Android" : /mac/i.test(navigator.platform) ? "Mac" : "Ordinateur";
  // appli des stores (iPhone) : le « téléphone inscrit » est le jeton APNs donné par native.js (window.JBPush)
  const subNatif = (t) => ({ endpoint: "ios:" + t, toJSON: () => ({ type: "apns", token: t }), unsubscribe: async () => true });
  const currentSub = async () => { if (window.JB_NATIVE) { const t = ls.get("notifJeton", ""); return t ? subNatif(t) : null; } if (!pushOK) return null; const reg = await navigator.serviceWorker.getRegistration(); return reg ? reg.pushManager.getSubscription() : null; };

  async function etat() {
    if (!supa()) return { k: "compte", m: "Connecte-toi à ton compte Jobolino pour recevoir des notifications." };
    // appli des stores : notifications de l'iPhone (APNs) ; Android viendra avec Firebase
    if (window.JB_NATIVE) {
      const P = window.JBPush;
      if (!P) return { k: "non", m: "Sur Android, les notifications arrivent avec une prochaine version. En attendant, tes relances et entretiens restent dans « À faire » et dans l'onglet Agenda." };
      const perm = await P.permission().catch(() => "prompt");
      if (perm === "denied") return { k: "refuse", m: "Les notifications sont bloquées : Réglages de l'iPhone › Notifications › Jobolino › Autoriser." };
      if (perm === "granted" && ls.get("notifOn", false) && ls.get("notifJeton", "")) return { k: "on", m: "Activées sur cet iPhone." };
      return { k: "off", m: "Touche le bouton pour que Jobolino te prévienne, même appli fermée." };
    }
    if (isIOS && !standalone) return { k: "installer", m: "Sur iPhone, les notifications marchent quand Jobolino est installée : dans Safari, touche Partager puis « Sur l'écran d'accueil », et ouvre Jobolino depuis son icône." };
    if (!pushOK) return { k: "non", m: "Ce navigateur ne sait pas recevoir de notifications. Sur iPhone, installe Jobolino sur l'écran d'accueil (iOS 16.4 ou plus récent)." };
    if (Notification.permission === "denied") return { k: "refuse", m: isIOS ? "Les notifications sont bloquées : Réglages de l'iPhone › Notifications › Jobolino › Autoriser." : "Les notifications sont bloquées pour ce site dans les réglages du navigateur." };
    const sub = await currentSub();
    if (sub && ls.get("notifOn", false) && Notification.permission === "granted") return { k: "on", m: "Activées sur cet appareil." };
    return { k: "off", m: "Touche le bouton pour que Jobolino te prévienne, même appli fermée." };
  }
  async function activer() {
    const s = supa(); if (!s) throw new Error("Connecte-toi d'abord.");
    if (window.JB_NATIVE) return activerNatif(s);
    const perm = await Notification.requestPermission();
    if (perm !== "granted") throw new Error(isIOS ? "Autorise les notifications quand l'iPhone le demande (ou dans Réglages › Notifications › Jobolino)." : "Autorise les notifications pour continuer.");
    const { data: key, error } = await s.sb.rpc("push_public_key");
    if (error || !key) throw new Error("Le serveur des notifications n'est pas encore branché. Il reste une étape à faire dans Supabase (voir NOTIFICATIONS.md).");
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub) { const k = sub.options && sub.options.applicationServerKey; if (k && btoa(String.fromCharCode(...new Uint8Array(k))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") !== key) { await sub.unsubscribe(); sub = null; } }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(key) });
    await enregistrer(sub);
    ls.set("notifOn", true); hasSubs = true; lastHash = ""; await syncNow();
  }
  async function activerNatif(s) {
    const P = window.JBPush; if (!P) throw new Error("Sur Android, les notifications arrivent avec une prochaine version.");
    let perm = await P.permission();
    if (perm !== "granted" && perm !== "denied") perm = await P.demander();
    if (perm !== "granted") throw new Error("Autorise les notifications : Réglages de l'iPhone › Notifications › Jobolino › Autoriser.");
    const t = await P.jeton(), ancien = ls.get("notifJeton", "");
    if (ancien && ancien !== t) await s.sb.from("push_subs").delete().eq("endpoint", "ios:" + ancien);
    await enregistrer(subNatif(t));
    ls.set("notifJeton", t); ls.set("notifOn", true); ls.set("notifCoupe", false); hasSubs = true; lastHash = ""; await syncNow();
  }
  // appli iPhone : à l'ouverture, on réinscrit le téléphone (le jeton peut changer). La 1re proposition vient plus tard (proposer)
  async function natifAuDemarrage() {
    const P = window.JBPush; if (!P) return;
    await window.jobelloReady; const s = supa(); if (!s) return;
    const perm = await P.permission();
    // autorisé sur l'iPhone et pas coupé dans Jobolino : on (ré)inscrit le téléphone, même si l'essai précédent avait échoué
    if (perm === "granted" && (ls.get("notifOn", false) || !ls.get("notifCoupe", false))) return activerNatif(s);
  }
  // La fenêtre de l'iPhone ne se montre qu'une fois : on attend une 1re candidature et un écran libre, et on explique d'abord.
  async function proposer() {
    const P = window.JBPush, s = supa();
    if (!P || !s || !state.loaded || !(state.cands || []).length || ls.get("notifPropose", false)) return;
    const occupe = () => document.querySelector(".overlay:not([hidden]),.jb-ov,.gt-ov,.nt-ov,.cp-ov,.sw-ov,.pj-ov,.en-ov,.co-ov,.dv-ov,[aria-modal=true]");
    const plusLoin = () => { clearTimeout(timerP); timerP = setTimeout(() => proposer().catch(() => {}), 4000); };
    if (occupe()) return plusLoin();
    if (!String(await P.permission()).startsWith("prompt")) return;
    if (occupe()) return plusLoin();
    const ov = document.createElement("div"); ov.className = "nt-ov";
    ov.innerHTML = `<div class="nt" role="dialog" aria-modal="true" aria-label="Notifications"><div class="nt-hd"><h2>Je te préviens ?</h2><p>Jobolino peut t'avertir quand il faut relancer une société ou préparer un entretien, même appli fermée.</p></div><div class="nt-bd"><button type="button" class="nt-big" data-p="oui">Oui, me prévenir</button><button type="button" class="ghost" data-p="non">Plus tard</button><p class="nt-msg">Ton iPhone te demandera de confirmer. Tu peux changer d'avis dans les Réglages.</p></div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-p]"); if (!b) return;
      ls.set("notifPropose", true); ov.remove();
      if (b.dataset.p === "oui") { try { await activerNatif(s); } catch (x) {} majCloche(); }
    });
  }
  async function enregistrer(sub) {
    const s = supa(); if (!s || !sub) return;
    const { error } = await s.sb.rpc("push_register", { p_app: APP, p_endpoint: sub.endpoint, p_sub: sub.toJSON(), p_prefs: prefs(), p_appareil: appareil() });
    if (error) throw new Error("Enregistrement impossible : " + error.message);
  }
  async function couper() {
    const s = supa(), sub = await currentSub();
    // les deux en même temps : l'abonnement de l'appareil part même si la base ne répond pas
    if (sub) await Promise.all([s && s.sb.from("push_subs").delete().eq("endpoint", sub.endpoint), sub.unsubscribe().catch(() => {})]);
    ls.set("notifOn", false); ls.set("notifJeton", ""); ls.set("notifCoupe", true); hasSubs = null;
  }
  // « Mode discret » : la liste des rappels repart, et le serveur le sait pour ses propres notifications
  window.jobelloDiscret = async (v) => {
    ls.set("notifDiscret", !!v); lastHash = ""; programmer();
    if (state.db) saveProfil({ notifDiscret: !!v }, v ? "Mode discret activé" : "Mode discret désactivé");
    try { const sub = await currentSub(); if (sub) await enregistrer(sub); } catch (e) {}
  };
  window.jbNotifsCouper = couper; // déconnexion et suppression du compte (sync.js)
  // l'abonnement d'un appareil peut changer tout seul : on le remet à jour à chaque ouverture
  addEventListener("load", () => setTimeout(async () => { try { if (window.JB_NATIVE) await natifAuDemarrage(); else if (ls.get("notifOn", false) && Notification.permission === "granted") { await window.jobelloReady; const sub = await currentSub(); if (sub) await enregistrer(sub); } } catch (e) {} majCloche(); }, 3000));

  /* ---------- Écran « Notifications » ---------- */
  const css = `
  .nt-ov{position:fixed;inset:0;z-index:9998;background:rgba(14,31,43,.38);display:flex;align-items:flex-end;justify-content:center;animation:nt-f .2s ease}
  @media (min-width:700px){.nt-ov{align-items:center}}
  @keyframes nt-f{from{opacity:0}}@keyframes nt-u{from{transform:translateY(30px);opacity:.5}}
  .nt{background:var(--bg);color:var(--fg);width:100%;max-width:520px;max-height:92vh;overflow:auto;border-radius:18px 18px 0 0;padding:0 0 calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 40px rgba(14,31,43,.25);animation:nt-u .25s ease;font-family:var(--body)}
  @media (min-width:700px){.nt{border-radius:18px}}
  .nt-hd{background:var(--hero);color:var(--hero-fg,#fff);padding:22px 20px 18px;border-radius:18px 18px 0 0;position:relative}
  .nt-hd h2{margin:0;font-family:var(--display);font-size:1.375rem}.nt-hd p{margin:4px 0 0;opacity:.92;font-size:.875rem}
  .nt-x{position:absolute;right:12px;top:12px;width:34px;height:34px;border-radius:50%;border:0;background:rgba(255,255,255,.25);color:#fff;font-size:1.1rem;padding:0}
  .nt-bd{padding:14px 16px;display:flex;flex-direction:column;gap:12px}
  .nt-st{background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:10px}
  .nt-st p{margin:0;font-size:.875rem}.nt-st.on{border-color:color-mix(in srgb,var(--s-offer) 45%,var(--line));background:color-mix(in srgb,var(--s-offer) 9%,var(--surface))}
  .nt-st.warn{background:var(--warn-bg);color:var(--warn-fg);border-color:transparent}
  .nt-big{font-weight:700;padding:13px;border-radius:999px;border:0;background:var(--accent);color:var(--accent-ink);width:100%;font-size:1rem}
  .nt-row2{display:flex;gap:8px;flex-wrap:wrap}.nt-row2 button{flex:1}
  .nt-g{font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:6px 4px -4px}
  .nt-list{background:var(--surface);border:1px solid var(--line);border-radius:18px;overflow:hidden}
  .nt-it{display:flex;align-items:center;gap:12px;padding:12px 14px;cursor:pointer}.nt-it+.nt-it{border-top:1px solid var(--line)}
  .nt-ic{flex:none;width:38px;height:38px;border-radius:12px;display:grid;place-items:center;font-size:1.125rem;background:color-mix(in srgb,var(--c) 16%,var(--surface))}
  .nt-tx{flex:1;min-width:0}.nt-tx b{display:block;font-size:1rem}.nt-tx span{display:block;color:var(--muted);font-size:.8125rem;line-height:1.35}
  .nt-sw{flex:none;position:relative;width:50px;height:30px}.nt-sw input{position:absolute;opacity:0;inset:0;margin:0;cursor:pointer}
  .nt-sw i{position:absolute;inset:0;border-radius:999px;background:var(--line);transition:.2s}.nt-sw i:after{content:"";position:absolute;left:3px;top:3px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:.2s}
  .nt-sw input:checked+i{background:var(--c)}.nt-sw input:checked+i:after{transform:translateX(20px)}
  .nt-hr{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px}.nt-hr select{width:auto;flex:none;font:inherit;padding:6px 10px;border-radius:12px;border:1px solid var(--line);background:var(--surface-2);color:var(--fg)}
  .nt-nx{display:flex;flex-direction:column;gap:2px;padding:10px 14px}.nt-nx+.nt-nx{border-top:1px solid var(--line)}.nt-nx small{color:var(--muted)}
  .nt-msg{font-size:.875rem;min-height:1.1em;text-align:center;color:var(--muted)}
  .nt-bell{position:relative}.nt-bell .nt-dot{position:absolute;top:8px;right:9px;width:9px;height:9px;border-radius:50%;background:var(--sun,#b8f28a);box-shadow:0 0 0 2px rgba(255,255,255,.6)}
  .visio-box .cal-zone{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.cal-alerte{margin:0}
  `;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  const quand = (iso) => { const d = new Date(iso), j = d.toISOString ? todayISO() : ""; const day = (() => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); })(); const lab = day === j ? "Aujourd'hui" : day === addDays(j, 1) ? "Demain" : d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short" }); return `${lab.charAt(0).toUpperCase() + lab.slice(1)} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ")}`; };

  window.jobelloNotifs = async function () {
    document.querySelectorAll(".jb-ov").forEach((x) => x.remove());
    if (document.querySelector(".nt-ov")) return;
    const ov = document.createElement("div"); ov.className = "nt-ov"; document.body.appendChild(ov);
    const esc0 = (e) => { if (e.key === "Escape") close(); };
    const close = () => { ov.remove(); removeEventListener("keydown", esc0); majCloche(); };
    addEventListener("keydown", esc0); // Échap, et le bouton retour d'Android (native.js envoie Échap)
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    const draw = async (msg) => {
      const e = await etat(), p = prefs(), H = heure(), on = e.k === "on";
      const futurs = planifier().filter((x) => p[x.kind]).slice(0, 4);
      let groupe = "";
      ov.innerHTML = `<div class="nt" role="dialog" aria-label="Notifications"><div class="nt-hd"><button type="button" class="nt-x" aria-label="Fermer">✕</button><h2>Notifications</h2><p>Jobolino te prévient au bon moment. Tu choisis quoi.</p></div><div class="nt-bd">
        <div class="nt-st ${on ? "on" : e.k === "off" ? "" : "warn"}"><p>${on ? "✅ " : ""}${esc(e.m)}</p>
          ${e.k === "off" ? `<button type="button" class="nt-big" data-nt="on">Activer les notifications</button>` : ""}
          ${on ? `<div class="nt-row2"><button type="button" class="small" data-nt="test">M'envoyer un essai</button><button type="button" class="small ghost" data-nt="off">Couper sur cet appareil</button></div>` : ""}</div>
        <div class="nt-msg" id="nt-msg">${esc(msg || "")}</div>
        ${KINDS.map((x) => `${x.g !== groupe ? `${groupe ? "</div>" : ""}<div class="nt-g">${(groupe = x.g)}</div><div class="nt-list">` : ""}<label class="nt-it" style="--c:${x.c}"><span class="nt-ic">${x.ic}</span><span class="nt-tx"><b>${esc(x.t)}</b><span>${esc(x.d)}</span></span><span class="nt-sw"><input type="checkbox" data-k="${x.k}" ${p[x.k] ? "checked" : ""} aria-label="${esc(x.t)}"><i></i></span></label>`).join("")}</div>
        <div class="nt-g">Réglages</div><div class="nt-list"><div class="nt-hr"><span class="nt-tx"><b>Heure des rappels du matin</b><span>Envois, dossiers, relances, remerciements</span></span><select id="nt-h">${["07:00", "07:30", "08:00", "08:30", "09:00", "09:30", "10:00", "11:00", "12:00", "13:30", "18:00"].map((v) => `<option ${v === H ? "selected" : ""} value="${v}">${hh(v)}</option>`).join("")}</select></div></div>
        ${futurs.length ? `<div class="nt-g">Prochains rappels</div><div class="nt-list">${futurs.map((x) => `<div class="nt-nx"><small>${esc(quand(x.send_at))}</small><b>${esc(x.title)}</b></div>`).join("")}</div>` : ""}
      </div></div>`;
      ov.querySelector(".nt-x").onclick = close;
      ov.querySelectorAll("[data-k]").forEach((i) => (i.onchange = async () => {
        const q = ls.get("notifPrefs", {}); q[i.dataset.k] = i.checked; ls.set("notifPrefs", q);
        try { if (ls.get("notifOn", false)) await enregistrer(await currentSub()); } catch (x) {}
        await draw(i.checked ? "C'est noté, tu recevras celle-ci." : "C'est noté, plus de notification de ce type.");
      }));
      ov.querySelector("#nt-h").onchange = async (ev) => { ls.set("notifHeure", ev.target.value); lastHash = ""; await syncNow().catch(() => {}); await draw("Rappels du matin à " + hh(ev.target.value) + "."); };
      ov.querySelectorAll("[data-nt]").forEach((b) => (b.onclick = async () => {
        const m = ov.querySelector("#nt-msg"); b.disabled = true;
        try {
          if (b.dataset.nt === "on") { m.textContent = "Activation…"; await activer(); await draw("C'est activé ! Touche « M'envoyer un essai » pour vérifier."); }
          if (b.dataset.nt === "off") { await couper(); await draw("Notifications coupées sur cet appareil."); }
          if (b.dataset.nt === "test") { const s = supa(); const { error } = await s.sb.rpc("push_test", { p_app: APP, p_title: "Jobolino est prêt à te prévenir 🎉", p_body: "Les notifications marchent sur cet appareil." }); if (error) throw new Error(error.message); m.textContent = "Essai envoyé : il arrive dans la minute."; b.disabled = false; }
        } catch (x) { m.style.color = "var(--t-refused)"; m.textContent = x.message || String(x); b.disabled = false; }
      }));
    };
    await draw();
  };

  // cloche dans l'en-tête de l'accueil (un point rose tant que rien n'est activé)
  async function majCloche() { const d = document.querySelector(".nt-bell .nt-dot"); if (d) d.hidden = (await etat()).k === "on" || ls.get("notifVu", false); }
  addEventListener("DOMContentLoaded", ajouterCloche); if (document.readyState !== "loading") ajouterCloche();
  function ajouterCloche() {
    if (window.JB_NATIVE && !window.JBPush) return; // Android : pas encore de notifications, pas de cloche
    const a = document.querySelector(".home-head .home-acts"); if (!a || a.querySelector(".nt-bell")) return;
    const b = document.createElement("button"); b.type = "button"; b.className = "icon-btn nt-bell"; b.setAttribute("aria-label", "Notifications"); b.title = "Notifications";
    b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span class="nt-dot" hidden></span>';
    b.onclick = () => { ls.set("notifVu", true); window.jobelloNotifs(); };
    a.prepend(b); majCloche();
  }

  /* ---------- Ajouter un entretien au calendrier ----------
     Aucune permission : soit le lien « nouvel événement » de Google Agenda, soit un fichier .ics (iPhone, Outlook…).
     c.calendrier garde ce qui a été envoyé : même identifiant (UID) pour le même entretien, SEQUENCE qui monte, pour que
     la mise à jour et le retrait visent le rendez-vous déjà posé. Google Agenda ne permet ni l'un ni l'autre par un lien :
     on le dit et on ouvre le jour de l'ancien rendez-vous. */
  let fnOK = false, fnIcs = 1; // fnIcs 2 : la fonction serveur sait lire uid, seq, debut, fin, methode
  fetch(FN, { cache: "no-store" }).then((r) => { fnOK = r.ok; return r.json(); }).then((j) => { fnIcs = (j && j.ics) || 1; }).catch(() => {});
  const CHOIX = "calendrier.choix", NOMS = { google: "Google Agenda", autre: "Autre calendrier (iPhone, Outlook…)" };
  const choixCal = () => { try { return NOMS[localStorage.getItem(CHOIX)] ? localStorage.getItem(CHOIX) : ""; } catch (e) { return ""; } };
  const heureCal = (h) => { const m = /^(\d{1,2}):(\d{2})/.exec(h || ""); return m ? m[1].padStart(2, "0") + ":" + m[2] : ""; };
  const ouCal = (c) => c.lienVisio || c.lieuEntretien || "";
  const utc = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  // début et fin (1 h) : l'heure saisie est celle de l'appareil (« heure de chez toi »), envoyée en UTC ; sans heure : la journée
  const bornes = (date, heure) => {
    if (heure) { const x = new Date(date + "T" + heure + ":00"); return { debut: utc(x), fin: utc(new Date(x.getTime() + 3600000)) }; }
    return { debut: date.replace(/-/g, ""), fin: addDays(date, 1).replace(/-/g, "") };
  };
  // « Siège MAZARS » : la société est retirée du lieu sans tenir compte de la casse ni des accents
  const sansSociete = (lieu, soc) => {
    const l = String(lieu || "").normalize("NFC"), nu = (x) => Array.from(x, (ch) => ch.normalize("NFD")[0].toLowerCase()), L = Array.from(l), a = nu(l), b = nu(String(soc || "").normalize("NFC").trim());
    if (!b.length) return l;
    for (let i = 0; i + b.length <= a.length; i++) if (b.every((ch, k) => a[i + k] === ch)) { L.splice(i, b.length); a.splice(i, b.length); i--; }
    return L.join("").replace(/\s{2,}/g, " ").replace(/^[\s,·-]+|[\s,·-]+$/g, "");
  };
  const calInfo = (c) => {
    const discret = !!ls.get("notifDiscret", false); // « Mode discret » : un agenda se lit aussi au bureau
    const ty = typeOf(c), e = c.entreprise || "", date = c.dateEntretien, heure = heureCal(c.heureEntretien), lien = safeUrl(c.lienVisio);
    const T = visioNom(lien) === "Teams" ? teamsIds(c, lien) : null;
    if (discret) return { date, heure, ...bornes(date, heure), discret, titre: "Rendez-vous", lien, lieu: lien || sansSociete(c.lieuEntretien, e),
      notes: [lien && "Rejoindre la réunion : " + lien, T && T.id && "ID de réunion Teams : " + T.id, T && T.code && "Code secret : " + T.code].filter(Boolean).join("\n") };
    return { date, heure, ...bornes(date, heure), titre: `Entretien ${ty.adj ? ty.adj + " " : ""}chez ${e}`.trim(), lieu: lien || c.lieuEntretien || "", lien,
      notes: [c.poste && "Poste : " + c.poste, e && "Société : " + e, c.avecQui && "Avec : " + c.avecQui, c.typeEntretien && "Type : " + c.typeEntretien, lien && "Rejoindre la réunion : " + lien,
        T && T.id && "ID de réunion Teams : " + T.id, T && T.code && "Code secret : " + T.code, "Ta préparation est dans Jobolino."].filter(Boolean).join("\n") };
  };
  // une ligne .ics fait au plus 75 octets ; la suite commence par une espace (sans couper un caractère en deux)
  const plier = (ligne) => {
    let out = "", n = 0;
    for (const ch of ligne) {
      const p = ch.codePointAt(0), o = p < 128 ? 1 : p < 2048 ? 2 : p < 65536 ? 3 : 4;
      if (n + o > 75) { out += "\r\n "; n = 1; }
      out += ch; n += o;
    }
    return out;
  };
  function icsLocal(i, ev) {
    const e = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
    const jour = i.debut.length === 8 ? ";VALUE=DATE" : "";
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Jobello//FR", "CALSCALE:GREGORIAN", "METHOD:" + (ev.annule ? "CANCEL" : "PUBLISH"), "BEGIN:VEVENT",
      "UID:" + ev.uid, "SEQUENCE:" + ev.seq, "DTSTAMP:" + utc(new Date()), `DTSTART${jour}:${i.debut}`, `DTEND${jour}:${i.fin}`,
      "STATUS:" + (ev.annule ? "CANCELLED" : "CONFIRMED"), "SUMMARY:" + e(i.titre), i.lieu && "LOCATION:" + e(i.lieu), i.lien && "URL:" + i.lien.replace(/\s/g, ""), i.notes && "DESCRIPTION:" + e(i.notes),
      ...(!ev.annule && !jour ? ["BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + (i.discret ? "Rendez-vous" : "Entretien") + " dans 1 heure", "TRIGGER:-PT1H", "END:VALARM"] : []),
      "END:VEVENT", "END:VCALENDAR"].filter(Boolean).map(plier).join("\r\n") + "\r\n";
  }
  const googleUrl = (i) => "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: i.titre, dates: i.debut + "/" + i.fin, details: i.notes, location: i.lieu }).toString();
  const googleJour = (date) => "https://calendar.google.com/calendar/r/day/" + date.split("-").map(Number).join("/");

  // le rendez-vous noté est-il celui d'un entretien déjà tenu (date passée, ou rangé dans « Mes entretiens ») ?
  const calPasse = (c) => { const d = c.calendrier.dateVue, t = todayISO(); return !d || d < t || (d <= t && (c.entretiens || []).some((r) => r.date === d)); };
  // "" rien de posé (ou entretien passé), "ok" à jour, "maj" à mettre à jour, "retirer" annulé
  function calEtat(c) {
    const k = c && c.calendrier; if (!k || k.annule || calPasse(c)) return "";
    if (!c.dateEntretien || c.statut === "refus" || c.statut === "abandon") return "retirer";
    return c.dateEntretien !== k.dateVue || heureCal(c.heureEntretien) !== (k.heureVue || "") || ouCal(c) !== (k.ouVu || "") ? "maj" : "ok";
  }
  // l'identifiant et le numéro de version du prochain envoi
  function calSuivant(c) {
    const k = c.calendrier, d = c.dateEntretien;
    if (k && k.uid && (!calPasse(c) || (k.dateVue === d && !(c.entretiens || []).some((r) => r.date === d)))) return { uid: k.uid, seq: (k.seq || 0) + 1 };
    let uid = `${c.id || "n" + Date.now()}-t${(c.entretiens || []).length + 1}@jobello`;
    if (k && k.uid === uid) uid = uid.replace("@", "-" + d.replace(/-/g, "") + "@");
    return { uid, seq: 0 };
  }
  function livrerIcs(i, ev, c) {
    const ouvrirUrl = (q) => { const u = FN + "?ics=1&" + new URLSearchParams(Object.entries(q).filter(([, v]) => v !== "" && v != null)).toString(); const w = window.open(u, "_blank"); if (!w) location.href = u; };
    const q = { date: i.date, heure: i.heure, debut: i.debut, fin: i.fin, titre: i.titre, lieu: i.lieu, notes: i.notes, lien: i.lien, id: c.id, uid: ev.uid, seq: String(ev.seq), methode: ev.annule ? "CANCEL" : "" };
    if (fnOK && fnIcs >= 2) return ouvrirUrl(q);
    // fonction serveur pas encore à jour : sur iPhone, un premier ajout passe par elle comme avant (avec son identifiant à elle)
    if (fnOK && !ev.seq && !ev.annule && (window.JB_NATIVE || /iPhone|iPad|iPod/.test(navigator.userAgent))) { ev.uid = `${String(c.id).replace(/[^\w-]/g, "")}-${i.date.replace(/-/g, "")}${i.heure.replace(":", "")}@jobello`; return ouvrirUrl(q); }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([icsLocal(i, ev)], { type: "text/calendar" })); a.download = i.discret ? "rendez-vous.ics" : `entretien-${(c.entreprise || "jobello").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`; document.body.appendChild(a); a.click(); a.remove();
  }
  // note ce qui est parti sur la fiche, sans enregistrer au passage une saisie en cours
  function calNoter(c, k) {
    c.calendrier = k;
    const st = c.id && state.cands.find((x) => x.id === c.id); if (!st) return;
    const s = structuredClone(st); noterBase(s); s.calendrier = k; st.calendrier = k; saveCand(s, { silencieux: true });
  }
  function ajouterAuCalendrier(c, via) {
    if (!c.dateEntretien) return;
    const i = calInfo(c), ev = calSuivant(c);
    if (via === "google") { const u = googleUrl(i); const w = window.open(u, "_blank"); if (!w) location.href = u; }
    else livrerIcs(i, ev, c);
    calNoter(c, { uid: ev.uid, seq: ev.seq, via, ajouteLe: todayISO(), dateVue: c.dateEntretien, heureVue: i.heure, ouVu: ouCal(c), titre: i.titre });
  }
  function retirerDuCalendrier(c) {
    const k = c.calendrier; if (!k) return;
    const seq = (k.seq || 0) + 1;
    if (k.via === "google") { const u = googleJour(k.dateVue); const w = window.open(u, "_blank"); if (!w) location.href = u; toast("Google Agenda est ouvert à ce jour : supprime le rendez-vous."); }
    else livrerIcs({ date: k.dateVue, heure: k.heureVue || "", ...bornes(k.dateVue, k.heureVue), titre: k.titre || "Entretien chez " + (c.entreprise || ""), lieu: "", lien: "", notes: "Entretien annulé." }, { uid: k.uid, seq, annule: true }, c);
    calNoter(c, { ...k, seq, annule: true });
  }
  // fiche supprimée : son rendez-vous à venir est encore dans le calendrier (index.html, supprimerCand)
  // fiche supprimée : ses rappels sont retirés du serveur tout de suite, sans attendre 2,5 s (l'appli peut être fermée aussitôt)
  window.jbRappelsMaintenant = () => { clearTimeout(timer); timer = 0; return syncNow().catch(() => {}); };
  window.jbCalActif = (c) => !!(c && c.calendrier && !c.calendrier.annule && !calPasse(c));
  window.jbCalRetirer = (c) => retirerDuCalendrier(c);
  const calBouton = (c, act, texte, classe) => `<button type="button" class="small ${classe}" data-cal="${esc(c.id || "")}" data-cal-act="${act}">${texte}</button>`;
  const calChoisi = (c) => choixCal() ? `<span class="small muted cal-choisi">${esc(NOMS[choixCal()].replace(/ \(.*/, ""))} · <button type="button" class="linkish" data-cal="${esc(c.id || "")}" data-cal-act="changer">changer</button></span>` : "";
  window.jbCalAlerte = function (c) {
    const e = calEtat(c); if (e !== "maj" && e !== "retirer") return "";
    const k = c.calendrier, g = k.via === "google", le = esc(fmt(k.dateVue, { day: "numeric", month: "long" }));
    return `<div class="tip cal-alerte" role="status"><b>${e === "maj" ? "L'entretien a changé : mettre à jour le calendrier" : "Entretien annulé : il est encore dans ton calendrier"}</b>${g && e === "maj" ? `<span class="small" style="display:block">Google Agenda crée un nouveau rendez-vous : <a href="${esc(googleJour(k.dateVue))}" target="_blank" rel="noopener">supprime l'ancien du ${le}</a>.</span>` : ""}
      <div class="row" style="margin-top:6px">${e === "maj" ? calBouton(c, "", "📅 Ajouter au calendrier", "primary") : calBouton(c, "retirer", "Retirer du calendrier", "primary")}</div></div>`;
  };
  const _visioBox = visioBox;
  visioBox = function (c) {
    const h = _visioBox(c); if (!h || !c || !c.dateEntretien) return h;
    const e = calEtat(c);
    return e === "maj" || e === "retirer" ? h : h.replace(/<\/div>\s*$/, `<div class="cal-zone">${calBouton(c, "", "📅 Ajouter au calendrier", "nt-cal")} ${calChoisi(c)}</div></div>`);
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-cal]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const c = (editing && (editing.id || "") === b.dataset.cal ? editing : null) || state.cands.find((x) => x.id === b.dataset.cal); if (!c) return;
    const act = b.dataset.calAct, zone = b.closest(".cal-zone, .cal-alerte");
    if (act === "retirer") { retirerDuCalendrier(c); if (zone) zone.remove(); return; }
    if (act === "google" || act === "autre") { try { localStorage.setItem(CHOIX, act); } catch (x) {} }
    const via = act === "google" || act === "autre" ? act : act === "changer" ? "" : choixCal();
    if (!via) { // la 1re fois (ou « changer ») : deux boutons à la place
      zone.querySelectorAll("[data-cal], .cal-choisi").forEach((x) => (x.hidden = true));
      zone.insertAdjacentHTML("beforeend", `<div class="row cal-choix" style="margin-top:6px">${calBouton(c, "google", NOMS.google, "primary")}${calBouton(c, "autre", NOMS.autre, "")}</div>`);
      return;
    }
    ajouterAuCalendrier(c, via);
    if (!zone) return;
    if (zone.classList.contains("cal-alerte")) { const s = zone.parentNode.querySelector(".visio-box"); zone.remove(); if (s && !s.querySelector(".cal-zone")) s.insertAdjacentHTML("beforeend", `<div class="cal-zone">${calBouton(c, "", "📅 Ajouter au calendrier", "nt-cal")} ${calChoisi(c)}</div>`); }
    else zone.innerHTML = `${calBouton(c, "", "📅 Ajouter au calendrier", "nt-cal")} ${calChoisi(c)}`;
  }, true);
  window.jbCal = { info: calInfo, ics: icsLocal, google: googleUrl, etat: calEtat, suivant: calSuivant }; // pour les essais

  /* ---------- Ouvrir la bonne candidature quand on touche une notification ---------- */
  function ouvrir(url) {
    let u; try { u = new URL(url, location.href); } catch (e) { return; }
    const id = u.searchParams.get("ouvrir");
    if (u.searchParams.has("coachplus")) { let n = 0; const go = () => { if (state.loaded && window.jobelloCoachPlusOffre) window.jobelloCoachPlusOffre(); else if (n++ < 40) setTimeout(go, 250); }; return go(); }
    if (!id) { if (u.hash) location.hash = u.hash; return; }
    let n = 0; const go = () => { const c = state.loaded && state.cands.find((x) => x.id === id); if (c) ouvrirSansEcraser(() => { location.hash = "#accueil"; openCand(id, u.searchParams.get("tache") || undefined); }, `À voir : ${c.entreprise || c.poste || "ta candidature"}`); else if (n++ < 40) setTimeout(go, 250); };
    go();
  }
  if (new URLSearchParams(location.search).has("ouvrir")) { const u = location.href; try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {} ouvrir(u); }
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.type === "jobello-ouvrir") ouvrir(e.data.url); });
  // appli iPhone : notification touchée (native.js)
  window.jobelloOuvrir = ouvrir;
  if (window.jobelloOuvrirPlusTard) { const u = window.jobelloOuvrirPlusTard; window.jobelloOuvrirPlusTard = null; ouvrir(u); }
})();
