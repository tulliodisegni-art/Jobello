// « Envoyée » se prouve sur la page (26/12/2026). Une page « Thank you for applying » avec le statut « déjà postulé » n'est pas
// un envoi : on regarde d'abord « déjà postulé », puis la confirmation. Les deux chemins (serveur et Chrome) passent ici.

const CONFIRMATION = /merci (pour|de) (votre|ta) candidature|merci,? (votre|ta) candidature|(candidature|application)[^.!?]{0,60}(re[cç]ue?|envoy[eé]e|transmise|enregistr[eé]e|prise en compte|received|submitted|sent)|thank(s| you) for (your )?(application|applying)|successfully (applied|submitted)|(bien )?re[cç]ue? (votre|ta) (candidature|dossier)/i;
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

/** Preuve positive d'envoi : un message ou une adresse de confirmation reconnus, sans « déjà postulé ». Phrase par phrase :
    « Toute candidature envoyée sera étudiée », « Une fois votre candidature envoyée… » n'en sont pas (30/12/2026). */
const GENERALE = /(^|[^a-z])(toute|chaque|aucune|les candidatures|any|all|every|each|no) /;
/* « Votre candidature a bien été enregistrée en brouillon. Dernière étape : envoyez-la » : rien n'est parti (31/12/2026, tour 14) */
const BROUILLON = /brouillon|\bdraft\b|pas encore (ete )?(envoye|transmis|depose)|not (yet )?(been )?(submitted|sent)/;
const RESTE = /derniere etape|(last|final) step|il (ne )?(te |vous )?reste (plus )?(qu'a|a|une|encore)\b|pour (l'envoyer|la finaliser|finaliser|terminer|la transmettre)|\bfinalisez\b|to (complete|finish|finalize) (it|your application)/;
/* « Merci pour votre candidature. Malheureusement, cette offre est expirée : elle n'a pas été transmise » : un refus poli n'est pas un
   envoi (31/12/2026, tour 16). « Si vous n'avez pas de réponse… », « nous ne pouvons pas répondre à tous » n'en sont pas. */
