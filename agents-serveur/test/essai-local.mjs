process.env.AGENTS_ESSAI_LOCAL = "1"; // le faux site tourne sur 127.0.0.1 (voir la garde de navigateur.mjs)
// Essai sans réseau ni clé Claude : un faux site d'emploi (annonce + formulaire dans un cadre, comme Greenhouse)
// et un « faux Claude » qui choisit les actions d'après la page décrite. Vérifie la lecture de page,
// le remplissage, le PDF joint, l'envoi, et les garde-fous (mot de passe, captcha, newsletter).
import http from "node:http";
import assert from "node:assert/strict";
import { ouvrirNavigateur } from "../src/navigateur.mjs";
import { envoyerCandidature } from "../src/agent.mjs";
import { ouvrirMain, routeMain } from "../src/main.mjs";
import { chiffrer, dechiffrer, fusionner } from "../src/sessions.mjs";
import crypto from "node:crypto";

const recu = [], connexions = [];
const FORM = `<!doctype html><meta charset=utf-8><form id=f method=post action="/envoyer">
<label for=p>Prénom *</label><input id=p name=first required>
<label for=n>Nom *</label><input id=n name=last required>
<label>E-mail * <input type=email name=email required></label>
<div>Téléphone</div><input name=phone>
<label for=cv>CV *</label><input type=file id=cv name=cv accept=".pdf" required>
<label for=pays>Pays</label><select id=pays name=pays><option>Choisir</option><option>France</option><option>Belgique</option></select>
<label><input type=checkbox name=rgpd required> J'accepte la politique de confidentialité</label>
<label><input type=checkbox name=news> Recevoir notre newsletter</label>
<button>Envoyer ma candidature</button></form>`;
const srv = http.createServer((req, res) => {
  if (req.url === "/offre") return res.end(`<!doctype html><meta charset=utf-8><h1>Chef de projet</h1><p>Super poste.</p><a href="/postuler">Postuler</a>`);
  if (req.url === "/postuler") return res.end(`<!doctype html><meta charset=utf-8><h1>Candidature</h1><iframe src="/form" width=800 height=700></iframe>`);
  if (req.url === "/form") return res.end(FORM);
  if (req.url === "/login") return res.end(`<!doctype html><meta charset=utf-8><h1>Connexion</h1><form action="/connecte"><input type=email name=u><input type=password name=p><button>Se connecter</button></form>`);
  if (req.url.startsWith("/connecte")) { connexions.push(req.url); res.writeHead(302, { location: "/postuler" }); return res.end(); }
  if (req.url === "/envoyer") { let b = []; req.on("data", (d) => b.push(d)); req.on("end", () => { recu.push(Buffer.concat(b).toString("latin1")); res.end(`<!doctype html><meta charset=utf-8><h1>Merci, votre candidature a bien été reçue</h1>`); }); return; }
  res.writeHead(404).end();
}).listen(0);
const base = `http://127.0.0.1:${srv.address().port}`;

// Faux Claude : lit la description de page et répond par des actions, comme le ferait le vrai.
const ligne = (txt, re) => txt.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).find((e) => re.test(e.label || e.texte || ""));
const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, ...input } });
const fauxClaude = (essayerMotDePasse = false) => ({ beta: { messages: { create: async (req) => {
  const t = req.messages[0].content.at(-1).text; if (process.env.DBG) console.log(t.slice(0, 3000));
  const u = { input_tokens: 4000, output_tokens: 300, cache_read_input_tokens: 2500, cache_creation_input_tokens: 0 };
  const r = (...c) => ({ content: c, usage: u, stop_reason: "tool_use" });
  assert.ok(req.tools.every((o) => o.strict), "outils stricts");
  if (/Merci, votre candidature a bien été reçue/.test(t)) return r(tu("terminer", { resultat: "envoyee", action: "aucune", raison: "Confirmation affichée" }));
  if (/type":"password/.test(t)) {
    if (essayerMotDePasse && !/mot de passe → REFUS/.test(t) && !/REFUSÉ/.test(t)) return r(tu("remplir", { ref: ligne(t, /^$/)?.ref || "e2", texte: "secret" }));
    return r(tu("terminer", { resultat: "bloquee", action: "connexion", raison: "Le site demande de se connecter." }));
  }
  const p = ligne(t, /^Prénom/);
  if (p && !/Prénom \*.*Marie|= « Marie »/.test(t.split("Page actuelle")[0])) {
    return r(
      tu("remplir", { ref: p.ref, texte: "Marie" }), tu("remplir", { ref: ligne(t, /^Nom/).ref, texte: "Durand" }),
      tu("remplir", { ref: ligne(t, /^E-mail/).ref, texte: "marie@example.com" }), tu("remplir", { ref: ligne(t, /^Téléphone/).ref, texte: "0600000000" }),
      tu("joindre", { ref: ligne(t, /^CV/).ref, fichier: "cv" }), tu("choisir", { ref: ligne(t, /^Pays/).ref, valeur: "France" }),
      tu("cocher", { ref: ligne(t, /politique/).ref, coche: true }), tu("cocher", { ref: ligne(t, /newsletter/).ref, coche: true }),
      tu("cliquer", { ref: ligne(t, /Envoyer ma candidature/).ref }));
  }
  const post = ligne(t, /^Postuler$/);
  if (post) return r(tu("cliquer", { ref: post.ref }));
  return r(tu("attendre", { secondes: 1 }));
} } } });

