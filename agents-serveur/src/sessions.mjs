// Coach+ : les connexions faites par la personne (« Prends la main ») sont gardées pour les fois suivantes,
// chiffrées (AES-256-GCM) avec une clé qui ne vit que sur le serveur (secret SESSIONS_CLE). La base ne garde
// qu'un texte illisible : même avec un accès à la base, on ne peut pas s'en servir.
// Une seule « session » par personne (tous les sites ensemble) : une connexion ouverte sur un site d'entreprise
// sert aussi quand une autre offre de la même entreprise passe par ce site.

import crypto from "node:crypto";

const MAX_OCTETS = 1.5e6;

function cle() {
  const k = Buffer.from(process.env.SESSIONS_CLE || "", "base64");
  return k.length === 32 ? k : null; // sans clé valide, on ne garde rien (l'agent marche quand même)
}

export function chiffrer(objet, k = cle()) {
  if (!k) return null;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", k, iv);
  const corps = Buffer.concat([c.update(JSON.stringify(objet), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), corps]).toString("base64");
}

export function dechiffrer(texte, k = cle()) {
  if (!k || !texte) return null;
  try {
    const b = Buffer.from(texte, "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", k, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
  } catch { return null; }
}

// Fusionne deux états Playwright (cookies et stockage par site) : le plus récent gagne, les cookies expirés partent
export function fusionner(ancien, nouveau) {
  const maintenant = Date.now() / 1000;
  const cookies = new Map();
  for (const c of [...(ancien?.cookies || []), ...(nouveau?.cookies || [])]) {
    if (c.expires > 0 && c.expires < maintenant) continue;
    cookies.set(`${c.name}|${c.domain}|${c.path}`, c);
  }
  const origins = new Map();
  for (const o of [...(ancien?.origins || []), ...(nouveau?.origins || [])]) origins.set(o.origin, o);
  let etat = { cookies: [...cookies.values()], origins: [...origins.values()] };
  if (JSON.stringify(etat).length > MAX_OCTETS) etat = { cookies: etat.cookies, origins: [] };
  return etat;
}

export async function lireSession(cp, owner) {
  if (!cle()) return null;
  const { data } = await cp.from("sessions").select("etat").eq("owner", owner).maybeSingle();
  return dechiffrer(data?.etat);
}

export async function garderSession(cp, owner, context) {
  if (!cle() || !context) return;
  try {
    const nouveau = await context.storageState();
    const ancien = await lireSession(cp, owner);
    const etat = chiffrer(fusionner(ancien, nouveau));
    if (etat) await cp.from("sessions").upsert({ owner, etat, maj: new Date().toISOString() });
  } catch (e) { console.error("session non gardée :", e.message); }
}
