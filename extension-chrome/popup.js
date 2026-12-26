/* Extension Chrome « Jobolino : garder cette offre » (26/12/2026, demande de Tullio).
   Pour les gens qui cherchent un emploi sur leur ordinateur : sur la page d'une offre (Indeed, LinkedIn, HelloWork,
   site carrière…), un clic sur l'icône Jobolino puis « Garder cette offre » la range dans le compte Jobolino.
   - Aucune lecture automatique des sites : l'extension ne lit QUE l'onglet ouvert, et seulement quand la personne
     clique sur l'icône (permission « activeTab »). Pas de script sur les pages, pas d'accès à l'historique.
   - Compte : la base de l'appli des stores (« Jobolino »), connexion par code à 6 chiffres reçu par e-mail, comme dans
     l'appli. L'extension ne crée pas de compte : il se crée dans l'appli (conditions à accepter).
   - L'offre rejoint demandes/gardees, la liste que l'appli relit à chaque ouverture (postuler.js › reprendreGardees) :
     le dossier (CV et lettre) s'y prépare comme après un swipe. Toujours « sansEnvoi » : rien ne part chez un
     recruteur sans un geste dans l'appli, même avec Coach+. */
"use strict";

const BASE = "https://plfxbkyxgjeovxlahasg.supabase.co";
const CLE = "sb_publishable_SqXqsjyHPQ9D8bb7k_JdfQ_VYYqN8Hv"; // clé publique (faite pour être publique ; les règles de la base protègent chaque compte)
const GK = "demandes/gardees";

const $ = (id) => document.getElementById(id);
const vues = ["v-mail", "v-code", "v-offre", "v-fait"];
function montrer(id) { vues.forEach((v) => { $(v).hidden = v !== id; }); $("msg").hidden = true; }
function dire(t) { $("msg").textContent = t; $("msg").hidden = !t; }
const occupe = (b, oui, texte) => { b.disabled = oui; if (texte) b.textContent = texte; };

/* ---------- session (gardée dans le stockage de l'extension, sur cet ordinateur seulement) ---------- */
const lireSession = async () => (await chrome.storage.local.get("session")).session || null;
const garderSession = (s) => chrome.storage.local.set({ session: s });
const oublierSession = () => chrome.storage.local.remove("session");
const versSession = (r) => ({ access_token: r.access_token, refresh_token: r.refresh_token, expires_at: r.expires_at || Math.floor(Date.now() / 1000) + (r.expires_in || 3600), user: { id: r.user && r.user.id, email: r.user && r.user.email } });

async function auth(chemin, corps) {
  let r;
  try { r = await fetch(BASE + "/auth/v1/" + chemin, { method: "POST", headers: { "content-type": "application/json", apikey: CLE }, body: JSON.stringify(corps) }); }
  catch { throw new Error("Pas de connexion internet. Réessaie dans un instant."); }
  const o = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(o.msg || o.error_description || o.message || "Erreur " + r.status); e.status = r.status; e.code = o.error_code || o.code || ""; throw e; }
  return o;
}

async function sessionValide() {
  const s = await lireSession();
  if (!s || !s.refresh_token) return null;
  if (s.expires_at - 60 > Date.now() / 1000) return s;
  try { const n = versSession(await auth("token?grant_type=refresh_token", { refresh_token: s.refresh_token })); await garderSession(n); return n; }
  catch (e) { if (e.status >= 400 && e.status < 500) { await oublierSession(); return null; } throw e; }
}

async function rest(s, chemin, options = {}) {
  let r;
  try { r = await fetch(BASE + "/rest/v1/" + chemin, { ...options, headers: { apikey: CLE, authorization: "Bearer " + s.access_token, "content-type": "application/json", ...(options.headers || {}) } }); }
  catch { throw new Error("Pas de connexion internet. Réessaie dans un instant."); }
  if (r.status === 401) { const e = new Error("Session expirée"); e.status = 401; throw e; }
  if (!r.ok) throw new Error("Jobolino n'a pas pu enregistrer (erreur " + r.status + "). Réessaie dans un instant.");
  const t = await r.text(); return t ? JSON.parse(t) : null;
}

