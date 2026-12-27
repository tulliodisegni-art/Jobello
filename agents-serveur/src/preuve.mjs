// « Envoyée » se prouve sur la page (26/12/2026). Une page « Thank you for applying » avec le statut « déjà postulé » n'est pas
// un envoi : on regarde d'abord « déjà postulé », puis la confirmation. Les deux chemins (serveur et Chrome) passent ici.

const CONFIRMATION = /merci (pour|de) (votre|ta) (candidature|int[eé]r[eê]t)|merci,? (votre|ta) candidature|(candidature|application)[^.!?]{0,60}(re[cç]ue?|envoy[eé]e|transmise|enregistr[eé]e|prise en compte|received|submitted|sent)|thank(s| you) for (your )?(application|applying)|successfully (applied|submitted)|(bien )?re[cç]ue? (votre|ta) (candidature|dossier)/i;
const ADRESSE_CONFIRMATION = /(apply|application|candidature|postuler)[-_\/]?(thank[-_]?you|thanks|success|confirmation|confirmed|submitted|complete|envoyee|merci)|thank[-_]?you[-_]?(for[-_]?)?(apply|applying|application)/i;

const plat = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2019]/g, "'").replace(/\s+/g, " ");
const DEJA_ADRESSE = /already[-_+ ]?(applied|submitted)|deja[-_+ ]?postule/;
const DEJA_TEXTE = /already (applied|submitted)|already (been )?submitted|deja postule|(candidature|application)( a)?( deja| already)( ete| been)? (envoyee|recue|transmise|enregistree|deposee|received|sent|submitted)|deja (envoye|transmis|depose) (votre|ta|une) candidature/g;

/** L'adresse ou le texte dit-il que la personne avait déjà postulé ? Une question ou un « si… » (aide, lien) ne compte pas. */
export function dejaPostule(url, texte) {
  if (DEJA_ADRESSE.test(plat(url))) return true;
  const t = plat(texte);
  for (const m of t.matchAll(DEJA_TEXTE)) {
    const avant = t.slice(Math.max(0, m.index - 30), m.index), apres = t.slice(m.index + m[0].length);
    if (/(^|[^a-z])(si|if) [^.!?]*$/.test(avant) || /^[^.!?]{0,40}\?/.test(apres)) continue;
    return true;
  }
  return false;
}

/** Preuve positive d'envoi : un message ou une adresse de confirmation reconnus, sans « déjà postulé ». */
export const preuveEnvoi = (url, texte) => !dejaPostule(url, texte) && (CONFIRMATION.test(String(texte || "")) || ADRESSE_CONFIRMATION.test(String(url || "")));

/* 26/12/2026 (Sodern) : l'adresse est-elle une page « candidature envoyée » ? Même règle que direct.js (l'appli). Elle ne
   PROUVE pas un envoi de l'agent (preuveEnvoi) : elle sert à ne pas relancer l'agent sur une candidature partie à la main. */
const MOT = "apply|applying|applied|application|postulate|postuler|postulation|candidature|submit|submission|envoi|form|page";
const FIN = "merci|confirmation|confirmed|success|successful|thank[-_]?you|thanks|candidature[-_]?envoyee|application[-_]?(?:sent|submitted)";
const CONFIRMEE = new RegExp(`^(?:(?:${MOT})[-_]?)*(?:${FIN})(?:[-_]?(?:${MOT}|for|pour|your|votre|ta|de|the))*$`);
export function pageConfirmation(u) {
  let x; try { x = new URL(u); } catch { return false; }
  if (!/^https?:$/.test(x.protocol)) return false;
  let s = x.pathname + x.search + x.hash; try { s = decodeURIComponent(s); } catch {}
  s = s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/already[-_+ ]?(applied|submitted)|deja[-_+ ]?postule|success=(false|0)/.test(s)) return false; // « déjà postulé » n'est pas un envoi
  return s.split(/[\/?&=#]+/).some((m) => CONFIRMEE.test(m.replace(/\.[a-z]{2,5}$/, "")));
}

/**
 * La page de confirmation atteinte par la PERSONNE ("" sinon) : notée par l'appli (envoi.confirmeePage), ou reprise d'une
 * relance à la main qu'elle a elle-même posée (l'appli la met aussi dans lienPostuler). Une page où l'agent s'est arrêté seul
 * n'est pas dans lienPostuler : elle ne vaut jamais « envoyée » (faux envoi Thales).
 */
export function partieALaMain(c) {
  const e = c?.envoi || {};
  if (pageConfirmation(e.confirmeePage)) return e.confirmeePage;
  return e.parMain && e.reprise && e.reprise === c.lienPostuler && pageConfirmation(e.reprise) ? e.reprise : "";
}
export const RAISON_SEMBLE_PARTIE = "Ta candidature semble déjà partie (page de confirmation atteinte) : touche « J'ai envoyé moi-même ».";

export const RAISON_SANS_PREUVE = "À vérifier par toi : je ne vois pas de confirmation sur la page, regarde tes mails avant de renvoyer.";
