// Les sources de la veille (veille.mjs). Règles : seulement des interfaces publiques, robots.txt respecté,
// aucun contournement de protection (403, 429, captcha = on s'arrête), 1 requête par seconde et par site,
// et un User-Agent qui dit qui l'on est. Chaque adaptateur renvoie des offres « Brutes » comme la fonction « offres » :
// { url, titre, entreprise, ville, type, salaire, date, description, source, lienPostuler? }.
import { hoteInterne } from "./navigateur.mjs";

export const UA = "JobolinoBot/1.0 (+https://officinadisegni.fr)";
// Sites dont les conditions d'utilisation ou le robots.txt refusent la lecture automatique : jamais lus,
// même si la personne en colle l'adresse dans une société cible.
// (même règle dans supabase/functions/offres/index.ts)
const INTERDITS = /(^|\.)(indeed|linkedin|glassdoor)\.((com|co)(\.[a-z]{2})?|[a-z]{2})$|(^|\.)(monster|apec|cadremploi|hellowork|jobteaser|meteojob|monjob|talent|jobijoba|keljob|welcometothejungle|smartrecruiters|recruitee|facebook|instagram|twitter|youtube|x)\.(com|fr|co|io|net)$|^candidat\.francetravail\.fr$/i;
const hoteNet = (h) => { let x = String(h).toLowerCase(); while (x.endsWith(".")) x = x.slice(0, -1); return x; };
export const hoteInterdit = (url) => { try { return INTERDITS.test(hoteNet(new URL(url).hostname)); } catch { return true; } };

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- robots.txt ---------- */
const ROBOTS_MAX = 64 * 1024, REGLES_MAX = 500;
export function lireRobots(texte) {
  const groupes = []; let g = null, ouvert = false;
  for (const brut of String(texte || "").slice(0, ROBOTS_MAX).split(/\r?\n/)) {
    const m = brut.replace(/#.*/, "").trim().match(/^([a-z-]+)\s*:(.*)$/i); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") { if (!ouvert) { g = { agents: [], regles: [], delai: 0 }; groupes.push(g); ouvert = true; } g.agents.push(v.toLowerCase()); continue; }
    if (!g) continue;
    if (k === "allow" || k === "disallow") { ouvert = false; if (v) g.regles.push({ oui: k === "allow", motif: v }); }
    else if (k === "crawl-delay") { ouvert = false; g.delai = +v || 0; }
  }
  const nous = groupes.filter((x) => x.agents.some((a) => a.includes("jobolinobot")));
  const choisis = nous.length ? nous : groupes.filter((x) => x.agents.includes("*"));
  return { regles: choisis.flatMap((x) => x.regles).slice(0, REGLES_MAX), delai: Math.max(0, ...choisis.map((x) => x.delai)) };
}
// Sans regex construite depuis robots.txt (retour en arrière sans fin possible) : les morceaux entre « * » sont cherchés l'un après l'autre
function correspondMotif(motif, chemin) {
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
export function permis(robots, chemin) {
  let meilleur = null;
  for (const r of robots.regles) {
    if (correspondMotif(r.motif, chemin) && (!meilleur || r.motif.length > meilleur.motif.length || (r.motif.length === meilleur.motif.length && r.oui))) meilleur = r;
  }
  return !meilleur || meilleur.oui;
}

/* ---------- La lecture polie ---------- */
const CORPS_MAX = 12e6;
// lu en flux : on coupe dès que la limite est dépassée, sans tout charger en mémoire
async function lireCorps(r, max) {
  if (!r.body?.getReader) { const t = await r.text(); if (t.length > max) throw new Error("réponse trop lourde"); return t; }
  const lecteur = r.body.getReader(), decodeur = new TextDecoder();
  let texte = "", octets = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) return texte + decodeur.decode();
    octets += value.byteLength;
    if (octets > max) { await lecteur.cancel().catch(() => {}); throw new Error("réponse trop lourde"); }
    texte += decodeur.decode(value, { stream: true });
  }
}

