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

export const RAISON_SANS_PREUVE = "À vérifier par toi : je ne vois pas de confirmation sur la page, regarde tes mails avant de renvoyer.";