const pdf = Buffer.from("%PDF-1.4\n% faux CV\n");
const journal = [];
const direct = async (l) => { journal.push(l); };

// 1. Parcours complet
let nav = await ouvrirNavigateur();
let r = await envoyerCandidature({ consigne: "Prénom : Marie", lien: base + "/offre", entreprise: "Acme", poste: "Chef de projet", fichiers: { cv: { nom: "CV Marie.pdf", buffer: pdf } } }, nav, direct, fauxClaude());
await nav.browser.close();
console.log("Parcours :", r.raison, r.resultat, r.etapes, "étapes", r.coutUsd, "$", journal.join(" | "));
assert.equal(r.resultat, "envoyee");
assert.equal(recu.length, 1);
assert.match(recu[0], /Marie/); assert.match(recu[0], /rgpd/); assert.doesNotMatch(recu[0], /news=/, "newsletter refusée par le code");
assert.match(recu[0], /cv=CV\+Marie\.pdf/, "PDF joint");

// 2. Page de connexion : le code refuse le mot de passe, l'agent s'arrête
nav = await ouvrirNavigateur();
r = await envoyerCandidature({ consigne: "x", lien: base + "/login", fichiers: {} }, nav, direct, fauxClaude(true));
await nav.browser.close();
console.log("Connexion :", r.resultat, r.action);
assert.equal(r.resultat, "bloquee"); assert.equal(r.action, "connexion");

// 2 bis. « Annuler l'envoi » pendant le travail : l'agent s'arrête avant de cliquer, rien n'est envoyé
nav = await ouvrirNavigateur();
{ const avant = recu.length; let lu = 0;
  r = await envoyerCandidature({ consigne: "Prénom : Marie", lien: base + "/offre", entreprise: "Acme", poste: "Chef de projet", fichiers: { cv: { nom: "CV Marie.pdf", buffer: pdf } }, annule: async () => ++lu > 2 }, nav, direct, fauxClaude());
  await nav.browser.close();
  console.log("Annulée :", r.resultat, r.raison, r.etapes, "étapes");
  assert.equal(r.resultat, "annulee"); assert.equal(recu.length, avant, "rien n'est parti"); }

// 3. LinkedIn : arrêt immédiat, sans ouvrir le site ni appeler Claude (même avec « Prends la main »)
nav = await ouvrirNavigateur();
r = await envoyerCandidature({ consigne: "x", lien: "https://www.linkedin.com/jobs/view/1", fichiers: {}, main: async () => ({ ok: true }) }, nav, direct, { beta: { messages: { create: () => { throw new Error("ne doit pas appeler Claude"); } } } });
await nav.browser.close();
assert.equal(r.resultat, "bloquee"); assert.equal(r.action, "toi");