export function creerLecteur({ fetch: f = fetch, attendre = pause, interne = hoteInterne, intervalle = 1000, maintenant = Date.now, memoMax = 200, corpsMax = CORPS_MAX } = {}) {
  const files = new Map(), dernier = new Map(), robotsDe = new Map(), memo = new Map(), fermes = new Set();
  // une file par site : au plus une requête par seconde (davantage d'écart si robots.txt le demande)
  function enFile(hote, delai, fn) {
    const p = (files.get(hote) || Promise.resolve()).then(async () => {
      const reste = (dernier.get(hote) || 0) + Math.max(intervalle, delai) - maintenant();
      if (reste > 0) await attendre(reste);
      dernier.set(hote, maintenant());
      return fn();
    });
    files.set(hote, p.catch(() => {}));
    return p;
  }
  async function requete(u, delai, init) {
    return enFile(u.host, delai, async () => {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
      try {
        const r = await f(u.href, { ...init, signal: ctrl.signal, redirect: "manual", headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr;q=0.9", ...(init.headers || {}) } });
        const loc = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
        const texte = loc ? "" : await lireCorps(r, corpsMax);
        return { status: r.status, texte, loc };
      } finally { clearTimeout(t); }
    });
  }
  async function robots(u) {
    if (!robotsDe.has(u.host)) robotsDe.set(u.host, (async () => {
      try {
        let cible = new URL("/robots.txt", u);
        for (let i = 0; i < 4; i++) {
          if (await interne(cible.href)) break;
          const r = await requete(cible, 0, {});
          if (r.loc) { cible = new URL(r.loc, cible); continue; }
          if (r.status === 200) return lireRobots(r.texte);
          if (r.status >= 400 && r.status < 500 && r.status !== 429) return { regles: [], delai: 0 }; // pas de robots.txt
          break;
        }
      } catch { /* illisible */ }
      return { regles: [{ oui: false, motif: "/" }], delai: 0 }; // dans le doute, on ne lit pas
    })());
    return robotsDe.get(u.host);
  }
  /** api : interface officielle avec clé (Jooble, France Travail), sans robots.txt. aussi : autres chemins qui doivent être permis. */
  async function lire(url, { method = "GET", body, headers, api = false, aussi = [] } = {}) {
    const cle = method + " " + url + " " + (body || "");
    if (memo.has(cle)) return memo.get(cle);
    const p = (async () => {
      let u = new URL(url);
      for (let i = 0; i < 6; i++) {
        if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("adresse refusée");
        if (await interne(u.href)) throw new Error("adresse interne refusée");
        if (!api && hoteInterdit(u.href)) throw new Error("site exclu (conditions d'utilisation)");
        if (fermes.has(u.host)) throw new Error("site qui a refusé pendant ce passage");
        let delai = 0;
        if (!api) {
          const rb = await robots(u);
          if (![u.pathname + u.search, ...(i ? [] : aussi)].every((c) => permis(rb, c))) throw new Error("interdit par robots.txt");
          delai = Math.min(rb.delai, 10) * 1000;
        }
        const r = await requete(u, delai, { method, body, headers });
        if (r.loc) { u = new URL(r.loc, u); continue; }
        if (r.status === 403 || r.status === 429) fermes.add(u.host); // refus : on n'insiste pas
        if (r.status === 204) return { texte: "", url: u.href };
        if (r.status < 200 || r.status >= 300) throw new Error("réponse " + r.status);
        return { texte: r.texte, url: u.href };
      }
      throw new Error("trop de redirections");
    })();
    memo.set(cle, p);
    if (memo.size > memoMax) memo.delete(memo.keys().next().value); // les plus anciennes sortent
    return p;
  }
  lire.fetch = f;
  lire.json = async (url, o = {}) => { const r = await lire(url, { ...o, headers: { Accept: "application/json", ...(o.headers || {}) } }); return r.texte ? JSON.parse(r.texte) : null; };
  return lire;
}

/* ---------- Texte ---------- */
export const decoder = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, "&");
export const sansBalises = (s) => decoder(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
// texte d'une annonce : HTML, parfois échappé une fois de plus (Greenhouse, RSS)
const annonce = (s) => sansBalises(decoder(s)).slice(0, 4000);
export const jour = (x) => { if (x === null || x === undefined || x === "") return null; const d = new Date(x); return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10); };
export function dateRelative(s, maintenant = new Date()) { // « Posted 3 Days Ago », « Offre publiée hier »
  const n = String(s || "").toLowerCase(), d = new Date(maintenant);
  let j = null;
  if (/today|aujourd/.test(n)) j = 0; else if (/yesterday|hier/.test(n)) j = 1;
  else { const m = n.match(/(\d+)\+? *(days?|jours?)/); if (m) j = +m[1] + (/\+/.test(n) ? 1 : 0); }
  if (j === null) return null;
  d.setUTCDate(d.getUTCDate() - j); return d.toISOString().slice(0, 10);
}
const balise = (bloc, nom) => (bloc.match(new RegExp(`<${nom}(?:\\s[^>]*)?>([\\s\\S]*?)</${nom}>`)) || [])[1] || "";
const blocs = (xml, nom) => [...String(xml).matchAll(new RegExp(`<${nom}(?:\\s[^>]*)?>([\\s\\S]*?)</${nom}>`, "g"))].map((m) => m[1]);
const brute = (o) => ({ ville: "", type: "", salaire: "", date: null, description: "", ...o });

/* ---------- Reconnaître le logiciel de recrutement d'après l'adresse ---------- */
export function detecter(lien, ats = "") {
  let u; try { u = new URL(lien); } catch { return null; }
  const h = u.hostname.toLowerCase(), seg = u.pathname.split("/").filter(Boolean);
  if (ats === "non_lu" || hoteInterdit(u.href)) return { ats: "interdit" };
  if (/(^|\.)greenhouse\.io$/.test(h) && seg[0]) return { ats: "greenhouse", slug: seg[0] };
  if ((h === "jobs.lever.co" || h === "jobs.eu.lever.co") && seg[0]) return { ats: "lever", slug: seg[0], api: h.includes(".eu.") ? "api.eu.lever.co" : "api.lever.co" };
  if (h === "apply.workable.com" && seg[0]) return { ats: "workable", slug: seg[0] };
  if (h.endsWith(".teamtailor.com") || ats === "teamtailor") return { ats: "teamtailor", origine: u.origin };
  if (/\.jobs\.personio\.(de|com)$/.test(h)) return { ats: "personio", origine: u.origin };
  if (h.endsWith(".myworkdayjobs.com")) {
    const site = seg.filter((x) => !/^[a-z]{2}-[A-Z]{2}$/.test(x))[0]; if (!site) return { ats: "page", url: u.href };
    const facettes = {}; for (const [k, v] of u.searchParams) if (k !== "q") (facettes[k] ||= []).push(v);
    return { ats: "workday", hote: u.host, tenant: h.split(".")[0], site, facettes };
  }
  const ora = u.pathname.match(/\/sites\/([^/]+)/);
  if (h.endsWith(".oraclecloud.com") && ora) return { ats: "oracle", hote: u.host, site: ora[1] };
  if (/(^|\.)(successfactors|sapsf)\.(com|eu)$/.test(h) || ats === "successfactors") return { ats: "successfactors", origine: u.origin };
  return { ats: "page", url: u.href };
}

/* ---------- Adaptateurs : (lire, repère, { nom, postes }) → offres ---------- */
export const ADAPTATEURS = {
  async greenhouse(lire, r, { nom }) {
    const j = await lire.json(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(r.slug)}/jobs?content=true`);
    return (j?.jobs || []).map((o) => brute({ url: o.absolute_url, titre: o.title, entreprise: nom, ville: o.location?.name || "", date: jour(o.first_published || o.updated_at), description: annonce(o.content), source: "Greenhouse" }));
  },
  async lever(lire, r, { nom }) {
    const j = await lire.json(`https://${r.api || "api.lever.co"}/v0/postings/${encodeURIComponent(r.slug)}?mode=json`);
    return (Array.isArray(j) ? j : []).map((o) => brute({ url: o.hostedUrl, titre: o.text, entreprise: nom, ville: [o.categories?.location, o.country === "FR" ? "France" : ""].filter(Boolean).join(", "),
      type: o.categories?.commitment || "", date: jour(o.createdAt), description: String(o.descriptionPlain || "").slice(0, 4000), source: "Lever" }));
  },
  async workable(lire, r, { nom }) {
    const j = await lire.json(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(r.slug)}?details=true`);
    return (j?.jobs || []).map((o) => brute({ url: o.url, titre: o.title, entreprise: nom, ville: [o.city, o.country].filter(Boolean).join(", "), date: jour(o.published_on || o.created_at), description: annonce(o.description), source: "Workable" }));
  },
  async teamtailor(lire, r, { nom }) {
    const { texte } = await lire(`${r.origine}/jobs.rss`);
    return blocs(texte, "item").map((b) => brute({ url: decoder(balise(b, "link")).trim(), titre: sansBalises(balise(b, "title")), entreprise: nom,
      ville: blocs(b, "tt:location").map((l) => [balise(l, "tt:city") || balise(l, "tt:name"), balise(l, "tt:country")].map(sansBalises).filter(Boolean).join(", ")).filter(Boolean).join(" ; "),
      date: jour(balise(b, "pubDate")), description: annonce(balise(b, "description")), source: "Teamtailor" }));
  },
  async personio(lire, r, { nom }) {
    const { texte } = await lire(`${r.origine}/xml`);
    return blocs(texte, "position").map((b) => {
      const textes = blocs(b, "jobDescription").map((d) => balise(d, "value")).join(" ");
      const simple = b.replace(/<jobDescriptions>[\s\S]*?<\/jobDescriptions>/, "");
      return brute({ url: `${r.origine}/job/${balise(simple, "id").trim()}`, titre: sansBalises(balise(simple, "name")), entreprise: nom, ville: blocs(simple, "office").map(sansBalises).join(" ; "),
        type: balise(simple, "employmentType") === "permanent" ? "CDI" : balise(simple, "employmentType") === "intern" ? "Stage" : "", date: jour(balise(simple, "createdAt")), description: annonce(textes), source: "Personio" });
    });
  },
  // Workday : la même requête que la page carrière, une par poste visé
  async workday(lire, r, { nom, postes, maintenant }) {
    const out = new Map(), base = `https://${r.hote}/wday/cxs/${r.tenant}/${r.site}`;
    for (const q of postes.slice(0, 3)) {
      const j = await lire.json(`${base}/jobs`, { method: "POST", headers: { "Content-Type": "application/json" }, aussi: [`/${r.site}/`], body: JSON.stringify({ appliedFacets: r.facettes || {}, limit: 20, offset: 0, searchText: q }) });
      for (const o of j?.jobPostings || []) {
        if (!o.externalPath) continue;
        out.set(o.externalPath, brute({ url: `https://${r.hote}/${r.site}${o.externalPath}`, titre: o.title, entreprise: nom, ville: o.locationsText || "", date: dateRelative(o.postedOn, maintenant), source: "Workday", detail: { ats: "workday", url: base + o.externalPath } }));
      }
    }
    return [...out.values()];
  },
  async oracle(lire, r, { nom }) {
    const j = await lire.json(`https://${r.hote}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=${encodeURIComponent(r.site)},limit=100,sortBy=POSTING_DATES_DESC`);
    return (j?.items?.[0]?.requisitionList || []).map((o) => brute({ url: `https://${r.hote}/hcmUI/CandidateExperience/fr/sites/${r.site}/job/${o.Id}`, titre: o.Title, entreprise: nom, ville: o.PrimaryLocation || "", date: jour(o.PostedDate),
      description: annonce(o.ShortDescriptionStr), source: "Oracle", detail: { ats: "oracle", url: `https://${r.hote}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${encodeURIComponent(o.Id)}%22,siteNumber=${encodeURIComponent(r.site)}` } }));
  },
  // SuccessFactors : page publique de recherche (refusée d'office quand robots.txt l'interdit, comme sapsf.com)
  async successfactors(lire, r, { nom, postes }) {
    const out = new Map();
    for (const q of postes.slice(0, 3)) {
      const { texte, url } = await lire(`${r.origine}/search/?q=${encodeURIComponent(q)}&locationsearch=France`);
      for (const ligne of texte.split(/<tr[\s>]/).slice(1)) {
        const a = ligne.match(/<a\b([^>]*class="[^"]*jobTitle-link[^"]*"[^>]*)>([\s\S]*?)<\/a>/); if (!a) continue;
        const href = (a[1].match(/href="([^"]+)"/) || [])[1]; if (!href) continue;
        const u = new URL(decoder(href), url).href;
        out.set(u, brute({ url: u, titre: sansBalises(a[2]), entreprise: nom, ville: sansBalises((ligne.match(/class="jobLocation"[^>]*>([\s\S]*?)<\/span>/) || [])[1]), source: "SuccessFactors" }));
      }
    }
    return [...out.values()];
  },
  // Autre page carrière : les liens qui ressemblent à une offre (un site qui n'affiche qu'avec un navigateur reste vide)
  async page(lire, r, { nom }) {
    const { texte, url } = await lire(r.url);
    const html = texte.replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ");
    const out = new Map();
    for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      let u, der = "";
      try { u = new URL(decoder(m[1]), url); der = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() || ""); } catch { continue; }
      if (!/^https?:$/.test(u.protocol) || hoteInterdit(u.href) || /\.pdf$/i.test(u.pathname)) continue;
      if (/recherche|search|filter|[?&](q|k|what|keywords?)=/i.test(u.pathname + u.search)) continue;
      if (!(/\d{3,}/.test(der) || (der.match(/[-_]/g) || []).length >= 2) && !/[?&](id|jobid|offre|job)=/i.test(u.search)) continue;
      const titre = sansBalises((m[2].match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i) || [])[1] || m[2]);
      if (titre.length < 6 || titre.length > 160 || /^(emploi|emplois|offres?|voir|tous|toutes|rechercher|postuler|candidature spontan)/i.test(titre)) continue;
      out.set(u.href, brute({ url: u.href, titre, entreprise: nom, source: "Site carrière" }));
    }
    return [...out.values()].slice(0, 100);
  },
};

