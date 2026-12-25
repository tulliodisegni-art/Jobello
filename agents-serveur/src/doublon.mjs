// 4e passe, tour 11 : une même offre (deux alertes, ou déjà envoyée à la main) n'a qu'une fiche et ne part qu'une fois.
import { motsSociete } from "./site-employeur.mjs";

const plat = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const titreNet = (s) => plat(s)
  .replace(/\(\s*(e|ne|se|le|ice|trice|euse|ere)\s*\)/g, "")
  .replace(/(^|[^a-z])[hfm] ?[\/-] ?[hfm]( ?[\/-] ?[xdn])?(?![a-z])/g, "$1")
  .replace(/[^a-z0-9+#]+/g, " ").trim();

/** Clé « société | intitulé » sans forme juridique, H/F, accents ni casse ("" si l'un des deux manque). */
export function cleOffre(societe, titre) {
  const s = motsSociete(societe).join(""), t = titreNet(titre);
  return s && t ? s + "|" + t : "";
}

/** La même adresse, sans ancre, pistage ni « / » final. */
export const lienNet = (u) => String(u || "").trim().replace(/#(?![\/!]).*$/, "").replace(/([?&])utm_[^&#]*&?/g, "$1").replace(/[?&]$/, "").replace(/\/+$/, "");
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
