// Essai sans réseau : alertes emploi par mail, mails ouverts à tous les comptes, interrupteur du compte propriétaire,
// plafond de coût Claude, limites des relances. Données inventées.
import assert from "node:assert/strict";
import crypto from "node:crypto";
process.env.COACHPLUS_CLE = "cle-essai";
process.env.SESSIONS_CLE = crypto.randomBytes(32).toString("base64");
const G = await import("../src/gmail.mjs");
const R = await import("../src/reponses.mjs");
const A = await import("../src/alertes.mjs");
const { accesMails, gardeSesTaches } = await import("../src/proprio.mjs");
const { demarrerReception } = await import("../src/reception.mjs");
const { chiffrer } = await import("../src/sessions.mjs");

// ---------- 1. Alertes ----------
const page = (corps) => `<html><head><title>x</title><style>a{}</style></head><body>${corps}</body></html>`;
const EXEMPLES = {
  Indeed: { adresse: "alert@indeed.com", objet: "3 nouveaux emplois : ingénieur mécanique à Vincennes", html: page(`<table><tr><td>
    <a href="https://fr.indeed.com/rc/clk?jk=aaa111&amp;from=ja">Ingénieur conception mécanique H/F</a><br>Atelier Nova - Montreuil (93)<br>3,9 ★<br>45 000 € par an<br><a href="https://fr.indeed.com/rc/clk?jk=aaa111&amp;from=ja">Postuler</a></td></tr><tr><td>
    <a href="https://fr.indeed.com/pagead/clk?jk=bbb222">Ingénieur essais</a><div>Ferrum SAS</div><div>Paris</div><div>il y a 2 jours</div></td></tr></table>
    <a href="https://fr.indeed.com/preferences">Modifier mon alerte</a> <a href="https://pirate.example/viewjob?jk=ccc">Offre piégée</a><div>Pirate</div>`) },
  LinkedIn: { adresse: "jobalerts-noreply@linkedin.com", objet: "Ingénieur mécanique : 2 nouvelles offres", html: page(`
    <a href="https://www.linkedin.com/comm/jobs/view/4100000001/?trk=x"><img src="x.png"></a>
    <a href="https://www.linkedin.com/comm/jobs/view/4100000001/?trk=x">Ingénieur R&amp;D mécanique</a><p>Orbital Parts · Massy (Hybride)</p><p>Candidature simplifiée</p>
    <a href="https://www.linkedin.com/comm/jobs/view/4100000002/">Responsable validation</a><p>Héliane Médical · Antony</p>
    <a href="https://www.linkedin.com/comm/jobs/search">Voir toutes les offres</a>`) },
  APEC: { adresse: "offres@diffusion.apec.fr", objet: "Votre alerte : de nouvelles offres", html: page(`
    <div><a href="https://www.apec.fr/candidat/recherche-emploi.html/emploi/detail-offre/111111111W">Ingénieur calcul mécanique F/H</a></div><div>Cobalt Industrie</div><div>Vélizy - 78</div><div>CDI</div><div>45 - 55 k€</div>`) },
  "Welcome to the Jungle": { adresse: "alerts@welcometothejungle.com", objet: "Des offres pour toi", html: page(`
    <a href="https://www.welcometothejungle.com/fr/companies/lumen/jobs/ingenieur-produit_paris"><h3>Ingénieur produit mécanique</h3><p>Lumen Robotics</p><p>CDI · Paris</p></a>`) },
};
const attendu = {
  Indeed: [["Ingénieur conception mécanique H/F", "Atelier Nova", "Montreuil (93)", "https://fr.indeed.com/rc/clk?jk=aaa111&from=ja"], ["Ingénieur essais", "Ferrum SAS", "Paris", "https://fr.indeed.com/pagead/clk?jk=bbb222"]],
  LinkedIn: [["Ingénieur R&D mécanique", "Orbital Parts", "Massy (Hybride)", "https://www.linkedin.com/comm/jobs/view/4100000001/?trk=x"], ["Responsable validation", "Héliane Médical", "Antony", "https://www.linkedin.com/comm/jobs/view/4100000002/"]],
  APEC: [["Ingénieur calcul mécanique F/H", "Cobalt Industrie", "Vélizy", "https://www.apec.fr/candidat/recherche-emploi.html/emploi/detail-offre/111111111W"]],
  "Welcome to the Jungle": [["Ingénieur produit mécanique", "Lumen Robotics", "Paris", "https://www.welcometothejungle.com/fr/companies/lumen/jobs/ingenieur-produit_paris"]],
};
for (const [site, m] of Object.entries(EXEMPLES)) {
  const r = A.alerte(m);
  assert.equal(r?.site.nom, site, site);
  assert.deepEqual(r.offres.map((o) => [o.titre, o.entreprise, o.ville, o.url]), attendu[site], site);
}
assert.equal(A.alerte({ adresse: "rh@indeed.com.pirate.fr", objet: "offres", html: EXEMPLES.Indeed.html }), null, "faux domaine");
assert.equal(A.alerte({ adresse: "messages-noreply@linkedin.com", objet: "Paul vous a envoyé un message", html: EXEMPLES.LinkedIn.html }), null, "message d'un recruteur : pas une alerte");
assert.equal(A.alerte({ adresse: "noreply@indeed.com", objet: "Votre candidature a été envoyée", html: EXEMPLES.Indeed.html }), null, "accusé : pas une alerte");
for (const d of ["cadremploi.fr", "emails.hellowork.com", "meteojob.com", "glassdoor.fr", "jobteaser.com"]) assert.ok(A.siteAlerte("a@" + d), d);
console.log("✓ Alertes Indeed, LinkedIn, APEC et Welcome to the Jungle lues sans IA, liens tels quels");