/* 26/12/2026 (Tullio, offre Sodern vide) : une offre lue sur une page carrière (ou reçue par alerte mail) n'a que son titre,
   et le CV et la lettre étaient alors écrits d'après le titre seul. On ouvre la page de l'offre (robots.txt respecté) :
   d'abord la fiche « JobPosting » (JSON-LD, celle que lit Google pour l'emploi), sinon le texte principal de la page.
   Un site qui n'affiche son texte qu'avec un navigateur reste vide : l'appli le dit. */
const MOTS_MIN = 60;
export function texteDePage(html) {
  html = String(html || "");
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1].trim()); } catch { continue; }
    const pile = [j];
    for (let n = 0; pile.length && n < 200; n++) {
      const x = pile.shift();
      if (!x || typeof x !== "object") continue;
      if (Array.isArray(x)) { pile.push(...x); continue; }
      if ([].concat(x["@type"] || []).includes("JobPosting") && x.description) {
        const lieu = [].concat(x.jobLocation || [])[0]?.address || {};
        return { description: annonce(x.description), ville: typeof lieu === "object" ? String(lieu.addressLocality || "") : "", date: jour(x.datePosted) };
      }
      if (x["@graph"]) pile.push(x["@graph"]);
    }
  }
  const h = html.replace(/<(script|style|noscript|svg|template|nav|header|footer|form|aside|button|select|dialog)\b[\s\S]*?<\/\1>/gi, " ");
  const zone = (h.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) || h.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) || [])[1] || ""; // pas tout le <body> : bandeau cookies, liste d'offres
  if (!/mission|profil|poste|responsabilit|comp[ée]tence|exp[ée]rience|description|requirements|responsibilit|qualification/i.test(zone)) return {};
  const t = sansBalises(zone);
  return t.split(/\s+/).length >= MOTS_MIN ? { description: t.slice(0, 4000) } : {};
}
async function completerPage(lire, o) {
  try {
    const { texte } = await lire(o.url);
    const p = texteDePage(texte);
    if (!p.description) return o;
    return { ...o, description: p.description, ville: o.ville || p.ville || "", date: o.date || p.date || null };
  } catch { return o; }
}

