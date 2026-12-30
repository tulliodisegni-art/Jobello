// 4e passe, tour 11 : envois non voulus. Sans réseau ni clé : faux mails, faux sites, faux Gmail, fausse base.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
process.env.AGENTS_ESSAI_LOCAL = "1";
process.env.COACHPLUS_CLE = "cle-essai";
process.env.SESSIONS_CLE = crypto.randomBytes(32).toString("base64");
const G = await import("../src/gmail.mjs");
const R = await import("../src/reponses.mjs");
const A = await import("../src/alertes.mjs");
const S = await import("../src/site-employeur.mjs");
const D = await import("../src/doublon.mjs");
const V = await import("../src/veille.mjs");
const { chercherPour } = await import("../src/chercheur.mjs");
const { noterClicEnvoi } = await import("../src/clic.mjs");
const { chiffrer } = await import("../src/sessions.mjs");
const { envoyerCandidature } = await import("../src/agent.mjs");
const { ouvrirNavigateur } = await import("../src/navigateur.mjs");
const J = (n) => R.plusJours(R.today(), n);

// ---------- fausse base ----------
function base(depart = []) {
  const tables = { docs: structuredClone(depart), push_queue: [], gmail: [], envois: [], abonnes: [], config: [{ id: 1 }], vues: [] };
  const uniques = { docs: ["owner", "path"], push_queue: ["user_id", "app", "key"], gmail: ["owner"], vues: ["owner", "cle"] };
  const from = (nom) => {
    const t = (tables[nom] ||= []), f = []; let action = "select", val = null, opts = {};
    const champ = (r, k) => k.split(/->>?/).reduce((o, x) => o?.[x], r);
    const garde = (r) => f.every((x) => x(r));
    const b = {
      select: () => b, or: () => b, gte: () => b, eq: (k, v) => { f.push((r) => { const x = champ(r, k); return (k.includes("->>") && x != null ? String(x) : x) === v; }); return b; }, is: (k, v) => { f.push((r) => (champ(r, k) ?? null) === v); return b; },
      insert: (v) => { action = "insert"; val = v; return b; }, update: (v) => { action = "update"; val = v; return b; }, upsert: (v, o = {}) => { action = "upsert"; val = v; opts = o; return b; },
      maybeSingle: async () => ({ data: structuredClone(t.filter(garde)[0] || null), error: null }),
      then: (ok, ko) => {
        let data = null;
        if (action === "select") data = structuredClone(t.filter(garde));
        if (action === "insert") t.push(...structuredClone([val].flat()));
        if (action === "update") { const L = t.filter(garde); L.forEach((r) => Object.assign(r, structuredClone(val))); data = L.map((r) => ({ path: r.path })); }
        if (action === "upsert") for (const v of [val].flat()) { const i = t.findIndex((r) => (uniques[nom] || ["owner"]).every((k) => r[k] === v[k])); if (i < 0) t.push(structuredClone(v)); else if (!opts.ignoreDuplicates) t[i] = { ...t[i], ...structuredClone(v) }; }
        return Promise.resolve({ data, error: null }).then(ok, ko);
      },
    };
    return b;
  };
  const cp = { from, rpc: async () => ({ data: true, error: null }) };
  return { tables, from, cp, schema: () => cp, fiche: (id) => tables.docs.find((d) => d.path === "candidatures/" + id).data };
}
const cand = (id, data) => ({ owner: "u", path: "candidatures/" + id, col: "candidatures", data });
const profil = (data = {}) => ({ owner: "u", path: "profil/main", col: "profil", data: { nom: "Léa", accordIA: { ok: true }, ...data } });

// ---------- 1. Le recruteur a écrit : la relance ne part pas au même passage ----------
{
  const c = { id: "c", entreprise: "Acme", poste: "Ingénieur", statut: "envoyee", dateEnvoi: J(-7), prochaineRelance: J(0), recruteur: { email: "rh@acme.fr" }, historique: [] };
  const mail = { id: "m", adresse: "rh@acme.fr", nom: "RH", objet: "Re", texte: "bonjour" };
  for (const type of ["accuse", "relance", "demande", "autre", "entretien", "refus", "offre"]) {
    const x = G.appliquer(structuredClone(c), { type, resume: "", dateMail: J(0), expediteur: "RH", emailExpediteur: "", reponse: "" }, mail);
    assert.equal(x.prochaineRelance, ["entretien", "refus", "offre"].includes(type) ? "" : J(7), type);
    assert.equal(R.aRelancer([x], {}).length, 0, type);
  }
  console.log("✓ 1. tout mail reçu repousse ou vide la relance");
}