const REFUSEE = new RegExp([
  "\\b(n'a|n'est|ne sera|ne peut|n'a pu|ne pourra)( [a-z]+){0,3} (transmise?|prise? en compte|enregistree?|envoyee?|acceptee?|deposee?|validee?|aboutie?|soumise?)\\b(?! dans| au)",
  "\\b(is|was|has|could|can|will)( not|n't|not) (be |been )?(submitted|sent|accepted|processed|considered|transmitted|recorded|completed)\\b",
  "no longer (accepting|open|available)|(is|are) not accepting",
  "\\b(offre|annonce|poste|recrutement|job|position|vacancy|posting)\\b[^.!?]{0,30}\\b(a expire|n'est plus|has expired|(est|a ete|is|has been|was)( [a-z]+)? (expiree?|pourvue?|cloturee?|close?|fermee?|desactivee?|expired|filled|closed))\\b",
  "\\b(offre|poste|candidatures?|periode)\\b[^.!?]{0,40}\\b(n'est [a-z]+ plus|(sont|est)( [a-z]+)? (closes?|cloturees?|terminee?))\\b|\\bapplications?\\b[^.!?]{0,40}\\b(are|is|have|has)( now| been)? closed\\b",
  "\\bnous n'avons pas pu\\b|\\b(unable|failed) to (submit|send|process)\\b|\\b(envoi|transmission|depot) a echoue|\\b(did not|didn't|have not|haven't) receive(d)? your application",
  "\\b(cv|fichier|candidature|dossier) a ete (refusee?|rejetee?)\\b|\\bdeja atteint\\b[^.!?]{0,20}\\bnombre maxim(al|um)\\b",
  "\\b(quota|limite|limit|maximum)\\b[^.!?]{0,40}\\b(atteinte?|depassee?|reached|exceeded)\\b|\\b(atteint|depasse|reached|exceeded)\\b[^.!?]{0,20}\\b(quota|limite|limit|maximum)\\b",
].join("|"));
// règles générales du site, pas la réponse à cette candidature : « tout dossier incomplet ne sera pas pris en compte »
const REGLE = /\bincompl[a-z]+|\bpar (courrier|e-?mail|mail)\b|\bby (e-?mail|post)\b|\brepl(y|ies)\b|\b(votre|une|toute) reponse\b|\bfrom agencies\b/;
const refus = (s) => { const t = plat(s), m = REFUSEE.exec(t); return !!m && !REGLE.test(t) && !/(^|[^a-z])(si|if|sans|without|unless|considere[rz]?|consider) [^.!?]*$/.test(t.slice(0, m.index + 1)); };
const refusePres = (bouts, i) => { const L = bouts.slice(i).filter((x) => x.trim()).slice(0, 5), A = bouts.slice(0, i).filter((x) => x.trim()).slice(-2); return [...A, ...L].some(refus); };
const inachevee = (bouts, i, trouve) => { if (refusePres(bouts, i)) return true; const t = plat(bouts.slice(i).filter((x) => x.trim()).slice(0, 3).join(" ")); return BROUILLON.test(t) || (RESTE.test(t) && !/envoye|transmis|sent|submitted/.test(plat(trouve))); };
const affirme = (texte) => String(texte || "").split(/\n|(?<=[.!?])\s/).some((s, i, bouts) => {
  const m = CONFIRMATION.exec(s); if (!m || s.trim().endsWith("?")) return false;
  if (/(^|[^a-z])(pas|non|not|never|jamais)([^a-z]|$)|n't /.test(plat(m[0]))) return false; // « n'a pas été envoyée », « was not submitted » (31/12/2026)
  if (inachevee(bouts, i, m[0])) return false;
  const avant = plat(s.slice(0, m.index + 1));
  return !PAS_ENCORE.test(avant.slice(0, -1)) && !GENERALE.test(avant.slice(0, -1));
});
export const preuveEnvoi = (url, texte) => !dejaPostule(url, texte) && (affirme(texte) || (ADRESSE_CONFIRMATION.test(String(url || "")) && !String(texte || "").split(/\n|(?<=[.!?])\s/).some(refus)));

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

/* 27/12/2026 (TerX, jobposting.pro) : APRÈS un clic d'envoi seulement, les phrases de confirmation courantes, sans accents ni
   espaces insécables. « avant » (le texte juste avant le clic) : une phrase déjà là sur le formulaire ne prouve rien. */
const NETTES = [
  /merci (pour|de) (votre|ta) candidature/,
  /(votre|ta) candidature (a|a bien) ete (bien )?(envoyee|recue|transmise|enregistree|soumise|deposee|prise en compte)/,
  /(votre|ta) candidature est (bien )?(envoyee|partie|enregistree|transmise)/,
  /(nous avons )?bien recue? (votre|ta) candidature|nous avons recu (votre|ta) candidature/,
  /^candidature (bien )?(envoyee|transmise|recue|enregistree|soumise)( avec succes)?(\W+merci.{0,60})?\W*$/,
  /thank(s| you) for (applying|your application|submitting your application)/,
  /your application (has been|was) (successfully )?(submitted|received|sent)/,
  /^application (successfully )?(submitted|received|sent)( successfully)?(\W+thank.{0,60})?\W*$/,
  /successfully (applied|submitted your application)|we('ve| have)? received your application/,
];
// « Une fois votre candidature envoyée… », « once your application has been submitted… » : pas encore parti
const PAS_ENCORE = /(^|[^a-z])(une fois|apres|des que|lorsque|quand|si|avant que|once|after|when|if|before) [^,]*$/;
function phrases(texte) {
  const L = [];
  const bouts = String(texte || "").split(/\n|(?<=[.!?])\s/);
  for (const [i, bout] of bouts.entries()) {
    const s = plat(bout).trim();
    if (!s || s.endsWith("?")) continue;
    for (const r of NETTES) { const m = r.exec(s); if (m && !PAS_ENCORE.test(s.slice(0, m.index)) && !inachevee(bouts, i, m[0])) L.push(m[0]); }
  }
  return L;
}
export function confirmationApresClic(url, texte, avant = "") {
  if (dejaPostule(url, texte)) return false;
  const bouts = (t) => String(t || "").split(/\n|(?<=[.!?])\s/).map((x) => plat(x).trim()), la = new Set(bouts(avant));
  if (bouts(texte).some((x) => !la.has(x) && refus(x))) return false; // un refus affiché depuis le clic, où qu'il soit
  const deja = new Set(phrases(avant));
  return phrases(texte).some((p) => !deja.has(p));
}

/* L'état de l'envoi et la phrase dite à la personne à chaque arrêt (serveur et Chrome). */
export const ETATS = { parti: "la candidature est partie.", pas_parti: "la candidature n'est pas partie.", pas_sur: "pas sûr qu'elle soit partie, regarde tes mails avant de la refaire." };
export function phraseArret(raison, { reponses = [], fichiers = [] } = {}, etat = "pas_parti") {
  const n = reponses.length, f = new Set(fichiers);
  const fait = [n ? `${n} champ${n > 1 ? "s remplis" : " rempli"}` : "", f.has("cv") ? "CV joint" : "", f.has("lettre") ? "lettre jointe" : ""].filter(Boolean).join(", ") || "rien";
  const r = String(raison || "L'agent n'a pas pu terminer").trim().replace(/([^.!?…])$/, "$1.");
  return `${r} Déjà rempli : ${fait}. Envoi : ${ETATS[etat]}`;
}

/* Les réponses données par l'agent, à recopier : jamais un mot de passe ni une donnée sensible, 40 au plus. */
const SENSIBLE = /mot de passe|password|passwd|(?<!postal |zip )\bcode\b(?! ?postal)|\bcvv\b|\bcvc\b|\biban\b|carte (bancaire|de credit|vitale|d'identite)|card number|securite sociale|\bnir\b|social security|passeport|passport|piece d'identite|naissance|birth|handicap|rqth|disabilit|sante|health|religio|ethni|\brace\b|origine|orientation|genre|gender|sexe|syndic|politi|casier|condamn|penale|criminal|convict|felon/;
export function noterReponse(suivi, element, valeur) {
  const libelle = String(element?.label || element?.texte || "").replace(/\s+/g, " ").trim().slice(0, 160);
  const v = String(valeur ?? "").slice(0, 2000);
  if (!libelle || !v || element?.type === "password" || SENSIBLE.test(plat(libelle))) return;
  const L = (suivi.reponses ||= []), deja = L.find((x) => x.libelle === libelle);
  if (deja) deja.valeur = v; else if (L.length < 40) L.push({ libelle, valeur: v });
}
/** Ce qui est gardé dans la fiche (envoi) à un arrêt : état, réponses à recopier, et si « pas sûr » la dernière page. */
export const ficheArret = (suivi = {}, etat, extrait = "") => ({ etat, reponses: etat === "parti" ? [] : suivi.reponses || [], extrait: etat === "pas_sur" ? String(extrait || "").trim().slice(0, 1500) : "", capture: "" });