/** Texte complet d'une offre qui n'était qu'un titre dans la liste (Workday, Oracle, page carrière, alerte mail). */
export async function completer(lire, o) {
  if (!o.detail) return o.description || !/^https?:\/\//i.test(o.url || "") || hoteInterdit(o.url) ? o : completerPage(lire, o);
  try {
    const j = await lire.json(o.detail.url);
    if (o.detail.ats === "workday") {
      const i = j?.jobPostingInfo || {};
      return { ...o, description: annonce(i.jobDescription), ville: [i.location, i.country?.descriptor].filter(Boolean).join(", ") || o.ville, type: i.timeType === "CDI" ? "CDI" : o.type };
    }
    const i = j?.items?.[0] || {};
    return { ...o, description: annonce([i.ExternalDescriptionStr, i.ExternalResponsibilitiesStr, i.ExternalQualificationsStr].filter(Boolean).join(" ")) || o.description };
  } catch { return o; }
}

/* ---------- Jooble : API officielle, 100 requêtes par jour pour tout le monde ---------- */
export function creerJooble(lire, { cle = process.env.JOOBLE_KEY || "", url = process.env.JOOBLE_URL || "https://fr.jooble.org/api/", utilise = 0, max = 100 } = {}) {
  const memo = new Map();
  const etat = { actif: !!cle, utilise, max };
  etat.chercher = async (mot, ville) => {
    if (!cle) return null;
    const k = [mot, ville].map((x) => String(x || "").toLowerCase().replace(/\s+/g, " ").trim()).join("|");
    if (memo.has(k)) return memo.get(k);
    if (etat.utilise >= etat.max) return null;
    etat.utilise++; // comptée même si elle échoue
    const p = lire.json(url + encodeURIComponent(cle), { method: "POST", api: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keywords: mot, location: ville || "France" }) })
      .then((j) => (j?.jobs || []).map((o) => brute({ url: o.link, titre: sansBalises(o.title), entreprise: sansBalises(o.company), ville: o.location || "", type: o.type || "", salaire: o.salary || "", date: jour(o.updated), description: sansBalises(o.snippet), source: "Jooble" })));
    memo.set(k, p);
    return p;
  };
  return etat;
}

