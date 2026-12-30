// Fonction Supabase « lire-offre » (30/12/2026) : le texte d'une offre dont le site n'a que le titre, avant d'écrire CV et lettre.
// Séparée de « offres » (la recherche automatique) pour ne pas y toucher. Même lecture que agents-serveur/src/lire-offre.mjs :
// seulement une offre de la personne (liste du jour ou offres gardées), robots.txt et sites interdits respectés, rien d'écrit.
// « Verify JWT » est désactivé : la fonction vérifie elle-même le jeton de connexion.
const SB_URL = Deno.env.get("SUPABASE_URL") || "https://vvxkkqcmjrwytagbxdfg.supabase.co";
const SRV = (() => {
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); if (k && k.default) return String(k.default); } catch { /* ancienne clé */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
})();
const PUB = "sb_publishable_A-kJQIoJXxdXmjHF8iM40g_RP6myhMo";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-cron", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const H = () => (SRV.startsWith("sb_") ? { apikey: SRV, "Content-Type": "application/json" } : { apikey: SRV, Authorization: `Bearer ${SRV}`, "Content-Type": "application/json" });
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { ...init, headers: { ...H(), ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`${path} : ${r.status} ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const getDoc = async (owner: string, path: string) => ((await rest(`docs?owner=eq.${owner}&path=eq.${encodeURIComponent(path)}&select=data`)) || [])[0]?.data || null;
const UA = "JobolinoBot/1.0 (+https://officinadisegni.fr)";
const decoder = (s: string) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&apos;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
const sansBalises = (s: string) => decoder(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
function adresseInterne(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return true;
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
    if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local") || h.endsWith(".flycast")) return true;
    if (h.includes(":")) return h === "::1" || h === "::" || /^(fc|fd|fe80)/i.test(h) || h.startsWith("::ffff:");
    const ip = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (!ip) return !h.includes(".") || /^\d+$/.test(h) || /^0x/i.test(h); // nom sans point, ou adresse écrite en un seul nombre
    const [a, b] = [+ip[1], +ip[2]];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  } catch { return true; }
}
async function hoteInterne(url: string): Promise<boolean> {
  if (adresseInterne(url)) return true;
  const h = new URL(url).hostname;
  if (h.startsWith("[") || /^\d+\.\d+\.\d+\.\d+$/.test(h)) return false;
  // nom d'apparence publique qui pointe vers l'intérieur (si la résolution n'est pas disponible ici, la vérification ci-dessus reste)
  for (const type of ["A", "AAAA"] as const) {
    try { const r = await Deno.resolveDns(h, type) as string[]; if (r.some((ip) => adresseInterne("http://" + (ip.includes(":") ? `[${ip}]` : ip) + "/"))) return true; } catch { /* pas d'enregistrement de ce type */ }
  }
  return false;
}
const INTERDITS = /(^|\.)(indeed|linkedin|glassdoor)\.((com|co)(\.[a-z]{2})?|[a-z]{2})$|(^|\.)(monster|apec|cadremploi|hellowork|jobteaser|meteojob|monjob|talent|jobijoba|keljob|welcometothejungle|smartrecruiters|recruitee|facebook|instagram|twitter|youtube|x)\.(com|fr|co|io|net)$|^candidat\.francetravail\.fr$/i;
function hoteInterdit(url: string): boolean {
  try { let h = new URL(url).hostname.toLowerCase(); while (h.endsWith(".")) h = h.slice(0, -1); return INTERDITS.test(h); } catch { return true; }
}
type Regle = { oui: boolean; motif: string };
const ROBOTS_MAX = 64 * 1024, REGLES_MAX = 500;
function lireRobots(txt: string): Regle[] {
  const groupes: { agents: string[]; regles: Regle[] }[] = []; let g: { agents: string[]; regles: Regle[] } | null = null, ouvert = false;
  for (const brut of txt.slice(0, ROBOTS_MAX).split("\n")) {
    const ligne = brut.split("#")[0], i = ligne.indexOf(":"); if (i < 0) continue;
    const k = ligne.slice(0, i).trim().toLowerCase(), v = ligne.slice(i + 1).trim();
    if (k === "user-agent") { if (!ouvert || !g) { g = { agents: [], regles: [] }; groupes.push(g); ouvert = true; } g.agents.push(v.toLowerCase()); continue; }
    if (!g) continue;
    if (k === "allow" || k === "disallow") { ouvert = false; if (v) g.regles.push({ oui: k === "allow", motif: v }); }
    else if (k === "crawl-delay") ouvert = false;
  }
  const nous = groupes.filter((x) => x.agents.some((a) => a.includes("jobolinobot")));
  return (nous.length ? nous : groupes.filter((x) => x.agents.includes("*"))).flatMap((x) => x.regles).slice(0, REGLES_MAX);
}
function correspondMotif(motif: string, chemin: string): boolean {
  const fin = motif.endsWith("$"), bouts = (fin ? motif.slice(0, -1) : motif).split("*");
  if (!chemin.startsWith(bouts[0])) return false;
  let pos = bouts[0].length;
  if (bouts.length === 1) return !fin || chemin.length === pos;
  for (let i = 1; i < bouts.length; i++) {
    if (fin && i === bouts.length - 1) return chemin.length - bouts[i].length >= pos && chemin.endsWith(bouts[i]);
    const j = chemin.indexOf(bouts[i], pos); if (j < 0) return false;
    pos = j + bouts[i].length;
  }
  return true;
}
function permis(regles: Regle[], chemin: string): boolean {
  let meilleur: Regle | null = null;
  for (const r of regles) {
    if (correspondMotif(r.motif, chemin) && (!meilleur || r.motif.length > meilleur.motif.length || (r.motif.length === meilleur.motif.length && r.oui))) meilleur = r;
  }
  return !meilleur || meilleur.oui;
}
async function debut(r: Response, max: number): Promise<string> {
  const lecteur = r.body?.getReader(); if (!lecteur) return "";
  const decodeur = new TextDecoder(); let txt = "", octets = 0;
  while (octets < max) {
    const { done, value } = await lecteur.read(); if (done) break;
    octets += value.byteLength; txt += decodeur.decode(value, { stream: true });
  }
  await lecteur.cancel().catch(() => {});
  return txt;
}
async function robotsPermet(url: string): Promise<boolean> {
  const u = new URL(url), ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    let cible = new URL("/robots.txt", u).href;
    for (let i = 0; i < 4; i++) {
      if (hoteInterdit(cible) || await hoteInterne(cible)) return false;
      const r = await fetch(cible, { signal: ctrl.signal, redirect: "manual", headers: { "User-Agent": UA } });
      const loc = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
      if (loc) { cible = new URL(loc, cible).href; continue; }
      if (r.status === 200) return permis(lireRobots(await debut(r, ROBOTS_MAX)), u.pathname + u.search);
      return r.status >= 400 && r.status < 500 && r.status !== 429; // pas de robots.txt ; sinon, dans le doute, on ne lit pas
    }
    return false;
  } catch { return false; } finally { clearTimeout(t); }
}
async function fetchPublic(url: string, init: RequestInit): Promise<Response | null> {
  for (let i = 0; i < 6; i++) {
    if (hoteInterdit(url) || await hoteInterne(url) || !(await robotsPermet(url))) return null;
    const r = await fetch(url, { ...init, redirect: "manual" });
    const loc = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
    if (!loc) return r;
    url = new URL(loc, url).href;
  }
  return null;
}
async function lireJson(url: string, init: RequestInit = {}) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
  try { const r = await fetch(url, { ...init, signal: ctrl.signal, headers: { "User-Agent": UA, Accept: "application/json", ...(init.headers || {}) } }); if (!r.ok) { console.log("api", r.status, url.slice(0, 80)); return null; } return await r.json(); }
  catch (e) { console.log("api", String(e).slice(0, 80)); return null; } finally { clearTimeout(t); }
}
const nbMots = (s: unknown) => String(s || "").split(/\s+/).filter(Boolean).length;
function ficheOffre(html: string): { description: string; ville: string } | null {
  for (const m of html.slice(0, 3e6).matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j: unknown; try { j = JSON.parse(m[1].trim()); } catch { continue; }
    const pile: unknown[] = [j];
    for (let n = 0; pile.length && n < 200; n++) {
      const x = pile.shift() as Record<string, any>;
      if (!x || typeof x !== "object") continue;
      if (Array.isArray(x)) { pile.push(...x); continue; }
      if ([].concat(x["@type"] || []).includes("JobPosting" as never) && x.description) {
        const lieu = ([] as Record<string, any>[]).concat(x.jobLocation || [])[0]?.address;
        const description = sansBalises(decoder(String(x.description))).slice(0, 4000);
        return description ? { description, ville: lieu && typeof lieu === "object" ? String(lieu.addressLocality || "") : "" } : null;
      }
      if (x["@graph"]) pile.push(x["@graph"]);
    }
  }
  // sinon le texte principal (même règle que texteDePage, veille-sources.mjs) : jamais tout le <body>
  const h = html.slice(0, 3e6).replace(/<(script|style|noscript|svg|template|nav|header|footer|form|aside|button|select|dialog)\b[\s\S]*?<\/\1>/gi, " ");
  const zone = (h.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) || h.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) || [])[1] || "";
  if (!/mission|profil|poste|responsabilit|comp[ée]tence|exp[ée]rience|description|requirements|responsibilit|qualification/i.test(zone)) return null;
  const t = sansBalises(zone);
  return nbMots(t) >= 60 ? { description: t.slice(0, 4000), ville: "" } : null;
}
async function ficheWorkday(url: string): Promise<{ description: string; ville: string } | null> {
  const u = new URL(url); if (!u.hostname.toLowerCase().endsWith(".myworkdayjobs.com")) return null;
  const seg = u.pathname.split("/").filter(Boolean).filter((x) => !/^[a-z]{2}-[A-Z]{2}$/.test(x)); if (seg[1] !== "job" || seg.length < 3) return null;
  const adresse = `https://${u.hostname}/wday/cxs/${u.hostname.split(".")[0]}/${seg.join("/")}`;
  if (!(await robotsPermet(adresse))) return null;
  const i = (await lireJson(adresse))?.jobPostingInfo, description = sansBalises(decoder(String(i?.jobDescription || ""))).slice(0, 4000);
  return description ? { description, ville: String(i.location || "") } : null;
}
async function lirePage(url: string): Promise<string | null> {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetchPublic(url, { signal: ctrl.signal, headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html,application/xhtml+xml" } });
    if (!r || !r.ok) { console.log("page", r ? r.status : "refusée", url.slice(0, 80)); return null; }
    return await debut(r, 3e6);
  } catch (e) { console.log("page", String(e).slice(0, 100)); return null; } finally { clearTimeout(t); }
}
async function lireOffre(owner: string, url: string) {
  if (url.length > 2000 || !/^https?:\/\//i.test(url)) return { ok: false, raison: "adresse" };
  const o = (((await getDoc(owner, "alertes/jour"))?.offres || []) as Record<string, unknown>[]).find((x) => x && x.url === url);
  if (!o && !(((await getDoc(owner, "demandes/gardees"))?.liste || []) as Record<string, unknown>[]).some((g) => g && g.url === url && !g.abandon)) return { ok: false, raison: "inconnue" };
  if (o && nbMots(o.description) >= 50) return { ok: true, description: String(o.description) };
  const pg = await lirePage(url), f = (pg && ficheOffre(pg)) || await ficheWorkday(url);
  return f ? { ok: true, ...f } : { ok: false, raison: "illisible" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (!SRV) return json({ erreur: "configuration" }, 500);
    const jeton = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const u = jeton ? await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: PUB, Authorization: `Bearer ${jeton}` } }) : null;
    if (!u || !u.ok) return json({ erreur: "connexion nécessaire" }, 401);
    const id = (await u.json()).id as string, corps = await req.json().catch(() => ({}));
    if (!corps || typeof corps.lire !== "string") return json({ erreur: "adresse manquante" }, 400);
    return json(await lireOffre(id, corps.lire));
  } catch (e) { console.log(String(e)); return json({ erreur: "erreur" }, 500); }
});
