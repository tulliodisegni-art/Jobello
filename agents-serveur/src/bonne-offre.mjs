// 30/12/2026 (Tullio, Safran) : une adresse collée sur la fiche menait à une autre offre (autre ville, autre expérience) et rien
// ne le voyait. L'agent dit ce qu'il lit sur la page (outil « verifier_offre »), et c'est le code qui compare avec la fiche :
// avant de remplir quoi que ce soit, puis de nouveau sur la page d'où part la candidature. Au moindre écart, rien ne part.
import { memeLieu, similarite, departementDe } from "./site-employeur.mjs";
import { contratsDe } from "./exclusions.mjs";

const net = (s) => String(s || "").replace(/\s+/g, " ").trim();
/** L'adresse, pour savoir si deux pages sont la même. Les paramètres comptent (« offre.php?id=12 »), sauf ceux du suivi publicitaire. */
export const pageDe = (u) => {
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|gclid|fbclid)/i.test(k)) x.searchParams.delete(k);
    return x.origin + x.pathname.replace(/\/+$/, "") + x.search + (/\d|\//.test(x.hash) ? x.hash : "");
  } catch { return String(u || ""); }
};

/** Années d'expérience au plus, d'après la fiche (« 3 à 5 ans » → 5) ; null si on ne sait pas ou sans plafond (« plus de 10 ans »). */
export function anneesMax(experience) {
  const t = net(experience).toLowerCase();
  if (!t || /plus de|\bet plus\b|\+/.test(t)) return null;
  const n = (t.match(/\d+/g) || []).map(Number);
  return n.length ? Math.max(...n) : /d[ée]butant|moins d['’]un an/.test(t) ? 1 : null;
}

/** Ce que l'agent doit savoir de l'offre choisie, ajouté à sa tâche. */
export function ficheOffre(o) {
  const L = [["Intitulé", o.poste], ["Entreprise", o.entreprise], ["Lieu", o.ville], ["Contrat", o.contrat]].filter(([, v]) => net(v)).map(([k, v]) => `- ${k} : ${net(v).slice(0, 160)}`);
  if (net(o.description)) L.push(`- Extrait de l'annonce choisie : ${net(o.description).slice(0, 900)}`);
  return `\n\nL'offre que la personne a choisie (à comparer avec la page, outil « verifier_offre ») :\n${L.join("\n")}`;
}

/**
 * La lecture de l'agent (x) comparée à la fiche. Renvoie {} si on peut continuer, sinon { action, raison, doute }.
 * doute : l'arrêt ne repose que sur l'avis de l'agent (un agent plus fort peut relire).
 * @param o { poste, entreprise, ville, contrat, salaire, mode, profil, sure, confirmee, demandee, premiere }
 *   sure : la page vient de l'annonce elle-même, ou a déjà été comparée ; confirmee : la personne a dit « c'est la bonne offre » ;
 *   demandee : relancée à la main (les écarts avec SA fiche ne l'arrêtent pas, une autre offre si)
 */
export async function jugerOffre(o, x, { departement = departementDe } = {}) {
  if (x.ouverte === "non") return { action: "offre_fermee", raison: "Cette offre n'est plus en ligne.", doute: true };
  if (o.confirmee) return {};
  const titre = net(x.titre), lieu = net(x.lieu), contrat = net(x.contrat);
  const autre = (quoi, doute) => ({ action: "offre", raison: `Cette page n'est pas l'offre que tu as choisie. ${quoi}`, doute });
  if (lieu && net(o.ville) && connu(lieu) && connu(o.ville) && !(await memeLieu(o.ville, lieu, departement)) && await lisible(o.ville, lieu, departement))
    return autre(`Lieu : ${net(o.ville)} sur ta fiche, ${lieu.slice(0, 80)} sur la page.`, true);
  const a = contratsDe({ type: o.contrat, titre: o.poste }), b = contratsDe({ type: contrat, titre });
  if (a.length && b.length && !a.some((c) => b.includes(c))) return autre(`Contrat : ${a.join(" ou ")} sur ta fiche, ${b.join(" ou ")} sur la page.`, true);
  if (x.meme_offre === "non") return autre(net(x.difference) ? net(x.difference).replace(/[.!?]*$/, ".").slice(0, 220) : `La page parle de « ${titre.slice(0, 100)} ».`, true);
  // l'agent dit « oui » mais les deux intitulés n'ont presque rien en commun : on ne le croit pas sur parole
  if (x.meme_offre === "oui" && titre && !o.sure && similarite(o.poste, titre, o.ville) < 0.2) return autre(`Poste : « ${net(o.poste).slice(0, 90)} » sur ta fiche, « ${titre.slice(0, 90)} » sur la page.`, true);
  if (x.meme_offre !== "oui" && o.premiere && !o.sure) return { action: "offre", raison: "Je ne peux pas vérifier que cette page est bien l'offre que tu as choisie.", doute: true };
  if (!o.premiere || o.demandee) return {};
  // la bonne offre, mais la page dit ce que l'annonce ne disait pas (ville, contrat, expérience) : comme fiche.mjs, seulement sans demande à la main
  const { horsFiche } = await import("./fiche.mjs"); // ici : fiche.mjs et l'agent s'importent en boucle
  const hors = await horsFiche(o.profil, { poste: titre || o.poste, contrat: contrat || o.contrat, ville: lieu || o.ville, salaire: o.salaire, mode: o.mode }).catch(() => "");
  if (hors) return { action: "offre", hors: true, raison: hors };
  const max = anneesMax(o.profil?.fiche?.experience), min = Number(x.experience_min);
  if (max != null && min > max + (max < 5 ? 1 : 0)) return { action: "offre", hors: true, raison: `Expérience : la page demande au moins ${min} ans, ta fiche dit « ${net(o.profil.fiche.experience)} ».` };
  return {};
}
// « 2 Locations », « France », « Télétravail » : pas un lieu qu'on puisse comparer
const connu = (v) => !/^\W*(\d+ (locations?|lieux|sites?)|france( enti[eè]re)?|[iî]le[- ]de[- ]france|t[ée]l[ée]travail|remote|hybride|europe|plusieurs.*|divers.*)\W*$/i.test(net(v));
// memeLieu dit « non » aussi quand il ne sait pas : on n'arrête que si les deux départements sont connus
async function lisible(a, b, departement) {
  const dep = async (v) => /\(\s*(\d{2,3}|2[AB])\s*\)|(^|\D)\d{5}(?!\d)/i.test(v) || (await Promise.all(noms(v).map(departement))).some(Boolean);
  return (await dep(a)) && (await dep(b));
}
const noms = (v) => net(v).replace(/\(.*?\)/g, " ").split(/[,;/|]|\s[-–]\s/).map((x) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]+/g, " ").trim()).filter(Boolean).slice(0, 3);

