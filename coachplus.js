/* Jobolino : Coach+ (18/12/2026). Des agents sur serveur envoient les candidatures que la personne a gardées.
   - L'abonnement est lu dans la base (fonction coachplus_etat) : la personne ne peut pas se l'attribuer elle-même.
   - Swipe à droite : l'appli prépare le dossier (CV adapté + lettre, comme avant), puis le confie à l'agent :
     envoi = { statut: "valide", auto: true, valideLe, consigne, lienOffre }. postuler.js fabrique les PDF (envoi.fichiers),
     la base réveille le serveur, l'agent remplit le formulaire et envoie (dossier agents-serveur/ du dépôt).
   - L'agent écrit son avancement dans direct/<id> : l'écran « En direct » (direct.js) le montre comme pour Tullio.
   - Jamais de compte créé, de mot de passe tapé, de captcha résolu ni de paiement : il s'arrête et la candidature
     passe « bloquée », avec la page à finir, dans « À toi de jouer ».
   Le propriétaire (Tullio) garde ses propres agents (tâches Claude sur son ordi) : ce fichier ne change rien pour lui. */
(function () {
  let etat = null; // { actif, utilises, plafond }
  const owner = () => { try { return !!(window.jobelloIsOwner && window.jobelloIsOwner()); } catch { return false; } };
  const supa = () => { try { return window.jobelloSupa && window.jobelloSupa(); } catch { return null; } };
  const LS = "jb.coachplusGardes";
  const gardes = () => { try { return JSON.parse(localStorage.getItem(LS) || "[]"); } catch { return []; } };
  const garder = (urls) => { try { localStorage.setItem(LS, JSON.stringify([...new Set([...gardes(), ...urls])].slice(-200))); } catch {} };

  window.jobelloCoachPlus = () => (!owner() && etat && etat.actif ? etat : null);

  async function lireEtat() {
    const s = supa(); if (!s || !s.sb) return;
    try { const { data, error } = await s.sb.rpc("coachplus_etat"); if (!error && data) { const avant = !!(etat && etat.actif); etat = data; if (!!etat.actif !== avant) { try { render(); } catch {} } } } catch {}
  }

  // Les offres gardées d'un swipe sont mémorisées : leur dossier, une fois prêt, part chez l'agent
  document.addEventListener("jobello:gardees", (e) => { if (window.jobelloCoachPlus()) garder((e.detail || []).map((o) => o.url).filter(Boolean)); });

  let enCours = false;
  async function confier() {
    if (enCours || !window.jobelloCoachPlus() || !(state && state.loaded && state.db)) return;
    const G = new Set(gardes()); if (!G.size) return;
    const L = state.cands.filter((c) => c.statut === "a_envoyer" && G.has(c.lien) && !(c.envoi && c.envoi.statut) && (c.cvAdapte || c.cv));
    if (!L.length) return;
    enCours = true;
    try {
      for (const c of L) {
        let consigne = ""; try { consigne = chromePrompt(c, false); } catch {}
        if (!consigne) continue;
        c.envoi = { statut: "valide", auto: true, valideLe: new Date().toISOString(), consigne, lienOffre: c.lien || "" };
        c.historique = [...(c.historique || []), { date: todayISO(), texte: "Confiée à ton agent Coach+" }];
        await saveCand(c);
      }
      try { render(); } catch {}
      toast(L.length > 1 ? `${L.length} candidatures confiées à ton agent : regarde-le faire dans « En direct »` : "Candidature confiée à ton agent : regarde-le faire dans « En direct »");
    } finally { enCours = false; }
  }
  // Confier à la main une candidature « À envoyer » (bouton de la fiche, si on veut l'ajouter)
  window.jobelloConfierAgent = async (id) => { const c = state.cands.find((x) => x.id === id); if (!c || !window.jobelloCoachPlus()) return false; garder([c.lien]); await confier(); return true; };

  const _render = render;
  render = function () { const r = _render.apply(this, arguments); clearTimeout(render.cpT); render.cpT = setTimeout(confier, 1200); return r; };

  const go = (n) => { if (!supa() || !(state && state.loaded)) return n < 120 && setTimeout(() => go(n + 1), 1000); lireEtat(); };
  go(0);
  setInterval(lireEtat, 10 * 60e3);
})();