/* ---------- lecture de l'onglet ouvert : tourne dans la page, au clic seulement ---------- */
function lireOffre() {
  const net = (t) => String(t || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
  const meta = (n) => { const m = document.querySelector(`meta[property="${n}"],meta[name="${n}"]`); return m ? m.content || "" : ""; };
  // Annonce décrite pour Google (JobPosting) : titre, employeur, ville, description propres
  let jp = null;
  const fouiller = (x) => { if (!x || jp) return; if (Array.isArray(x)) return x.forEach(fouiller); if (typeof x !== "object") return;
    const t = x["@type"]; if (t === "JobPosting" || (Array.isArray(t) && t.includes("JobPosting"))) { jp = x; return; } if (x["@graph"]) fouiller(x["@graph"]); };
  document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => { try { fouiller(JSON.parse(s.textContent)); } catch (e) {} });
  const lieu = (l) => { const a = (Array.isArray(l) ? l[0] : l) || {}; const ad = a.address || {}; return ad.addressLocality || ad.addressRegion || ""; };
  const salaire = (b) => { if (!b || typeof b !== "object") return ""; const v = b.value || {}; const n = v.minValue && v.maxValue ? v.minValue + " – " + v.maxValue : v.value || v.minValue || ""; return n ? n + " " + (b.currency || "") + (v.unitText ? " / " + String(v.unitText).toLowerCase() : "") : ""; };
  const h1 = document.querySelector("h1");
  const choisi = String(window.getSelection ? window.getSelection() : "").trim();
  // texte de l'annonce : la zone connue des grands sites (LinkedIn, Indeed, HelloWork, WTTJ), sinon le contenu principal
  const zone = document.querySelector("#job-details, .jobs-description__content, #jobDescriptionText, [data-testid=job-section-description], [data-cy=jobDescription]") || document.querySelector("main, article, [role=main]") || document.body;
  return {
    url: location.href,
    titre: net(jp && jp.title) || net(h1 && h1.innerText) || net(meta("og:title")) || net(document.title),
    entreprise: net(jp && jp.hiringOrganization && (jp.hiringOrganization.name || jp.hiringOrganization)) || "",
    ville: net(jp && lieu(jp.jobLocation)),
    type: net(jp && [].concat(jp.employmentType || []).join(", ")),
    salaire: net(jp && salaire(jp.baseSalary)),
    description: (choisi.length > 200 ? choisi : net(jp && jp.description) || (zone && zone.innerText) || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").slice(0, 8000),
    pageTitre: document.title
  };
}

/* Adresse stable de l'offre (sans pistage), surtout pour LinkedIn et Indeed qui ouvrent l'offre dans une liste */
function adresseOffre(brut) {
  let u; try { u = new URL(brut); } catch { return brut; }
  const h = u.hostname.replace(/^www\./, "");
  if (/(^|\.)linkedin\.com$/.test(h)) { const id = u.searchParams.get("currentJobId") || (u.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d+)/) || [])[1]; if (id) return "https://www.linkedin.com/jobs/view/" + id + "/"; }
  if (/(^|\.)indeed\.[a-z.]+$/.test(h)) { const id = u.searchParams.get("vjk") || u.searchParams.get("jk"); if (id) return u.origin + "/viewjob?jk=" + id; }
  [...u.searchParams.keys()].filter((k) => /^(utm_|trk|refId|trackingId|fbclid|gclid|mc_|_hs)/i.test(k)).forEach((k) => u.searchParams.delete(k));
  u.hash = "";
  return u.href;
}

let offre = null;

async function lireOnglet() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https?:/i.test(tab.url || "")) return null;
  let o = null;
  try { const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: lireOffre }); o = res && res.result; } catch (e) { /* page protégée (Chrome Web Store…) */ }
  if (!o) o = { url: tab.url, titre: tab.title || "", entreprise: "", ville: "", type: "", salaire: "", description: "" };
  o.url = adresseOffre(o.url);
  try { o.source = new URL(o.url).hostname.replace(/^www\./, ""); } catch { o.source = ""; }
  return o;
}

async function afficherOffre(s) {
  montrer("v-offre");
  $("pied").hidden = false; $("qui").textContent = s.user.email || "";
  offre = await lireOnglet();
  if (!offre) { $("o-titre").textContent = "Ouvre la page d'une offre d'emploi"; $("o-ligne").textContent = "Puis clique de nouveau sur l'icône Jobolino."; $("o-site").hidden = true; $("b-garder").hidden = true; return; }
  $("o-titre").textContent = offre.titre || "Offre sans titre";
  $("o-ligne").textContent = [offre.entreprise, offre.ville].filter(Boolean).join(" · ");
  $("o-ligne").hidden = !$("o-ligne").textContent;
  $("o-site").textContent = offre.source; $("o-site").hidden = !offre.source;
  $("b-garder").hidden = false;
}

