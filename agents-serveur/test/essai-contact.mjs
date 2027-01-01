// « Trouver la bonne personne » (contact.mjs), sans réseau ni clé Claude : pas de preuve sur la page = personne ; jamais de mail
// deviné ; LinkedIn et revendeurs de données jamais lus ; opposition respectée ; rien d'écrit là où les relances regardent.
import assert from "node:assert/strict";
import { chercherContact, contactsPour, purgerContacts, opposer, prouve, mailPublie, empreinte, compteurOpposition } from "../src/contact.mjs";
import { adresseRecruteur } from "../src/reponses.mjs";
import { creerLecteur } from "../src/veille-sources.mjs";

/* ---------- La preuve ---------- */
const P = { nom: "Zoé Martin", fonction: "Responsable recrutement" };
assert.ok(prouve("Notre équipe : Zoé MARTIN, Responsable recrutement", P, ["Acme"], true));
assert.ok(prouve("MARTIN Zoe - Responsable du recrutement", P, ["Acme"], true), "nom puis prénom, sans accent");
assert.ok(!prouve("Notre équipe : Zoé Martinez, Responsable recrutement", P, ["Acme"], true), "un nom voisin n'est pas le même");
assert.ok(!prouve("Zoé Martin, comptable", P, ["Acme"], true), "autre fonction");
assert.ok(!prouve("Zoé Martin, Responsable recrutement chez Globex", P, ["Acme"], false), "autre société");
assert.ok(prouve("Zoé Martin, Responsable recrutement chez Acme", P, ["Acme"], false));
assert.ok(!prouve("Zoé Martin " + "mot ".repeat(120) + " Responsable recrutement chez Acme", P, ["Acme"], false), "la fonction est loin du nom");
assert.deepEqual(mailPublie('<a href="mailto:zoe.martin@acme.fr">Écrire</a>', P.nom), { mail: "zoe.martin@acme.fr", mailDe: "personne" });
assert.deepEqual(mailPublie("contact : recrutement@acme.fr, info@acme.fr", P.nom), { mail: "recrutement@acme.fr", mailDe: "societe" });
assert.deepEqual(mailPublie("jean.durand@acme.fr noreply@acme.fr", P.nom), {}, "ni celui d'un autre, ni une adresse sans réponse");
assert.deepEqual(mailPublie("<script>var a='zoe.martin@acme.fr'</script>", P.nom), {}, "pas dans le code de la page");
assert.equal(empreinte("DUPONT Zoé"), empreinte("zoe  dupont"));

/* ---------- Faux web ---------- */
const lues = [], PAGES = {
  "https://www.acme.fr/equipe": "<html><style>a{}</style><p>Zoé Martin</p><p>Responsable recrutement</p><a href='mailto:zoe.martin@acme.fr'>mail</a></html>",
  "https://presse.exemple/article": "<p>Rencontre avec Paul Petit, directeur technique de Acme. rh@presse.exemple</p>",
  "https://presse.exemple/vieux": '<script type="application/ld+json">{"datePublished":"2019-02-01","dateModified":"2026-01-01"}</script><p>Paul Petit, directeur technique de Acme</p>',
  "https://presse.exemple/autre": "<p>Paul Petit, directeur technique de Globex</p>",
};
const lire = () => creerLecteur({ interne: async () => false, attendre: async () => {}, intervalle: 0, fetch: async (u) => { lues.push(String(u)); return new Response(PAGES[u] || "", { status: PAGES[u] ? 200 : 404 }); } });
const faux = (liste, urls = Object.keys(PAGES)) => { const c = { n: 0, messages: { create: async (req) => { if (req.tools[0].name === "fonction") { c.relu = (c.relu || 0) + 1; c.extrait = req.messages[0].content; return { stop_reason: "tool_use", usage: { input_tokens: 300, output_tokens: 20 }, content: [{ type: "tool_use", name: "fonction", input: { fonction: c.fonction || "" } }] }; } c.n++; c.req = req; return { stop_reason: "tool_use", usage: { input_tokens: 20000, output_tokens: 200, server_tool_use: { web_search_requests: 2 } },
  content: [{ type: "web_search_tool_result", content: urls.map((url) => ({ type: "web_search_result", url })) }, { type: "tool_use", name: "personnes", input: { liste } }] }; } } }; return c; };
const cand = { entreprise: "Acme", poste: "Ingénieur mécanique", ville: "Lyon", description: "Acme recrute. Votre contact : Lina Moreau, chargée de recrutement, lina.moreau@acme.fr" };
const chercher = (liste, c = cand, urls, o = {}) => chercherContact(c, { client: faux(liste, urls), lire: lire(), ...o });

