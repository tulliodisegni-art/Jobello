// Coach+ : les achats faits dans l'appli (Apple / Google) arrivent ici par RevenueCat, qui appelle cette adresse
// à chaque achat ou remboursement. La fonction vérifie le secret, puis écrit dans la base (coachplus.evenement) :
// pass de 30 jours ouvert, recharge ajoutée, pass coupé si Apple ou Google rembourse ; abonnement Coach (14,90 €/mois).
// Fonction Supabase de la base Jobolino (plfxbkyxgjeovxlahasg), « Verify JWT » DÉCOCHÉ (RevenueCat n'a pas de jeton Supabase).
// Mot de passe : dans le coffre de la base (coachplus_webhook, créé par coachplus-paiements.sql). Tullio le copie depuis
// l'appli (Coach+ › tableau des coûts › Copier l'en-tête du webhook) et le colle dans RevenueCat › Webhooks › Authorization header.
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.

const BASE = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

// Appel d'une fonction du schéma coachplus, avec la clé serveur
const rpc = (nom: string, corps: unknown) => fetch(`${BASE}/rest/v1/rpc/${nom}`, {
  method: "POST",
  headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, "content-type": "application/json", "content-profile": "coachplus" },
  body: JSON.stringify(corps),
});
let secret = "";
async function lireSecret() {
  if (!secret) { const r = await rpc("cle_webhook", {}); if (r.ok) secret = (await r.json()) ?? ""; else console.error("cle_webhook", r.status); }
  return secret;
}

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
  const entete = req.headers.get("authorization") ?? "";
  if (!entete.startsWith("Bearer ")) return reponse(401, { ok: false });
  const attendu = await lireSecret();
  if (!attendu) return reponse(503, { ok: false }); // base injoignable : RevenueCat réessaiera
  if (!egal(entete, "Bearer " + attendu)) return reponse(401, { ok: false });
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
    transaction: e.transaction_id ?? "", // le remboursement porte le même numéro que l'achat
    expiration: e.expiration_at_ms == null ? "" : String(e.expiration_at_ms), // abonnement Coach : fin de la période payée
  };
  if (e.type === "TEST") return reponse(200, { ok: true, resultat: "essai reçu" });
  // Coach (abonnement mensuel, coach-abonnement.sql) a sa propre écriture ; le reste est Coach+ (pass, recharges)
  const estCoach = String(e.product_id ?? "").split(":")[0] === "coach_mensuel";
  const r = await rpc(estCoach ? "evenement_coach" : "evenement", { p });
  if (!r.ok) { console.error("evenement", r.status, await r.text()); return reponse(500, { ok: false }); } // RevenueCat réessaiera
  const resultat = await r.json();
  console.log(e.type, e.product_id, e.environment, resultat);
  return reponse(200, { ok: true, resultat });
});