/* ---------- garder l'offre : même liste que les swipes de l'appli ---------- */
async function garder(s) {
  const o = offre;
  const lignes = await rest(s, "docs?select=data&path=eq." + encodeURIComponent(GK));
  const cur = (lignes && lignes[0] && lignes[0].data) || {};
  const L = Array.isArray(cur.liste) ? cur.liste : [];
  const recente = (g) => Date.now() - new Date(g.le || 0).getTime() < 7 * 864e5; // l'appli ne prépare que les offres de moins de 7 jours
  const deja = L.find((g) => g && g.url === o.url && !g.abandon && (g.cand || recente(g)));
  if (deja) return deja.cand ? "suivie" : "deja";
  const i = L.findIndex((g) => g && g.url === o.url); if (i >= 0) L.splice(i, 1); // abandonnée avant : on la reprend
  L.push({
    url: o.url,
    offre: { titre: o.titre || "", entreprise: o.entreprise || "", ville: o.ville || "", url: o.url, jobId: "", type: o.type || "", salaire: o.salaire || "", source: o.source || "", description: String(o.description || "").slice(0, 8000), score: null, pourquoi: "", mode: "" },
    le: new Date().toISOString(), essais: 0, sansEnvoi: true, via: "chrome"
  });
  await rest(s, "docs", { method: "POST", headers: { prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ owner: s.user.id, path: GK, col: "demandes", data: { ...cur, liste: L.slice(-600) }, updated_at: new Date().toISOString() }) });
  return "ok";
}

/* ---------- écrans ---------- */
let mailVu = "";
$("f-mail").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const b = ev.submitter || $("f-mail").querySelector("button"); const email = $("mail").value.trim().toLowerCase();
  occupe(b, true, "Envoi du code…");
  try {
    await auth("otp", { email, create_user: false });
    mailVu = email; await chrome.storage.local.set({ mailVu: email });
    $("mail-vu").textContent = email; montrer("v-code"); $("code").focus();
  } catch (e) {
    dire(/signup|not allowed|not found|otp_disabled/i.test(e.message + " " + e.code) ? "Aucun compte Jobolino avec cette adresse. Crée-le d'abord dans l'appli Jobolino, puis reviens ici."
      : e.status === 429 ? "Trop de codes demandés. Attends une minute avant de réessayer." : e.message);
  } finally { occupe(b, false, "Recevoir le code"); }
});

$("f-code").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const b = ev.submitter || $("f-code").querySelector("button"); const token = $("code").value.replace(/\D/g, "");
  occupe(b, true, "Vérification…");
  try {
    const s = versSession(await auth("verify", { type: "email", email: mailVu, token }));
    await garderSession(s); await chrome.storage.local.remove("mailVu");
    await afficherOffre(s);
  } catch (e) {
    dire(e.status === 429 ? "Trop d'essais. Attends une minute." : e.status >= 400 && e.status < 500 ? "Ce code ne marche pas ou a expiré. Vérifie les 6 chiffres, ou demande un nouveau code." : e.message);
  } finally { occupe(b, false, "Me connecter"); }
});

$("b-autre").addEventListener("click", async () => { await chrome.storage.local.remove("mailVu"); montrer("v-mail"); $("mail").focus(); });

$("b-garder").addEventListener("click", async () => {
  const b = $("b-garder"); occupe(b, true, "Enregistrement…");
  try {
    let s = await sessionValide();
    if (!s) { montrer("v-mail"); $("pied").hidden = true; return dire("Reconnecte-toi pour garder cette offre."); }
    let r;
    try { r = await garder(s); }
    catch (e) { if (e.status !== 401) throw e; await garderSession({ ...s, expires_at: 0 }); s = await sessionValide(); if (!s) { montrer("v-mail"); $("pied").hidden = true; return dire("Reconnecte-toi pour garder cette offre."); } r = await garder(s); }
    montrer("v-fait");
    if (r === "ok") { $("f-titre").textContent = "Offre gardée"; $("f-texte").textContent = "Elle est dans ton compte Jobolino. Ton CV et ta lettre se préparent dès que tu ouvres l'appli. Rien ne part au recruteur sans toi."; }
    else if (r === "suivie") { $("f-titre").textContent = "Déjà dans ton suivi"; $("f-texte").textContent = "Cette offre est déjà dans tes candidatures Jobolino."; }
    else { $("f-titre").textContent = "Déjà gardée"; $("f-texte").textContent = "Cette offre attend déjà dans ton compte : son dossier se prépare à la prochaine ouverture de Jobolino."; }
  } catch (e) { dire(e.message); }
  finally { occupe(b, false, "Garder cette offre"); }
});

$("b-sortir").addEventListener("click", async () => {
  const s = await lireSession();
  if (s) fetch(BASE + "/auth/v1/logout?scope=local", { method: "POST", headers: { apikey: CLE, authorization: "Bearer " + s.access_token } }).catch(() => {});
  await oublierSession(); $("pied").hidden = true; montrer("v-mail");
});

(async function demarrer() {
  try {
    const s = await sessionValide();
    if (s) return afficherOffre(s);
  } catch (e) { montrer("v-mail"); return dire(e.message); }
  const { mailVu: m } = await chrome.storage.local.get("mailVu");
  if (m) { mailVu = m; $("mail-vu").textContent = m; montrer("v-code"); return; }
  montrer("v-mail");
})();