export const MAX_RAPPELS = 3;
export const RAISON_NON_VERIFIEE = "Je n'ai pas réussi à vérifier que cette page est bien l'offre que tu as choisie.";
export const RAPPEL_DEBUT = "(REFUSÉ : avant de remplir ou de joindre quoi que ce soit, utilise « verifier_offre » avec ce que la page affiche. Si l'offre n'y est pas décrite, ouvre d'abord l'annonce depuis cette page si un lien existe.)";
export const RAPPEL_ENVOI = "(REFUSÉ : avant d'envoyer, relis cette page et utilise « verifier_offre » une dernière fois. Si elle ne redit pas l'offre, réponds « incertain ».)";
/** Le garde d'UNE candidature, le même pour le serveur et le Chrome de la personne. o = null : pas d'offre à vérifier (dossier de compétences). */
export function gardeOffre(o, outils) {
  const g = { vue: !o, page: "", rappels: 0 };
  return {
    get vue() { return !!o && g.vue; },
    /** À appeler avant chaque action : "" (permise), ou le rappel à écrire dans le journal ; null = trop de rappels, on s'arrête. */
    avant(nom, url, envoie) {
      if (!o || o.confirmee) return "";
      const r = !g.vue && (envoie || ["remplir", "choisir", "cocher", "joindre"].includes(nom)) ? RAPPEL_DEBUT : envoie && g.page !== pageDe(url) ? RAPPEL_ENVOI : "";
      return r && ++g.rappels > MAX_RAPPELS ? null : r;
    },
    /** À revérifier avant l'envoi, même sur une page déjà comparée (le dossier vient d'arriver, avance.mjs). */
    revoir() { g.page = ""; g.rappels = 0; },
    async noter(x, url) {
      if (!o) return {};
      const j = await jugerOffre({ ...o, premiere: !g.vue }, x, outils);
      if (!j.action) { g.vue = true; g.page = pageDe(url); g.rappels = 0; }
      return j;
    },
  };
}