let r = await chercher([{ nom: "Lina Moreau", fonction: "chargée de recrutement", source: "annonce" }]);
assert.deepEqual(r.trouve, { nom: "Lina Moreau", fonction: "chargée de recrutement", source: "annonce", url: "", mail: "lina.moreau@acme.fr", mailDe: "personne" }); assert.equal(lues.length, 0);
r = await chercher([{ nom: "Marc Inventé", fonction: "RH", source: "annonce" }]); assert.equal(r.trouve, null, "absent de l'annonce");
r = await chercher([{ nom: "Zoé Martin", fonction: "Responsable recrutement", source: "https://www.acme.fr/equipe" }]);
assert.deepEqual(r.trouve, { nom: "Zoé Martin", fonction: "Responsable recrutement", source: "page", url: "https://www.acme.fr/equipe", mail: "zoe.martin@acme.fr", mailDe: "personne" });
r = await chercher([{ nom: "Paul Petit", fonction: "directeur technique", source: "https://presse.exemple/article" }]);
assert.equal(r.trouve.nom, "Paul Petit"); assert.equal(r.trouve.mail, undefined, "l'adresse d'un journal n'est pas celle de la société");
r = await chercher([{ nom: "Paul Petit", fonction: "directeur technique", source: "https://presse.exemple/autre" }]); assert.equal(r.trouve, null, "autre société");
r = await chercher([{ nom: "Paul Petit", fonction: "directeur technique", source: "https://presse.exemple/vieux" }]); assert.equal(r.trouve, null, "article de 2019 : la personne a pu partir");
r = await chercher([{ nom: "Zoé Martin", fonction: "Responsable recrutement", source: "https://www.acme.fr/equipe" }], cand, ["https://ailleurs.exemple/"]); assert.equal(r.trouve, null, "adresse absente des résultats");
r = await chercher([{ nom: "Faux Nom", fonction: "RH", source: "https://presse.exemple/article" }, { nom: "Paul Petit", fonction: "directeur technique", source: "https://presse.exemple/article" }]); assert.equal(r.trouve.nom, "Paul Petit", "le suivant de la liste");
r = await chercher([{ nom: "<img src=x>", fonction: "RH", source: "annonce" }], { ...cand, description: "<img src=x>" }); assert.equal(r.trouve, null);
/* Fonction coupée dans les résultats : relue dans la page, puis prouvée */
{ PAGES["https://presse.exemple/rh"] = "<p>L'actualité. Entretien avec Élodie Le Gall, directrice des ressources humaines d’Acme France.</p>"; const L = [{ nom: "Élodie Le Gall", fonction: "Directrice des...", source: "https://presse.exemple/rh" }], E2 = { ...cand, description: "Acme recrute." };
  const avec = async (fonction, liste = L) => { const c = faux(liste); c.fonction = fonction; return [await chercherContact(E2, { client: c, lire: lire() }), c]; };
  let [x, c] = await avec("directrice des ressources humaines"); assert.equal(x.trouve?.nom, "Élodie Le Gall"); assert.equal(x.trouve.fonction, "directrice des ressources humaines"); assert.match(c.extrait, /Élodie Le Gall, directrice/); assert.equal(x.usage.e, 20300, "compté dans le coût");
  [x] = await avec("directrice générale"); assert.equal(x.trouve, null, "fonction inventée : refusée"); assert.deepEqual(x.rejets, { "fonction non prouvée": 1 });
  [x] = await avec(""); assert.equal(x.trouve, null);
  [x, c] = await avec("directrice des ressources humaines", [{ ...L[0], source: "https://www.acme.fr/equipe" }, L[0]]); assert.equal(x.trouve?.url, "https://presse.exemple/rh", "l'autre page qui la cite"); assert.equal(c.relu, 1); assert.deepEqual(x.rejets, { "nom absent de la page": 1 }); }