// filtres : vus, candidatures, prestataires, contrats, doublons, 3 par groupe
{
  const o = (n, entreprise = "Société " + n, titre = "Poste " + n, type = "") => ({ titre, entreprise, ville: "Paris", type, url: "https://fr.indeed.com/viewjob?jk=" + n });
  const out = A.filtrer([o(1), o(2), o(3, "Alten"), o(4, "Zed", "Stage mécanique"), o(5, "Acme", "Ingénieur A"), o(6, "Safran Nacelles"), o(7, "Safran Power"), o(8, "Safran"), o(9, "Safran Aircraft"), o(10, "Société 10", "Poste 10", "CDD"), o(11, "Société 1", "Poste 1"), o(12)],
    { profil: { prestataires: "non", fiche: { contrats: ["CDI"] } }, doc: { vus: [o(2).url], offres: [o(12)] }, cands: [{ entreprise: "Acme", poste: "Ingénieur A", statut: "envoyee" }, { entreprise: "Safran", poste: "X", statut: "envoyee" }], site: "Indeed", jour: "2026-12-25" });
  assert.deepEqual(out.map((x) => x.entreprise), ["Société 1", "Safran Nacelles", "Safran Power"]);
  assert.equal(out[0].pourquoi, "Reçue par ton alerte Indeed"); assert.equal(out[0].source, "Indeed");
  console.log("✓ Mêmes filtres que la recherche (vus, candidatures, prestataires, contrats, doublons, 3 par groupe)");
}

