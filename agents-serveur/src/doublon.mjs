// 4e passe, tour 11 : une même offre (deux alertes, ou déjà envoyée à la main) n'a qu'une fiche et ne part qu'une fois.
import { motsSociete } from "./site-employeur.mjs";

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

const DEJA = ["envoyee", "relancee", "entretien", "offre", "refus"];
/** Une AUTRE candidature du compte, déjà partie, a-t-elle une de ces adresses ? null = la base ne répond pas. */
export async function dejaPartie(sb, owner, candId, liens) {
  const vises = new Set(liens.map(lienNet).filter(Boolean));
  if (!vises.size) return false;
  const { data, error } = await sb.from("docs").select("path, data").eq("owner", owner).eq("col", "candidatures");
  if (error) return null;
  return (data || []).some((d) => d.path !== "candidatures/" + candId && DEJA.includes(d.data?.statut) && liensDe(d.data).some((l) => vises.has(l)));
}
export const RAISON_DOUBLON = "À vérifier par toi : tu as déjà une candidature envoyée à cette même adresse, je ne l'envoie pas une 2e fois.";
