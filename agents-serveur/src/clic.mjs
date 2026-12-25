// Tour 11 : « l'agent a cliqué » est noté dans la fiche (envoi.clic = numéro de CET envoi). Si le serveur s'arrête net,
// coachplus.prendre (supabase/correctifs-tour-11-2026-12-25.sql) ne la remet pas en file : « à vérifier par toi ».
export async function noterClicEnvoi(sb, owner, path, envoiId) {
  const { data, error } = await sb.from("docs").select("data").eq("owner", owner).eq("path", path).maybeSingle();
  if (error || !data?.data?.envoi) return false;
  const { error: e2 } = await sb.from("docs").update({ data: { ...data.data, envoi: { ...data.data.envoi, clic: String(envoiId) } }, updated_at: new Date().toISOString() }).eq("owner", owner).eq("path", path);
  return !e2;
}
