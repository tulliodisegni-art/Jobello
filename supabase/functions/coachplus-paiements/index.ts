// Coach+ : les achats faits dans l'appli (Apple / Google) arrivent ici par RevenueCat, qui appelle cette adresse
// à chaque achat ou remboursement. La fonction vérifie le secret, puis écrit dans la base (coachplus.evenement) :
// pass de 30 jours ouvert, recharge ajoutée, pass coupé si Apple ou Google rembourse.
// Fonction Supabase de la base Jobolino (plfxbkyxgjeovxlahasg), « Verify JWT » DÉCOCHÉ (RevenueCat n'a pas de jeton Supabase).
// Secret à poser (Edge Functions › Secrets) : COACHPLUS_WEBHOOK = un long mot de passe au hasard ;
// le même est mis dans RevenueCat › Integrations › Webhooks › Authorization header, sous la forme « Bearer <le secret> ».
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.

const BASE = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SECRET = Deno.env.get("COACHPLUS_WEBHOOK") ?? "";

// Comparaison en temps constant (on ne laisse pas deviner le secret lettre par lettre)
function egal(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

const reponse = (code: number, o: unknown) => new Response(JSON.stringify(o), { status: code, headers: { "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return reponse(405, { ok: false });
  if (!SECRET || !egal(req.headers.get("authorization") ?? "", "Bearer " + SECRET)) return reponse(401, { ok: false });
  let corps: { event?: Record<string, unknown> };
  try { corps = await req.json(); } catch { return reponse(400, { ok: false }); }
  const e = corps.event ?? {};
  // Le compte RevenueCat porte l'identifiant du compte Jobolino (l'appli le donne à l'achat) ;
  // un achat fait avant la connexion a un identifiant « $RCAnonymousID: » : on cherche alors dans les alias.
  const ids = [e.app_user_id, e.original_app_user_id, ...((e.aliases as string[]) ?? [])].map(String);
  const owner = ids.find((x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x)) ?? null;
  const prix = e.currency === "EUR" ? e.price_in_purchased_currency : null; // en euros seulement (le reste : on ne devine pas le change)
  const p = {
    id: e.id, type: e.type, owner, produit: e.product_id, store: e.store, environnement: e.environment,
    prix_eur: prix == null ? "" : String(prix), motif: e.cancel_reason ?? "",
  };
  if (e.type === "TEST") return reponse(200, { ok: true, resultat: "essai reçu" });
  const r = await fetch(`${BASE}/rest/v1/rpc/evenement`, {
    method: "POST",
    headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, "content-type": "application/json", "content-profile": "coachplus" },
    body: JSON.stringify({ p }),
  });
  if (!r.ok) { console.error("evenement", r.status, await r.text()); return reponse(500, { ok: false }); } // RevenueCat réessaiera
  const resultat = await r.json();
  console.log(e.type, e.product_id, e.environment, resultat);
  return reponse(200, { ok: true, resultat });
});
