// 30/12/2026 (Tullio : « il faut suivre la fiche ») : dernier contrôle avant l'envoi, quand l'annonce a été lue. Une offre qui
// ne correspond pas à la fiche ne part pas toute seule. Un critère inconnu (salaire non dit, ville introuvable) ne bloque pas.
import { stageEnTrop, contratsDe } from "./exclusions.mjs";
import { villesDe, villesConnues, distanceKm, pasUneCommune } from "./chercheur.mjs";
import { rayonDe } from "./veille.mjs";

/** Montant en euros bruts par an, seulement quand c'est sûr : à l'heure, au jour, au mois ou en net, on ne juge pas (0). */
export function salaireAn(s) {
  const t = String(s || "").toLowerCase();
  if (!t || /\$|£|\b(usd|cad|aud|chf|gbp)\b|heure|horaire|jour|semaine|mois|mensuel|\bnets?\b|tjm/.test(t)) return 0;
  const v = [...t.matchAll(/(\d{1,3}(?:[ \u00a0\u202f.]\d{3})+|\d+)(?:[.,]\d{1,2})?(\s*k(?:€|euros?)?(?![a-z]))?/g)].map((m) => +m[1].replace(/\D/g, "") * (m[2] ? 1000 : 1)).filter((n) => n >= 15000 && n < 500000);
  // « 42-48 k€ » : le k ne suit que le dernier nombre, le plus grand suffit
  return v.length ? Math.max(...v) : 0;
}
/** La ville de l'offre : « France, ECHIROLLES » → « ECHIROLLES » ; région, pays, télétravail ou plusieurs lieux → "". */
export function villeOffre(v) {
  return String(v || "").replace(/\(.*?\)/g, " ").split(/[,;/|]|\s[-–]\s/)
    .map((x) => x.replace(/\b\d{5}\b|\b\d{1,2}\s*(er|ème|eme|e)\b/gi, " ").replace(/\s+area$/i, "").replace(/\s+/g, " ").trim())
    .find((x) => x && !/\d/.test(x) && !pasUneCommune(x) && !/^(france|europe|remote|hybride|t[ée]l[ée]travail|[àa] distance|plusieurs|divers)\b/i.test(x)) || "";
}
/** "" si l'offre va avec la fiche, sinon la raison, en une phrase. */
export async function horsFiche(profil, c, { distance = distanceKm } = {}) {
  const p = profil || {}, f = p.fiche || {}, cond = p.conditions || {};
  const o = { titre: c.poste, type: c.contrat };
  if (stageEnTrop(p, o)) return `Contrat : ${contratsDe(o).join(" ou ").toLowerCase().replace("cdd", "CDD")}, alors que ta fiche demande ${(f.contrats || []).join(" ou ") || "un emploi"}.`;
  if (c.mode === "prestataire" && (p.prestataires === "non" || f.typeEntreprise === "jamais")) return "Société de prestation, alors que ta fiche les refuse.";
  const min = salaireAn(p.salaire), max = salaireAn(c.salaire);
  if (min && max && max < min) return `Salaire : ${Math.round(max / 1000)} k€ au plus, sous les ${Math.round(min / 1000)} k€ de ta fiche.`;
  const choisi = cond.rayonKm != null && cond.rayonKm !== "", rayon = choisi || cond.trajetMax ? rayonDe(p) : 0, ville = villeOffre(c.ville);
  if (rayon && ville) {
    const departs = await villesConnues(villesDe(p), distance), d = await Promise.all(departs.map((v) => distance(v, ville)));
    if (d.length && d.every((x) => x != null && x > rayon)) return `Lieu : ${ville} est à ${Math.round(Math.min(...d))} km, ta fiche s'arrête à ${rayon} km.`;
  }
  return "";
}
