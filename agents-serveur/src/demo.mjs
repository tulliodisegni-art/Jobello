// Compte de démonstration pour la relecture Apple / Google (2e passe du 23/12/2026) : Coach+ s'y montre en entier,
// mais rien ne part pour de vrai (pas de candidature sur un vrai site, pas de mail depuis Gmail) : un achat d'essai
// ou un relecteur ne doit pas faire postuler « Camille Martin » chez un vrai employeur.
// COACHPLUS_DEMO_EMAILS (facultatif) : adresses séparées par des virgules, revue@officinadisegni.fr par défaut.
const EMAILS = new Set(String(process.env.COACHPLUS_DEMO_EMAILS ?? "revue@officinadisegni.fr").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean));
const cache = new Map();
export async function estDemo(sb, owner) {
  if (!owner || !EMAILS.size) return false;
  if (!sb?.auth?.admin?.getUserById) return false;   // base sans comptes (essais locaux)
  if (cache.has(owner)) return cache.get(owner);
  // 3 essais ; sans réponse, on ne sait pas : null, et l'appelant ne fait rien partir (il réessaie plus tard)
  for (let i = 0; i < 3; i++) {
    try {
      const { data, error } = await sb.auth.admin.getUserById(owner); if (error || !data?.user) throw error || new Error("introuvable");
      const oui = EMAILS.has(String(data.user.email || "").toLowerCase()); cache.set(owner, oui); return oui;
    } catch { await new Promise((r) => setTimeout(r, 500 * (i + 1))); }
  }
  return null;
}
export const RES_DEMO = { resultat: "demo", action: "", raison: "", page: "", etapes: 0, jetons: {}, coutUsd: 0 };
