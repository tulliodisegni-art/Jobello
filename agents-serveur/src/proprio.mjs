// Le compte de Tullio peut confier ses candidatures au serveur (24/12/2026), mais ses autres travaux restent à ses tâches Claude
// (préparations d'entretien, dossiers de compétences, mails) tant que coachplus.config.proprio_par_appli est à faux : pas de
// travail fait deux fois, pas de dossier noté « introuvable » faute d'accès à son Gmail. À vrai (25/12/2026,
// supabase/proprio-par-appli.sql, après l'arrêt de ses tâches), son compte est traité comme les autres.
// Son compte se reconnaît comme dans supabase/coachplus-paiements.sql : abonné « manuel » sans date de fin.

export const PLAFOND_MAILS_USD = 2;
/** Réglages des mails (supabase/mails-pour-tous.sql) ; null = la base ne répond pas. */
export async function reglagesMails(cp) {
  try {
    const { data, error } = await cp.from("config").select("*").eq("id", 1).maybeSingle();
    if (error) throw error;
    return { pourTous: data?.mails_pour_tous !== false, plafondUsd: Number(data?.plafond_mails_usd ?? PLAFOND_MAILS_USD), proprioParAppli: data?.proprio_par_appli === true };
  } catch (e) { console.error("réglages mails :", e?.message || e); return null; }
}

/** true : ses tâches Claude s'en occupent ; false : le serveur travaille ; null : la base ne répond pas (les passages réguliers ne font rien et réessaient). */
export async function gardeSesTaches(cp, owner) {
  try {
    const { data, error } = await cp.from("abonnes").select("source, jusqu_au").eq("owner", owner).maybeSingle();
    if (error) throw error;
    if (!(data && data.source === "manuel" && !data.jusqu_au)) return false;
    return !(await reglagesMails(cp))?.proprioParAppli;   // interrupteur illisible : on n'y touche pas
  } catch (e) { console.error("compte", String(owner).slice(0, 8), ":", e?.message || e); return null; }
}

/**
 * Les mails (lecture, réponses, relances, alertes) sont ouverts à tout compte connecté, abonné ou non (config.mails_pour_tous).
 * { abonne } si le serveur s'occupe des mails de ce compte, sinon null. Le reste de Coach+ reste aux abonnés.
 */
export async function accesMails(cp, owner, { recu = false } = {}) {
  const g = await gardeSesTaches(cp, owner);
  // base muette : un passage régulier réessaiera ; un mail reçu (recu) ne reviendra pas, on le range (comme avant)
  if (g === true || (g === null && !recu)) return null;
  const { data: actif, error } = await cp.rpc("abonne_actif", { p_owner: owner });
  if (error) { if (recu) throw new Error("abonnement illisible"); return null; }   // on ne sait pas : le mail reçu est gardé et relu
  if (actif) return { abonne: true };
  const r = await reglagesMails(cp);
  if (!r && recu) throw new Error("réglages illisibles");
  return r?.pourTous ? { abonne: false } : null;
}