/* ---------- France Travail : SEULEMENT l'API officielle « Offres d'emploi v2 » ----------
   La page de résultats candidat.francetravail.fr porte « motsCles= », interdit par son robots.txt (Disallow: *motsCles=*) :
   elle n'est pas lue ici. Sans les secrets FT_CLIENT_ID et FT_CLIENT_SECRET (francetravail.io), la source est sautée. */
export function creerFranceTravail(lire, { id = process.env.FT_CLIENT_ID || "", secret = process.env.FT_CLIENT_SECRET || "" } = {}) {
  let jeton = null;
  const commune = async (ville) => {
    if (!ville) return "";
    try { const c = (await lire.json(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(ville)}&fields=code&boost=population&limit=1`, { api: true }))?.[0]?.code || ""; return /^75/.test(c) ? "75056" : c; } catch { return ""; }
  };
  const direct = (o) => {
    for (const x of [o.contact?.urlPostulation, ...(o.origineOffre?.partenaires || []).map((p) => p?.url), o.origineOffre?.urlOrigine]) {
      try { const u = new URL(x); if (/^https?:$/.test(u.protocol) && !/(^|\.)(francetravail|pole-emploi)\.(fr|io)$/i.test(u.hostname)) return u.href; } catch { /* pas un lien */ }
    }
    return "";
  };
  return {
    actif: !!(id && secret),
    async chercher(mot, ville, rayon) {
      if (!id || !secret) return null;
      jeton ||= lire.json("https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=%2Fpartenaire", { method: "POST", api: true, headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret, scope: "api_offresdemploiv2 o2dsoffre" }).toString() }).then((j) => j.access_token);
      const p = new URLSearchParams({ motsCles: mot, publieeDepuis: "14", sort: "1", range: "0-49" });
      const c = await commune(ville); if (c) { p.set("commune", c); p.set("distance", String(Math.min(Math.max(rayon || 30, 5), 200))); }
      const j = await lire.json(`https://api.francetravail.io/partenaire/offresdemploi/v2/offres/search?${p}`, { api: true, headers: { Authorization: `Bearer ${await jeton}` } });
      return (j?.resultats || []).filter((o) => o.id && o.intitule).map((o) => brute({ url: `https://candidat.francetravail.fr/offres/recherche/detail/${o.id}`, titre: o.intitule, entreprise: o.entreprise?.nom || "",
        ville: o.lieuTravail?.libelle || "", type: o.typeContrat === "MIS" ? "Intérim" : o.typeContrat === "SAI" ? "CDD" : o.typeContrat || "", salaire: o.salaire?.libelle || "",
        date: jour(o.dateActualisation || o.dateCreation), description: String(o.description || "").slice(0, 4000), source: "France Travail", lienPostuler: direct(o),
        alternance: o.alternance === true || /apprentissage|professionnalisation/i.test(String(o.natureContrat || "")) }));
    },
  };
}

/* ---------- Choisir le service public : jeu de données ouvert de la DGAFP sur data.gouv.fr (Licence Ouverte) ----------
   Fichier CSV hebdomadaire d'environ 150 Mo : lu en flux, une seule fois par passage, seules les offres récentes sont gardées.
   Les colonnes sont reconnues par leur nom ; si elles ne le sont pas, la source échoue clairement au lieu d'inventer. */
export const JEU_SP = "https://www.data.gouv.fr/api/1/datasets/les-offres-diffusees-sur-choisir-le-service-public/";
const plat = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const COLONNES = { titre: [/^intitule du poste/, /intitule/], date: [/date de premiere publication/, /date.*publication/], ref: [/^reference$/, /reference de l offre|^ref/],
  lieu: [/localisation du poste/, /lieu d affectation/, /localisation|lieu/], employeur: [/organisme de rattachement/, /employeur|organisme/], type: [/nature (de |du )?contrat/, /contrat/],
  url: [/^url|^lien|url de l offre|lien.*offre/], description: [/missions/, /description/], salaire: [/remuneration/] };
function champs(ligne, sep) {
  const out = []; let v = "", q = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (q) { if (c !== '"') v += c; else if (ligne[i + 1] === '"') { v += '"'; i++; } else q = false; }
    else if (c === '"') q = true; else if (c === sep) { out.push(v); v = ""; } else v += c;
  }
  out.push(v);
  return out;
}
async function* enregistrements(reponse) {
  const flux = reponse.body?.getReader ? reponse.body : [new TextEncoder().encode(await reponse.text())];
  const decodeur = new TextDecoder(); let reste = "", cur = "", ouvert = false;
  const avaler = function* (ligne) {
    cur += (ouvert ? "\n" : "") + ligne;
    for (let i = ligne.indexOf('"'); i >= 0; i = ligne.indexOf('"', i + 1)) ouvert = !ouvert;
    if (cur.length > 2e5) { cur = ""; ouvert = false; } // guillemet jamais refermé : on abandonne la ligne
    else if (!ouvert) { if (cur.trim()) yield cur.replace(/\r$/, ""); cur = ""; }
  };
  for await (const bout of flux) {
    const l = (reste + decodeur.decode(bout, { stream: true })).split("\n"); reste = l.pop();
    for (const x of l) yield* avaler(x);
  }
  yield* avaler(reste + decodeur.decode());
}
const dateSP = (x) => { const m = String(x || "").match(/^\s*(\d{2})\/(\d{2})\/(\d{4})/); return jour(m ? `${m[3]}-${m[2]}-${m[1]}` : String(x || "").trim()); };
const departement = (lieu) => { const m = String(lieu).match(/\((\d{2,3})\)/) || String(lieu).match(/\b(\d{2})\d{3}\b/) || String(lieu).match(/(?:^|[,;] ?)(\d{2,3}) ?[-–]/); return m ? +m[1] : null; };