// ---------- fausse base ----------
const tables = { docs: [], push_queue: [], gmail: [], envois: [], abonnes: [], config: [{ id: 1 }] };
const cles = { docs: ["owner", "path"], push_queue: ["user_id", "app", "key"], gmail: ["owner"] };
function q(nom) {
  const t = tables[nom]; const filtres = []; let action = "select", val = null, opts = {};
  const garde = (r) => filtres.every((f) => f(r));
  const champ = (r, k) => k.split("->").reduce((o, x) => (o == null ? o : o[x.replace(/^>/, "")]), r);
  const b = {
    select() { return b; }, eq(k, v) { filtres.push((r) => { const x = champ(r, k); return (k.includes("->>") && x != null ? String(x) : x) === v; }); return b; }, is(k, v) { filtres.push((r) => (champ(r, k) ?? null) === v); return b; }, or() { return b; },
    gte(k, v) { filtres.push((r) => Date.parse(r[k] || r.fin) >= Date.parse(v)); return b; },
    upsert(v, o = {}) { action = "upsert"; val = v; opts = o; return b; }, update(v) { action = "update"; val = v; return b; }, insert(v) { action = "insert"; val = v; return b; },
    maybeSingle() { return Promise.resolve({ data: structuredClone(t.filter(garde)[0] || null), error: null }); },
    then(ok, ko) {
      let data = null;
      if (action === "select") data = structuredClone(t.filter(garde));
      if (action === "insert") t.push(...[].concat(val));
      if (action === "update") { const L = t.filter(garde); L.forEach((r) => Object.assign(r, structuredClone(val))); data = L.map((r) => ({ path: r.path })); }
      if (action === "upsert") for (const v of [].concat(val)) { const i = t.findIndex((r) => cles[nom].every((k) => r[k] === v[k])); if (i < 0) t.push({ ...v }); else if (!opts.ignoreDuplicates) t[i] = { ...t[i], ...v }; }
      return Promise.resolve({ data, error: null }).then(ok, ko);
    },
  };
  return b;
}
const ABONNES = new Set(["tullio"]);
const sb = { from: q }, cp = { from: q, rpc: async (_, p) => ({ data: ABONNES.has(p.p_owner), error: null }) };
tables.abonnes.push({ owner: "tullio", source: "manuel", jusqu_au: null });
let appels = 0;
const client = { messages: { create: async (req) => {
  appels++;
  const usage = { input_tokens: 2000, output_tokens: 200 };
  if (req.tools[0].name === "trier") return { content: [{ type: "tool_use", input: { recrutement: ["m1"] } }], usage };
  return { content: [{ type: "tool_use", input: { type: "entretien", entreprise: "Acme", poste: "Méthodes", match: "c1", dateMail: "", canal: "", plateforme: "", expediteur: "Paul", emailExpediteur: "", ville: "", refOffre: "", lienOffre: "", dateEntretien: R.plusJours(R.today(), 4), heureEntretien: "10:00", typeEntretien: "Visio Teams", lienVisio: "", lieu: "", resume: "Entretien proposé.", conseil: "", objetMail: "", salutation: "", reponse: "Merci." } }], usage };
} } };
const mail = () => ({ id: "m1", thread: "", boite: "", de: "Paul <paul@acme.fr>", adresse: "paul@acme.fr", nom: "Paul", objet: "Entretien", date: "", messageId: "<m1@acme>", texte: "Êtes-vous disponible ?" });
const alerteMail = (id) => ({ ...mail(), id, messageId: "<" + id + ">", adresse: EXEMPLES.Indeed.adresse, objet: EXEMPLES.Indeed.objet, html: EXEMPLES.Indeed.html });
function compte(owner, profil = {}) {
  tables.docs = tables.docs.filter((d) => d.owner !== owner);
  tables.docs.push({ owner, path: "profil/main", col: "profil", data: { nom: "Léa", ...profil } });
  tables.docs.push({ owner, path: "candidatures/c1", col: "candidatures", data: { entreprise: "Acme", poste: "Méthodes", statut: "envoyee", prochaineRelance: new Date(Date.now() - 864e5).toISOString().slice(0, 10), historique: [] } });
  if (!tables.gmail.some((g) => g.owner === owner)) tables.gmail.push({ owner, email: "", jeton: "", transfert: {}, traites: [], adresse: owner + "@x" });
}
const fiche = (owner) => tables.docs.find((d) => d.owner === owner && d.path === "candidatures/c1").data;
const alertesDe = (owner) => tables.docs.find((d) => d.owner === owner && d.path === "alertes/jour")?.data.offres || [];
const { vider, enAttente, serveur } = demarrerReception({ sb, cp, port: 0, client });
const recevoir = async (owner, mails) => { enAttente.set(owner, { mails }); await vider(owner); };

// ---------- 2. Compte ordinaire, non abonné ----------
compte("ana", { accordIA: { ok: true } });
assert.deepEqual(await accesMails(cp, "ana"), { abonne: false });
await recevoir("ana", [mail(), alerteMail("a1")]);
assert.equal(fiche("ana").statut, "entretien"); assert.ok(fiche("ana").reponseMail && !fiche("ana").reponseMail.valide);
assert.equal(alertesDe("ana").length, 2);
assert.equal(tables.docs.filter((d) => d.owner === "ana" && d.col === "candidatures").length, 1, "une alerte ne crée pas de candidature");
assert.ok(tables.envois.some((e) => e.owner === "ana" && e.cout_usd > 0));
compte("bob");   // sans accord : rien ne part à Claude, les alertes (lues sans IA) arrivent quand même
appels = 0; await recevoir("bob", [mail(), alerteMail("a2")]);
assert.equal(appels, 0); assert.equal(fiche("bob").statut, "envoyee"); assert.equal(alertesDe("bob").length, 2);
tables.config[0].mails_pour_tous = false; assert.equal(await accesMails(cp, "ana"), null); tables.config[0].mails_pour_tous = true;
console.log("✓ Compte non abonné traité (avec son accord) ; coupé si mails_pour_tous est faux");

