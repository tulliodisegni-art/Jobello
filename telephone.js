/* Le téléphone fait la candidature quand l'ordinateur n'est pas là (26/12/2026). Appli iPhone / Android seulement, et
   seulement après un toucher sur « La faire maintenant sur ce téléphone », appli ouverte à l'écran.
   Mêmes routes /chrome/prendre et /chrome/pas, même boucle (extension-chrome/agent.js) et mêmes lecture et gestes
   (extension-chrome/page.js) que l'extension : le serveur décide de tout. La page de l'employeur s'ouvre dans une vue web
   à part, VISIBLE (module natif AgentPage : ios/App/App/AgentPage.swift, android …/AgentPagePlugin.java).
   Appli quittée : arrêt, la candidature reste « navigateur ». « Prendre la main » : la personne finit, l'agent s'arrête. */
(function () {
  const Cap = window.Capacitor;
  // « JB_AGENT_PAGE » : remplaçant posé par l'essai (agents-serveur/test/essai-telephone.mjs)
  const P = window.JB_AGENT_PAGE || (Cap && Cap.isNativePlatform && Cap.isNativePlatform() && Cap.isPluginAvailable && Cap.isPluginAvailable("AgentPage")
    ? (Cap.Plugins.AgentPage || Cap.registerPlugin("AgentPage")) : null);
  if (!P) return;
  const SERVEUR = window.JB_SERVEUR || "https://jobolino-agents.fly.dev";
  const MODULES = window.JB_MODULES || "./extension-chrome/";
  const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const dire = (t) => { try { toast(t); } catch {} };
  const redessiner = () => { try { window.jobelloDirectMaj?.(); } catch {} };

  // ce qui tourne dans la page : les trois fonctions de page.js, plus le pont avec le module natif
  const script = (page) => `(() => {
    "use strict";
    if (window.jbAppel) return;
    const jb = { lire: ${page.jbLire}, signaux: ${page.jbSignaux}, agir: ${page.jbAgir}, annonce: ${page.jbAnnonce},
      adresse: () => location.href,
      voir: (ref) => { const e = document.querySelector('[data-jb-ref="' + String(ref).replace(/[^a-z0-9-]/gi, "") + '"]'); if (e) e.scrollIntoView({ block: "center" }); } };
    window.jbAppel = async (f, a) => JSON.stringify((await jb[f](...JSON.parse(a))) ?? null);
    const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const android = window.jbNative;
    if (android) {
      android.onmessage = async (e) => {
        const m = JSON.parse(e.data);
        try { android.postMessage(JSON.stringify({ n: m.n, v: await window.jbAppel(m.f, m.a) })); }
        catch (x) { android.postMessage(JSON.stringify({ n: m.n, e: String(x && x.message || x) })); }
      };
      android.postMessage(JSON.stringify({ bonjour: id }));
    } else window.webkit.messageHandlers.jbAgent.postMessage({ bonjour: id });
  })();`;

  let course = null; // la candidature en cours sur ce téléphone
  const erreur = () => Object.assign(new Error(course && course.prise ? "prise en main" : "page fermée"), { ferme: true });

  async function api(route, corps) {
    const c = course; // gardée : l'appel peut finir après la boucle
    const s = window.jobelloSupa && window.jobelloSupa();
    const jeton = s && (await s.sb.auth.getSession()).data?.session?.access_token;
    if (!jeton) throw new Error("déconnecté");
    // la personne a pris la main : la boucle ne doit jamais remettre la candidature à un autre navigateur
    if (c.prise && corps.abandon) corps = { ...corps, abandon: false, main: true };
    const r = await fetch(SERVEUR + "/chrome/" + route, { method: "POST", keepalive: !!(corps.abandon || corps.main), headers: { authorization: "Bearer " + jeton, "content-type": "application/json" }, body: JSON.stringify({ ...corps, client: "telephone" }) });
    if (!r.ok) throw new Error("serveur " + r.status);
    const o = await r.json();
    if (route === "pas" && corps.page) c.clic = false; // le serveur a vu la page d'après le clic : avant, fermer = « peut-être partie »
    if (route === "prendre") { c.envoiId = o.envoiId; c.pris = !!o.envoiId; c.entreprise = o.entreprise || ""; }
    return o;
  }

  function navigateur(page) {
    const { SANS_ROBOT, CADRES_IGNORES, jbAgir } = page;
    let cadres = new Map(); // préfixe des références → cadre
    const verifier = () => { if (course.arret) throw erreur(); };
    const etat = async () => { verifier(); try { return await P.etat(); } catch { throw erreur(); } };
    const appel = async (cadre, fonction, args) => {
      let t;
      const r = await Promise.race([P.appel({ cadre, fonction, args: JSON.stringify(args) }), new Promise((_, ko) => { t = setTimeout(() => ko(new Error("la page ne répond pas")), 20000); })]).finally(() => clearTimeout(t));
      return JSON.parse(r.valeur || "null");
    };
    const charger = async () => { for (let i = 0; i < 60; i++) { const e = await etat(); if (e.charge && e.cadres.length) return; await dormir(500); } };
    return {
      async ouvrir(url) {
        if (!/^https:\/\//i.test(url)) throw new Error("adresse refusée");
        verifier();
        try { await P.open({ url, titre: course.entreprise || "Candidature", script: script(page) }); }
        catch { course.sansPage = true; throw erreur(); }
        await charger(); await dormir(2500); verifier();
      },
      async lire() {
        const e = await etat(), url = e.url || "", p = { url, titre: e.titre || "", cadres: [] };
        const signaux = { captcha: false, champsSensibles: { motDePasse: false, carte: false, code: false } };
        cadres = new Map();
        let interdit = false; try { interdit = SANS_ROBOT.test(new URL(url).hostname); } catch {}
        if (interdit || !/^https:/i.test(url)) return { page: p, signaux }; // le serveur arrête là
        let i = 0;
        for (const f of [...e.cadres].sort((a, b) => b.principal - a.principal)) {
          try {
            const adresse = await appel(f.id, "adresse", []);
            if (!adresse || adresse === "about:blank" || CADRES_IGNORES.test(adresse)) continue;
            const s = await appel(f.id, "signaux", []);
            signaux.captcha ||= s.captcha; for (const k in s.champsSensibles) signaux.champsSensibles[k] ||= s.champsSensibles[k];
            const prefixe = f.principal ? "e" : `c${++i}-`;
            const r = await appel(f.id, "lire", [prefixe]);
            cadres.set(prefixe, f.id);
            if (f.principal || r.elements.length || r.titres.length || r.texte.length > 20) p.cadres.push({ url: adresse, ...r });
          } catch {}
        }
        verifier();
        return { page: p, signaux };
      },
      async adresse() { return (await etat()).url || ""; },
      async agir(a, fichiers) {
        verifier();
        if (a.nom === "attendre") { await dormir(Math.min(8000, Math.max(1000, (+a.entree.secondes || 3) * 1000))); verifier(); return "attendu"; }
        const prefixe = (String(a.entree.ref).match(/^(e|c\d+-)/) || [])[1];
        if (!cadres.has(prefixe)) throw new Error("élément introuvable : relis la page");
        const cadre = cadres.get(prefixe);
        await appel(cadre, "voir", [a.entree.ref]).catch(() => {}); // la personne voit ce que fait l'agent
        verifier();
        if (a.nom === "cliquer") course.clic = true;
        const res = await appel(cadre, "agir", [a.nom, a.entree, fichiers[a.entree.fichier] || null, SANS_ROBOT.source]);
        if (a.nom === "cliquer") { await dormir(1000); await charger(); await dormir(1500); }
        return res;
      },
      async attendre(ms) { await dormir(ms); verifier(); },
      async fermer() { if (!course.prise) await P.close().catch(() => {}); }, // prise en main : la page reste à la personne
    };
  }

  // « fermee » (croix), « prise » (Prendre la main), « fond » (appli quittée) : le serveur est prévenu tout de suite
  function arreter(quoi) {
    if (lecture) { lecture.arret = true; if (quoi === "fond") P.close().catch(() => {}); return; }
    if (!course || course.arret) return;
    course.arret = true; course.prise = quoi === "prise"; course.quoi = quoi;
    if (quoi === "fond") P.close().catch(() => {});
    if (course.envoiId) api("pas", { envoiId: course.envoiId, resultats: [], ...(course.prise ? { main: true } : { abandon: true }), clic: !!course.clic }).catch(() => {});
  }
  P.addListener("fermee", () => arreter("fermee"));
  P.addListener("prise", () => arreter("prise"));
  const App = !window.JB_AGENT_PAGE && Cap.Plugins && (Cap.Plugins.App || Cap.registerPlugin("App"));
  if (App) App.addListener("pause", () => arreter("fond"));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") arreter("fond"); });

  async function lancer() {
    if (course || lecture || document.visibilityState === "hidden") return;
    course = { arret: false }; redessiner();
    try {
      // vieux WebView Android : on ne prend rien qu'on ne saurait pas faire
      if (!(await P.possible()).ok) return dire("Ce téléphone est trop ancien : mets à jour « Android System WebView ».");
      const [agent, page] = await Promise.all([import(MODULES + "agent.js"), import(MODULES + "page.js")]);
      const fin = await agent.faireCandidature(api, navigateur(page));
      if (course.prise) dire("À toi : finis sur le site, puis note-le dans « Mes agents ».");
      else if (course.sansPage) dire("La page n'a pas pu s'ouvrir. La candidature attend toujours.");
      else if (course.quoi) dire("Arrêté. La candidature reste dans « Mes agents ».");
      else if (fin) dire(fin.resultat === "envoyee" ? "Candidature envoyée ✓" : fin.resultat === "annulee" ? "Envoi annulé." : "L'agent s'est arrêté : regarde « Mes agents ».");
      else dire(course.pris ? "Connexion coupée. Regarde sa fiche dans un moment : elle dira où ça en est." : "Rien à faire pour l'instant (ton ordinateur s'en occupe peut-être).");
    } catch { dire("Impossible pour le moment. Vérifie ta connexion et réessaie."); }
    finally { course = null; redessiner(); }
  }

  /* 30/12/2026 (Tullio) : l'annonce d'un site qui refuse les serveurs (Workday…), lue ici pour les personnes sans ordinateur ni
     extension. Page ouverte à l'écran 15 secondes au plus, rien n'est cliqué ni rempli. Fermée par la personne : on n'insiste pas. */
  let lecture = null; const refusees = new Set();
  async function lireAnnonce(url, signal) {
    if (course || lecture || refusees.has(url) || document.visibilityState === "hidden" || !/^https:\/\//i.test(url || "")) return null;
    const l = (lecture = { arret: false }); let ouverte = false;
    try {
      const page = await import(MODULES + "page.js");
      if (page.SANS_ROBOT.test(new URL(url).hostname) || !(await P.possible()).ok) return null;
      await P.open({ url, titre: "Je lis l'annonce", script: script(page) }); ouverte = true;
      for (let i = 0; i < 15 && !l.arret && !(signal && signal.aborted); i++) {
        await dormir(1000);
        const e = await P.etat(), f = e.charge && e.cadres.find((x) => x.principal);
        if (!f) continue;
        if (!/^https:/i.test(e.url || "") || page.SANS_ROBOT.test(new URL(e.url).hostname)) return null;
        const r = await Promise.race([P.appel({ cadre: f.id, fonction: "annonce", args: "[]" }).catch(() => null), dormir(5000)]);
        const v = r && JSON.parse(r.valeur || "null"); if (v && v.description) return v;
      }
      return null;
    } catch { return null; }
    finally { if (l.arret) refusees.add(url); else if (ouverte) await P.close().catch(() => {}); lecture = null; }
  }
  window.jobelloTelephone = { lancer, lireAnnonce, enCours: () => !!course };
})();