// 4. « Prends la main » de bout en bout : l'agent tombe sur la connexion, la personne la fait depuis son « téléphone »
//    (requêtes HTTP vers /main/<id>/…, jeton vérifié), appuie « C'est bon, continue », l'agent finit et envoie.
const proprio = "11111111-1111-1111-1111-111111111111";
const fauxSb = { auth: { getUser: async (jwt) => (jwt === "jeton-ok" ? { data: { user: { id: proprio } } } : { data: null, error: new Error("non") }) } };
const appli = http.createServer(async (req, res) => { if (!(await routeMain(fauxSb, req, res))) res.writeHead(404).end(); }).listen(0);
const A = `http://127.0.0.1:${appli.address().port}`;
let prevenu = null;
const personne = async (id) => {
  const h = { authorization: "Bearer jeton-ok", "content-type": "application/json" };
  assert.equal((await fetch(`${A}/main/${id}/etat`, { headers: { authorization: "Bearer pirate" } })).status, 403, "jeton d'un autre refusé");
  const etat = await (await fetch(`${A}/main/${id}/etat`, { headers: h })).json();
  assert.equal(etat.action, "connexion"); assert.equal(etat.largeur, 412, "vue téléphone");
  const img = await fetch(`${A}/main/${id}/image`, { headers: h });
  assert.equal(img.headers.get("content-type"), "image/jpeg"); assert.ok((await img.arrayBuffer()).byteLength > 1000, "capture");
  const act = (a) => fetch(`${A}/main/${id}/action`, { method: "POST", headers: h, body: JSON.stringify(a) }).then((r) => r.json());
  // la personne touche le champ e-mail (en haut de la page), tape, passe au mot de passe, tape, Entrée
  await act({ type: "toucher", x: 0.1, y: 0.12 }); await act({ type: "taper", texte: "marie@example.com" });
  await act({ type: "touche", touche: "Tab" }); await act({ type: "taper", texte: "motdepasse" }); await act({ type: "touche", touche: "Enter" });
  await new Promise((ok) => setTimeout(ok, 1200));
  assert.deepEqual(await act({ type: "fini" }), { ok: true, fini: true });
  assert.equal((await fetch(`${A}/main/${id}/etat`, { headers: h })).status, 410, "page fermée après « continue »");
};
nav = await ouvrirNavigateur();
let appelsClaude = 0;
const faux = fauxClaude(); const compte = { beta: { messages: { create: async (req) => { appelsClaude++; assert.ok(!/motdepasse/.test(JSON.stringify(req)), "le mot de passe n'arrive jamais chez Claude"); return faux.beta.messages.create(req); } } } };
r = await envoyerCandidature({ consigne: "Prénom : Marie", lien: base + "/login", entreprise: "Acme", poste: "Chef de projet", fichiers: { cv: { nom: "CV Marie.pdf", buffer: pdf } },
  main: ({ action, raison, page }) => ouvrirMain({ owner: proprio, action, raison, page, prevenir: async (m) => { prevenu = m; setTimeout(() => personne(m.id).catch((e) => { console.error(e); process.exit(1); }), 50); } }) }, nav, direct, compte);
await nav.browser.close(); appli.close();
console.log("Prends la main :", r.resultat, r.etapes, "étapes", connexions);
assert.ok(prevenu && /^[a-f0-9]{32}$/.test(prevenu.id));
assert.equal(connexions.length, 1); assert.match(connexions[0], /u=marie%40example\.com/); assert.match(connexions[0], /p=motdepasse/);
assert.equal(r.resultat, "envoyee"); assert.equal(recu.length, 2);

// 5. Connexions gardées : chiffrées, illisibles sans la clé, fusionnées
const k = crypto.randomBytes(32);
const etat1 = { cookies: [{ name: "s", domain: "a.fr", path: "/", expires: -1, value: "1" }], origins: [] };
const c1 = chiffrer(etat1, k); assert.ok(!c1.includes("a.fr")); assert.deepEqual(dechiffrer(c1, k), etat1);
assert.equal(dechiffrer(c1, crypto.randomBytes(32)), null, "autre clé : illisible");
const f = fusionner(etat1, { cookies: [{ name: "s", domain: "a.fr", path: "/", expires: -1, value: "2" }, { name: "vieux", domain: "b.fr", path: "/", expires: 1, value: "x" }], origins: [] });
assert.equal(f.cookies.length, 1); assert.equal(f.cookies[0].value, "2");
console.log("Agent : tous les essais sont passés ✓");
srv.close();

