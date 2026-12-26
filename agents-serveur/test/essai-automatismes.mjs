// Essai sans réseau : les interrupteurs de « Mes automatismes » sont respectés par le serveur, et le propriétaire
// (proprio_par_appli à faux) peut créer son adresse de réception sans que ses mails soient traités. Données inventées.
import assert from "node:assert/strict";
process.env.COACHPLUS_CLE = "cle-essai";
const R = await import("../src/reponses.mjs");
const G = await import("../src/gmail.mjs");
const { controlerAvantEnvoi } = await import("../src/controles.mjs");
const { routesChrome } = await import("../src/chrome.mjs");
const { accesMails } = await import("../src/proprio.mjs");

// fausse base : une table par nom, filtres eq (colonne simple)
const tables = { docs: [], gmail: [], abonnes: [{ owner: "proprio", source: "manuel", jusqu_au: null }], config: [{ id: 1, proprio_par_appli: false }] };
const from = (t) => {
  const f = []; let ecrit = null;
  const q = {
    select: () => q, eq: (k, v) => (f.push([k, v]), q),
    insert: async (l) => (tables[t].push(l), { error: null }),
    update: (p) => ((ecrit = p), q),
    lignes: () => (tables[t] || []).filter((l) => f.every(([k, v]) => l[k] === v)),
    maybeSingle: async () => ({ data: q.lignes()[0] || null, error: null }),
    then: (ok, non) => Promise.resolve().then(() => { if (ecrit) q.lignes().forEach((l) => Object.assign(l, ecrit)); return { data: q.lignes(), error: null }; }).then(ok, non),
  };
  return q;
};
const appels = [];
const sb = { from }, cp = { from, rpc: async (nom, p) => (appels.push([nom, p]), { data: nom === "abonne_actif" ? true : null, error: null }) };
const profil = (owner, data) => { tables.docs = tables.docs.filter((d) => !(d.owner === owner && d.path === "profil/main")); tables.docs.push({ owner, path: "profil/main", data }); };

// relances : lecture coupée = aucune ; après une coupure, les fiches d'avant restent à la main
{
  const hier = R.plusJours(R.today(), -1);
  const c = (dateEnvoi) => ({ id: "c", entreprise: "Acme", statut: "envoyee", dateEnvoi, prochaineRelance: hier, recruteur: { email: "rh@acme.fr" }, historique: [] });
  const avant = c(R.plusJours(R.today(), -10));
  assert.equal(R.aRelancer([avant], {}).length, 1);
  assert.equal(R.aRelancer([avant], { coachplus: { lectureMails: false } }).length, 0);
  const coachplus = { lectureMails: true, lectureMailsRepriseLe: R.plusJours(R.today(), -3) + "T10:00:00Z" };
  assert.equal(R.aRelancer([avant], { coachplus }).length, 0);
  assert.equal(R.aRelancer([c(R.plusJours(R.today(), -2))], { coachplus }).length, 1);
  console.log("✓ Relances : rien sans lecture des mails, ni sur les fiches d'avant une coupure");
}

// lecture coupée : ni la boîte ni les mails transférés ne sont lus
{
  profil("lea", { coachplus: { lectureMails: false } });
  const interdit = () => { throw new Error("ne doit pas être appelé"); };
  assert.equal((await G.lireBoite(sb, cp, { owner: "lea" }, { messages: { create: interdit } }, { peutLire: true, lister: interdit })).lus, 0);
  const r = await G.traiterMails(sb, cp, { owner: "lea" }, { messages: { create: interdit } }, [{ id: "m1", adresse: "rh@acme.fr", objet: "Entretien", texte: "x" }]);
  assert.deepEqual([r.lus, r.ranges], [0, 0]);
  console.log("✓ Lecture coupée : aucun mail ouvert ni envoyé à Claude");
}

// envois coupés : la candidature en file passe en pause ; demandée à la main, elle part
{
  profil("lea", { coachplus: { envoisAuto: false } });
  const c = { entreprise: "Acme", poste: "P", lien: "https://acme.fr/offre", envoi: { statut: "en_cours" } };
  const dir = { fin: async () => {} };
  appels.length = 0;
  assert.equal(await controlerAvantEnvoi({ sb, cp, envoi_id: 1, owner: "lea", path: "candidatures/c1", c, dir }), null);
  const fini = appels.find(([n]) => n === "finir")[1];
  assert.equal(fini.p_patch.envoi.statut, "pause"); assert.equal(fini.p_patch.envoi.parArret, true);
  appels.length = 0;
  await controlerAvantEnvoi({ sb, cp, envoi_id: 2, owner: "lea", path: "candidatures/c1", c: { ...c, envoi: { statut: "en_cours", parMain: true } }, dir }).catch(() => {});
  assert.ok(!appels.some(([n, p]) => n === "finir" && p.p_suivi.raison === "envois coupés"));
  console.log("✓ Envois coupés : en pause, sauf demande à la main");
}

// agent dans Chrome éteint : rien n'est pris
{
  profil("lea", { coachplus: { chrome: false } });
  appels.length = 0;
  const route = routesChrome({ sb: { from, auth: { getUser: async () => ({ data: { user: { id: "lea" } }, error: null }) } }, cp, client: {} });
  const { Readable } = await import("node:stream");
  const req = Object.assign(Readable.from([Buffer.from("{}")]), { method: "POST", url: "/chrome/prendre", headers: { authorization: "Bearer x", origin: "chrome-extension://ddoahnegfdahekkbjlfjdfnbaljgdmge" } });
  let code = 0, corps = "";
  await route.route(req, { writeHead(n) { code = n; return this; }, end(x) { corps = x || ""; } });
  assert.equal(code, 200, corps); assert.deepEqual(JSON.parse(corps), { rien: true });
  assert.ok(!appels.some(([n]) => n === "prendre_chrome"));
  console.log("✓ Agent dans Chrome éteint : aucune candidature prise");
}

// propriétaire avant la bascule : l'adresse est créée, ses mails ne sont pas traités
{
  const { adresse } = await G.adresseSansGmail(cp, "proprio", "icloud");
  assert.match(adresse, /^j[0-9a-f]{12}@/);
  const ligne = tables.gmail.find((g) => g.owner === "proprio");
  assert.equal(ligne.jeton, "");
  assert.equal(await accesMails(cp, "proprio", { recu: true }), null);
  console.log("✓ Propriétaire : adresse de réception créée, aucun traitement");
}
