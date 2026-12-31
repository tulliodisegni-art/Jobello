// 4e passe, tour 11 : une même offre (deux alertes, ou déjà envoyée à la main) n'a qu'une fiche et ne part qu'une fois.
import { motsSociete, memeSociete } from "./site-employeur.mjs";

const plat = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const titreNet = (s) => plat(s)
  .replace(/\(\s*(e|ne|se|le|ice|trice|euse|ere)\s*\)/g, "")
  .replace(/(^|[^a-z])[hfm] ?[\/-] ?[hfm]( ?[\/-] ?[xdn])?(?![a-z])/g, "$1")
  .replace(/[^a-z0-9+#]+/g, " ").trim();

/** La ville seule, sans code postal, arrondissement ni région ("" si inconnue). */
const villeNette = (v) => {
  const x = plat(v).replace(/\(.*?\)/g, " ").split(",")[0].replace(/\bcedex\b|\barrondissement\b|\d+ ?(eme|er|e)?\b/g, " ")
    .replace(/[^a-z]+/g, " ").trim().replace(/^st /, "saint ");
  return /^(france|ile de france|teletravail|remote|hybride)?$/.test(x) ? "" : x;
};
/** Clé « société | intitulé | ville » sans forme juridique, H/F, accents ni casse ("" si société ou intitulé manque). */
export function cleOffre(societe, titre, ville) {
  const s = motsSociete(societe).join(""), t = titreNet(titre);
  return s && t ? s + "|" + t + "|" + villeNette(ville) : "";
}
/** Même offre : même société et même intitulé, et la même ville quand les deux sont connues. */
export function memeCle(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const i = a.lastIndexOf("|"), j = b.lastIndexOf("|");
  if (i < 0 || j < 0 || a.slice(0, i) !== b.slice(0, j)) return false;
  const x = a.slice(i + 1), y = b.slice(j + 1);
  return !x || !y || x.startsWith(y + " ") || y.startsWith(x + " ");
}

/** La même adresse, sans ancre, pistage ni « / » final. Une ancre qui désigne l'offre (chiffre ou « = ») est gardée. */
export const lienNet = (u) => String(u || "").trim().replace(/#(?![\/!])(?![^#]*[0-9=]).*$/, "").replace(/([?&])utm_[^&#]*&?/g, "$1").replace(/[?&]$/, "").replace(/\/+$/, "");
/** Toutes les adresses d'une offre ou d'une candidature. */
export const liensDe = (x) => [x?.url, x?.lien, x?.lienPostuler, x?.lienOrigine, x?.envoi?.lienOffre].map(lienNet).filter(Boolean);

/** Références d'offre lisibles dans les adresses (R0123456, JR123456, REQ-123456), telles qu'écrites par les sites carrières. */
const refsDe = (x) => liensDe(x).flatMap((l) => (l.match(/(JR|REQ|R)[-_]?\d{6,}/g) || []).map((r) => r.replace(/[-_]/g, "")));
const cleDe = (x) => cleOffre(x?.entreprise, x?.poste || x?.titre, x?.ville);
/** Une candidature ou une offre désigne-t-elle la même offre qu'une autre ? Même adresse, même société et référence, ou même clé. */
export function memeOffre(a, b) { return memeAnnonce(a, b) || memeCle(cleDe(a), cleDe(b)); }
/** À coup sûr la même annonce : même adresse, ou même société et même référence. */
export function memeAnnonce(a, b) {
  const liens = new Set(liensDe(a));
  if (liensDe(b).some((l) => liens.has(l))) return true;
  const refs = new Set(refsDe(a));
  if (refsDe(b).some((r) => refs.has(r)) && memeSociete(a?.entreprise, b?.entreprise)) return true;
  return false;
}

const DEJA = ["envoyee", "relancee", "entretien", "offre", "refus"];
/** Jours pendant lesquels « même société, même intitulé » (ou même référence) vaut « déjà postulé ». */
const JOURS_MEMOIRE = 183;
const recente = (c, maintenant) => {
  const t = Date.parse(c.dateEnvoi || c.createdAt || c.historique?.[0]?.date || "");
  return Number.isNaN(t) || maintenant - t <= JOURS_MEMOIRE * 864e5; // sans date : on ne sait pas, on retient
};
/**
 * Une AUTRE candidature du compte, déjà partie (quel que soit son statut depuis : refus, entretien…), vise-t-elle cette offre ?
 * true = à la même adresse ; "offre" = même société et même référence, "proche" = même société et même intitulé, depuis moins de 6 mois ; false ;
 * "route" = une autre fiche de la même offre est en cours d'envoi, ou « pas sûr » ; null = la base ne répond pas.
 */
export async function dejaPartie(sb, owner, candId, liens, fiche = null, maintenant = Date.now()) {
  const vises = new Set(liens.map(lienNet).filter(Boolean));
  if (!vises.size && !cleDe(fiche)) return false;
  const { data, error } = await sb.from("docs").select("path, data").eq("owner", owner).eq("col", "candidatures");
  if (error) return null;
  const meme = fiche?.envoi?.autreOffre ? memeAnnonce : memeOffre; // la personne a dit que c'est une autre offre
  const parties = (data || []).filter((d) => d.path !== "candidatures/" + candId && d.data && (DEJA.includes(d.data.statut) || d.data.dateEnvoi)).map((d) => d.data);
  if (parties.some((c) => liensDe(c).some((l) => vises.has(l)))) return true;
  const memes = fiche ? parties.filter((c) => recente(c, maintenant) && meme(c, fiche)) : [];
  if (memes.length) return memes.some((c) => memeAnnonce(c, fiche)) ? "offre" : "proche";
  /* 30/12/2026 (tour 2) : deux fiches de la même offre (alerte et partage) confiées ensemble partaient toutes les deux. Celle qui
     travaille déjà passe, l'autre s'arrête ; et une jumelle « peut-être déjà partie » bloque jusqu'à la réponse de la personne. */
  const moi = (data || []).find((d) => d.path === "candidatures/" + candId), rang = (d) => (d?.data?.envoi?.debut || "") + "|" + (d?.path || "");
  for (const d of data || []) {
    const c = d.data, e = c?.envoi; if (!e || d === moi || d.path === "candidatures/" + candId || ["refus", "abandon"].includes(c.statut)) continue;
    const agit = !!candId && e.statut === "en_cours" && (!moi || moi.data?.envoi?.statut !== "en_cours" || rang(d) < rang(moi));
    const doute = e.etat === "pas_sur" && e.statut !== "envoyee" && recente(c, maintenant);
    if ((agit || doute) && (liensDe(c).some((l) => vises.has(l)) || (fiche && meme(c, fiche)))) return "route";
  }
  return false;
}
/** Envoyée puis supprimée du carnet (demandes/envois.parties, écrit par l'appli) : jamais une 2e fois sans que la personne le demande. */
export const dejaSupprimee = (parties, fiche, maintenant = Date.now()) => (parties || []).some((x) => recente({ dateEnvoi: x.le }, maintenant) && memeOffre(x, fiche));
export const RAISON_ROUTE = "À vérifier par toi : une autre de tes fiches vise la même offre, et elle est en cours d'envoi ou peut-être déjà partie. Rien n'est parti d'ici.";
/** Même poste, même entreprise, autre lien : peut-être une autre offre. La personne tranche (« Envoyer celle-ci aussi » : envoi.autreOffre). */
export const RAISON_PROCHE = "Tu as déjà une candidature pour le même poste chez cette entreprise : rien n'est parti.";
export const raisonDoublon = (d) => (d === "offre" ? RAISON_DEJA : d === "proche" ? RAISON_PROCHE : d === "route" ? RAISON_ROUTE : RAISON_DOUBLON);
export const RAISON_DOUBLON = "À vérifier par toi : tu as déjà une candidature envoyée à cette même adresse, je ne l'envoie pas une 2e fois.";
export const RAISON_DEJA = "Tu avais déjà postulé à cette offre : rien de nouveau n'est parti.";
