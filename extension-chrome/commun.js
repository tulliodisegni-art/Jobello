/* Partagé par la fenêtre (popup.js) et le travail en arrière-plan (background.js) : la session et la base. */
export const BASE = "https://plfxbkyxgjeovxlahasg.supabase.co";
export const CLE = "sb_publishable_SqXqsjyHPQ9D8bb7k_JdfQ_VYYqN8Hv"; // clé publique (faite pour être publique ; les règles de la base protègent chaque compte)
export const SERVEUR = "https://jobolino-agents.fly.dev";
export const SITES = { origins: ["https://*/*"] }; // demandé seulement si la personne allume l'agent

/* ---------- session (gardée dans le stockage de l'extension, sur cet ordinateur seulement) ---------- */
export const lireSession = async () => (await chrome.storage.local.get("session")).session || null;
export const garderSession = (s) => chrome.storage.local.set({ session: s });
export const oublierSession = () => chrome.storage.local.remove("session");
export const versSession = (r) => ({ access_token: r.access_token, refresh_token: r.refresh_token, expires_at: r.expires_at || Math.floor(Date.now() / 1000) + (r.expires_in || 3600), user: { id: r.user && r.user.id, email: r.user && r.user.email } });

export async function auth(chemin, corps) {
  let r;
  try { r = await fetch(BASE + "/auth/v1/" + chemin, { method: "POST", headers: { "content-type": "application/json", apikey: CLE }, body: JSON.stringify(corps) }); }
  catch { throw new Error("Pas de connexion internet. Réessaie dans un instant."); }
  const o = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(o.msg || o.error_description || o.message || "Erreur " + r.status); e.status = r.status; e.code = o.error_code || o.code || ""; throw e; }
  return o;
}

export async function sessionValide() {
  const s = await lireSession();
  if (!s || !s.refresh_token) return null;
  if (s.expires_at - 60 > Date.now() / 1000) return s;
  try { const n = versSession(await auth("token?grant_type=refresh_token", { refresh_token: s.refresh_token })); await garderSession(n); return n; }
  catch (e) { if (e.status >= 400 && e.status < 500) { await oublierSession(); return null; } throw e; }
}

export async function rest(s, chemin, options = {}) {
  let r;
  try { r = await fetch(BASE + "/rest/v1/" + chemin, { ...options, headers: { apikey: CLE, authorization: "Bearer " + s.access_token, "content-type": "application/json", ...(options.headers || {}) } }); }
  catch { throw new Error("Pas de connexion internet. Réessaie dans un instant."); }
  if (r.status === 401) { const e = new Error("Session expirée"); e.status = 401; throw e; }
  if (!r.ok) throw new Error("Jobolino n'a pas pu enregistrer (erreur " + r.status + "). Réessaie dans un instant.");
  const t = await r.text(); return t ? JSON.parse(t) : null;
}

/** « Cet ordinateur peut postuler » (ou plus) : profil.coachplusChrome et l'heure de la dernière fois vu. */
export const direPresence = (s, actif) => rest(s, "rpc/coachplus_chrome_vu", { method: "POST", body: JSON.stringify({ p_actif: actif }) });
