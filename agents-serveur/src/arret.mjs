// 25/12/2026 4e passe : « Mettre en pause », « Tout arrêter », « Arrêter mon agent » et le retrait de l'accord IA arrêtent
// vraiment les agents du serveur. Tout se lit dans le profil (profil/main), écrit par l'appli :
//   recherche.mode = "pause" | "arret" (même pause finie : on attend que la personne dise qu'elle reprend)
//   accordIA = { ok: false }  (case « J'accepte… Claude » décochée dans Réglages)
/** "pause", "arret", "accord" (accord retiré) ou "" (rien ne bloque). */
export function agentArrete(profil) {
  const m = profil?.recherche?.mode;
  if (m === "pause" || m === "arret") return m;
  return profil?.accordIA?.ok === false ? "accord" : "";
}
// 25/12/2026 4e passe, tour 4 : veille douce ou « je garde un œil » : rien ne part tout seul
export const veilleDiscrete = (profil) => ["douce", "oeil"].includes(profil?.recherche?.mode);
/** Candidature en pause, « J'arrête », abandonnée, refusée ou archivée : l'agent n'y touche plus de lui-même. */
export const candidatureFermee = (c) => ["stop", "pause"].includes(c?.decision) || ["abandon", "refus"].includes(c?.statut) || !!c?.archive;
/** Profil relu dans la base ; null = on ne sait pas. */
export async function lireProfil(sb, owner) {
  try {
    const { data, error } = await sb.from("docs").select("data").eq("owner", owner).eq("path", "profil/main").maybeSingle();
    return error ? null : data?.data || {};
  } catch { return null; }
}
/** Profil relu dans la base ; null = on ne sait pas (la base ne répond pas) : l'appelant ne fait rien partir. */
export async function lireArret(sb, owner) {
  const p = await lireProfil(sb, owner);
  return p === null ? null : agentArrete(p);
}
// 25/12/2026 4e passe, tour 7 : ce que l'agent relit pendant qu'il travaille. « fiche » = statut de la candidature
export async function lireEnvoi(sb, owner, path) {
  return sb.from("docs").select("statut:data->envoi->>statut, debut:data->envoi->>debut, decision:data->>decision, fiche:data->>statut").eq("owner", owner).eq("path", path).maybeSingle();
}
/** Fiche qui n'est plus « À envoyer » (abandonnée, envoyée à la main, entretien…). */
export const plusAEnvoyer = (x) => !!x?.fiche && x.fiche !== "a_envoyer";
/** Le travail en cours doit s'arrêter : fiche supprimée, envoi plus « en cours » pour CE travail, pause, ou plus à envoyer. */
export const travailCoupe = (x, debut = "") => !x || x.statut !== "en_cours" || ["stop", "pause"].includes(x.decision) || plusAEnvoyer(x) || (!!debut && !!x.debut && x.debut !== debut);
