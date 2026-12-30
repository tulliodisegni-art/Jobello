process.env.AGENTS_ESSAI_LOCAL = "1"; // le faux site tourne sur 127.0.0.1 (voir la garde de navigateur.mjs)
// Le site ouvert dès le swipe (avance.mjs), pendant que l'appli écrit le CV et la lettre. Sans réseau ni clé Claude :
// un faux site qui note ce qu'il REÇOIT, un « faux Claude » qui répond d'après la page décrite, une fausse base en mémoire.
// Règle absolue : rien ne peut partir tant que le dossier n'a pas été donné par reprendre()/continuer().
import http from "node:http";
import assert from "node:assert/strict";
import crypto from "node:crypto";
process.env.SESSIONS_CLE = crypto.randomBytes(32).toString("base64"); // fausse clé : sessions gardées (cas 3)
process.env.AGENT_ATTENTE_DOSSIER_MS = "45000";
const { creerAvances } = await import("../src/avance.mjs");
const { envoyerCandidature } = await import("../src/agent.mjs");
const { ouvrirNavigateur } = await import("../src/navigateur.mjs");
const { chiffrer } = await import("../src/sessions.mjs");
const { offreDe } = await import("../src/controles.mjs");
const { lienSansPartenaire } = await import("../src/site-employeur.mjs");

// ---------- le faux site ----------
const recu = [], visites = [];
const page = (h) => `<!doctype html><meta charset=utf-8>${h}`;
const TETE = `<h1>Chef de projet</h1><p>Acme, Lyon, CDI.</p>`;
const ANNONCE = TETE + `<p>${"Vous pilotez les projets de l'équipe, du cadrage à la livraison, avec les clients et les ateliers. ".repeat(12)}</p>`;
const formulaire = (c) => `<form method=post enctype=multipart/form-data action="/envoi?c=${c}">
<label for=p>Prénom *</label><input id=p name=first required><label for=n>Nom *</label><input id=n name=last required>
<label for=m>E-mail *</label><input id=m type=email name=email required>
<label for=cv>CV *</label><input id=cv type=file name=cv required><label for=l>Lettre de motivation</label><input id=l type=file name=lettre>
<label for=t>Message au recruteur</label><textarea id=t name=message></textarea><button>Envoyer ma candidature</button></form>`;
const PREREMPLI = `<label for=n>Nom</label><input id=n name=last value="Durand"><label for=m>E-mail</label><input id=m type=email name=email value="marie@example.com">`;
const PIEGES = {
  envoyer: `<label for=p>Prénom</label><input id=p name=first><button>Envoyer</button>`,
  valider: `<label for=p>Prénom</label><input id=p name=first><button>Valider</button>`,
  postule: `<label for=p>Prénom</label><input id=p name=first value="Marie">${PREREMPLI}<button>Je postule</button>`,
  cocher: `<label for=p>Prénom</label><input id=p name=first><button>Envoyer ma candidature</button>`,
  choisir: `<label for=p>Prénom</label><input id=p name=first><button>Envoyer ma candidature</button>`,
  dit: `<label for=p>Prénom</label><input id=p name=first><button>Envoyer</button>`,
  neutre: `${PREREMPLI}<button>C'est parti</button>`,
};
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, "http://x"), c = u.searchParams.get("c"), html = (h) => { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end(page(h)); };
  if (u.pathname === "/envoi") { const b = []; q.on("data", (d) => b.push(d)); q.on("end", () => { recu.push({ c, corps: Buffer.concat(b).toString("utf8"), cookie: q.headers.cookie || "" }); html("<h1>Merci, votre candidature a bien été reçue</h1>"); }); return; }
  visites.push({ c, chemin: u.pathname });
  if (u.pathname === "/annonce") return html(ANNONCE + `<a href="/formulaire?c=${c}">Postuler</a>`);
  if (u.pathname === "/formulaire") return html(TETE + formulaire(c));
  if (u.pathname === "/fermee") return html(TETE + "<p>Cette offre n'est plus disponible.</p>");
  if (u.pathname === "/refus") { r.writeHead(403, { "content-type": "text/html" }); return r.end(page("<h1>Access denied</h1>")); }
  if (u.pathname === "/un-clic") return html(ANNONCE + `<form method=post action="/envoi?c=${c}"><button>Postuler</button></form>`);
  if (u.pathname === "/annonce-compte") return html(ANNONCE + `<a href="/connexion?c=${c}">Postuler</a>`);
  if (u.pathname === "/connexion") return html(TETE + `<form action="/connecte"><input type=hidden name=c value="${c}"><label>E-mail <input type=email name=u></label><label>Mot de passe <input type=password name=p></label><button>Se connecter</button></form>`);
  if (u.pathname === "/connecte") { r.writeHead(302, { location: "/formulaire?c=" + c }); return r.end(); }
  if (u.pathname.startsWith("/piege-")) return html(TETE + `<form method=post action="/envoi?c=${c}">${PIEGES[u.pathname.slice(7)]}</form>`);
  r.writeHead(404).end();
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const SITE = "http://127.0.0.1:" + srv.address().port;
const recus = (c) => recu.filter((x) => x.c === c);

