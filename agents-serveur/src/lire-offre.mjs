// 26/12/2026 (Tullio, offre Sodern) : quand la personne prépare un dossier pour une offre proposée sans aucun texte,
// l'appli demande ici sa description avant d'écrire le CV et la lettre (sinon Claude n'a que le titre du poste).
// Seulement une offre de SA liste (alertes/jour) : ce n'est pas un lecteur de pages ouvert à tous.
// Les règles de la veille s'appliquent (robots.txt, sites exclus, adresses internes refusées) : voir veille-sources.mjs.
import { completer, creerLecteur } from "./veille-sources.mjs";

export const MAX_PAR_HEURE = 30;
// en dessous, ce n'est pas l'annonce mais un extrait : rien n'est écrit ni envoyé dessus (30/12/2026, Tullio ; même seuil dans index.html)
export const MOTS_ANNONCE = 50;
export const motsDe = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
const essais = new Map(); // owner -> instants des dernières demandes
let lecteurPartage = null;

/** Texte lu d'avance dans le Chrome de la personne (extension-chrome/annonces.js), quand le site refuse notre serveur. */
export async function luParChrome(sb, owner, url) {
  const { data } = await sb.from("docs").select("data").eq("owner", owner).eq("path", "alertes/textes").maybeSingle();
  const t = (data?.data?.liste || []).find((x) => x && x.url === url && motsDe(x.description) >= MOTS_ANNONCE);
  return t ? { description: String(t.description).slice(0, 4000), ville: String(t.ville || "") } : null;
}

export async function lireOffrePour(sb, owner, url, { lire, maintenant = Date.now } = {}) {
  url = String(url || "");
  if (!owner || url.length > 2000 || !/^https?:\/\//i.test(url)) return { ok: false, raison: "adresse" };
  const t = maintenant(), recents = (essais.get(owner) || []).filter((x) => t - x < 3600e3);
  if (recents.length >= MAX_PAR_HEURE) return { ok: false, raison: "trop" };
  essais.set(owner, [...recents, t]);
  if (essais.size > 5000) essais.delete(essais.keys().next().value);
  const { data, error } = await sb.from("docs").select("data").eq("owner", owner).eq("path", "alertes/jour").maybeSingle();
  if (error) throw new Error("alertes : " + error.message);
  let o = (data?.data?.offres || []).find((x) => x && x.url === url);
  if (!o) { // gardée puis sortie de la liste du jour : l'appli la relit encore (demandes/gardees)
    const { data: g } = await sb.from("docs").select("data").eq("owner", owner).eq("path", "demandes/gardees").maybeSingle();
    const x = (g?.data?.liste || []).find((y) => y && y.url === url && !y.abandon); if (x) o = { ...x.offre, url };
  }
  if (!o) return { ok: false, raison: "inconnue" };
  if (motsDe(o.description) >= MOTS_ANNONCE) return { ok: true, description: String(o.description) };
  const chrome = await luParChrome(sb, owner, url).catch(() => null);
  if (chrome) return { ok: true, ...chrome };
  const c = await completer(lire || (lecteurPartage ||= creerLecteur({ corpsMax: 3e6 })), { ...o, description: "", detail: undefined });
  return c.description ? { ok: true, description: c.description, ville: c.ville || "" } : { ok: false, raison: "illisible" };
}