// ---------- 2. Pas de relance sans lire les réponses, abonné compris ----------
{
  const vraiFetch = globalThis.fetch, envoyes = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "a" }));
    if (String(url).endsWith("messages/send")) envoyes.push(init.body);
    return new Response("{}");
  };
  const monter = (transfert) => {
    const sb = base([profil(), cand("c", { entreprise: "Acme", poste: "Ingénieur", statut: "envoyee", prochaineRelance: J(0), recruteur: { email: "rh@acme.fr" }, historique: [] })]);
    sb.tables.gmail.push({ owner: "u", email: "l@x.fr", jeton: chiffrer({ r: "x" }), lecture: false, transfert, erreur: null, traites: [] });
    return sb;
  };
  let sb = monter({});
  await G.courrierTous(sb, sb.cp, {});
  assert.equal(envoyes.length, 0, "abonné sans transfert : jamais relancé");
  sb = monter({ dernier: new Date().toISOString() });
  await G.courrierTous(sb, sb.cp, {});
  assert.equal(envoyes.length, 1, "avec le transfert, la relance part");
  globalThis.fetch = vraiFetch;
  console.log("✓ 2. relance seulement si les réponses sont lues");
}

// ---------- 3 et 4. Même offre : une seule fiche ----------
{
  const o1 = { url: "https://fr.indeed.com/rc/clk?jk=1", titre: "Ingénieur méthodes H/F", entreprise: "Airbus", ville: "Toulouse" };
  const o2 = { url: "https://www.hellowork.com/fr-fr/emplois/2.html", titre: "Ingénieur Méthodes (F/H)", entreprise: "AIRBUS SAS", ville: "Toulouse (31)" };
  assert.equal(D.cleOffre(o1.entreprise, o1.titre), D.cleOffre(o2.entreprise, o2.titre));
  const d1 = A.filtrer([o1], { site: "Indeed", jour: J(0) });
  assert.equal(d1.length, 1);
  assert.equal(A.filtrer([o2], { site: "HelloWork", jour: J(0), doc: { offres: d1 } }).length, 0, "2e alerte");
  assert.equal(A.filtrer([o2], { site: "HelloWork", jour: J(0), cands: [{ entreprise: "Airbus", poste: "Ingénieur méthodes", statut: "envoyee" }] }).length, 0, "envoyée à la main");
  const site = "https://ag.wd3.myworkdayjobs.com/Airbus/job/1";
  assert.equal(A.filtrer([{ ...o2, titre: "Autre intitulé", lienPostuler: site + "?utm_source=x" }], { site: "HelloWork", jour: J(0), cands: [{ lienPostuler: site }] }).length, 0, "même lienPostuler");

  // chercheur : 2 alertes dans la liste, puis une fiche déjà envoyée
  const depart = (cands, offres) => base([profil({ postes: ["Ingénieur méthodes"], fiche: { faite: true } }),
    { owner: "u", path: "documents/cv1", col: "documents", data: { type: "cv", nom: "CV", contenu: "Ingénieure méthodes. ".repeat(20) } },
    { owner: "u", path: "alertes/jour", col: "alertes", data: { offres: offres || [{ ...o1, url: "https://e.fr/1", score: 2 }, { ...o2, url: "https://e.fr/2", score: 1 }].map((o) => ({ ...o, description: (o.description || "") + " Mission du poste.".repeat(20) })) } }, ...cands]);
  let notes = 0;
  const claude = { messages: { create: async () => { notes++; return { usage: {}, content: [{ type: "tool_use", name: "noter", input: { score: 80, metier_compatible: true, prestataire: false, raison: "ok" } }] }; } },
    beta: { messages: { create: async () => ({ usage: {}, content: [{ type: "tool_use", name: "dossier", input: { langue: "fr", lettre: "Madame,", cv: "Léa" } }] }) } } };
  let sb = depart([]);
  assert.equal((await chercherPour(sb, "u", { reste: 40, joursRestants: 1 }, claude)).preparees, 1, "2 alertes, 1 fiche");
  notes = 0;
  sb = depart([cand("c", { entreprise: "Airbus", poste: "Ingénieur méthodes", statut: "envoyee" })]);
  assert.equal((await chercherPour(sb, "u", { reste: 40, joursRestants: 1 }, claude)).preparees, 0);
  assert.equal(notes, 0, "pas de note payée pour une offre déjà en fiche");

  // 30/12/2026 (Tullio, Arabelle Solutions) : sans le texte de l'annonce, rien n'est écrit ; lue sur sa page, le dossier se fait avec
  for (const [page, attendu] of [[null, 0], ["<main>Missions : " + "concevoir des pièces mécaniques ".repeat(30) + "</main>", 1]]) {
    let recu = "";
    const c2 = { ...claude, beta: { messages: { create: async (r) => { recu = r.messages[0].content[1].text; return { usage: {}, content: [{ type: "tool_use", name: "dossier", input: { langue: "fr", lettre: "Madame,", cv: "Léa" } }] }; } } } };
    const b2 = depart([], [{ ...o1, url: "https://e.fr/1", score: 2, description: "" }]);
    const lire = async () => { if (!page) throw new Error("site qui refuse"); return { texte: page }; };
    assert.equal((await chercherPour(b2, "u", { reste: 40, joursRestants: 1 }, c2, null, { lire })).preparees, attendu, page ? "annonce lue" : "annonce non lue");
    assert.equal(/pièces mécaniques/.test(recu), !!page);
  }

  // garde-fou avant l'envoi
  sb = base([cand("a", { statut: "envoyee", lienPostuler: site }), cand("b", { statut: "a_envoyer", lienPostuler: site })]);
  assert.equal(await D.dejaPartie(sb, "u", "b", [site + "/"]), true);
  assert.equal(await D.dejaPartie(sb, "u", "a", [site]), false, "elle-même ne compte pas");
  console.log("✓ 3 et 4. une même offre : une fiche, un envoi");
}