lues.length = 0;
for (const u of ["https://fr.linkedin.com/in/zoe", "https://rocketreach.co/zoe", "https://www.apec.fr/zoe", "https://viadeo.journaldunet.com/p/zoe"]) { r = await chercher([{ nom: "Zoé Martin", fonction: "RH", source: u }], cand, [u]); assert.equal(r.trouve, null); }
assert.equal(lues.length, 0, "LinkedIn et revendeurs jamais lus");
r = await chercher([{ nom: "Zoé Martin", fonction: "Responsable recrutement", source: "https://www.acme.fr/equipe" }], cand, undefined, { estOppose: async () => true }); assert.equal(r.trouve, null, "opposition");
let client = faux([]); await chercherContact({ ...cand, entreprise: "Michael Page" }, { client, lire: lire() });
assert.deepEqual(client.req.tools.map((t) => t.name), ["personnes"], "cabinet : l'annonce seulement, pas de recherche payante");
client = faux([]); await chercherContact(cand, { client, lire: lire() }); assert.ok(client.req.tools[0].blocked_domains.includes("linkedin.com") && client.req.tools[0].max_uses === 3);

/* ---------- La file, l'opposition, la purge ---------- */
const O = "11111111-2222-3333-4444-555555555555", tables = { docs: [], envois: [], config: [{ id: 1, plafond_mois_usd: 50 }], contact_oppositions: [], abonnes: [] };
let depense = 0, panne = false, apresLecture = () => {};
const champ = (x, k) => k.split("->").reduce((o, y) => (o == null ? o : o[y.replace(/^>/, "")]), x);
function q(nom) {
  const f = []; let action = "select", val, de = 0, a = 1e9; const garde = (x) => f.every((g) => g(x)), t = tables[nom];
  const b = { select: () => b, order: () => b, range: (x, y) => (de = x, a = y, b), eq: (k, v) => (f.push((x) => champ(x, k) === v), b), not: (k) => (f.push((x) => champ(x, k) != null), b), lt: (k, v) => (f.push((x) => champ(x, k) < v), b), gte: (k, v) => (f.push((x) => champ(x, k) >= v), b), is: (k) => (f.push((x) => champ(x, k) == null), b), limit: () => b,
    upsert: (v) => (action = "upsert", val = v, b), update: (v) => (action = "update", val = v, b), insert: (v) => (action = "insert", val = v, b),
    maybeSingle: async () => (panne && nom === "contact_oppositions" ? { data: null, error: { message: "absente" } } : { data: structuredClone(t.find(garde) || null), error: null }),
    then(ok) { let data = null;
      if (action === "select") { data = structuredClone(t.filter(garde).slice(de, a + 1)); if (nom === "docs") apresLecture(); }
      if (action === "insert") t.push(val);
      if (action === "update") { data = t.filter(garde); data.forEach((x) => Object.assign(x, structuredClone(val))); }
      if (action === "upsert") { const i = t.findIndex((x) => (nom === "docs" ? x.owner === val.owner && x.path === val.path : x.empreinte === val.empreinte)); if (i < 0) t.push(structuredClone(val)); else Object.assign(t[i], structuredClone(val)); }
      return Promise.resolve({ data, error: null }).then(ok); } };
  return b;
}
const sb = { from: q }, cp = { from: q, rpc: async (n) => ({ data: n === "cout_mois" ? depense : n === "budget_mois" ? 30 : true, error: null }) };
let pose = 0;
const doc = (p) => tables.docs.find((d) => d.path === p)?.data;
const poser = (path, data) => { tables.docs = tables.docs.filter((d) => d.path !== path); tables.docs.push({ owner: O, path, col: path.split("/")[0], data, updated_at: "t" + ++pose }); };
const demander = () => poser("demandes/ia", { liste: [{ id: "p", type: "prepa", cand: "c1", statut: "en_attente" }, { id: "k", type: "contact", cand: "c1", statut: "en_attente" }] });
const statut = () => doc("demandes/ia").liste.find((d) => d.id === "k");
const ZOE = [{ nom: "Zoé Martin", fonction: "Responsable recrutement", source: "https://www.acme.fr/equipe" }];
poser("profil/main", { nom: "Marie" }); poser("candidatures/c1", { ...cand, description: "Acme recrute.", notes: "à garder" }); demander();
let f = await contactsPour(sb, cp, O, faux(ZOE), { lire: lire() });
assert.equal(f.faites, 1); assert.equal(statut().statut, "fait"); assert.equal(doc("demandes/ia").liste[0].statut, "en_attente", "les autres demandes sont à ia.mjs");
let c = doc("candidatures/c1"); assert.equal(c.contactTrouve.mail, "zoe.martin@acme.fr"); assert.equal(c.notes, "à garder"); assert.ok(c.contactCherche.trouve);
assert.equal(adresseRecruteur(c), "", "les relances automatiques n'utilisent jamais cette adresse");
assert.ok(tables.envois[0].cout_usd >= 0.02 && !JSON.stringify(tables.envois).includes("Zoé"), "coût noté, sans le nom");
client = faux(ZOE); demander(); await contactsPour(sb, cp, O, client, { lire: lire() }); assert.equal(client.n, 0, "déjà cherché : pas repayé");
assert.equal(await purgerContacts(sb), 0);
assert.deepEqual(await opposer(sb, cp, { nom: "Zoé" }), { ok: false, raison: "nom" });
assert.deepEqual(await opposer(sb, cp, { nom: "MARTIN Zoe" }), { ok: true });
assert.equal(doc("candidatures/c1").contactTrouve, undefined, "retiré tout de suite"); assert.equal(doc("candidatures/c1").notes, "à garder");
assert.ok(!JSON.stringify(tables.contact_oppositions).toLowerCase().includes("martin"), "le nom n'est pas gardé");
poser("candidatures/c1", { ...cand, description: "Acme recrute." }); demander(); await contactsPour(sb, cp, O, faux(ZOE), { lire: lire() });
assert.equal(doc("candidatures/c1").contactTrouve, undefined, "plus jamais proposée"); assert.equal(doc("candidatures/c1").contactCherche.trouve, false);
poser("candidatures/c1", { ...cand, description: "" }); demander(); client = faux([]); await Promise.all([1, 2].map(() => contactsPour(sb, cp, O, client, { lire: lire() }))); assert.equal(client.n, 1, "une seule recherche payée");
poser("candidatures/c1", { ...cand }); demander(); panne = true; await contactsPour(sb, cp, O, faux(ZOE), { lire: lire() }); panne = false;
assert.equal(statut().statut, "erreur", "liste d'opposition illisible : personne n'est proposé"); assert.equal(doc("candidatures/c1").contactTrouve, undefined);
depense = 29.99; client = faux(ZOE); demander(); await contactsPour(sb, cp, O, client, { lire: lire() }); assert.equal(client.n, 0); assert.match(statut().raison, /limite/); depense = 0;
poser("candidatures/c1", { ...cand, contactTrouve: { nom: "Paul Petit", le: new Date(Date.now() - 31 * 864e5).toISOString() } }); assert.equal(await purgerContacts(sb), 1); assert.equal(doc("candidatures/c1").contactTrouve, undefined);
/* L'appli écrit entre la lecture et l'effacement : la saisie reste, la personne est quand même retirée */
const PAUL = { ...cand, contactTrouve: { nom: "Paul Petit", le: new Date().toISOString() } };
let fois = 1; apresLecture = () => { if (fois-- > 0) poser("candidatures/c1", { ...PAUL, notes: "tapé entre-temps" }); };
poser("candidatures/c1", PAUL); assert.deepEqual(await opposer(sb, cp, { nom: "Paul Petit" }), { ok: true });
assert.equal(doc("candidatures/c1").notes, "tapé entre-temps", "saisie gardée"); assert.equal(doc("candidatures/c1").contactTrouve, undefined, "personne retirée");
fois = 99; poser("candidatures/c1", PAUL); await assert.rejects(opposer(sb, cp, { nom: "Paul Petit" }), /occupée/, "jamais « c'est fait » à tort"); apresLecture = () => {};
tables.docs = []; for (let i = 0; i < 450; i++) poser("candidatures/n" + i, PAUL); await opposer(sb, cp, { nom: "Paul Petit" });
assert.ok(tables.docs.every((d) => !d.data.contactTrouve), "toutes les pages sont lues");
/* ---------- Toute seule, quand une candidature vient de partir ---------- */
{ const jour = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), partie = (plus = {}) => ({ ...cand, description: "Acme recrute.", statut: "envoyee", dateEnvoi: jour(0), prochaineRelance: "x", ...plus });
  const P2 = [{ nom: "Léa Girard", fonction: "Responsable recrutement", source: "https://www.acme.fr/lea" }]; PAGES["https://www.acme.fr/lea"] = "<p>Léa Girard, Responsable recrutement</p>";
  const passage = async (fiches, { profil = { nom: "Marie" }, liste = P2, avant = () => {} } = {}) => { tables.docs = []; tables.envois = []; poser("profil/main", profil); Object.entries(fiches).forEach(([k, v]) => poser("candidatures/" + k, v)); avant(); const c = faux(liste, Object.keys(PAGES)); await contactsPour(sb, cp, O, c, { lire: lire() }); return c.n; };
  assert.equal(await passage({ a1: partie() }), 1); let x = doc("candidatures/a1"); assert.equal(x.contactTrouve.nom, "Léa Girard"); assert.ok(x.contactCherche.auto); assert.equal(x.statut, "envoyee"); assert.equal(doc("demandes/ia"), undefined, "aucune demande inventée");
  client = faux(P2); await contactsPour(sb, cp, O, client, { lire: lire() }); assert.equal(client.n, 0, "une seule fois par candidature");
  for (const [dit, plus] of Object.entries({ "pas encore partie": { statut: "a_envoyer" }, "partie il y a longtemps": { dateEnvoi: jour(9) }, "déjà cherchée": { contactCherche: { le: new Date().toISOString(), trouve: false, auto: true, facon: 2 } }, "refusée par la personne": { contactCherche: { le: new Date().toISOString(), trouve: false } }, "relancée par un contact": { relancePar: "p" }, "arrêtée": { decision: "stop" }, "sans société": { entreprise: "" }, "démonstration": { envoi: { demo: true } } })) assert.equal(await passage({ b1: partie(plus) }), 0, dit);
  assert.equal(await passage({ b3: partie({ contactCherche: { le: new Date().toISOString(), trouve: false, auto: true }, contactEssais: 1 }) }), 1, "cherchée en vain par l'ancienne façon : une fois de plus"); assert.ok(doc("candidatures/b3").contactTrouve); assert.equal(doc("candidatures/b3").contactCherche.facon, 2);
  for (const profil of [{ coachplus: { contactsAuto: false } }, { recherche: { mode: "pause" } }, { accordIA: { ok: false } }]) assert.equal(await passage({ b2: partie() }, { profil }), 0, "éteinte : " + JSON.stringify(profil));
  const six = Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => ["c" + i, partie()])); assert.equal(await passage(six), 4, "4 par passage");
  const paye = (usd) => ({ avant: () => tables.envois.push({ owner: O, cand_id: "contact", fin: new Date().toISOString(), cout_usd: usd }) });
  assert.equal(await passage({ d1: partie() }, paye(3)), 0, "plafond du mois atteint"); assert.equal(await passage(Object.fromEntries([1, 2, 3].map((i) => ["e" + i, partie()])), paye(2.87)), 2, "jamais au-delà du plafond");
  // le statut change pendant la recherche : il n'est jamais remis en arrière
  tables.docs = []; tables.envois = []; poser("profil/main", {}); poser("candidatures/f1", partie()); client = faux(P2, Object.keys(PAGES)); const creer = client.messages.create; client.messages.create = async (r) => { poser("candidatures/f1", partie({ statut: "entretien", notes: "appel lundi" })); return creer(r); };
  await contactsPour(sb, cp, O, client, { lire: lire() }); x = doc("candidatures/f1"); assert.equal(x.statut, "entretien"); assert.equal(x.notes, "appel lundi"); assert.equal(x.contactTrouve.nom, "Léa Girard");
  // panne de Claude : 3 essais, pas plus
  tables.docs = []; poser("profil/main", {}); poser("candidatures/g1", partie()); client = { n: 0, messages: { create: async () => { client.n++; throw new Error("panne"); } } }; for (let i = 0; i < 6; i++) await contactsPour(sb, cp, O, client, { lire: lire() }); assert.equal(client.n, 3, "3 essais"); assert.equal(doc("candidatures/g1").contactEssais, 3, "compté sur la fiche, même après un redémarrage"); assert.equal(doc("candidatures/g1").contactCherche, undefined); }
/* ---------- Limite de la page d'opposition ---------- */
{ const ok = compteurOpposition({ parIp: 3, total: 5 }), t = 36e5 * 1000, n = (ip, fois, q = t) => Array.from({ length: fois }, () => ok(ip, q)).filter(Boolean).length;
  assert.equal(n("1.2.3.4", 50), 3, "une seule connexion est arrêtée"); assert.ok(ok("5.6.7.8", t), "les autres passent toujours");
  assert.equal(n("9.9.9.9", 9), 1, "le total tient aussi"); assert.equal(n("1.2.3.4", 9, t + 36e5), 3, "l'heure suivante, le compte repart");
  const v6 = compteurOpposition({ parIp: 1 }); assert.ok(v6("2001:db8:1:2::1", t)); assert.ok(!v6("2001:db8:1:2:aaaa:bbbb:cccc:dddd", t), "même box IPv6"); assert.ok(v6("2001:db8:1:3::1", t)); assert.ok(v6("::ffff:1.2.3.4", t)); assert.ok(!v6("1.2.3.4", t)); assert.ok(v6(undefined, t)); }
console.log("✓ contact : preuve relue, aucun mail deviné, opposition, purge, plafond");
