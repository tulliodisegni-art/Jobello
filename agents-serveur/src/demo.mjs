// Compte de démonstration pour la relecture Apple / Google (2e passe du 23/12/2026) : Coach+ s'y montre en entier,
// mais rien ne part pour de vrai (pas de candidature sur un vrai site, pas de mail depuis Gmail) : un achat d'essai
// ou un relecteur ne doit pas faire postuler « Camille Martin » chez un vrai employeur.
// COACHPLUS_DEMO_EMAILS (facultatif) : adresses séparées par des virgules, revue@officinadisegni.fr par défaut.
const EMAILS = new Set(String(process.env.COACHPLUS_DEMO_EMAILS ?? "revue@officinadisegni.fr").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean));
const cache = new Map();
export async function estDemo(sb, owner) {
  if (!owner || !EMAILS.size) return false;
  if (cache.has(owner)) return cache.get(owner);
  let oui = false;
  try { const { data } = await sb.auth.admin.getUserById(owner); oui = EMAILS.has(String(data?.user?.email || "").toLowerCase()); }
  catch { oui = false; return false; } // pas de réponse : on réessaiera, sans garder le résultat
  cache.set(owner, oui); return oui;
}
export const RES_DEMO = { resultat: "demo", action: "", raison: "", page: "", etapes: 0, jetons: {}, coutUsd: 0 };