// ---------- 5 à 7. La même offre chez le même employeur ----------
{
  for (const [a, b] of [["Orange", "Orange Bank"], ["Total", "Total Direct Energie"], ["La Poste", "La Poste Mobile"], ["Sage", "Sagemcom"]]) assert.ok(!S.memeSociete(a, b), b);
  assert.ok(S.memeSociete("Airbus", "AIRBUS SAS France"));
  for (const [s, u] of [["Orange", "https://www.orangebleue.fr/x"], ["Sage", "https://sagemcom.com/careers"], ["Orange Bank", "https://orange.fr/x"], ["Alpha", "https://alpha.wd3.myworkdayjobs.com.evil.fr/x"], ["Sage", "https://boards.greenhouse.io/sagemcom"]]) assert.ok(!S.adresseDeLEmployeur(u, s), u);
  assert.ok(S.adresseDeLEmployeur("https://www.sage.com/careers", "Sage")); assert.ok(S.adresseDeLEmployeur("https://www.safran-group.com/x", "Safran"));

  const chercher = (titreSite, extra = {}, titre = "Ingénieur méthodes") => {
    const post = { "@type": "JobPosting", title: titreSite, hiringOrganization: { name: "Orange" }, jobLocation: { address: { addressLocality: "Créteil", postalCode: "94000" } }, ...extra };
    return S.trouverSiteEmployeur({ url: "https://fr.indeed.com/viewjob?jk=1", titre, entreprise: "Orange", ville: "Créteil (94)" },
      { catalogue: [], cache: { lire: async () => ({ le: Date.now(), carriere: "https://orange.com/offre/1" }), ecrire: async () => {} },
        lire: async (url) => ({ url, status: 200, texte: `<script type="application/ld+json">${JSON.stringify(post)}</script>` }), departement: async () => "94", journal: () => {} });
  };
  assert.equal((await chercher("Ingénieur méthodes")).trouve, true);
  assert.equal((await chercher("Ingénieur méthodes", { validThrough: R.today() })).trouve, true, "valable aujourd'hui");
  assert.equal((await chercher("Ingénieur méthodes", { hiringOrganization: { name: "Orange Bleue" } })).trouve, false, "autre employeur");
  console.log("✓ 5. noms de société et domaines à l'identique");

  const t = "Ingénieur conception mécanique produits aéronautiques";
  for (const autre of ["Stage " + t, t + " senior", "CDD " + t, t + " alternance", t + " lead", t + " junior"]) assert.equal((await chercher(autre, {}, t)).trouve, false, autre);
  assert.equal((await chercher("Stage " + t, {}, "Stage " + t)).trouve, true);
  assert.ok(!S.memeNature("Chef de projet digital", "Projet digital")); assert.ok(!S.memeNature("Comptable", "Comptable intérim"));
  console.log("✓ 6. stage, CDD, niveau : jamais un autre poste");

  assert.equal((await chercher("Ingénieur méthodes", { validThrough: "2024-01-31" })).trouve, false);
  console.log("✓ 7. offre expirée refusée");
}

