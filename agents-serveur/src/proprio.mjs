// Le compte de Tullio peut confier ses candidatures au serveur (24/12/2026), mais ses autres travaux restent à ses tâches Claude :
// préparations d'entretien, dossiers de compétences et mails. Le serveur n'y touche pas : pas de travail fait deux fois,
// pas de dossier noté « introuvable » faute d'accès à son Gmail, et sa règle « seules les relances partent seules » reste tenue.
// Son compte se reconnaît comme dans supabase/coachplus-paiements.sql : abonné « manuel » sans date de fin.
/** true : ses tâches Claude s'en occupent ; false : le serveur travaille ; null : la base ne répond pas (les passages réguliers ne font rien et réessaient). */
export async function gardeSesTaches(cp, owner) {
  try {
    const { data, error } = await cp.from("abonnes").select("source, jusqu_au").eq("owner", owner).maybeSingle();
    if (error) throw error;
    return !!data && data.source === "manuel" && !data.jusqu_au;
  } catch (e) { console.error("compte", String(owner).slice(0, 8), ":", e?.message || e); return null; }
}
