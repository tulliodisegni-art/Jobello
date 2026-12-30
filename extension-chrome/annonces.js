/* Les annonces de la liste de la personne dont Jobolino n'a que le titre : leur texte est lu d'avance dans ce Chrome,
   pour que le CV et la lettre soient écrits d'après l'annonce. Rangé dans alertes/textes (pas dans alertes/jour, que la
   recherche réécrit). Au plus 2 annonces par minute, un site qui n'a rien montré n'est réessayé que le lendemain. */
export const MOTS_ANNONCE = 50; // même seuil que l'appli (index.html) et le serveur (lire-offre.mjs)
const PAR_TOUR = 2, GARDEES = 40, REESSAI = 24 * 3600e3, REESSAI_GARDEE = 30 * 60e3;
const mots = (t) => String(t || "").split(/\s+/).filter(Boolean).length;

export function aLire(offres, textes, interdit, maintenant = Date.now(), reessai = REESSAI) {
  const vus = new Map((textes || []).map((t) => [t.url, t]));
  return (offres || []).filter((o) => {
    if (!o || !/^https:\/\//i.test(o.url || "") || mots(o.description) >= MOTS_ANNONCE) return false;
    try { if (interdit.test(new URL(o.url).hostname)) return false; } catch { return false; }
    const v = vus.get(o.url);
    return !v || (!v.description && maintenant - Date.parse(v.le || 0) > reessai);
  });
}

export async function lireAnnonces({ rest, moi, lirePage, interdit }) {
  const L = await rest("docs?select=path,data&path=in.(alertes/jour,alertes/textes,demandes/gardees)") || [];
  const doc = (p) => (L.find((x) => x.path === p) || {}).data || {};
  const offres = doc("alertes/jour").offres || [];
  let textes = doc("alertes/textes").liste || [];
  // d'abord les offres gardées (swipe) dont le CV et la lettre attendent l'annonce : réessayées toutes les 30 minutes
  const gardees = (doc("demandes/gardees").liste || []).filter((g) => g && g.url && !g.cand && !g.abandon && Date.now() - Date.parse(g.le || 0) < 7 * 864e5).map((g) => ({ ...g.offre, url: g.url }));
  const urls = new Set(), file = aLire(gardees, textes, interdit, Date.now(), REESSAI_GARDEE).concat(aLire(offres, textes, interdit)).filter((o) => !urls.has(o.url) && urls.add(o.url)).slice(0, PAR_TOUR);
  if (!file.length) return 0;
  for (const o of file) {
    let r = null; try { r = await lirePage(o.url); } catch {}
    textes = textes.filter((t) => t.url !== o.url).concat({ url: o.url, le: new Date().toISOString(), ...(r || {}) });
  }
  const encore = new Set(offres.concat(gardees).map((o) => o && o.url));
  const liste = textes.filter((t) => encore.has(t.url)).slice(-GARDEES), le = new Date().toISOString();
  await rest("docs", { method: "POST", headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ owner: moi, path: "alertes/textes", col: "alertes", data: { liste, le }, updated_at: le }) });
  return file.length;
}
