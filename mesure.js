/* Mesure d'audience anonyme (PostHog, serveurs en Europe).
   Sert à voir où les gens décrochent dans l'appli (inscription, premiers pas...).
   - 25/12/2026 4e passe : interrupteur « Mesure anonyme » dans Réglages (activée au départ, mesure d'audience exemptée de
     consentement : anonyme, sans cookie, pour l'éditeur seul). Décochée : rien n'est chargé ni envoyé. Seul ce refus est
     gardé sur l'appareil (clé « mesure.refus », qui reste après la déconnexion).
   - Pas d'enregistrement d'écran, pas de nom ni d'e-mail envoyés, pas de suivi entre sites.
   - Le propriétaire de l'appli n'est pas compté.
   - Si l'appli plante chez quelqu'un, l'erreur est envoyée (événement « plantage ») : Tullio reçoit une alerte sur QG.
   - Si l'ouverture ou une requête dépasse 3 s, un signal « chargement_lent » est envoyé (durée, type de réseau, serveur).
   Tant que POSTHOG_KEY est vide, ce fichier ne fait rien. */
(function () {
  var POSTHOG_KEY = "phc_y5cWoGTcpHRKDv9aSehcBT9c93CXSmsN2TqcGBN4W3wj";
  var APP = "jobolino";
  window.mesure = function () {};
  if (!POSTHOG_KEY) return;
  var CHOIX = "mesure.refus", charge = false; // sans préfixe jb : le refus reste après la déconnexion
  function accord() { try { return localStorage.getItem(CHOIX) !== "1"; } catch (e) { return false; } }
  function refusNavigateur() { return navigator.doNotTrack === "1" || window.doNotTrack === "1" || !!navigator.globalPrivacyControl; }
  window.jobelloMesure = {
    ok: accord, refusNavigateur: refusNavigateur,
    set: function (v) { try { if (v) localStorage.removeItem(CHOIX); else localStorage.setItem(CHOIX, "1"); } catch (e) {} if (v) demarrer(); }
  };
  demarrer();
  function demarrer() {
  if (charge || !accord() || refusNavigateur()) return;
  try { if (window.GATE_CFG && window.GATE_CFG.isOwner && window.GATE_CFG.isOwner()) return; } catch (e) {}
  charge = true;
  /* Aucune adresse envoyée ne garde son « # » ni ses paramètres sensibles : le retour de Google ou d'un lien reçu par mail
     porte les jetons de connexion dans l'adresse (#access_token=…&refresh_token=…), et PostHog peut se charger avant leur effacement. */
  var ADRESSE = /^(?:[a-z][a-z0-9+.-]*:\/\/|\/)\S*$/i;
  function sansSecret(u) {
    u = u.split("#")[0];
    var i = u.indexOf("?");
    if (i < 0) return u;
    var q = u.slice(i + 1).split("&").filter(function (p) {
      var n = p.split("=")[0];
      try { n = decodeURIComponent(n); } catch (e) {}
      return !/^(code|type)$|token/i.test(n);
    }).join("&");
    return u.slice(0, i) + (q ? "?" + q : "");
  }
  function nettoyer(v, n) {
    if (typeof v === "string") return ADRESSE.test(v) ? sansSecret(v) : v.replace(/[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, sansSecret);
    if (v && typeof v === "object" && !(v instanceof Date) && n < 8) for (var k in v) v[k] = nettoyer(v[k], n + 1);
    return v;
  }
  /* chargeur officiel PostHog */
  !function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="capture identify alias people.set people.set_once set_config register register_once unregister opt_out_capturing has_opted_out_capturing opt_in_capturing reset isFeatureEnabled onFeatureFlags getFeatureFlag getFeatureFlagPayload reloadFeatureFlags group updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures getActiveMatchingSurveys getSurveys onSessionId".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
  posthog.init(POSTHOG_KEY, {
    api_host: "https://eu.i.posthog.com",
    persistence: "memory",
    disable_session_recording: true,
    disable_surveys: true,
    capture_pageview: "history_change",
    capture_pageleave: true,
    autocapture: true,
    // 2e passe du 23/12/2026 : la mesure est anonyme, elle ne garde jamais le texte touché (noms de sociétés, contacts…)
    mask_all_text: true,
    mask_all_element_attributes: true,
    person_profiles: "never",
    capture_exceptions: true,
    before_send: function (ev) { return ev && accord() ? nettoyer(ev, 0) : null; }, // décochée en cours de route : plus rien ne part
    advanced_disable_flags: true, // cet appel (inutilisé ici) enverrait l'adresse de départ sans passer par before_send
    loaded: function (ph) { ph.register({ app: APP }); }
  });
  posthog.register({ app: APP });
  /* Pour marquer une étape importante : mesure("recette_ajoutee") */
  window.mesure = function (nom, infos) { if (!accord()) return; try { posthog.capture(nom, Object.assign({ app: APP }, infos || {})); } catch (e) {} };
  /* Plantages : erreurs JavaScript non rattrapées (5 au plus par ouverture de l'appli) */
  var plantages = 0;
  function plantage(message, source, ligne, pile) {
    message = String(message || "").slice(0, 300);
    if (!message || /^Script error\.?$|ResizeObserver loop|AbortError|NetworkError when attempting|Load failed$/i.test(message)) return;
    if (++plantages > 5) return;
    window.mesure("plantage", { message: message, source: String(source || "").slice(0, 200), ligne: ligne || 0,
      pile: String(pile || "").slice(0, 1500), page: location.pathname });
  }
  window.addEventListener("error", function (e) {
    if (e && e.message) plantage(e.message, e.filename, e.lineno, e.error && e.error.stack);
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e && e.reason;
    plantage(r && r.message ? r.message : r, "promesse", 0, r && r.stack);
  });
  /* Chargements trop longs (événement « chargement_lent ») : l'ouverture de l'appli ou une requête qui dépasse 3 s.
     Les gens partent sans que rien ne plante : ce signal montre où ça traîne (vieux téléphone, réseau lent).
     Seulement le nom du serveur (et, pour Supabase, le début du chemin), jamais le contenu. 5 au plus par ouverture. */
  var lents = 0, SEUIL = 3000;
  function reseau() { try { var c = navigator.connection; return c ? (c.effectiveType || "") : ""; } catch (e) { return ""; } }
  function lent(type, ms, adresse) {
    if (++lents > 5) return;
    var infos = { type: type, ms: Math.round(ms), reseau: reseau(), page: location.pathname };
    if (adresse) try {
      var u = new URL(adresse, location.href);
      infos.hote = u.hostname;
      // Chemin gardé seulement pour les serveurs de l'appli (Supabase), et seulement ses 3 premiers morceaux
      // (ex. /functions/v1/ia, /rest/v1/recettes) : jamais un nom de fichier ni ce que la personne regarde.
      if (/\.supabase\.co$/.test(u.hostname)) infos.chemin = "/" + u.pathname.split("/").filter(Boolean).slice(0, 3).join("/");
    } catch (e) {}
    window.mesure("chargement_lent", infos);
  }
  window.addEventListener("load", function () {
    setTimeout(function () {
      try {
        var n = performance.getEntriesByType("navigation")[0];
        var ms = n ? n.loadEventEnd || n.domContentLoadedEventEnd : 0;
        if (ms > SEUIL) lent("ouverture", ms);
      } catch (e) {}
    }, 0);
  });
  try {
    new PerformanceObserver(function (liste) {
      liste.getEntries().forEach(function (r) {
        if (r.duration > SEUIL && (r.initiatorType === "fetch" || r.initiatorType === "xmlhttprequest") &&
            !/posthog\.com/.test(r.name)) lent("requete", r.duration, r.name);
      });
    }).observe({ type: "resource" }); // sans « buffered » : rien d'avant l'accord
  } catch (e) {}
  }
})();