// ---------- 3. Le compte propriétaire ----------
compte("tullio", { accordIA: { ok: true } });
assert.equal(await gardeSesTaches(cp, "tullio"), true); assert.equal(await accesMails(cp, "tullio"), null);
appels = 0; await recevoir("tullio", [mail(), alerteMail("a3")]);
assert.equal(appels, 0); assert.equal(fiche("tullio").statut, "envoyee"); assert.equal(alertesDe("tullio").length, 0);
tables.gmail.find((g) => g.owner === "tullio").jeton = chiffrer({ r: "x" });
assert.deepEqual((await G.courrierTous(sb, cp, client)).filter((x) => x.owner === "tullio"), []);
tables.config[0].proprio_par_appli = true;
assert.equal(await gardeSesTaches(cp, "tullio"), false); assert.deepEqual(await accesMails(cp, "tullio"), { abonne: true });
Object.assign(tables.gmail.find((g) => g.owner === "tullio"), { jeton: "", traites: [] });
await recevoir("tullio", [mail(), alerteMail("a4")]);
assert.equal(fiche("tullio").statut, "entretien"); assert.equal(alertesDe("tullio").length, 2);
tables.config[0].proprio_par_appli = false;
console.log("✓ Propriétaire : rien si proprio_par_appli est faux, traité comme les autres s'il est vrai");

// ---------- 4. Plafond de coût ----------
compte("eve", { accordIA: { ok: true } });
tables.envois.push({ owner: "eve", cand_id: "mails", cout_usd: 2, fin: new Date().toISOString(), debut: new Date().toISOString() });
appels = 0; await recevoir("eve", [mail()]);
assert.equal(appels, 0, "au-delà du plafond : aucun appel à Claude");
assert.equal(fiche("eve").statut, "envoyee", "statut inchangé sans IA");
assert.ok(fiche("eve").mails[0].sansIA && !fiche("eve").reponseMail);
assert.equal(fiche("eve").prochaineRelance, R.plusJours(R.today(), 7));
assert.equal(tables.gmail.find((g) => g.owner === "eve").transfert.plafond, R.today().slice(0, 7));
console.log("✓ Plafond du mois : rangement sans IA, noté pour l'appli");

// ---------- 5. Limites des relances ----------
{
  const profil = { nom: "Léa" };
  const c = (i, extra = {}) => ({ id: "r" + i, entreprise: "E" + i, poste: "P", statut: "envoyee", prochaineRelance: new Date(Date.now() - 864e5).toISOString().slice(0, 10), recruteur: { email: `a${i}@e${i}.fr` }, historique: [], ...extra });
  const lancer = async (L) => {
    const db = new Map(L.map((x) => [x.id, structuredClone(x)])); const envoyes = [];
    await R.relancer({ sb: null, owner: "o", gm: { chercher: async () => ({}), envoyer: async (m) => envoyes.push(m) }, mime: (m) => m, profil, lireCands: async () => structuredClone([...db.values()]), relire: async (id) => structuredClone(db.get(id)), ecrire: async (x) => db.set(x.id, x), pousser: async () => {} });
    return { envoyes, db };
  };
  const douze = Array.from({ length: 12 }, (_, i) => c(i));
  assert.equal((await lancer(douze)).envoyes.length, 8, "8 par passage");
  const deja = Array.from({ length: 17 }, (_, i) => c(100 + i, { prochaineRelance: "", relanceAuto: { le: new Date().toISOString(), a: `z${i}@z.fr` } }));
  assert.equal((await lancer([...deja, ...douze])).envoyes.length, 3, "20 par jour");
  const meme = await lancer([c(1), c(2, { recruteur: { email: "a1@e1.fr" } })]);
  assert.equal(meme.envoyes.length, 1, "7 jours entre deux mails à la même personne");
  assert.equal(meme.db.get("r2").prochaineRelance, R.plusJours(R.today(), 7));
  assert.equal((await lancer([c(3, { reponseMail: { a: "a3@e3.fr", envoyeLe: new Date(Date.now() - 3 * 864e5).toISOString() } })])).envoyes.length, 0);
  assert.deepEqual(R.aRelancer([c(1, { historique: [{ texte: "Relance envoyée" }, { texte: "Relance envoyée" }] })], profil), [], "2 par candidature");
  assert.deepEqual(R.aRelancer(douze, { coachplus: { relancesAuto: false } }), [], "interrupteur coupé");
  console.log("✓ Relances : 8 par passage, 20 par jour, 7 jours par personne, 2 par candidature, interrupteur");
}
serveur.close();
console.log("✓ Mails pour tous : tous les essais sont passés");
process.exit(0);
