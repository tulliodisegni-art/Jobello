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
/** Profil relu dans la base ; null = on ne sait pas (la base ne répond pas) : l'appelant ne fait rien partir. */
export async function lireArret(sb, owner) {
  try {
    const { data, error } = await sb.from("docs").select("data").eq("owner", owner).eq("path", "profil/main").maybeSingle();
    if (error) return null;
    return agentArrete(data?.data);
  } catch { return null; }
}