export async function lireServicePublic(reponse, limite) {
  let col = null, sep = ";"; const out = [];
  for await (const ligne of enregistrements(reponse)) {
    if (!col) {
      const tete = ligne.replace(/^\ufeff/, "");
      sep = [";", "\t", "|", ","].sort((a, b) => tete.split(b).length - tete.split(a).length)[0];
      const noms = champs(tete, sep).map(plat);
      col = Object.fromEntries(Object.entries(COLONNES).map(([k, motifs]) => [k, motifs.map((m) => noms.findIndex((n) => m.test(n))).find((i) => i >= 0) ?? -1]));
      if (col.titre < 0 || col.date < 0 || (col.url < 0 && col.ref < 0)) throw new Error("colonnes du fichier non reconnues");
      continue;
    }
    const c = champs(ligne, sep), v = (k) => (col[k] >= 0 ? String(c[col[k]] || "").trim() : "");
    const date = dateSP(v("date")); if (!date || date < limite) continue;
    const titre = sansBalises(v("titre")), ref = v("ref");
    const url = /^https:\/\//.test(v("url")) ? v("url") : ref ? `https://choisirleservicepublic.gouv.fr/offre-emploi/${plat(titre).replace(/ /g, "-").slice(0, 120)}-reference-${encodeURIComponent(ref)}/` : "";
    if (!titre || !url) continue;
    out.push(brute({ url, titre, entreprise: sansBalises(v("employeur")) || "Employeur public", ville: v("lieu"), departement: departement(v("lieu")), type: /cdd|contract/i.test(v("type")) ? "CDD" : "",
      salaire: v("salaire").slice(0, 80), date, description: annonce(v("description")), source: "Choisir le service public", public: true, frOnly: true }));
  }
  return out;
}

export function creerServicePublic({ fetch: f = fetch, jeu = JEU_SP, joursMax = 14 } = {}) {
  let lu = null;
  async function charger(maintenant) {
    const limite = new Date(maintenant.getTime() - joursMax * 864e5).toISOString().slice(0, 10);
    const lire = async (url) => { const r = await f(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(300000) }); if (r.status !== 200) throw new Error("réponse " + r.status); return r; };
    const fiches = JSON.parse(await (await lire(jeu)).text()).resources || [];
    const dernier = fiches.map((r) => ({ url: r.url, le: String(r.title).match(/^offres-datagouv-(\d{4})(\d{2})(\d{2})\.csv$/) })).filter((r) => r.le)
      .map((r) => ({ url: r.url, le: r.le.slice(1).join("-") })).sort((a, b) => b.le.localeCompare(a.le))[0];
    if (!dernier) throw new Error("fichier introuvable sur data.gouv.fr");
    if (dernier.le < limite) throw new Error(`fichier trop ancien (${dernier.le}), aucune offre récente`);
    return lireServicePublic(await lire(dernier.url), limite);
  }
  return { actif: true, chercher: (maintenant = new Date()) => (lu ||= charger(maintenant)) };
}