// ---------- 8. Un envoi en cours ne repart jamais ----------
{
  const envoyes = [];
  const gm = { peutLire: false, chercher: async () => ({ messages: [] }), envoyer: async (m) => { await new Promise((r) => setTimeout(r, 20)); envoyes.push(m); } };
  const g = { owner: "u" }, rep = { valide: true, a: "rh@acme.fr", draft: "Bonjour", objet: "Entretien" };
  let sb = base([profil(), cand("c", { entreprise: "Acme", statut: "entretien", reponseMail: rep })]);
  await Promise.all([G.envoyerValides(sb, sb.cp, g, gm), G.envoyerValides(sb, sb.cp, g, gm)]);
  assert.equal(envoyes.length, 1, "2 passages simultanés : 1 mail");

  const vieux = new Date(Date.now() - 3600e3).toISOString();
  envoyes.length = 0;
  sb = base([profil(), cand("r", { entreprise: "Acme", statut: "entretien", reponseMail: { ...rep, enCours: vieux } }),
    cand("m", { entreprise: "Beta", statut: "a_envoyer", mailCandidature: { statut: "envoi_en_cours", enCoursLe: vieux, valide: true, a: "rh@beta.fr", texte: "x" }, envoi: { fichiers: [{ type: "cv", url: "u" }, { type: "lettre", url: "u" }] } }),
    cand("t", { entreprise: "Gamma", statut: "entretien", mailAuto: { statut: "envoi_en_cours", enCoursLe: vieux, valide: true, a: "rh@gamma.fr", texteVoulu: "Merci" } })]);
  await G.envoyerValides(sb, sb.cp, g, gm);
  assert.equal(envoyes.length, 0);
  assert.equal(sb.fiche("r").reponseMail.valide, false); assert.match(sb.fiche("r").reponseMail.erreur, /^À vérifier par toi/);
  for (const [id, k] of [["m", "mailCandidature"], ["t", "mailAuto"]]) { assert.equal(sb.fiche(id)[k].statut, "erreur", k); assert.match(sb.fiche(id)[k].raison, /^À vérifier par toi/); }
  console.log("✓ 8. jamais 2 fois le même mail");
}

// ---------- 9. Le clic est noté avant d'appuyer sur « Envoyer » ----------
{
  const srv = http.createServer((q, s) => { s.setHeader("content-type", "text/html; charset=utf-8"); s.end("<button type=button onclick=\"document.title='parti';document.body.append('Merci pour votre candidature')\">Envoyer</button>"); }).listen(0);
  const nav = await ouvrirNavigateur();
  const sb = base([cand("c", { envoi: { statut: "en_cours" } })]);
  let tour = 0;
  const claude = { beta: { messages: { create: async (req) => {
    const ref = /"ref":"(e\d+)"/.exec(req.messages[0].content[1].text)?.[1];
    return { usage: {}, content: [tour++ ? { type: "tool_use", name: "terminer", input: { resultat: "envoyee", action: "aucune", raison: "ok" } } : { type: "tool_use", name: "cliquer", input: { ref, journal: "x" } }] };
  } } } };
  await envoyerCandidature({ consigne: "x", lien: `http://127.0.0.1:${srv.address().port}/`, fichiers: {}, noterClic: async () => { assert.notEqual(await nav.page.title(), "parti", "noté AVANT le clic"); return noterClicEnvoi(sb, "u", "candidatures/c", 7); } }, nav, async () => {}, claude);
  assert.equal(sb.fiche("c").envoi.clic, "7"); assert.equal(await nav.page.title(), "parti");
  await nav.browser.close(); srv.close();
  console.log("✓ 9. clic noté dans la fiche");
}

// ---------- 10. Adresses relais et plateformes ----------
for (const a of ["no_reply@glassdoor.com", "no.reply@acme.fr", "ne_pas_repondre@acme.fr", "nepasrepondre@acme.fr", "donotreply@acme.fr", "do-not-reply@acme.fr", "candidature@meteojob.com", "contact@cadremploi.fr", "jobs@monster.fr", "alertes@jooble.org", "x@indeedemail.com", "x@mail.indeed.com", "a@hellowork.com", "a@linkedin.com", "a@welcometothejungle.com", "a@apec.fr"]) {
  assert.ok(R.relais(a), a); assert.equal(R.adresseRecruteur({ mails: [{ reel: true, email: a }] }), "", a);
}
assert.ok(!R.relais("rh@acme.fr"));
console.log("✓ 10. jamais de mail à une plateforme");

// ---------- 11. Métiers de la santé ----------
for (const titre of ["IDE", "IDEL", "IBODE", "IADE", "Puéricultrice", "Aide-soignante", "Brancardier", "Ambulancier", "Sage-femme", "Kinésithérapeute"]) assert.deepEqual(V.secteursDe({ titre }, []), ["sante"], titre);
console.log("✓ 11. santé reconnue");
