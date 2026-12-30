// Fonction Supabase « offres » : la recherche automatique des offres pour les utilisateurs de Jobello
// (tous sauf le propriétaire, qui a sa propre veille Claude). Sans IA, sans clé et sans frais (v5, 11/12/2026) :
// les offres viennent des pages de résultats publiques de HelloWork, France Travail, LinkedIn, Jobijoba et Talent.com (7 derniers jours, 22/12/2026),
// cherchées d'après la fiche de chacun (postes visés, ville, trajet, contrats, mots à éviter), notées par mots-clés,
// puis rangées dans alertes/jour. (Adzuna abandonné : son API demande désormais une carte bancaire.)
// Sur le site, le déclencheur push_jobello_offres envoie ensuite la notification « N nouvelles offres pour toi ».
// Appels : 5 fois par jour par pg_cron (7 h, 10 h, 13 h, 16 h, 19 h, heure de Paris, depuis le 22/12/2026) (en-tête x-cron = push_config.cron_secret), ou par l'appli pour un seul
// utilisateur (« Chercher maintenant », avec son jeton de connexion, une fois par heure au plus).
// « Verify JWT » est désactivé : la fonction vérifie elle-même le code du réveil ou le jeton.

// Le même code sert aux deux bases (18/12/2026) :
// - « Jobello » (le site sur invitation) : la veille de Tullio passe par Claude, il n'est pas dans la recherche automatique ;
// - « Jobolino » (l'appli des stores, comptes à part) : tout le monde a la recherche automatique.
const SB_URL = Deno.env.get("SUPABASE_URL") || "https://vvxkkqcmjrwytagbxdfg.supabase.co";
const SITE = SB_URL.includes("vvxkkqcmjrwytagbxdfg");
// clé secrète du serveur : la nouvelle (SUPABASE_SECRET_KEYS « default »), sinon l'ancienne service_role
const SRV = (() => {
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); if (k && k.default) return String(k.default); } catch { /* ancienne clé */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
})();
const PUB = SITE ? "sb_publishable_A-kJQIoJXxdXmjHF8iM40g_RP6myhMo" : "sb_publishable_SqXqsjyHPQ9D8bb7k_JdfQ_VYYqN8Hv";
const PROPRIO = SITE ? "36cd7f8d-6cb5-4dcc-8a44-b915f98212f2" : ""; // Tullio : sa veille passe par Claude (site seulement)
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-cron", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// clé serveur : ancienne forme (jeton) ou nouvelle (sb_secret_…, à mettre seulement dans « apikey »)
const H = () => (SRV.startsWith("sb_") ? { apikey: SRV, "Content-Type": "application/json" } : { apikey: SRV, Authorization: `Bearer ${SRV}`, "Content-Type": "application/json" });
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { ...init, headers: { ...H(), ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`${path} : ${r.status} ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const getDoc = async (owner: string, path: string) => ((await rest(`docs?owner=eq.${owner}&path=eq.${encodeURIComponent(path)}&select=data`)) || [])[0]?.data || null;
const setDoc = (owner: string, path: string, col: string, data: unknown) =>
  rest("docs?on_conflict=owner,path", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ owner, path, col, data, updated_at: new Date().toISOString() }]) });

/* ---------- Texte ---------- */
const norm = (s: string) => " " + String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/<[^>]+>/g, " ").replace(/[^a-z0-9+#]+/g, " ").trim() + " ";
const VIDES = new Set(["de", "des", "du", "la", "le", "les", "et", "en", "a", "au", "aux", "un", "une", "h", "f", "hf", "fh", "pour", "sur", "dans", "ou", "d", "l"]);
const mots = (s: string) => norm(s).trim().split(" ").filter((w) => w.length > 1 && !VIDES.has(w));
const contient = (txt: string, terme: string) => { const t = norm(terme).trim(); return !!t && txt.includes(" " + t + " "); };
const PRESTA = /\b(alten|altran|capgemini|segula|akkodis|expleo|assystem|ausy|aktor|amaris|modis|adecco|manpower|randstad|synergie|crit|start people|proman|interim|intérim|recrutement|ressources|cabinet|consulting|conseil|ingenierie|ingénierie|engineering|esn|hays|michael page|page personnel|robert half|spring|fed|kicklox|hireos|talents|carrieres|carrières)\b/i;

/* Trajet maximum → rayon autour de la ville (km) */
const RAYON: Record<string, number> = { "30 min": 15, "45 min": 25, "40 min à 1 h": 30, "1 h": 35, "1 h 15": 45, "1 h 30": 60 };

type Offre = Record<string, unknown> & { url: string; titre: string; entreprise: string };
/* ---------- Sources gratuites, sans clé : HelloWork et France Travail (lecture des pages de résultats publiques) ---------- */
// 25/12/2026 (choix de Tullio « alertes mail + API officielles ») : on se présente honnêtement, et on ne lit plus les sites dont
// les CGU ou le robots.txt interdisent les robots (HelloWork, LinkedIn, Jobijoba, Talent.com, page de recherche France Travail,
// API SmartRecruiters). Leurs offres arrivent par les alertes mail transférées (agents-serveur/src/alertes.mjs).
const UA = "JobolinoBot/1.0 (+https://officinadisegni.fr)";
const decoder = (s: string) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&apos;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
const sansBalises = (s: string) => decoder(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
function texte(html: string, base: string): string {
  let h = html.replace(/<(script|style|noscript|svg|head|template)[\s\S]*?<\/\1>/gi, " ");
  h = h.replace(/<a\b(?:[^>"']|"[^"]*"|'[^']*')*?href\s*=\s*["']([^"'#][^"']*)["'](?:[^>"']|"[^"]*"|'[^']*')*>([\s\S]*?)<\/a>/gi, (_, href, inner) => {
    const t = inner.replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, " ").replace(/\s+/g, " ").trim();
    let u = href; try { u = new URL(decoder(href), base).href; } catch { /* tel quel */ }
    return t ? ` ${t} [${u}] ` : " ";
  });
  h = h.replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr|\/article|\/section)\b[^>]*>/gi, "\n");
  h = decoder(h.replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, " "));
  return h.replace(/[ \t]+/g, " ").replace(/\n\s*/g, "\n").replace(/\n{2,}/g, "\n").trim();
}
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
/* 25/12/2026 4e passe : l'adresse d'un « site carrière » vient de la personne : jamais une adresse du réseau interne
   (même règle que hoteInterne dans agents-serveur/src/navigateur.mjs). */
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
/* Sites dont les CGU ou le robots.txt refusent la lecture automatique : jamais lus, même si la personne en colle l'adresse
   (même règle que dans agents-serveur/src/veille-sources.mjs). */
const INTERDITS = /(^|\.)(indeed|linkedin|glassdoor)\.((com|co)(\.[a-z]{2})?|[a-z]{2})$|(^|\.)(monster|apec|cadremploi|hellowork|jobteaser|meteojob|monjob|talent|jobijoba|keljob|welcometothejungle|smartrecruiters|recruitee|facebook|instagram|twitter|youtube|x)\.(com|fr|co|io|net)$|^candidat\.francetravail\.fr$/i;
function hoteInterdit(url: string): boolean {
  try { let h = new URL(url).hostname.toLowerCase(); while (h.endsWith(".")) h = h.slice(0, -1); return INTERDITS.test(h); } catch { return true; }
}
/* robots.txt de l'hôte, avant de lire une page carrière (mêmes règles que veille-sources.mjs : sans regex construite) */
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
// Lecture gardée : chaque adresse, redirections comprises (5 au plus), est vérifiée avant d'être lue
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
async function lirePage(url: string, essai = 0, garde = false): Promise<{ html: string; url: string } | null> {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const init: RequestInit = { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html,application/xhtml+xml" } };
    let adresse = url;
    let r: Response;
    if (garde) {
      const x = await fetchPublic(url, { ...init, redirect: "manual" }); if (!x) return null;
      r = x; adresse = x.url || url;
    } else { r = await fetch(url, init); adresse = r.url; }
    // LinkedIn répond 429 quand on enchaîne trop vite : on attend un peu et on réessaie une fois
    if (r.status === 429 && !essai) { clearTimeout(t); await attendre(2500 + Math.random() * 1500); return lirePage(url, 1, garde); }
    if (!r.ok) { console.log("page", r.status, url.slice(0, 80)); return null; }
    return { html: await r.text(), url: adresse };
  } catch (e) { console.log("page", String(e).slice(0, 100)); return null; } finally { clearTimeout(t); }
}
// « il y a 3 jours », « Publié hier », « aujourd'hui », « il y a 8 heures » → date ISO ; null si inconnue
function dateRel(s: string): string | null {
  const n = norm(s), j = new Date();
  if (/ (heure|heures|minute|minutes|aujourd hui|instant) /.test(n)) return j.toISOString().slice(0, 10);
  if (/ hier /.test(n)) { j.setDate(j.getDate() - 1); return j.toISOString().slice(0, 10); }
  const m = n.match(/ (\d+) jours? /); if (m) { j.setDate(j.getDate() - +m[1]); return j.toISOString().slice(0, 10); }
  const m2 = n.match(/ (\d+) mois /); if (m2) { j.setDate(j.getDate() - 30 * +m2[1]); return j.toISOString().slice(0, 10); }
  return null;
}
const CONTRAT = /^(CDI|CDD|Intérim|Interim|Stage|Alternance|Freelance|Indépendant|Saisonnier)\b/i;
type Brute = { url: string; titre: string; entreprise: string; ville: string; type: string; salaire: string; date: string | null; description: string; source: string; lienPostuler?: string; alternance?: boolean };

async function chercherHelloWork(quoi: string, ville: string): Promise<Brute[]> {
  const p = new URLSearchParams({ k: quoi, st: "date", d: "w" }); if (ville) p.set("l", ville);
  const pg = await lirePage(`https://www.hellowork.com/fr-fr/emploi/recherche.html?${p}`); if (!pg) return [];
  const lignes = texte(pg.html, pg.url).split("\n").map((x) => x.trim()).filter(Boolean), out: Brute[] = [];
  for (let i = 0; i < lignes.length; i++) {
    const m = lignes[i].match(/^Ajouter l'offre (.+) aux favoris$/); if (!m) continue;
    const titre = m[1].trim(); let k = i + 1, ent = "", url = "";
    for (; k < Math.min(lignes.length, i + 5); k++) { const l = lignes[k].match(/^(.*)\[(https:\/\/www\.hellowork\.com\/fr-fr\/emplois\/\d+\.html)[^\]]*\]$/); if (l) { url = l[2]; ent = l[1].trim(); break; } }
    if (!url) continue;
    ent = ent.startsWith(titre) ? ent.slice(titre.length).trim() : ent; ent = ent.replace(/\s*Super recruteur\s*$/i, "").trim();
    let villeO = "", type = "", salaire = "", date: string | null = null;
    for (let q = k + 1; q < Math.min(lignes.length, k + 9); q++) {
      const l = lignes[q]; if (/^Ajouter l'offre /.test(l)) break;
      if (!villeO && / - \d{2,3}$/.test(l)) villeO = l; else if (!type && CONTRAT.test(l)) type = l.replace(/^Interim/i, "Intérim");
      else if (!salaire && /€/.test(l)) salaire = l; else if (/^il y a |^hier|^aujourd/i.test(l)) { date = dateRel(l); break; }
    }
    out.push({ url, titre, entreprise: ent, ville: villeO, type, salaire, date, description: "", source: "HelloWork" });
  }
  return out;
}

const codeCommune = new Map<string, string>();
async function commune(ville: string) {
  const v = ville.replace(/\s*\(.*\)\s*/g, "").trim(); if (!v) return "";
  if (codeCommune.has(v)) return codeCommune.get(v)!;
  let c = "";
  try { const r = await fetch(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(v)}&fields=code&boost=population&limit=1`); if (r.ok) c = ((await r.json())[0] || {}).code || ""; } catch { /* pas de code */ }
  if (/^75/.test(c)) c = "75056"; // Paris : la commune entière
  codeCommune.set(v, c); return c;
}
/* France Travail par son API officielle « Offres d'emploi v2 » (24/12/2026) : contrairement à la page de résultats,
   elle donne le lien du bouton « Postuler » quand il mène au site de l'employeur ou d'un partenaire (contact.urlPostulation,
   origineOffre). Coach+ l'ouvre alors directement : la page France Travail refuse parfois les serveurs (« Erreur contrôle accès »).
   Gratuite, mais il faut une application déclarée sur francetravail.io (secrets FT_CLIENT_ID et FT_CLIENT_SECRET de la fonction).
   Sans ces secrets, ou si l'API ne répond pas, on garde la lecture de la page de résultats publique (sans lien direct). */
const FT_ID = Deno.env.get("FT_CLIENT_ID") || "", FT_SECRET = Deno.env.get("FT_CLIENT_SECRET") || "";
let jetonFT: { v: string; fin: number } | null = null;
async function jetonFranceTravail(): Promise<string> {
  if (!FT_ID || !FT_SECRET) return "";
  if (jetonFT && jetonFT.fin > Date.now() + 60000) return jetonFT.v;
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch("https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=%2Fpartenaire", {
      method: "POST", signal: ctrl.signal, headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: FT_ID, client_secret: FT_SECRET, scope: "api_offresdemploiv2 o2dsoffre" }) });
    if (!r.ok) { console.log("ft jeton", r.status); return ""; }
    const j = await r.json(); if (!j.access_token) return "";
    jetonFT = { v: String(j.access_token), fin: Date.now() + (+j.expires_in || 1400) * 1000 }; return jetonFT.v;
  } catch (e) { console.log("ft jeton", String(e).slice(0, 80)); return ""; } finally { clearTimeout(t); }
}
// Lien « Postuler » direct : une adresse https qui ne soit pas France Travail (sinon rien, l'offre garde son lien France Travail)
function lienDirect(o: Record<string, any>): string {
  const c = o.contact || {}, og = o.origineOffre || {};
  const brut = [c.urlPostulation, ...((og.partenaires || []) as Record<string, string>[]).map((p) => p && p.url), og.urlOrigine,
    ...[c.coordonnees1, c.coordonnees2, c.coordonnees3, c.commentaire, c.courriel].map((x) => (String(x || "").match(/https?:\/\/[^\s"'<>]+/) || [""])[0])];
  for (const x of brut) {
    let u: URL; try { u = new URL(String(x || "").trim()); } catch { continue; }
    if (u.protocol !== "https:" && u.protocol !== "http:") continue;
    if (/(^|\.)(francetravail|pole-emploi)\.(fr|io)$/i.test(u.hostname)) continue;
    return u.href;
  }
  return "";
}
async function chercherFranceTravailApi(quoi: string, ville: string, rayon: number): Promise<Brute[] | null> {
  const jeton = await jetonFranceTravail(); if (!jeton) return null;
  const p = new URLSearchParams({ motsCles: quoi, publieeDepuis: "7", sort: "1", range: "0-49" });
  const c = await commune(ville); if (c) { p.set("commune", c); p.set("distance", String(Math.min(Math.max(rayon, 5), 200))); }
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(`https://api.francetravail.io/partenaire/offresdemploi/v2/offres/search?${p}`, { signal: ctrl.signal, headers: { Authorization: `Bearer ${jeton}`, Accept: "application/json" } });
    if (r.status === 204) return [];
    if (!r.ok) { console.log("ft api", r.status); return null; }
    const j = await r.json();
    return ((j.resultats || []) as Record<string, any>[]).filter((o) => o.id && o.intitule).map((o) => ({
      url: `https://candidat.francetravail.fr/offres/recherche/detail/${o.id}`, titre: String(o.intitule), entreprise: String(o.entreprise?.nom || ""),
      ville: String(o.lieuTravail?.libelle || ""), type: o.typeContrat === "MIS" ? "Intérim" : o.typeContrat === "SAI" ? "CDD" : String(o.typeContrat || ""), salaire: String(o.salaire?.libelle || ""),
      date: String(o.dateActualisation || o.dateCreation || "").slice(0, 10) || null, description: String(o.description || "").slice(0, 4000),
      source: "France Travail", lienPostuler: lienDirect(o),
      alternance: o.alternance === true || /apprentissage|professionnalisation/i.test(String(o.natureContrat || "")) }));
  } catch (e) { console.log("ft api", String(e).slice(0, 80)); return null; } finally { clearTimeout(t); }
}
async function chercherFranceTravail(quoi: string, ville: string, rayon: number): Promise<Brute[]> {
  const api = await chercherFranceTravailApi(quoi, ville, rayon); if (api) return api;
  const p = new URLSearchParams({ motsCles: quoi, emission: "7", tri: "1" });
  const c = await commune(ville); if (c) { p.set("lieux", c); p.set("rayon", String([5, 10, 20, 30, 40, 50, 60].find((x) => x >= rayon) || 60)); }
  const pg = await lirePage(`https://candidat.francetravail.fr/offres/recherche?${p}`); if (!pg) return [];
  const out: Brute[] = [];
  const blocs = pg.html.split(/<li[^>]*data-id-offre="/).slice(1);
  for (const b of blocs) {
    const id = (b.match(/^([A-Z0-9]+)"/) || [])[1]; if (!id) continue;
    const titre = sansBalises((b.match(/class="media-heading-title"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || "");
    const sous = sansBalises((b.match(/class="subtext"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || "");
    const desc = sansBalises((b.match(/class="description"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || "");
    const contrat = sansBalises((b.match(/class="contrat[^"]*"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || "");
    const dt = sansBalises((b.match(/class="date"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || "");
    if (!titre) continue;
    const mm = sous.match(/^(.*?)\s+-\s+(\d{2,3}[AB]?\s+-\s+.*)$/);
    out.push({ url: `https://candidat.francetravail.fr/offres/recherche/detail/${id}`, titre, entreprise: mm ? mm[1].trim() : "", ville: mm ? mm[2].trim() : sous,
      type: (contrat.match(CONTRAT) || [""])[0], salaire: "", date: dateRel(dt), description: desc, source: "France Travail" });
  }
  return out;
}

/* ---------- Sources ajoutées le 22/12/2026 (Tullio : « un maximum de sites, comme pour moi ») ----------
   Testées depuis un serveur GitHub le 22/12 : LinkedIn (page publique des offres), Jobijoba (regroupe les offres de nombreux
   sites d'emploi et de sites carrières) et Talent.com répondent. Indeed, Apec, Cadremploi, Monster, Glassdoor, Jooble,
   Jobteaser et Keljob refusent les serveurs (403 / captcha) ; Meteojob et Welcome to the Jungle n'affichent leurs offres
   qu'avec un navigateur. */
const MOIS: Record<string, number> = { janvier: 0, fevrier: 1, mars: 2, avril: 3, mai: 4, juin: 5, juillet: 6, aout: 7, septembre: 8, octobre: 9, novembre: 10, decembre: 11 };
function dateFr(s: string): string | null { // « 15 décembre » → 2026-12-15 (année passée si la date est dans le futur)
  const r = dateRel(s); if (r) return r;
  const m = norm(s).match(/ (\d{1,2}) ([a-z]+) /); if (!m || MOIS[m[2]] === undefined) return null;
  const j = new Date(), d = new Date(Date.UTC(j.getUTCFullYear(), MOIS[m[2]], +m[1]));
  if (d.getTime() > j.getTime() + 864e5) d.setUTCFullYear(d.getUTCFullYear() - 1);
  return d.toISOString().slice(0, 10);
}
async function chercherLinkedIn(quoi: string, ville: string, rayon: number): Promise<Brute[]> {
  const out: Brute[] = [];
  for (const start of [0]) {
    const p = new URLSearchParams({ keywords: quoi, location: ville || "France", f_TPR: "r604800", sortBy: "DD", start: String(start) });
    if (ville) p.set("distance", String(Math.max(5, Math.round(rayon / 1.6))));
    const pg = await lirePage(`https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?${p}`); if (!pg) break;
    const cartes = pg.html.split(/<li>/).slice(1);
    for (const b of cartes) {
      const id = (b.match(/urn:li:jobPosting:(\d+)/) || [])[1]; if (!id) continue;
      const titre = sansBalises((b.match(/class="base-search-card__title"[^>]*>([\s\S]*?)<\/h3>/) || [])[1] || "");
      const ent = sansBalises((b.match(/class="base-search-card__subtitle"[^>]*>([\s\S]*?)<\/h4>/) || [])[1] || "");
      const lieu = sansBalises((b.match(/class="job-search-card__location"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || "");
      const date = (b.match(/<time[^>]*datetime="(\d{4}-\d{2}-\d{2})"/) || [])[1] || null;
      if (titre) out.push({ url: `https://www.linkedin.com/jobs/view/${id}`, titre, entreprise: ent, ville: lieu, type: "", salaire: "", date, description: "", source: "LinkedIn" });
    }
    if (cartes.length < 20) break;
    await attendre(600);
  }
  return out;
}
async function chercherJobijoba(quoi: string, ville: string): Promise<Brute[]> {
  const p = new URLSearchParams({ what: quoi, where: ville, period: "7" });
  const pg = await lirePage(`https://www.jobijoba.com/fr/query/?${p}`); if (!pg) return [];
  const out: Brute[] = [];
  for (const b of pg.html.split('<div class="offer" data-id=').slice(1)) {
    const url = decoder((b.match(/<a href="(https:\/\/www\.jobijoba\.com\/fr\/[^"]+)"/) || [])[1] || ""); if (!url) continue;
    const titre = sansBalises((b.match(/class="offer-header-title"[^>]*>([\s\S]*?)<\/h3>/) || [])[1] || "");
    const feat = (icone: string) => sansBalises((b.match(new RegExp(`icon-${icone}"></span>\\s*</span>\\s*<span>([\\s\\S]*?)</span>`)) || [])[1] || "");
    const desc = sansBalises((b.match(/class="description"[^>]*>([\s\S]*?)<\/span>\s*<\/div>/) || [])[1] || "").slice(0, 400);
    const dt = sansBalises((b.match(/class="[^"]*publication_date[^"]*"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || "");
    if (titre) out.push({ url, titre, entreprise: feat("apartment"), ville: feat("map-marker"), type: (feat("register").match(CONTRAT) || [""])[0], salaire: feat("euro") || "", date: dateFr(dt), description: desc, source: "Jobijoba" });
  }
  return out;
}
async function chercherTalent(quoi: string, ville: string): Promise<Brute[]> {
  const p = new URLSearchParams({ k: quoi, l: ville || "France", date: "7" });
  const pg = await lirePage(`https://fr.talent.com/jobs?${p}`); if (!pg) return [];
  // les liens des offres sont dans la liste JSON-LD, dans le même ordre que les cartes
  const liens = [...pg.html.matchAll(/"url":"(https:\/\/fr\.talent\.com\/view\?id=[^"]+)"/g)].map((m) => m[1]);
  const out: Brute[] = [];
  pg.html.split(/class="JobCard_card/).slice(1).forEach((b, i) => {
    const titre = sansBalises((b.match(/class="JobCard_title[^"]*"[^>]*>([\s\S]*?)<\/h2>/) || [])[1] || "");
    const ent = sansBalises((b.match(/class="JobCard_company[^"]*"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || "");
    const lieu = sansBalises((b.match(/class="JobCard_location[^"]*"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || "");
    const typ = ((b.match(/<title>([^<]+)<\/title>/) || [])[1] || "");
    const dt = (sansBalises(b).match(/il y a [^•]{1,30}|aujourd'hui|hier/i) || [""])[0];
    if (titre && liens[i]) out.push({ url: liens[i], titre, entreprise: ent, ville: lieu.replace(/, France$/, ""), type: (typ.match(CONTRAT) || [""])[0], salaire: "", date: dt ? dateRel(" " + dt + " ") : null, description: "", source: "Talent.com" });
  });
  return out;
}

/* ---------- Sites carrières collés par la personne (22/12/2026, demande de Tullio) ----------
   Dans l'appli, chaque société cible peut avoir le lien de sa page d'offres (cibles.carriere). Chaque matin on y cherche les
   offres dont l'intitulé correspond à un poste visé. Workday, SmartRecruiters, Lever et Greenhouse ont une API publique ;
   pour les autres sites, on lit les liens de la page (un site qui n'affiche ses offres qu'avec un navigateur reste vide). */
const MOTS_VIDES_POSTE = new Set(["charge", "chargee", "responsable", "assistant", "assistante", "senior", "junior", "confirme", "stage", "stagiaire", "alternance", "alternant", "poste", "emploi", "offre", "france", "groupe"]);
const motsPoste = (q: string) => mots(q).filter((w) => w.length >= 3 && !MOTS_VIDES_POSTE.has(w));
// 27/12/2026 : même règle que agents-serveur/src/veille.mjs : mots génériques exclus, plus de préfixe à 5 lettres (« qualité » ≠ « qualification »)
const GENERIQUES = new Set(["ingenieur", "ingenieure", "ingenieurs", "engineer", "technicien", "technicienne", "etude", "etudes", "chef", "projet", "projets", "developpement", "manager", "cadre", "cdi", "cdd", "be", "rd", "r", "d", "expert", "experte", "specialiste", "consultant", "consultante", "lead", "principal"]);
const racine = (w: string) => w.replace(/([^e])aux$/, "$1al").replace(/(es|s|x|e)$/, "").replace(/(ric|eus)$/, "eur").replace(/([oe])nn$/, "$1n"); // médicaux / médical, vendeuse / vendeur, rédactrice / rédacteur
const memeMot = (a: string, b: string) => a === b || racine(a) === racine(b) || (a.length >= 7 && b.length >= 7 && a.slice(0, 7) === b.slice(0, 7));
function motsCommuns(titre: string, q: string) {
  const mt = mots(titre), m = motsPoste(q).length ? motsPoste(q) : mots(q);
  const h = m.filter((w) => mt.some((x) => memeMot(w, x)));
  return { m, h, specifiques: m.filter((w) => !GENERIQUES.has(w)), hSpec: h.filter((w) => !GENERIQUES.has(w)) };
}
function correspond(titre: string, postes: string[]): string {
  let best = "", n = 0;
  for (const q of postes) {
    const { m, h, specifiques, hSpec } = motsCommuns(titre, q); if (!m.length) continue;
    if (specifiques.length && !hSpec.length) continue; // au moins un mot du métier
    if (h.length > n && h.length >= Math.min(2, m.length)) { n = h.length; best = q; }
  }
  return best;
}
async function lireJson(url: string, init: RequestInit = {}) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
  try { const r = await fetch(url, { ...init, signal: ctrl.signal, headers: { "User-Agent": UA, Accept: "application/json", ...(init.headers || {}) } }); if (!r.ok) { console.log("api", r.status, url.slice(0, 80)); return null; } return await r.json(); }
  catch (e) { console.log("api", String(e).slice(0, 80)); return null; } finally { clearTimeout(t); }
}
function dateWorkday(s: string): string | null { // « Posted 3 Days Ago », « Posted Today », « Publié il y a 3 jours »
  const n = norm(s), j = new Date();
  if (/ today | aujourd hui /.test(n)) return j.toISOString().slice(0, 10);
  if (/ yesterday | hier /.test(n)) { j.setDate(j.getDate() - 1); return j.toISOString().slice(0, 10); }
  const m = n.match(/ (\d+) (days?|jours?) /); if (m) { j.setDate(j.getDate() - +m[1]); return j.toISOString().slice(0, 10); }
  return null;
}
async function chercherSiteCarriere(nom: string, lien: string, postes: string[]): Promise<(Brute & { q: string })[]> {
  let u: URL; try { u = new URL(lien); } catch { return []; }
  if (hoteInterdit(u.href) || await hoteInterne(u.href)) return [];
  const out: (Brute & { q: string })[] = [];
  const garder = (titre: string, url: string, ville = "", date: string | null = null, description = "") => {
    const q = correspond(titre, postes); if (!q || !url || out.some((o) => o.url === url)) return;
    // grands groupes : on écarte les offres situées dans un autre pays (« Galway, County Galway, Ireland »)
    if (ville && /,/.test(ville) && !/france|paris|lyon|marseille|toulouse|lille|bordeaux|nantes|strasbourg|rennes|grenoble|nice|montpellier/i.test(ville)) return;
    out.push({ url, titre: titre.trim(), entreprise: nom, ville, type: "", salaire: "", date, description, source: "Site carrière", q });
  };
  // Workday : https://<tenant>.wdN.myworkdayjobs.com/<langue>/<site>
  if (/myworkdayjobs\.com$/.test(u.hostname)) {
    const tenant = u.hostname.split(".")[0], seg = u.pathname.split("/").filter(Boolean).filter((x) => !/^[a-z]{2}-[A-Z]{2}$/.test(x));
    const site = seg[0]; if (!site) return [];
    for (const q of postes) {
      const r = await lireJson(`https://${u.hostname}/wday/cxs/${tenant}/${site}/jobs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText: q }) });
      for (const j of r?.jobPostings || []) garder(j.title || "", `https://${u.hostname}/${site}${j.externalPath || ""}`, j.locationsText || "", dateWorkday(String(j.postedOn || "")));
    }
    return out;
  }
  // SmartRecruiters : jobs.smartrecruiters.com/<Société> ou careers.smartrecruiters.com/<Société>
  if (/smartrecruiters\.com$/.test(u.hostname)) return []; // robots.txt de leur API : Disallow (25/12/2026)
  if (false) {
    const co = u.pathname.split("/").filter(Boolean)[0]; if (!co) return [];
    for (const q of postes) { const r = await lireJson(`https://api.smartrecruiters.com/v1/companies/${co}/postings?q=${encodeURIComponent(q)}&limit=50`);
      for (const j of r?.content || []) garder(j.name || "", `https://jobs.smartrecruiters.com/${co}/${j.id}`, [j.location?.city, j.location?.country].filter(Boolean).join(", "), (j.releasedDate || "").slice(0, 10) || null); }
    return out;
  }
  // Lever : jobs.lever.co/<société> ; Greenhouse : boards.greenhouse.io/<société> ou job-boards.greenhouse.io/<société>
  if (u.hostname === "jobs.lever.co" || u.hostname === "jobs.eu.lever.co") {
    const co = u.pathname.split("/").filter(Boolean)[0]; const api = u.hostname.includes(".eu.") ? "api.eu.lever.co" : "api.lever.co";
    const r = await lireJson(`https://${api}/v0/postings/${co}?mode=json`);
    for (const j of Array.isArray(r) ? r : []) garder(j.text || "", j.hostedUrl || "", j.categories?.location || "", j.createdAt ? new Date(j.createdAt).toISOString().slice(0, 10) : null);
    return out;
  }
  if (/greenhouse\.io$/.test(u.hostname)) {
    const co = u.pathname.split("/").filter(Boolean)[0]; const r = await lireJson(`https://boards-api.greenhouse.io/v1/boards/${co}/jobs`);
    for (const j of r?.jobs || []) garder(j.title || "", j.absolute_url || "", j.location?.name || "", (j.updated_at || "").slice(0, 10) || null);
    return out;
  }
  // Autres sites : chaque lien <a> de la page ; son intitulé = le titre (h1-h4) qu'il contient, sinon son texte
  const pg = await lirePage(u.href, 0, true); if (!pg) return [];
  const html = pg.html.replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ");
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url = ""; try { url = new URL(decoder(m[1]), pg.url).href; } catch { continue; }
    if (!/^https?:/i.test(url) || hoteInterdit(url) || /linkedin|facebook|twitter|instagram|youtube|\.pdf$/i.test(url)) continue;
    const h = m[2].match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
    const titre = sansBalises(h ? h[1] : m[2]);
    if (titre.length < 6 || titre.split(" ").length > 16) continue;
    // une offre, pas un lien de menu ou de recherche : dernière partie de l'adresse avec un numéro ou un intitulé (« ingenieur-qualite-h-f-1234 »)
    let der = ""; try { const v = new URL(url); if (/recherche|search|query|filter|[?&](q|k|what|keywords?)=/i.test(v.pathname + v.search)) continue; der = decodeURIComponent(v.pathname.split("/").filter(Boolean).pop() || ""); } catch { continue; }
    if (!(/\d{3,}/.test(der) || (der.match(/[-_]/g) || []).length >= 2) && !/[?&](id|jobid|offre|job)=/i.test(url)) continue;
    if (/^(emploi|emplois|offres?|voir|tous|toutes|rechercher|postuler|candidature spontan)/i.test(titre)) continue;
    garder(titre, url);
    if (out.length >= 15) break;
  }
  return out;
}

const SOURCES_TXT = "France Travail (API officielle), sites carrières";
// exclusions : début — bloc identique dans index.html, agents-serveur/src/exclusions.mjs et supabase/functions/offres/index.ts (essai-exclusion.mjs le vérifie)
/* Deux sources seulement : « Entreprises à ne jamais contacter » (fiche.jamaisContacter) et « Ce que tu ne veux pas » */
const exNet = (s) => {
  let v = String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b([a-z])\./g, "$1").replace(/[^a-z0-9]+/g, " ").trim().replace(/^(le |la |les )?(groupe|group) /, "");
  for (;;) { // formes juridiques et « Group », « France » à la fin (« Air France », « Banque de France » restent entiers)
    const m = v.match(/^(.*) (sas|sasu|sa|sarl|eurl|se|inc|ltd|gmbh|group|groupe|france)$/);
    if (!m || m[1].length < (m[2] === "france" ? 4 : 2) || /(^| )(de|du|d|en)$/.test(m[1])) return v;
    v = m[1];
  }
};
function exclusTermes(profil) {
  const p = profil || {}, f = p.fiche || {}, T = [];
  const sans = (s) => String(s || "").replace(/\([^)]*\)?/g, " ");
  // sur : écrit comme une entreprise (champ dédié, ou dit tel) ; sinon un mot de « Ce que tu ne veux pas » (4 lettres au moins)
  const ajoute = (brut, sur, nom) => { const v = exNet(brut); if (v.length >= (sur ? 2 : 4)) T.push({ v, sur, nom: String(nom || brut).replace(/\s+/g, " ").trim() }); };
  const VIDE = /^(aucune?|rien|non|neant|personne|pas|ras|nc|na|n a|aucune? (entreprise|societe))( pour (le moment|l instant))?$/; // « aucune » n'est pas une société
  const societe = (x) => { if (!VIDE.test(exNet(x))) ajoute(sans(x), true); };
  [].concat(f.jamaisContacter || []).join("\n").split(/[,;\n]+/).forEach(societe);
  // le métier actuel (« … chez X ») n'exclut rien : beaucoup veulent une mobilité interne
  // « Vinea Distribution (mon employeur actuel, ne jamais postuler) » : la parenthèse dit que c'est une entreprise
  const DIT = /employeur|entreprise|soci[eé]t[eé]|bo[iî]te|postuler|contacter/i;
  const dit = (s) => DIT.test(s.replace(/bo[iî]tes? de nuit/gi, " ")); // « boîte de nuit » est un lieu, pas « ma boîte »
  String(f.eviter || "").replace(/\(([^)]*)\)?/g, (_, d) => (dit(d) ? " \u0001 " : " ")).split(/[,;\n]+/).forEach((x) => {
    const sur = x.indexOf("\u0001") >= 0 || dit(x), brut = x.replace(/\u0001/g, " ");
    // « pas Amazon », « éviter Sodexo », « surtout pas chez Carrefour » : le nom sans ces mots
    if (!sur) return ajoute(brut.replace(/^\s*(?:(?:pas d['’]|(?:et|surtout|jamais|sauf|[ée]viter|pas chez|pas de|pas|chez)\s+)\s*)+/i, ""), false);
    ajoute(exNet(brut).replace(/\b(mon|ma|mes|employeur|actuel|actuelle|entreprise|societe|boite|ne|pas|jamais|surtout|postuler|contacter|chez|a|mon)\b/g, " "), true, brut);
  });
  return T;
}
/** La société exclue que touche cette offre ou candidature ("" = aucune). o : { entreprise, groupe, titre, poste, url, lien, texte } */
function societeExclue(profil, o) {
  const T = exclusTermes(profil);
  if (!T.length || !o) return "";
  const dans = (a, b) => (" " + a + " ").indexOf(" " + b + " ") >= 0;
  const noms = [o.entreprise, o.groupe].map(exNet).filter(Boolean), titre = exNet(o.titre || o.poste), texte = exNet(o.texte);
  const hote = String(o.url || o.lien || "").replace(/^[a-z]+:\/\//i, "").split(/[/?#]/)[0].toLowerCase().replace(/[^a-z0-9]/g, "");
  const t = T.find((t) => {
    const colle = t.v.replace(/ /g, "");
    if (noms.some((n) => n.replace(/ /g, "") === colle)) return true;
    // un mot de « Ce que tu ne veux pas » ne vise une société que si c'est son nom entier (« conseil » ≠ « Conseil départemental »)
    if (!t.sur) return false;
    if (noms.some((n) => dans(n, t.v) || (n.length >= 3 && dans(t.v, n)))) return true;
    if (dans(titre, "chez " + t.v) || dans(texte, "chez " + t.v)) return true;
    // société pas encore connue (offre partagée) : nom de l'entreprise dans l'intitulé, le texte partagé ou l'adresse du site
    if (t.v.length < 4) return false;
    return dans(texte, t.v) || (!noms.length && (dans(titre, t.v) || (colle.length >= 5 && hote.indexOf(colle) >= 0)));
  });
  return t ? t.nom : "";
}
// exclusions : fin
// stages : début — bloc identique dans index.html, agents-serveur/src/exclusions.mjs et supabase/functions/offres/index.ts (essai-veille.mjs le vérifie)
// Aucun type de contrat choisi et personne pas étudiante : ni stage ni alternance proposés (un VIE reste proposé).
const MOTS_STAGE = / (stages?|stagiaires?|interns?|internships?|alternances?|alternante?s?|apprentie?s?|apprentissage(?! automatique| profond| par renforcement)|apprenticeship) /;
const platStage = (x) => " " + String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim() + " ";
function pasEtudiant(profil) {
  const p = profil || {}, f = p.fiche || {};
  if ((f.contrats || []).length) return false; // des contrats choisis : le filtre par contrat suffit
  if (f.objectif) return f.objectif !== "stage" && f.objectif !== "alternance";
  return !(p.periodes || []).length && !(p.postes || []).some((q) => MOTS_STAGE.test(platStage(q)));
}
/* o : { titre, type, alternance } */
function stageEnTrop(profil, o) {
  return pasEtudiant(profil) && (!!o.alternance || MOTS_STAGE.test(platStage(o.type)) || MOTS_STAGE.test(platStage(o.titre)));
}
// stages : fin
function noter(o: Brute, fiche: Record<string, any>, recherche: string) {
  const desc = norm(o.titre + " " + o.description);
  const { m, h, specifiques, hSpec } = motsCommuns(o.titre, recherche), hits = specifiques.length ? hSpec : h, mt = specifiques.length ? specifiques : m;
  const savoirs = [...(fiche.logiciels || []), ...(fiche.competences || [])].filter((x: string) => contient(desc, x));
  let score = 35 + Math.round((hits.length / Math.max(1, mt.length)) * 35) + Math.min(20, savoirs.length * 5);
  const mode = PRESTA.test(o.entreprise) ? "prestataire" : "direct";
  if (mode === "prestataire" && fiche.typeEntreprise !== "egal") score -= 10;
  if (o.type === "CDI" && (fiche.contrats || []).includes("CDI")) score += 5;
  score = Math.max(10, Math.min(95, score));
  const verdict = score >= 70 ? "fonce" : score >= 50 ? "tente" : "bof";
  const pourquoi = [`Proche de ta recherche « ${recherche} »`, savoirs.length ? `l'annonce parle de ${savoirs.slice(0, 3).join(", ")}` : ""].filter(Boolean).join(" ; ") + ".";
  return { score, verdict, mode, pourquoi };
}

// villes : début — bloc identique dans index.html, agents-serveur/src/chercheur.mjs et supabase/functions/offres/index.ts (essai-avis.mjs le vérifie)
// « Lot et Garonne » n'est pas « Lot » et « Garonne »
const DEPT_COMPOSES = /(lot[- ]+et[- ]+garonne|seine[- ]+et[- ]+marne|seine[- ]+et[- ]+oise|maine[- ]+et[- ]+loire|ille[- ]+et[- ]+vilaine|sa[oô]ne[- ]+et[- ]+loire|tarn[- ]+et[- ]+garonne|loir[- ]+et[- ]+cher|eure[- ]+et[- ]+loir|indre[- ]+et[- ]+loire|meurthe[- ]+et[- ]+moselle)/gi;
// région, département ou « Télétravail » écrit seul : pas une commune (« Gironde » serait pris pour Gironde-sur-Dropt)
const ZONES = /^(france|teletravail|remote|a distance|hybride|plusieurs|divers|europe|region|nord|sud|est|ouest|partout|ile de france|idf|region parisienne|auvergne rhone alpes|bourgogne franche comte|bretagne|centre val de loire|corse|grand est|hauts de france|normandie|nouvelle aquitaine|occitanie|pays de la loire|provence alpes cote d azur|provence|paca|aquitaine|auvergne|rhone alpes|alsace|lorraine|champagne|champagne ardenne|picardie|cote d azur|bourgogne|franche comte|poitou charentes|limousin|languedoc roussillon|midi pyrenees|ain|aisne|allier|alpes de haute provence|hautes alpes|alpes maritimes|ardeche|ardennes|ariege|aube|aude|aveyron|bouches du rhone|calvados|cantal|charente|charente maritime|cher|correze|corse du sud|haute corse|cote d or|cotes d armor|creuse|dordogne|doubs|drome|eure|eure et loir|finistere|gard|haute garonne|gers|gironde|herault|ille et vilaine|indre|indre et loire|isere|jura|landes|loir et cher|loire|haute loire|loire atlantique|loiret|lot|lot et garonne|lozere|maine et loire|manche|marne|haute marne|mayenne|meurthe et moselle|meuse|morbihan|moselle|nievre|oise|orne|pas de calais|puy de dome|pyrenees atlantiques|hautes pyrenees|pyrenees orientales|bas rhin|haut rhin|rhone|haute saone|saone et loire|sarthe|savoie|haute savoie|seine maritime|seine et marne|seine et oise|yvelines|deux sevres|somme|tarn|tarn et garonne|var|vaucluse|vendee|haute vienne|vosges|yonne|territoire de belfort|essonne|hauts de seine|seine saint denis|val de marne|val d oise|guadeloupe|martinique|guyane|la reunion|mayotte)$/;
const estZone = (v) => ZONES.test(String(v || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[-'’\s]+/g, " ").trim());
const villeNette = (v) => String(v || "").replace(/\s*\(.*?\)\s*/g, " ").replace(/\b\d{5}\b|\b\d{1,2}(e|er|ème)\b/gi, " ").replace(/\s+/g, " ").trim();
/* « Où tu cherches » : les communes (3 au plus), et à part les régions ou départements écrits */
function villesEcrites(texte) {
  const villes = [], zones = [];
  String(texte || "").replace(DEPT_COMPOSES, (m) => m.replace(/\s+/g, "-")).split(/[,;\/]| ou | et /i).forEach((brut) => {
    const v = villeNette(brut)
      .replace(/^((à|a|aux|dans|les|la|en) )*(autour|pr[èe]s|proche|alentours|environs|banlieue|p[ée]riph[ée]rie|r[ée]gion) (de |d['’]|du )/i, "")
      .replace(/ +(et )?((ses|les|aux) )?(alentours|environs)$/i, "").trim();
    if (v.length < 2 || /^(et|aux|les|ses|((et|aux|les|ses|sa|la|toute) )*(alentours|environs|p[ée]riph[ée]rie|banlieue|r[ée]gion))$/i.test(v)) return;
    // « en Bretagne », « dans le Nord », « Toute la France » : la zone sans ses petits mots (« Le Mans » reste une ville)
    const nu = v.replace(/^((partout|toutes?|tout|dans|en|sur|la|le|les) +|l['’])+/i, "");
    if (estZone(v)) zones.push(v); else if (estZone(nu)) zones.push(nu); else villes.push(v);
  });
  return { villes: villes.slice(0, 3), zones };
}
// villes : fin

async function pourUtilisateur(owner: string, essai = false, test?: Record<string, any>, parCron = false) {
  const profil = test ? { postes: test.postes, fiche: { faite: "test", ville: test.ville, contrats: ["CDI"] } } : (await getDoc(owner, "profil/main")) || {};
  const fiche = profil.fiche || {};
  const postes: string[] = [...new Set(((profil.postes || []) as string[]).map((x) => String(x).trim()).filter(Boolean))].slice(0, 5); // 5 postes visés (3 avant le 22/12)
  if (!postes.length || (!fiche.faite && profil.fiche)) return { owner, ignore: "fiche incomplète" }; // profil d'avant la fiche guidée (aucune fiche) : ses postes suffisent
  if (!test && profil.veille?.active === false) return { owner, ignore: "veille arrêtée" }; // bouton « Arrêter la veille » (15/12/2026)
  // « J'ai trouvé un job » (recherche.js, 13/12/2026) : pause / arrêt = rien ; veille douce ou « un œil sur l'évolution » = le lundi seulement (le bouton « Chercher maintenant » marche toujours)
  const rech = profil.recherche || {};
  let modeR = ["pause", "douce", "oeil", "arret"].includes(rech.mode) ? rech.mode : "active";
  if (modeR === "pause" && rech.jusqua && rech.jusqua < new Date().toISOString().slice(0, 10)) modeR = "douce";
  if (parCron && !test) {
    if (modeR === "pause" || modeR === "arret") return { owner, ignore: "recherche " + modeR };
    if ((modeR === "douce" || modeR === "oeil") && new Date().getUTCDay() !== 1) return { owner, ignore: "veille " + modeR + " : le lundi" };
    if (modeR === "oeil" && rech.cible?.frequence === "mois" && new Date().getUTCDate() > 7) return { owner, ignore: "veille oeil : 1er lundi du mois" };
  }
  if (modeR === "oeil" && (rech.cible?.postes || []).length) postes.splice(0, postes.length, ...[...new Set((rech.cible.postes as string[]).map((x) => String(x).trim()).filter(Boolean))].slice(0, 3));
  // « Où tu cherches » (fiche.villeRecherche, jusqu'à 3 villes) passe avant « Ta ville » ; que des régions : partout
  const { villes: cherchees, zones } = villesEcrites(fiche.villeRecherche);
  const villes = cherchees.length || zones.length ? cherchees : [villeNette(String(fiche.ville || profil.mobilite || profil.ville || "").split(/[,;]/)[0])].filter(Boolean);
  const ville = villes.join(", ");
  // distance choisie (15/12), sinon déduite du trajet ; 0 = toute la France (21/12 : Coach+ peut élargir pour trouver plus d'offres)
  const rk = profil.conditions?.rayonKm, toutLaFrance = rk === 0 || rk === "0";
  const rayon = Number(rk) || RAYON[profil.conditions?.trajetMax || ""] || 30;
  // au-delà de 60 km (le plus grand rayon de France Travail), on cherche dans toute la France : la distance est vérifiée ensuite
  // par l'appli (tropLoin) et par le chercheur Coach+ (distanceKm)
  const lieux = toutLaFrance || rayon > 60 || !villes.length ? [""] : villes;
  const eviter = String(fiche.eviter || "").split(/[,;\n]+/).map((x) => x.trim()).filter((x) => x.length > 2);
  const contrats: string[] = fiche.contrats || [];
  const sansPresta = profil.prestataires === "non" || fiche.typeEntreprise === "jamais";
  // alternants et stagiaires (17/12/2026) : on ajoute « alternance » ou « stage » aux mots cherchés
  const etu = fiche.objectif === "alternance" || fiche.objectif === "stage" ? fiche.objectif
    : contrats.length && contrats.every((x) => x === "Alternance" || x === "Stage") ? (contrats.includes("Alternance") ? "alternance" : "stage") : "";
  const motEtu = (q: string) => !etu || (etu === "alternance" ? /alternan|apprenti/i : /stage/i).test(q) ? q : `${q} ${etu}`;
  const alertes = (test ? null : await getDoc(owner, "alertes/jour")) || { offres: [], vus: [] };
  const vus = new Set<string>([...(alertes.vus || []), ...((alertes.offres || []) as Offre[]).map((o) => o.url)]);
  const cands = test ? [] : (await rest(`docs?owner=eq.${owner}&col=eq.candidatures&select=data->>lien,data->>entreprise,data->>poste`)) || [];
  cands.forEach((c: Record<string, string>) => c.lien && vus.add(c.lien));
  // déjà en candidature (quel que soit son statut) : même société et même intitulé, sans accents ni H/F
  const cleCand = (soc: string, titre: string) => {
    const plat = (x: string) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const s = plat(soc).replace(/\([^()]*\)/g, " ").replace(/\b(sas|sasu|sa|sarl|se|group|groupe|france)\b/g, " ").replace(/[^a-z0-9]+/g, "");
    const t = plat(titre).replace(/(^|[^a-z])[hfm] ?[\/-] ?[hfm]( ?[\/-] ?[xdn])?(?![a-z])/g, "$1").replace(/[^a-z0-9+#]+/g, " ").trim();
    return s && t ? s + "|" + t : "";
  };
  const enFiche = new Set<string>(cands.map((c: Record<string, string>) => cleCand(c.entreprise, c.poste)).filter(Boolean));
  const limite = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10);
  const vuesCles = new Set<string>(), nouvelles: Offre[] = [], stats: Record<string, number> = { "France Travail": 0 };
  for (const q of postes) {
    // les 5 sites en même temps ; un site qui ne répond pas ne bloque pas les autres
    const res: Brute[] = [];
    for (const lieu of lieux) {
      res.push(...await chercherFranceTravailApi(motEtu(q), lieu, rayon).then((r) => r || [])
        .catch((e) => { console.log("source", String(e).slice(0, 100)); return [] as Brute[]; }));
      await attendre(800);
    }
    for (const o of res) {
      stats[o.source] = (stats[o.source] || 0) + 1;
      if (!o.url || vus.has(o.url) || !o.titre || enFiche.has(cleCand(o.entreprise, o.titre))) continue;
      if (o.date && o.date < limite) continue;
      // Un moteur de recherche renvoie aussi des métiers voisins. Ici Claude ne note rien : tri strict, à la différence du
      // serveur (horsTitre). Avant vuesCles : l'offre peut encore coller au poste suivant.
      if (!correspond(o.titre, [q])) continue;
      const k = norm(o.entreprise + " " + o.titre); if (vuesCles.has(k)) continue; vuesCles.add(k);
      const txt = norm(o.titre + " " + o.description);
      if (eviter.some((e) => contient(txt, e))) continue;
      if (societeExclue(profil, o)) continue; // entreprise exclue (employeur actuel…)
      const ct = /^cdi/i.test(o.type) ? "CDI" : /^cdd/i.test(o.type) ? "CDD" : /^int/i.test(o.type) ? "Intérim" : o.type;
      if (ct && contrats.length && ["CDI", "CDD", "Intérim", "Stage", "Alternance", "Freelance"].includes(ct) && !contrats.includes(ct)) continue;
      if (stageEnTrop(profil, { titre: o.titre, type: ct, alternance: o.alternance })) continue;
      const n = noter({ ...o, type: ct }, fiche, q);
      if (n.mode === "prestataire" && sansPresta) continue;
      if (n.mode === "prestataire" && fiche.typeEntreprise === "direct" && n.score < 50) continue;
      nouvelles.push({ url: o.url, titre: o.titre, entreprise: o.entreprise, ville: o.ville, type: ct, salaire: o.salaire, source: o.source, date: o.date || "",
        description: o.description, recherche: q, auto: true, aVerifier: true, ...(o.lienPostuler ? { lienPostuler: o.lienPostuler } : {}), ...n });
    }
  }
  // sites carrières collés par la personne : même tri que le reste (au plus 15 sites, 3 à la fois)
  if (!test) {
    const cibs: Record<string, any>[] = ((await rest(`docs?owner=eq.${owner}&col=eq.cibles&select=data`)) || []).map((r: Record<string, any>) => r.data || {})
      .filter((c: Record<string, any>) => c.carriere && /^https?:\/\//.test(c.carriere))
      .sort((a: Record<string, any>, b: Record<string, any>) => String(a.nom || "").localeCompare(String(b.nom || "")));
    // 26/12/2026 : au-delà de 15 sites, on tourne (15 différents à chaque passage, 5 passages par jour) au lieu de toujours lire les mêmes
    const tour = cibs.length > 15 ? (Math.floor(Date.now() / 3600e3) * 15) % cibs.length : 0;
    cibs.splice(0, cibs.length, ...cibs.slice(tour).concat(cibs.slice(0, tour)).slice(0, 15));
    for (let i = 0; i < cibs.length; i += 3) {
      const lots = await Promise.all(cibs.slice(i, i + 3).map((c: Record<string, any>) => chercherSiteCarriere(String(c.nom || ""), String(c.carriere), postes.map(motEtu)).catch(() => [])));
      for (const o of lots.flat()) {
        stats["Site carrière"] = (stats["Site carrière"] || 0) + 1;
        if (vus.has(o.url) || enFiche.has(cleCand(o.entreprise, o.titre))) continue;
        if (o.date && o.date < limite) continue;
        const k = norm(o.entreprise + " " + o.titre);
        if (vuesCles.has(k)) { // 26/12/2026 : même offre déjà vue ailleurs (France Travail…) : on garde celle de l'employeur
          const j = nouvelles.findIndex((x) => !x.siteCarriere && norm(x.entreprise + " " + x.titre) === k);
          if (j < 0) continue;
          nouvelles.splice(j, 1);
        }
        vuesCles.add(k);
        if (eviter.some((e) => contient(norm(o.titre), e))) continue;
        if (societeExclue(profil, o) || stageEnTrop(profil, o)) continue;
        const n = noter(o, fiche, o.q);
        nouvelles.push({ url: o.url, titre: o.titre, entreprise: o.entreprise, ville: o.ville, type: "", salaire: "", source: "Site carrière", date: o.date || "", description: "", recherche: o.q, auto: true, siteCarriere: true, ...n, mode: "direct" });
      }
    }
  }
  nouvelles.sort((a, b) => (b.siteCarriere ? 1 : 0) - (a.siteCarriere ? 1 : 0) || (a.mode === "prestataire" ? 1 : 0) - (b.mode === "prestataire" ? 1 : 0) || (b.score as number) - (a.score as number));
  const garder = modeR === "douce" ? nouvelles.filter((o) => o.verdict === "fonce").slice(0, 5)
    : modeR === "oeil" ? nouvelles.filter((o) => o.verdict !== "bof").slice(0, 8).map((o) => ({ ...o, evolution: true }))
    : nouvelles.filter((o) => o.verdict !== "bof").slice(0, 25);
  if (essai) return { owner, ville, postes, stats, trouvees: garder.length, exemples: garder.slice(0, 5).map((o) => [o.source, o.titre, o.entreprise, o.ville, o.date, o.score]) };
  const vusL: string[] = alertes.vus || [];
  const anciennes = ((alertes.offres || []) as Offre[]).filter((o) => !vusL.includes(o.url) && !societeExclue(profil, o) && !stageEnTrop(profil, o));
  const doc = { ...alertes, date: new Date().toISOString().slice(0, 10), offres: garder.concat(anciennes).slice(0, 40), vus: vusL.slice(-400), auto: { le: new Date().toISOString(), trouvees: garder.length, source: SOURCES_TXT } };
  await setDoc(owner, "alertes/jour", "alertes", doc);
  return { owner, trouvees: garder.length, stats };
}

/* 30/12/2026 (Arabelle Solutions) : le site n'a pas le droit d'appeler le serveur des agents (autre base) : une offre sans texte
   y était préparée d'après son titre seul. Même lecture que agents-serveur/src/lire-offre.mjs : seulement une offre de la liste
   de la personne, robots.txt et sites interdits respectés (lirePage gardée), fiche « JobPosting » sinon rien. */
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
const nbMots = (s: unknown) => String(s || "").split(/\s+/).filter(Boolean).length;
// Workday : la fiche publique que sa page charge, par la même adresse que la liste des offres (chercherSiteCarriere)
async function ficheWorkday(url: string): Promise<{ description: string; ville: string } | null> {
  const u = new URL(url); if (!u.hostname.toLowerCase().endsWith(".myworkdayjobs.com")) return null;
  const seg = u.pathname.split("/").filter(Boolean).filter((x) => !/^[a-z]{2}-[A-Z]{2}$/.test(x)); if (seg[1] !== "job" || seg.length < 3) return null;
  const adresse = `https://${u.hostname}/wday/cxs/${u.hostname.split(".")[0]}/${seg.join("/")}`;
  if (!(await robotsPermet(adresse))) return null;
  const i = (await lireJson(adresse))?.jobPostingInfo, description = sansBalises(decoder(String(i?.jobDescription || ""))).slice(0, 4000);
  return description ? { description, ville: String(i.location || "") } : null;
}
async function lireOffre(owner: string, url: string) {
  if (url.length > 2000 || !/^https?:\/\//i.test(url)) return { ok: false, raison: "adresse" };
  const o = (((await getDoc(owner, "alertes/jour"))?.offres || []) as Offre[]).find((x) => x && x.url === url);
  if (!o && !(((await getDoc(owner, "demandes/gardees"))?.liste || []) as Record<string, unknown>[]).some((g) => g && g.url === url && !g.abandon)) return { ok: false, raison: "inconnue" };
  if (o && nbMots(o.description) >= 50) return { ok: true, description: String(o.description) };
  const pg = await lirePage(url, 1, true), f = (pg && ficheOffre(pg.html)) || await ficheWorkday(url);
  return f ? { ok: true, ...f } : { ok: false, raison: "illisible" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (!SRV) return json({ erreur: "configuration" }, 500);
    const cron = req.headers.get("x-cron");
    let cibles: string[] = [], essai = false;
    if (cron) {
      const s = ((await rest("push_config?id=eq.1&select=cron_secret")) || [])[0];
      if (!s || s.cron_secret !== cron) return json({ erreur: "refusé" }, 401);
      const corps = await req.json().catch(() => ({}));
      essai = !!corps.essai; // essai : cherche sans rien écrire
      // 26/12/2026 : un profil d'avant la fiche guidée (pas de fiche.faite) mais avec des postes visés est cherché aussi (le compte de Tullio était sauté)
      const rows = (await rest("docs?path=eq.profil/main&select=owner,faite:data->fiche->>faite,fiche:data->fiche,postes:data->postes")) || [];
      cibles = rows.filter((r: Record<string, any>) => (r.faite || (!r.fiche && Array.isArray(r.postes) && r.postes.length)) && r.owner !== PROPRIO).map((r: Record<string, string>) => r.owner);
      // 5 passages par jour (22/12/2026, demande de Tullio) : on commence par ceux qui attendent depuis le plus longtemps,
      // on saute ceux cherchés il y a moins de 2 h, et on s'arrête avant la limite de temps : le passage suivant reprend la suite.
      const der = new Map<string, number>(((await rest("docs?path=eq.alertes/jour&select=owner,le:data->auto->>le")) || [])
        .map((r: Record<string, string>) => [r.owner, Date.parse(r.le || "") || 0]));
      cibles = cibles.filter((o) => Date.now() - (der.get(o) || 0) > 2 * 3600e3).sort((a, b) => (der.get(a) || 0) - (der.get(b) || 0));
      if (corps.owner) cibles = cibles.filter((o) => o.startsWith(String(corps.owner)));
      if (corps.test) return json(await pourUtilisateur("test", true, corps.test)); // essai sur une fiche fictive
    } else {
      const jeton = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const u = jeton ? await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: PUB, Authorization: `Bearer ${jeton}` } }) : null;
      if (!u || !u.ok) return json({ erreur: "connexion nécessaire" }, 401);
      const id = (await u.json()).id as string;
      const corps = await req.json().catch(() => ({}));
      if (corps && typeof corps.lire === "string") return json(await lireOffre(id, corps.lire));
      const a = await getDoc(id, "alertes/jour");
      if (a?.auto?.le && Date.now() - Date.parse(a.auto.le) < 60 * 60e3) return json({ attendre: true, le: a.auto.le });
      cibles = [id];
    }
    const out = [], debut = Date.now();
    for (const o of cibles) {
      if (cron && Date.now() - debut > 100e3) { out.push({ owner: "suite", ignore: `${cibles.length - out.length} au passage suivant` }); break; }
      try { out.push(await pourUtilisateur(o, essai, undefined, !!cron)); }
      catch (e) { out.push({ owner: o, erreur: String(e).slice(0, 200) }); }
    }
    return json({ ok: true, utilisateurs: out.length, resultats: cron ? out.map((x: Record<string, unknown>) => ({ ...x, owner: String(x.owner).slice(0, 8) })) : out });
  } catch (e) { console.log(String(e)); return json({ erreur: String(e).slice(0, 300) }, 500); }
});
