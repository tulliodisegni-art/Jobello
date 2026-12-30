/* « Mon Claude postule » (30/12/2026, demande de Tullio) : les règles, sans page ni réseau (essai : agents-serveur/test/essai-mon-claude.mjs).
   Une candidature n'est jamais faite par deux agents : le serveur ne prend que les envois « valide » (coachplus.prendre) et
   l'extension que « bloquee » + « navigateur » (prendre_chrome). Prise ici, elle passe « en_cours », par = "claude" :
   ni l'un ni l'autre ne la voit plus. L'écriture n'a lieu que si la fiche n'a pas bougé depuis sa lecture (mon-claude.js › ecrire). */
export const MAX_PAR_PASSAGE = 5;
// même liste que extension-chrome/page.js : sites qui interdisent les robots
export const SANS_ROBOT = /(^|\.)(indeed|glassdoor|monster|linkedin)\.((com|co)(\.[a-z]{2})?|[a-z]{2})$|(^|\.)(hellowork|meteojob|jobteaser|welcometothejungle)\.(com|fr)$|(^|\.)(apec|cadremploi)\.fr$|(^|\.)lnkd\.in$/i;
const hote = (u) => { try { return new URL(u).hostname; } catch { return ""; } };
export const lienDe = (c) => c.lienPostuler || c.lien || "";
export const lienPermis = (u) => /^https:\/\//i.test(u) && !!hote(u) && !SANS_ROBOT.test(hote(u));
const net = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const propre = (u) => String(u || "").replace(/[#?].*$/, "").replace(/\/+$/, "").toLowerCase();

/** L'agent est-il arrêté pour tout le monde ? (mêmes réglages que coachplus.js › arrete et « Mes automatismes ») */
export function arret(profil) {
  const p = profil || {}, m = p.recherche && p.recherche.mode;
  if (m === "pause" || m === "arret") return "Ta recherche est en pause : rien ne part.";
  if (p.accordIA && p.accordIA.ok === false) return "Tu as retiré ton accord pour Claude : rien ne part.";
  if (p.coachplus && p.coachplus.envoisAuto === false) return "Tu as coupé les envois automatiques : rien ne part.";
  return "";
}
/** Entreprise que la personne a exclue. Plus prudent que l'appli (index.html › societeExclue) : au moindre doute, Claude ne la prend pas. */
export function exclue(profil, c) {
  const f = (profil && profil.fiche) || {}, noms = [c.entreprise, c.groupe].map(net).filter(Boolean), dans = (a, b) => (" " + a + " ").includes(" " + b + " ");
  const jamais = [].concat(f.jamaisContacter || []).join("\n").split(/[,;\n]+/).map(net).filter((t) => t.length >= 2 && !/^(aucune?|rien|non|personne|pas|ras)$/.test(t));
  return noms.some((n) => jamais.some((t) => dans(n, t) || dans(t, n)) || (n.length >= 3 && dans(net(f.eviter), n)));
}
/** Un clic d'envoi a peut-être déjà fait partir la candidature : la personne vérifie ses mails d'abord. */
export const pasSur = (e) => !!e && e.statut !== "envoyee" && !e.verifie && (e.etat === "pas_sur" || /peut-être déjà partie|avais déjà postulé/i.test(e.raison || ""));
/** Même offre (lien) ou même entreprise et même poste, déjà partie ou en route avec un autre agent. */
export const doublon = (c, toutes) => toutes.find((x) => x.id !== c.id
  && (x.statut !== "a_envoyer" ? !!x.dateEnvoi || x.statut === "envoyee" : !!x.envoi && (x.envoi.statut === "envoyee" || x.envoi.statut === "en_cours" || x.envoi.statut === "valide" || pasSur(x.envoi)))
  && ((lienDe(c) && [x.lien, x.lienPostuler].some((u) => u && u.split("#")[0] === lienDe(c).split("#")[0]))
    || (propre(c.lien) && propre(c.lien) === propre(x.lien) && !/[?]/.test(String(c.lien) + x.lien))
    || (!!net(c.entreprise) && !!net(c.poste) && net(c.entreprise) === net(x.entreprise) && net(c.poste) === net(x.poste)))) || null;

const ATTEND = ["claude", "navigateur", "connexion", "compte", "inscription"];
/** "prete" (Claude la prend), "retour" (il a déjà bloqué : c'est la personne qui relance), "encours", "" (pas pour lui). */
export function etat(c, toutes, profil) {
  const e = c.envoi;
  if (!e || c.statut !== "a_envoyer" || c.sansEnvoi || ["pause", "stop"].includes(c.decision)) return "";
  if (e.statut === "en_cours" && e.par === "claude") return "encours";
  if (e.statut !== "bloquee" || !ATTEND.includes(e.action) || e.parToi || pasSur(e)) return "";
  if (!e.consigne || !(e.fichiers || []).some((f) => f.type === "cv") || !lienPermis(lienDe(c)) || doublon(c, toutes) || exclue(profil, c)) return "";
  return e.claudeLe && !(e.relanceLe > e.claudeLe) ? "retour" : "prete";
}
/* agent = "claude" pendant la prise : le serveur remet en file une fiche « en_cours » marquée « coachplus » après 45 minutes
   (coachplus.prendre). La marque revient à la fin. */
export function prise(c, le) {
  const { attente: _a, clic: _c, etat: _e, ...e } = c.envoi;
  return { envoi: { ...e, statut: "en_cours", agent: "claude", par: "claude", debut: le, claudeLe: le, via: "Ton Claude (dans Chrome)", raison: "" } };
}
/** Juste avant le bouton final. Renvoie la fiche à écrire, ou la raison d'arrêter. */
export function avantEnvoi(c, debut, profil, le) {
  const e = c && c.envoi, a = arret(profil);
  if (a) return { stop: a };
  if (!e || c.statut !== "a_envoyer" || e.statut !== "en_cours" || e.par !== "claude" || e.debut !== debut || ["pause", "stop"].includes(c.decision)) return { stop: "Cette candidature a été annulée ou reprise ailleurs." };
  // à partir d'ici, un arrêt net laisse « à vérifier » : aucun agent ne la refait
  return { patch: { envoi: { ...e, etat: "pas_sur", clicLe: le } } };
}
/** « Envoyée » : seulement une candidature que Claude tient, ou qui est peut-être déjà partie. */
export const peutNoter = (c, enMain) => !!c.envoi && c.envoi.statut !== "envoyee" && ((c.envoi.statut === "en_cours" && c.envoi.par === "claude") || pasSur(c.envoi) || enMain);
const plus7 = (d) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + 7); return x.toISOString().slice(0, 10); };
export function envoyee(c, jour, le) {
  if (c.statut !== "a_envoyer") return { envoi: { ...c.envoi, statut: "envoyee", agent: "coachplus", etat: "parti", fin: le, via: "Ton Claude (dans Chrome)", par: "" } };
  return { statut: "envoyee", dateEnvoi: jour, prochaineRelance: plus7(jour), envoi: { ...c.envoi, statut: "envoyee", agent: "coachplus", etat: "parti", action: "", raison: "", fin: le, via: "Ton Claude (dans Chrome)", par: "" },
    historique: [...(c.historique || []), { date: jour, texte: "Candidature envoyée par ton Claude dans Chrome" }] };
}
export const RAISONS = { compte: ["compte", "Compte à créer", "Le site demande de créer un compte."], connexion: ["connexion", "Connexion ou code", "Le site demande de te connecter."], question: ["main", "Question sans réponse", "Une question attend ta réponse."], fichier: ["main", "CV impossible à joindre", "Le site n'a pas accepté les PDF."], fermee: ["main", "Offre fermée ou introuvable", "L'offre n'est plus en ligne."], autre: ["main", "Autre", "Ton Claude n'a pas pu finir."] };
export function bloquee(c, cle, jour, le) {
  const [action, , raison] = RAISONS[cle] || RAISONS.autre, e = c.envoi;
  const risque = e.etat === "pas_sur";
  return { envoi: { ...e, statut: "bloquee", agent: "coachplus", par: "", fin: le, claudeLe: le, action: risque ? "main" : action, etat: risque ? "pas_sur" : "pas_parti",
      raison: risque ? "À vérifier par toi : ton Claude a pu cliquer sur « Envoyer », ta candidature est peut-être déjà partie." : raison },
    historique: [...(c.historique || []), { date: jour, texte: "Ton Claude s'est arrêté : " + (risque ? "à vérifier dans tes mails" : raison) }] };
}