// 6. Le chercheur : garde seulement les offres à 50 % et plus, pas plus de 3 par société, pas de prestataire,
//    et prépare le dossier complet (lettre, CV adapté, candidature marquée coachplus.auto)
const { chercherPour } = await import("../src/chercheur.mjs");
const ecrit = { docs: [], vues: [], envois: [], push: [] };
const P0 = "22222222-2222-2222-2222-222222222222";
const offres = [
  { url: "https://a.fr/1", titre: "Ingénieur études mécaniques", entreprise: "Alpha", description: "CATIA, cotation", score: 70, date: new Date().toISOString() },
  { url: "https://a.fr/2", titre: "Développeur web", entreprise: "Beta", description: "React", score: 60 },
  { url: "https://a.fr/3", titre: "Ingénieur conception", entreprise: "Gamma Conseil", description: "SolidWorks", score: 55, mode: "prestataire" },
  { url: "https://a.fr/4", titre: "Ingénieur mécanique", entreprise: "Delta", description: "vieux", score: 80, date: "2020-01-01" },
  ...[5, 6, 7, 8].map((i) => ({ url: "https://a.fr/" + i, titre: "Ingénieur mécanique " + i, entreprise: "Safran", description: "CATIA", score: 65 })),
];
const lignes = [
  { path: "profil/main", col: "profil", data: { nom: "Marie Durand", postes: ["Ingénieur mécanique"], prestataires: "non", fiche: { cvDocId: "cvbase" } } },
  { path: "documents/cvbase", col: "documents", data: { type: "cv", nom: "Mon CV", contenu: "Marie Durand. Ingénieure études mécaniques. ".repeat(10) } },
  { path: "alertes/jour", col: "alertes", data: { offres: offres.map((o) => ({ ...o, description: (o.description || "") + " Mission du poste.".repeat(20) })) } },
  { path: "candidatures/old", col: "candidatures", data: { lien: "https://x", entreprise: "Safran SA", createdAt: new Date().toISOString() } },
];
const req = (table, rows) => { const q = { eq: () => q, or: () => q, select: () => q, maybeSingle: () => q, then: (ok) => ok({ data: rows, error: null }) }; return q; };
const fauxBase = {
  from: (t) => ({ select: () => req(t, t === "docs" ? lignes : []), insert: async (x) => { ecrit[t === "docs" ? "docs" : t].push(...[].concat(x)); return {}; }, upsert: async (x) => { ecrit.push.push(x); return {}; } }),
  schema: () => ({ from: (t) => ({ select: () => req(t, []), upsert: async (x) => { ecrit.vues.push(x); return {}; }, insert: async (x) => { ecrit.envois.push(x); return {}; } }) }),
};
const u = { input_tokens: 3000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const fauxRedac = { messages: { create: async (r) => {
  const t = r.messages[0].content[1].text; const meca = /mécanique|conception/i.test(t) && !/React/.test(t);
  return { usage: u, stop_reason: "tool_use", content: [{ type: "tool_use", name: "noter", input: { score: meca ? 72 : 20, metier_compatible: meca, prestataire: /Conseil/.test(t), raison: "ok" } }] };
} }, beta: { messages: { create: async (r) => ({ usage: { ...u, output_tokens: 2500 }, stop_reason: "tool_use", content: [{ type: "tool_use", name: "dossier", input: {
  langue: "fr", domaine: "Mécanique", lettre: "Madame, Monsieur,\n…\nMarie DURAND", cv: "Marie Durand\nIngénieur\n…", messageCandidature: "Bonjour,", inviteRecruteur: "x", resume: "r", motsCles: ["CATIA"], score: 72, verdict: "fonce", analyseResume: "a", ats: "OK", competences: [] } }] }) } } };
const rc = await chercherPour(fauxBase, P0, { reste: 200, joursRestants: 30 }, fauxRedac);
console.log("Chercheur :", rc);
const cs = ecrit.docs.filter((d) => d.col === "candidatures").map((d) => d.data);
assert.deepEqual(cs.map((c) => c.entreprise).sort(), ["Alpha", "Safran", "Safran"], "Alpha + 2 Safran (déjà 1 Safran : 3 max), ni web, ni prestataire, ni vieille offre");
assert.ok(cs.every((c) => c.coachplus.auto && c.statut === "a_envoyer" && c.cvAdapte && c.lettre && c.cv === "cvbase"));
assert.equal(ecrit.docs.filter((d) => d.col === "documents").length, 6);
assert.equal(ecrit.envois.length, 1); assert.equal(ecrit.envois[0].resultat, "recherche"); assert.ok(ecrit.envois[0].cout_usd > 0);
assert.equal(ecrit.push.length, 1);
console.log("Chercheur : tous les essais sont passés ✓");

// 7. PDF et consigne faits sur le serveur avec le code de l'appli : la candidature est prête pour l'agent
//    (envoi.statut valide, consigne, 2 PDF rangés dans fichiers/<owner>/envois/), sans que la personne ouvre l'appli
{
  const { lancerChromium } = await import("../src/navigateur.mjs");
  const { pageAppli } = await import("../src/pdf.mjs");
  const racine = new URL("../../", import.meta.url).pathname;
  const fs = await import("node:fs/promises"), path = await import("node:path");
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/json" };
  const stat = http.createServer(async (rq, rs) => {
    const f = path.join(racine, decodeURIComponent(new URL(rq.url, "http://x").pathname));
    if (!f.startsWith(racine)) { rs.writeHead(403); return rs.end(); }
    try { const b = await fs.readFile(f); rs.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); rs.end(b); } catch { rs.writeHead(404); rs.end(); }
  });
  await new Promise((ok) => stat.listen(0, ok));
  process.env.APPLI_URL = `http://127.0.0.1:${stat.address().port}/index.html`;
  const ranges = [], maj = [];
  const base7 = {
    ...fauxBase,
    from: (t) => ({ ...fauxBase.from(t), update: (x) => { maj.push(x); const q = { eq: () => q, then: (ok) => ok({ error: null }) }; return q; } }),
    storage: { from: () => ({
      upload: async (chemin, buf, o) => { ranges.push({ chemin, taille: buf.length, debut: buf.subarray(0, 5).toString(), type: o.contentType }); return { error: null }; },
      createSignedUrl: async (chemin) => ({ data: { signedUrl: "https://stockage/" + chemin + "?token=x" }, error: null }),
      download: async () => ({ data: null, error: { message: "pas de photo" } }),
    }) },
  };
  lignes[0].data.email = "marie@exemple.fr"; lignes[0].data.telephone = "0600000000";
  ecrit.docs.length = 0;
  const nav = await lancerChromium(); let page = null;
  try {
    const r7 = await chercherPour(base7, P0, { reste: 200, joursRestants: 30 }, fauxRedac, async () => (page ||= await pageAppli(nav)));
    console.log("Chercheur + PDF serveur :", r7);
    assert.equal(r7.pretes, r7.preparees, "toutes les candidatures préparées sont prêtes à partir");
    assert.equal(ranges.length, 2 * r7.preparees);
    assert.ok(ranges.every((x) => x.debut === "%PDF-" && x.taille > 1500 && x.type === "application/pdf" && /^22222222-.*\/envois\/.+-(cv|lettre)\.pdf$/.test(x.chemin)), "vrais PDF, rangés au bon endroit");
    const e = maj[0].data.envoi;
    assert.equal(e.statut, "valide"); assert.equal(e.fichiers.length, 2);
    assert.ok(/Marie/.test(e.consigne) && /marie@exemple\.fr/.test(e.consigne) && /Message de candidature/.test(e.consigne), "consigne de l'appli avec les infos de la personne");
    console.log("PDF serveur : tous les essais sont passés ✓");
  } finally { await nav.close(); stat.close(); }
}

