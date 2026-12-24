// Fonction « fenetre » de la base Jobolino (appli des stores) — 24/12/2026, demande de Tullio : la fenêtre
// « Partager › Jobolino » de l'iPhone montre la vraie page de l'appli. Il lui faut sa PROPRE session du compte :
// si l'extension utilisait celle de l'appli, son renouvellement (rotation des jetons de Supabase) déconnecterait l'appli.
// Même méthode que Mijonote (fonction « mijonote », action « session ») : l'appli connectée appelle cette fonction avec son
// jeton ; on vérifie le compte, on fabrique un lien magique SANS envoyer d'e-mail, et on rend seulement son empreinte
// (hashed_token). L'appli l'échange aussitôt (verifyOtp) contre une 2e session, rangée dans le trousseau partagé avec l'extension.
// Déploiement : tableau de bord Supabase › Edge Functions › « fenetre », en décochant « Verify JWT with legacy secret »
// (le jeton est vérifié ici, par auth.getUser).
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "apikey, authorization, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

// clé secrète du serveur : la nouvelle (SUPABASE_SECRET_KEYS « default »), sinon l'ancienne service_role
const SRV = (() => {
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); if (k && k.default) return String(k.default); } catch { /* ancienne clé */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
})();
const admin = () => createClient(Deno.env.get("SUPABASE_URL") || "", SRV, { auth: { persistSession: false, autoRefreshToken: false } });

// Plafond simple par compte, gardé en mémoire de l'instance : une session par appareil suffit, l'appli n'en redemande
// que si la sienne a disparu.
const vus = new Map<string, number[]>();
function tropSouvent(id: string) {
  const t = Date.now(), l = (vus.get(id) || []).filter((x) => t - x < 3600_000);
  l.push(t); vus.set(id, l);
  return l.length > 20;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "méthode" }, 405);
  let body: { action?: string } = {};
  try { body = await req.json(); } catch { /* vide */ }
  if (body?.action !== "session") return json({ error: "action inconnue" }, 400);
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt || !SRV) return json({ error: "connecte-toi à Jobolino" }, 401);
  const sb = admin();
  const { data } = await sb.auth.getUser(jwt);
  const u = data?.user;
  if (!u) return json({ error: "connecte-toi à Jobolino" }, 401);
  if (!u.email) return json({ error: "compte sans adresse e-mail" }, 400);
  if (tropSouvent(u.id)) return json({ error: "trop de demandes, réessaie plus tard" }, 429);
  const { data: l, error } = await sb.auth.admin.generateLink({ type: "magiclink", email: u.email });
  const h = l?.properties?.hashed_token;
  if (error || !h || l?.user?.id !== u.id) return json({ error: "session impossible" }, 500);
  return json({ token_hash: h });
});