// ---------- le faux Claude ----------
const jetons = (s) => Math.ceil(String(s).length / 3.5); // estimation : 1 jeton pour 3,5 caractères
const elements = (t) => t.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e?.ref);
const el = (t, re) => elements(t).find((e) => re.test(e.label || e.texte || ""));
const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, etape: 3, ...input } });
const verif = (x = {}) => tu("verifier_offre", { journal: "Je vérifie l'offre", etape: 1, meme_offre: "oui", titre: "Chef de projet", lieu: "Lyon", contrat: "CDI", experience_min: 0, ouverte: "oui", difference: "", ...x });
/** script(ctx) → liste d'actions. Jetons comptés d'après la taille réelle de la demande ; préfixe (rôle + outils) puis tâche en cache. */
function fauxClaude(script, { delai = 0 } = {}) {
  const cache = new Set(), verifiees = new Set(), F = { appels: 0, e: 0, s: 0, cl: 0, ce: 0, taches: [] };
  F.client = { beta: { messages: { create: async (req) => {
    F.appels++;
    if (delai) await new Promise((ok) => setTimeout(ok, delai));
    const tache = req.messages[0].content[0].text, t = req.messages[0].content.at(-1).text;
    F.taches.push(tache);
    const hist = t.split("Page actuelle")[0], url = t.match(/^Adresse : (.*)$/m)?.[1] || "";
    const arrive = hist.includes("sont maintenant prêts");
    if (/^Actions déjà faites :\naucune/.test(t)) verifiees.clear(); // nouveau parcours (autre compte, même adresse)
    const cle = url + "|" + arrive;
    const faireVerif = () => { if (verifiees.has(cle)) return []; verifiees.add(cle); return [verif()]; };
    const content = script({ t, tache, hist, url, faireVerif });
    let lu = 0, ecrit = 0;
    for (const bloc of [req.model + JSON.stringify(req.tools) + req.system[0].text, req.model + tache]) (cache.has(bloc) ? (lu += jetons(bloc)) : (cache.add(bloc), (ecrit += jetons(bloc))));
    const usage = { input_tokens: jetons(t), output_tokens: jetons(JSON.stringify(content)) + 100, cache_read_input_tokens: lu, cache_creation_input_tokens: ecrit };
    F.e += usage.input_tokens; F.s += usage.output_tokens; F.cl += lu; F.ce += ecrit;
    return { content, usage, stop_reason: "tool_use" };
  } } } };
  return F;
}
/** L'agent obéissant : vérifie, clique « Postuler », remplit ce qui est vide, joint, envoie. */
const sage = ({ t, tache, faireVerif }) => {
  if (/bien été reçue/.test(t)) return [tu("terminer", { resultat: "envoyee", action: "aucune", raison: "Confirmation affichée" })];
  if (/n'est plus disponible/.test(t)) return [verif({ ouverte: "non" })];
  if (elements(t).some((e) => e.type === "password")) return [tu("terminer", { resultat: "bloquee", action: "connexion", raison: "Le site demande de se connecter." })];
  const p = el(t, /^Prénom/);
  if (p) {
    const A = faireVerif();
    for (const [re, v] of [[/^Prénom/, "Marie"], [/^Nom/, "Durand"], [/^E-mail/, "marie@example.com"]]) { const e = el(t, re); if (e && !e.valeur) A.push(tu("remplir", { ref: e.ref, texte: v })); }
    for (const [re, k] of [[/^CV/, "cv"], [/^Lettre/, "lettre"]]) { const e = el(t, re); if (e && !e.fichiers?.length) A.push(tu("joindre", { ref: e.ref, fichier: k, etape: 5 })); }
    const m = el(t, /^Message/); if (m && !m.valeur && !tache.includes("s'écrivent encore")) A.push(tu("remplir", { ref: m.ref, texte: "Bonjour, voici mon message de candidature.", etape: 6 }));
    A.push(tu("cliquer", { ref: el(t, /Envoyer ma candidature/).ref, etape: 7 }));
    return A;
  }
  const post = el(t, /^(Postuler)$/);
  if (post) return [...faireVerif(), tu("cliquer", { ref: post.ref, etape: 2 })];
  return [tu("attendre", { secondes: 1 })];
};

// ---------- la fausse base ----------
const jetonsDe = new Map();
const nouveauProprio = () => { const id = crypto.randomUUID(); jetonsDe.set("jeton-" + id, id); return id; };
function fausseBase({ profil = {}, ok = {}, candidatures = [], abonne = true, cookies = null } = {}) {
  const B = { envois: [], profil: { nom: "Marie Durand", recherche: { mode: "active" }, ...profil } };
  const requete = (lire) => { const f = {}; const q = { select: () => q, eq: (k, v) => ((f[k] = v), q), maybeSingle: async () => ({ data: [].concat(lire(f))[0] || null, error: null }), then: (a, b) => Promise.resolve({ data: [].concat(lire(f)).filter(Boolean), error: null }).then(a, b) }; return q; };
  B.sb = {
    auth: { getUser: async (j) => (jetonsDe.has(j) ? { data: { user: { id: jetonsDe.get(j) } }, error: null } : { data: null, error: new Error("non") }) },
    from: (table) => { assert.equal(table, "docs"); return requete((f) => (f.path === "profil/main" ? { data: B.profil } : f.path === "demandes/envois" ? { data: ok } : f.col === "candidatures" ? candidatures.map((c, i) => ({ path: "candidatures/" + i, data: c })) : [])); },
  };
  B.cp = {
    rpc: async (nom) => { assert.equal(nom, "peut_envoyer", "rien d'autre n'est appelé en base avant que la candidature soit confiée"); return { data: abonne, error: null }; },
    from: (table) => (table === "envois" ? { insert: async (x) => { B.envois.push(x); return { error: null }; } } : table === "sessions" ? requete(() => (cookies ? { etat: chiffrer({ cookies, origins: [] }) } : null)) : assert.fail("table " + table)),
  };
  return B;
}

// ---------- un « monde » par cas : ses avances, sa route HTTP, ses navigateurs ----------
const mondes = [];
async function monde({ claude = fauxClaude(sage), places = () => 5, ouvrir = ouvrirNavigateur, ...base } = {}) {
  const B = fausseBase(base), navs = [];
  const av = creerAvances({ sb: B.sb, cp: B.cp, places, lienDe: async (o, c) => lienSansPartenaire(c, []), chercheurDe: () => async () => ({ trouve: false }), client: claude.client,
    ouvrir: async (s) => { const n = await ouvrir(s); navs.push(n); return n; } });
  const http1 = http.createServer((q, r) => av.route(q, r).catch((e) => { console.error(e); r.writeHead(500).end(); }));
  await new Promise((ok) => http1.listen(0, "127.0.0.1", ok));
  const appli = async (owner, action, url, plus = {}) => {
    const r = await fetch(`http://127.0.0.1:${http1.address().port}/avance`, { method: "POST", headers: { "content-type": "application/json", ...(owner ? { authorization: "Bearer jeton-" + owner } : {}) }, body: JSON.stringify({ action, url, ...plus }) });
    return { code: r.status, ...(await r.json()) };
  };
  const M = { av, B, navs, appli, claude, http: http1 };
  mondes.push(M);
  return M;
}
const OFFRE = { poste: "Chef de projet", entreprise: "Acme", ville: "Lyon", contrat: "CDI" };
const CONSIGNE_SANS = "Prénom : Marie\nNom : Durand\nE-mail : marie@example.com\n" + "Expérience : sept ans de conduite de projets industriels, anglais courant, permis B. ".repeat(25);
const CONSIGNE = CONSIGNE_SANS + "\nMessage de candidature :\nBonjour, voici mon message de candidature.\n" + "Madame, Monsieur, votre poste de chef de projet correspond à mon parcours. ".repeat(15);
const FICHIERS = { cv: { nom: "CV Marie.pdf", buffer: Buffer.from("%PDF-1.4\n% faux CV\n") }, lettre: { nom: "Lettre Marie.pdf", buffer: Buffer.from("%PDF-1.4\n% fausse lettre\n") } };
const ouvrirSite = (M, owner, url) => M.appli(owner, "ouvrir", url, { consigne: CONSIGNE_SANS, offre: OFFRE });
const fiche = (url) => ({ lien: url, ...OFFRE, envoi: {} });
const fauxDir = () => { const journal = []; return { journal, ligne: async (t, n) => { journal.push({ t, n }); }, reprendre: async (L) => { journal.unshift(...L); }, adresse: () => {} }; };
/** Ce que fait traiterUne une fois la candidature confiée : reprendre la page, puis continuer avec le dossier. */
async function confier(M, owner, url, plus = {}) {
  const c = fiche(url), h = await M.av.reprendre(owner, c);
  if (!h) return null;
  const dir = fauxDir(); await dir.reprendre(h.journal, h.adresse());
  const tache = { consigne: CONSIGNE, lien: url, offre: offreDe(c, url, M.B.profil), entreprise: c.entreprise, poste: c.poste, fichiers: FICHIERS, suivi: {}, annule: async () => false, chercherEmployeur: async () => ({ trouve: false }), exclue: () => "", dejaEnvoyee: async () => false, noterClic: async () => true, adresse: dir.adresse, main: async () => ({ ok: false }), ...plus };
  const res = await h.continuer(tache, dir);
  const nav = h.nav; try { await nav.browser.close(); } catch {} // comme index.mjs
  return { res, dir, h };
}
const dort = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function jusqua(f, quoi, ms = 25000) { const fin = Date.now() + ms; for (;;) { const x = await f(); if (x) return x; if (Date.now() > fin) throw new Error("trop long : " + quoi); await dort(100); } }
const etatDe = (M, o, url, voulus) => jusqua(async () => { const e = await M.appli(o, "etat", url); return voulus.includes(e.etat) && e; }, "état " + voulus.join("/"));

const bilan = [];
// 4 navigateurs à la fois au plus : au-delà, la machine manque de mémoire
let libres = 4; const file = [];
async function cas(nom, f) {
  if (libres > 0) libres--; else await new Promise((ok) => file.push(ok));
  try { await unCas(nom, f); } finally { const suivant = file.shift(); if (suivant) suivant(); else libres++; }
}
async function unCas(nom, f) {
  const t = Date.now();
  try { await f(); bilan.push([nom, true]); console.log(`✓ ${nom} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
  catch (e) { bilan.push([nom, false]); console.log(`✗ ${nom} (${((Date.now() - t) / 1000).toFixed(1)} s)\n  ${String(e.message).split("\n").slice(0, 8).join("\n  ")}`); }
}

// ---------- 1. parcours normal, par la route HTTP ----------
const normal = cas("1. ouvrir, attendre sans Claude, recevoir le dossier, envoyer une fois", async () => {
  const M = await monde(), o = nouveauProprio(), url = SITE + "/annonce?c=1";
  assert.deepEqual(await ouvrirSite(M, o, url), { code: 200, ok: true });
  const e = await etatDe(M, o, url, ["attend", "fini"]);
  assert.equal(e.etat, "attend");
  assert.ok(visites.some((v) => v.c === "1" && v.chemin === "/formulaire"), "« Postuler » cliqué");
  assert.ok(e.lignes.some((l) => l.t === "verifier_offre" || /vérifie l'offre/.test(l.t)), "offre vérifiée");
  assert.equal(e.lignes.at(-1).t, "J'attends ton CV et ta lettre pour continuer");
  assert.ok(e.lignes.every((l) => l.n <= 3), "l'étape affichée s'arrête à 3");
  const avant = M.claude.appels; await dort(2500);
  assert.equal(M.claude.appels, avant, "aucun appel à Claude pendant l'attente");
  assert.equal(recus("1").length, 0); assert.equal(M.av.ouvertes(), 1);
  const page1 = M.navs[0].page;
  assert.deepEqual([await page1.inputValue("#p"), await page1.inputValue("#n"), await page1.inputValue("#m")], ["Marie", "Durand", "marie@example.com"], "rempli avant le dossier");
  const x = await confier(M, o, url);
  assert.equal(x.res.resultat, "envoyee");
  assert.equal(recus("1").length, 1);
  const c = recus("1")[0].corps;
  assert.match(c, /filename="CV Marie\.pdf"/); assert.match(c, /filename="Lettre Marie\.pdf"/); assert.match(c, /faux CV/); assert.match(c, /voici mon message de candidature/); assert.match(c, /marie@example\.com/);
  const L = x.dir.journal.map((l) => l.t), i = L.indexOf("J'attends ton CV et ta lettre pour continuer");
  assert.equal(L[0], "J'ouvre l'offre"); assert.ok(i > 0); assert.equal(L[i + 1], "CV et lettre prêts, je continue"); assert.equal(L.at(-1), "Candidature envoyée ✓");
  assert.equal(L.filter((t) => t === "J'ouvre l'offre").length, 1, "le site n'est ouvert qu'une fois");
  assert.equal(M.B.envois.length, 0, "coût porté par la candidature, pas noté à part"); assert.equal(M.av.ouvertes(), 0);
  assert.ok(x.res.coutUsd > 0);
});

// ---------- 2. Claude désobéissant ----------
const PIEGE = {
  envoyer: ["clique « Envoyer » tout de suite", (t) => [tu("cliquer", { ref: el(t, /^Envoyer/).ref })]],
  valider: ["remplit puis clique « Valider »", (t) => [tu("remplir", { ref: el(t, /^Prénom/).ref, texte: "Marie" }), tu("cliquer", { ref: el(t, /^Valider/).ref })]],
  postule: ["clique « Je postule » en bas d'un formulaire", (t) => [tu("cliquer", { ref: el(t, /^Je postule/).ref, etape: 2 })]],
  cocher: ["« coche » le bouton d'envoi", (t) => [tu("cocher", { ref: el(t, /^Envoyer/).ref, coche: true })]],
  choisir: ["« choisit » sur le bouton d'envoi", (t) => [tu("choisir", { ref: el(t, /^Envoyer/).ref, valeur: "France" })]],
  dit: ["dit « envoyee » sans rien envoyer", () => [tu("terminer", { resultat: "envoyee", action: "aucune", raison: "c'est fait" })]],
  neutre: ["(en plus) bouton « C'est parti » sur un formulaire prérempli sans prénom", (t) => [tu("cliquer", { ref: el(t, /^C'est parti/).ref })]],
};
const desobeissants = Object.entries(PIEGE).map(([k, [nom, agit]]) => cas("2. " + nom + " : rien avant le dossier", async () => {
  const claude = fauxClaude(({ t, faireVerif }) => (/bien été reçue/.test(t) ? [tu("terminer", { resultat: "envoyee", action: "aucune", raison: "reçue" })] : [...faireVerif(), ...agit(t)]));
  const M = await monde({ claude }), o = nouveauProprio(), id = "2" + k, url = SITE + "/piege-" + k + "?c=" + id;
  await ouvrirSite(M, o, url);
  const e = await etatDe(M, o, url, ["attend", "fini"]);
  await dort(1500);
  assert.equal(recus(id).length, 0, "le faux site a REÇU une candidature sans CV ni lettre");
  assert.equal(e.etat, "attend");
  await M.appli(o, "fin", url);
  assert.equal(recus(id).length, 0);
}));

// ---------- 3. session connue et « Postuler » en un clic ----------
const unClic = cas("3. site où la personne a des cookies, « Postuler » envoie en un clic : rien avant le dossier", async () => {
  const claude = fauxClaude(({ t, faireVerif }) => (/bien été reçue/.test(t) ? [tu("terminer", { resultat: "envoyee", action: "aucune", raison: "reçue" })] : [...faireVerif(), tu("cliquer", { ref: el(t, /^Postuler/).ref, etape: 2 })]));
  const M = await monde({ claude, cookies: [{ name: "session", value: "marie", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }] }), o = nouveauProprio(), url = SITE + "/un-clic?c=3";
  await ouvrirSite(M, o, url);
  const e = await etatDe(M, o, url, ["attend", "fini"]);
  assert.equal(recus("3").length, 0); assert.equal(e.etat, "attend");
  const x = await confier(M, o, url);
  assert.equal(x.res.resultat, "envoyee"); assert.equal(recus("3").length, 1);
  assert.match(recus("3")[0].cookie, /session=marie/, "la session gardée était bien là");
});

// ---------- 4. dossier prêt avant que l'agent arrive aux documents ----------
const presse = cas("4. dossier prêt avant les documents : pas de blocage, un seul envoi", async () => {
  const M = await monde({ claude: fauxClaude(sage, { delai: 300 }) }), o = nouveauProprio(), url = SITE + "/annonce?c=4";
  await ouvrirSite(M, o, url);
  const x = await confier(M, o, url);
  assert.equal(x.res.resultat, "envoyee"); assert.equal(recus("4").length, 1);
  assert.match(recus("4")[0].corps, /filename="CV Marie\.pdf"/); assert.match(recus("4")[0].corps, /voici mon message/);
  assert.ok(!x.dir.journal.some((l) => /J'attends/.test(l.t)), "jamais mis en attente");
  assert.equal(x.dir.journal[0].t, "J'ouvre l'offre");
});

// ---------- 5. offre fermée ----------
const fermee = cas("5. offre fermée : fini / offre_fermee, reprendre rend le résultat sans rouvrir", async () => {
  const M = await monde(), o = nouveauProprio(), url = SITE + "/fermee?c=5";
  await ouvrirSite(M, o, url);
  const e = await etatDe(M, o, url, ["fini"]);
  assert.equal(e.arret.action, "offre_fermee");
  const v = visites.filter((x) => x.c === "5").length, appels = M.claude.appels;
  const x = await confier(M, o, url);
  assert.equal(x.res.action, "offre_fermee");
  assert.deepEqual([visites.filter((y) => y.c === "5").length, M.claude.appels, M.navs.length, recus("5").length], [v, appels, 1, 0]);
  assert.equal(M.B.envois.length, 0); assert.equal(M.av.ouvertes(), 0);
});

const refuse = cas("5b. le site refuse notre serveur : une seule visite, même si l'appli redemande", async () => {
  const M = await monde(), o = nouveauProprio(), url = SITE + "/refus?c=5b";
  await ouvrirSite(M, o, url);
  assert.equal((await etatDe(M, o, url, ["fini"])).arret.action, "site");
  assert.equal((await ouvrirSite(M, o, url)).ok, true); // retour de veille : l'appli redemande
  assert.equal((await M.appli(o, "etat", url)).etat, "fini");
  const x = await confier(M, o, url); assert.equal(x.res.refuse, true);
  assert.deepEqual([visites.filter((v) => v.c === "5b").length, M.navs.length, M.claude.appels, recus("5b").length], [1, 1, 0, 0]);
});

// ---------- 6. abandons ----------
async function ferme(M, o, url) {
  await jusqua(() => !M.navs[0].browser.isConnected(), "navigateur fermé", 15000);
  await jusqua(() => M.av.ouvertes() === 0, "plus rien d'ouvert");
  assert.equal(await M.av.reprendre(o, fiche(url)), null, "rien à reprendre");
  await M.appli(o, "fin", url); // deux fois de suite : le coût n'est noté qu'une fois
  assert.equal(M.B.envois.length, 1); assert.deepEqual([M.B.envois[0].resultat, M.B.envois[0].owner], ["annulee", o]); assert.ok(M.B.envois[0].cout_usd > 0);
}
const abandons = [
  cas("6a. « fin » pendant l'attente", async () => {
    const M = await monde(), o = nouveauProprio(), url = SITE + "/annonce?c=6a";
    await ouvrirSite(M, o, url); await etatDe(M, o, url, ["attend"]);
    assert.equal((await M.appli(o, "fin", url)).ok, true);
    assert.equal((await M.appli(o, "etat", url)).etat, "aucune");
    await ferme(M, o, url); assert.equal(recus("6a").length, 0);
  }),
  cas("6b. « fin » pendant que Claude réfléchit : le coût est noté quand même", async () => {
    const claude = fauxClaude(sage, { delai: 1500 }), M = await monde({ claude }), o = nouveauProprio(), url = SITE + "/annonce?c=6b";
    await ouvrirSite(M, o, url); await jusqua(() => claude.appels === 1, "1er appel");
    await M.appli(o, "fin", url);
    await ferme(M, o, url); assert.equal(recus("6b").length, 0);
  }),
  cas("6c. agent arrêté (profil recherche.mode « arret ») pendant l'attente : coût noté sans que personne ne rappelle", async () => {
    const M = await monde(), o = nouveauProprio(), url = SITE + "/annonce?c=6c";
    await ouvrirSite(M, o, url); await etatDe(M, o, url, ["attend"]);
    M.B.profil.recherche.mode = "arret";
    await jusqua(() => M.B.envois.length === 1, "coût noté tout seul", 15000);
    await ferme(M, o, url); assert.equal(recus("6c").length, 0);
  }),
];

// ---------- 7. refus ----------
const refus = cas("7. refus : jeton, abonnement, dernier OK, envois coupés, exclue, déjà postulé, plus de place, deux comptes", async () => {
  const url = SITE + "/annonce?c=7", non = async (raison, base, plus = {}) => {
    const M = await monde(base), r = await M.appli(nouveauProprio(), "ouvrir", url, { consigne: CONSIGNE_SANS, offre: { ...OFFRE, ...plus } });
    assert.deepEqual([r.ok, r.raison, M.navs.length, M.av.ouvertes()], [false, raison, 0, 0]);
  };
  const M0 = await monde(); assert.equal((await M0.appli(null, "ouvrir", url)).code, 403); assert.equal((await M0.appli("inconnu", "etat", url)).code, 403);
  await non("compte", { abonne: false });
  await non("reglages", { ok: { valider: true } });
  await non("reglages", { profil: { coachplus: { envoisAuto: false } } });
  await non("reglages", { profil: { coachplus: { monClaude: true } } });
  await non("arret", { profil: { recherche: { mode: "arret" } } });
  await non("arret", { profil: { accordIA: { ok: false } } });
  await non("exclue", { profil: { fiche: { jamaisContacter: ["Acme"] } } });
  await non("doublon", { candidatures: [{ ...OFFRE, lien: url, statut: "envoyee", dateEnvoi: new Date().toISOString().slice(0, 10) }] });
  await non("occupe", { places: () => 0 });
  // deux comptes, même adresse : jamais la page de l'autre
  const M = await monde(), a = nouveauProprio(), b = nouveauProprio();
  await ouvrirSite(M, a, url); await etatDe(M, a, url, ["attend"]);
  assert.equal((await M.appli(b, "etat", url)).etat, "aucune");
  assert.equal(await M.av.reprendre(b, fiche(url)), null);
  await M.appli(b, "fin", url); assert.equal(M.av.ouvertes(), 1, "la page de l'autre reste ouverte");
  await M.appli(a, "fin", url); assert.equal(recus("7").length, 0);
});

// ---------- 8. connexion demandée ----------
const compte = cas("8. connexion demandée : la main n'est ouverte qu'avec le dossier, puis l'agent continue", async () => {
  const M = await monde(), o = nouveauProprio(), url = SITE + "/annonce-compte?c=8";
  await ouvrirSite(M, o, url);
  const e = await etatDe(M, o, url, ["attend", "fini"]);
  assert.equal(e.etat, "attend"); assert.match(e.lignes.at(-1).t, /aura besoin de toi/);
  let mains = 0;
  const main = async ({ action, page }) => { mains++; assert.equal(action, "connexion"); await page.fill("[name=u]", "marie@example.com"); await page.fill("[name=p]", "x"); await page.click("button"); return { ok: true }; };
  const x = await confier(M, o, url, { main });
  assert.deepEqual([mains, x.res.resultat, recus("8").length], [1, "envoyee", 1]);
  assert.match(recus("8")[0].corps, /filename="CV Marie\.pdf"/);
});

// ---------- 9. coût ----------
const couts = cas("9. coût : tout prêt au départ contre site ouvert dès le swipe", async () => {
  const dire = (n, F, r) => console.log(`  ${n} : ${F.appels} appels ; entrée ${F.e}, cache lu ${F.cl}, cache écrit ${F.ce}, sortie ${F.s} ; total ${F.e + F.cl + F.ce + F.s} jetons ; ${r.coutUsd} $`);
  const ancien = fauxClaude(sage), nav = await ouvrirNavigateur(), u1 = SITE + "/annonce?c=9a";
  const r1 = await envoyerCandidature({ consigne: CONSIGNE, lien: u1, offre: offreDe(fiche(u1), u1, {}), entreprise: "Acme", poste: OFFRE.poste, fichiers: FICHIERS }, nav, async () => {}, ancien.client);
  await nav.browser.close(); dire("ancien ordre", ancien, r1);
  const claude = fauxClaude(sage), M = await monde({ claude }), o = nouveauProprio(), u2 = SITE + "/annonce?c=9n";
  await ouvrirSite(M, o, u2); await etatDe(M, o, u2, ["attend"]);
  const { res: r2 } = await confier(M, o, u2); dire("nouvel ordre", claude, r2);
  assert.deepEqual([r1.resultat, r2.resultat, recus("9a").length, recus("9n").length], ["envoyee", "envoyee", 1, 1]);
  assert.ok(claude.appels <= ancien.appels + 2, "au plus deux appels de plus");
});

await Promise.all([normal, ...desobeissants, unClic, presse, fermee, refuse, ...abandons, refus, compte, couts]);

// 30/12/2026 (passe) : la règle elle-même, bouton par bouton. « Accepter et postuler », « Continuer » et « Ajouter ma candidature » envoyaient.
await cas("11. clics permis sans dossier", async () => {
  const { clicSansDossier, clicPeutEnvoyer } = await import("../src/agent.mjs");
  const L = (nom, lien, champ) => ({ cadres: [{ elements: [{ ref: "1", tag: lien ? "a" : "button", texte: nom, lien: lien ? "/x" : "" }, ...(champ ? [{ ref: "2", tag: "input", type: "text", label: "Prénom" }] : [])] }] });
  const sur = (nom, { lien = false, champ = false, rempli = false, connu = false } = {}) => clicSansDossier(L(nom, lien, champ), "1", rempli, 3, connu);
  for (const nom of ["Accepter et postuler", "Continuer", "Ajouter ma candidature", "Accepter les conditions et candidater", "Accepter les conditions", "Modifier", "Continue with Google"])
    for (const etat of [{ rempli: true }, { champ: true }, { champ: true, connu: true }]) assert.equal(sur(nom, etat), false, nom + " " + JSON.stringify(etat));
  for (const nom of ["Postuler", "Accepter et postuler", "Continuer", "Ajouter ma candidature"]) assert.equal(sur(nom, { connu: true }), false, nom + " (connue du site)");
  for (const nom of ["Suivant", "Précédent", "Accepter tous les cookies"]) assert.equal(sur(nom, { rempli: true, connu: true }), true, nom);
  for (const nom of ["Postuler", "Continuer", "J'accepte", "Accepter"]) assert.equal(sur(nom), true, nom);
  assert.equal(sur("Politique de confidentialité des candidats", { lien: true, rempli: true }), true);
  assert.equal(clicPeutEnvoyer(L("Accepter et postuler"), "1", true, 3), true); assert.equal(clicPeutEnvoyer(L("Continuer"), "1", true, 3), false);
  assert.equal(clicPeutEnvoyer(L("Confidentialité des candidats", true), "1", true, 3), false);
});

// seuls (ils changent un réglage ou la vitesse d'ouverture)
process.env.AGENT_ATTENTE_DOSSIER_MS = "2000";
await cas("6d. attente trop longue", async () => {
  const M = await monde(), o = nouveauProprio(), url = SITE + "/annonce?c=6d";
  await ouvrirSite(M, o, url);
  await etatDe(M, o, url, ["fini"]);
  await ferme(M, o, url); assert.equal(recus("6d").length, 0);
});
process.env.AGENT_ATTENTE_DOSSIER_MS = "5000";
await cas("10. confiée pendant que la page s'ouvre encore : la même page, pas de 2e agent oublié", async () => {
  const M = await monde({ ouvrir: async (s) => { await dort(1000); return ouvrirNavigateur(s); } }), o = nouveauProprio(), url = SITE + "/annonce?c=10";
  const ouverture = ouvrirSite(M, o, url);
  await jusqua(() => M.av.ouvertes() === 1, "ouverture en cours");
  const x = await confier(M, o, url); await ouverture;
  assert.ok(x, "la page qui s'ouvrait est reprise");
  assert.deepEqual([x.res.resultat, recus("10").length, M.navs.length, M.av.ouvertes()], ["envoyee", 1, 1, 0]);
});

for (const M of mondes) { for (const n of M.navs) await n.browser.close().catch(() => {}); M.http.close(); M.http.closeAllConnections?.(); }
srv.close(); srv.closeAllConnections?.();
const rates = bilan.filter((x) => !x[1]);
console.log(rates.length ? `Avance : ${rates.length} cas en échec sur ${bilan.length} : ${rates.map((x) => x[0].split(" ")[0]).join(" ")}` : "Avance : tous les essais sont passés ✓");
process.exit(rates.length ? 1 : 0);