// Gardes de sécurité (21/12/2026) : liens de fichiers et réseau interne
{
  const { lienFichierAutorise, adresseInterne } = await import("../src/navigateur.mjs");
  const moi = "36cd7f8d-6cb5-4dcc-8a44-b915f98212f2", autre = "11111111-2222-3333-4444-555555555555";
  const lien = (o) => `https://x.supabase.co/storage/v1/object/sign/fichiers/${o}/envois/a-cv.pdf?token=x`;
  assert.equal(lienFichierAutorise(lien(moi), moi), true);
  assert.equal(lienFichierAutorise(lien(autre), moi), false);
  assert.equal(lienFichierAutorise(`https://x.supabase.co/storage/v1/object/sign/fichiers/${moi}/../${autre}/cv.pdf`, moi), false);
  assert.equal(lienFichierAutorise("http://169.254.169.254/latest/meta-data", moi), false);
  assert.equal(lienFichierAutorise(`https://exemple.com/storage/v1/object/sign/fichiers/${moi}/cv.pdf`, moi), false);
  for (const u of ["http://127.0.0.1:8080/", "http://10.0.0.5/", "http://169.254.169.254/", "http://_api.internal:4280/", "file:///etc/passwd", "http://[::1]/"]) assert.equal(adresseInterne(u), true, u);
  for (const u of ["https://www.welcometothejungle.com/fr/jobs", "https://boards.greenhouse.io/acme/jobs/1", "data:text/html,x"]) assert.equal(adresseInterne(u), false, u);
  // nom public qui pointe vers une adresse interne (DNS) : refusé ; vers une adresse publique : accepté
  const { hoteInterne } = await import("../src/navigateur.mjs");
  const faux = (table) => async (h) => (table[h] || []).map((address) => ({ address }));
  assert.equal(await hoteInterne("https://piege.exemple.fr/x", faux({ "piege.exemple.fr": ["127.0.0.1"] })), true);
  assert.equal(await hoteInterne("https://fly.exemple.fr/x", faux({ "fly.exemple.fr": ["fdaa:0:1::3"] })), true);
  assert.equal(await hoteInterne("https://ok.exemple.fr/x", faux({ "ok.exemple.fr": ["93.184.216.34"] })), false);
  assert.equal(await hoteInterne("https://inconnu.exemple.fr/x", faux({})), true, "nom sans adresse : refusé");
  assert.equal(await hoteInterne("https://panne.exemple.fr/x", async () => { throw new Error("ENOTFOUND"); }), true, "nom introuvable : refusé");
  console.log("✓ gardes : liens de fichiers et réseau interne");
}
