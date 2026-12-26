// 4e passe, tour 12 : jamais de renvoi après une coupure, même offre dans une autre ville, ancres, mots-clés santé.
import assert from "node:assert/strict";
import crypto from "node:crypto";
process.env.AGENTS_ESSAI_LOCAL = "1";
process.env.COACHPLUS_CLE = "cle-essai";
process.env.SESSIONS_CLE = crypto.randomBytes(32).toString("base64");
const G = await import("../src/gmail.mjs");
const R = await import("../src/reponses.mjs");
const D = await import("../src/doublon.mjs");
const V = await import("../src/veille.mjs");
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

const A = await import("../src/alertes.mjs");
const { chiffrer } = await import("../src/sessions.mjs");
const { envoyerCandidature } = await import("../src/agent.mjs");
const { ouvrirNavigateur } = await import("../src/navigateur.mjs");
const http = await import("node:http");
const vraiFetch = globalThis.fetch;

// ---------- C. Après l'appel d'envoi, un mail peut être parti : jamais de renvoi ----------
{
  globalThis.fetch = async () => new Response("%PDF-1.4 essai");
  const pdf = (t) => ({ type: t, url: `https://x.supabase.co/storage/v1/object/sign/fichiers/u/${t}.pdf` });
  const fiches = () => [profil(),
    cand("r", { entreprise: "Acme", statut: "entretien", reponseMail: { valide: true, a: "rh@acme.fr", draft: "Bonjour", objet: "Entretien" } }),
    cand("t", { entreprise: "Beta", statut: "entretien", mailAuto: { statut: "a_envoyer", valide: true, a: "rh@beta.fr", texteVoulu: "Merci" } }),
    cand("d", { entreprise: "Gamma", statut: "entretien", dossierCompetences: { statut: "reponse_validee", valide: true, a: "rh@gamma.fr", reponse: "Voici" } }),
    cand("m", { entreprise: "Delta", statut: "a_envoyer", mailCandidature: { statut: "valide", valide: true, a: "rh@delta.fr", texte: "x" }, envoi: { fichiers: [pdf("cv"), pdf("lettre")] } })];
  const passer = async (erreur) => {
    let appels = 0;
    const gm = { peutLire: false, chercher: async () => ({ messages: [] }), envoyer: async () => { appels++; throw erreur(); } };
    const sb = base(fiches());
    await G.envoyerValides(sb, sb.cp, { owner: "u" }, gm);
    const premier = appels;
    await G.envoyerValides(sb, sb.cp, { owner: "u" }, gm);
    return { sb, premier, second: appels - premier };
  };
  for (const erreur of [() => new TypeError("fetch failed"), () => Object.assign(new Error("Gmail 503"), { statut: 503 })]) {
    const { sb, premier, second } = await passer(erreur);
    assert.equal(premier, 4); assert.equal(second, 0, "jamais renvoyé");
    assert.equal(sb.fiche("r").reponseMail.valide, false); assert.match(sb.fiche("r").reponseMail.erreur, /^À vérifier par toi/);
    for (const [id, k] of [["t", "mailAuto"], ["d", "dossierCompetences"], ["m", "mailCandidature"]]) { assert.equal(sb.fiche(id)[k].valide, false, k); assert.match(sb.fiche(id)[k].raison, /^À vérifier par toi/, k); }
  }
  const refus = await passer(() => Object.assign(new Error("Gmail 400 Invalid To"), { statut: 400 }));
  assert.equal(refus.second, 1, "refus net : la réponse peut être retentée");
  assert.doesNotMatch(refus.sb.fiche("r").reponseMail.erreur, /vérifier/);

  // relance
  const relancer = async (erreur) => {
    const sb = base([cand("c", { entreprise: "Acme", poste: "Ingénieur", statut: "envoyee", prochaineRelance: J(0), recruteur: { email: "rh@acme.fr" }, historique: [] })]);
    const lire = async () => sb.tables.docs.map((d) => ({ ...structuredClone(d.data), id: "c" }));
    await R.relancer({ sb, owner: "u", profil: {}, mime: () => "x", pousser: async () => {}, lireCands: lire, relire: async () => (await lire())[0],
      ecrire: async ({ id, ...data }) => { sb.tables.docs[0].data = data; }, gm: { chercher: async () => ({ messages: [] }), envoyer: async () => { throw erreur(); } } });
    return sb.fiche("c");
  };
  const douteuse = await relancer(() => new TypeError("fetch failed"));
  assert.equal(douteuse.statut, "relancee"); assert.equal(douteuse.prochaineRelance, J(7));
  assert.match(douteuse.historique[0].texte, /^Relance .*À vérifier par toi/);
  assert.equal((await relancer(() => Object.assign(new Error("Gmail 401"), { statut: 401 }))).prochaineRelance, J(1), "refus net : demain");
  globalThis.fetch = vraiFetch;
  console.log("✓ C. coupure à l'envoi : à vérifier, jamais de renvoi");
}

// ---------- B. Même poste, autre ville ----------
{
  const o = (ville, url) => ({ url, titre: "Vendeur sport H/F", entreprise: "Decathlon", ville });
  const k = (v) => D.cleOffre("Decathlon", "Vendeur sport", v);
  assert.ok(D.memeCle(k("Créteil"), k("Créteil (94)"))); assert.ok(D.memeCle(k("Paris 9e"), k("75 - Paris"))); assert.ok(D.memeCle(k(""), k("Lyon")));
  assert.ok(!D.memeCle(k("Créteil"), k("Lyon")));
  assert.equal(A.filtrer([o("Créteil", "https://e.fr/1"), o("Lyon", "https://e.fr/2")], { site: "Indeed", jour: J(0) }).length, 2);
  for (const statut of ["refus", "abandon"]) {
    const cands = [{ entreprise: "Decathlon", poste: "Vendeur sport", ville: "Créteil", statut }];
    assert.equal(A.filtrer([o("Lyon", "https://e.fr/2")], { site: "Indeed", jour: J(0), cands }).length, 1, statut);
    assert.equal(A.filtrer([o("Créteil (94)", "https://e.fr/1")], { site: "Indeed", jour: J(0), cands }).length, 0, statut);
  }
  console.log("✓ B. une autre ville = une autre offre");
}

// ---------- E. Ancres ----------
assert.notEqual(D.lienNet("https://a.fr/carrieres#offre-12"), D.lienNet("https://a.fr/carrieres#offre-34"));
assert.notEqual(D.lienNet("https://a.fr/c#job=ab"), D.lienNet("https://a.fr/c#job=cd"));
assert.equal(D.lienNet("https://a.fr/carrieres#postuler"), "https://a.fr/carrieres");
console.log("✓ E. ancre d'offre gardée");

// ---------- Santé ----------
for (const titre of ["ASH", "AS de nuit", "AS de jour"]) assert.deepEqual(V.secteursDe({ titre }, []), ["sante"], titre);
for (const titre of ["As du volant", "Ashley"]) assert.deepEqual(V.secteursDe({ titre }, []), [], titre);
{
  globalThis.window = {};
  new Function("window", (await import("../../scripts/plateformes.mjs")).source)(globalThis.window);
  for (const titre of ["ASH", "AS de nuit"]) assert.ok(window.jbPlateformesPour({ titre }).une.some((p) => p.metiers.includes("sante")), titre);
  console.log("✓ santé : ASH, AS de nuit et de jour");
}

// ---------- D. « Postuler » sans champ rempli est noté avant le clic ----------
for (const bouton of ["Postuler", "Apply now", "Terminer", "FINALISER", "Valider ma candidature"]) {
  const srv = http.createServer((q, s) => { s.setHeader("content-type", "text/html; charset=utf-8"); s.end(`<button type=button onclick="document.body.append(' Merci pour votre candidature')">${bouton}</button>`); }).listen(0);
  const nav = await ouvrirNavigateur();
  let tour = 0, note = 0;
  const claude = { beta: { messages: { create: async (req) => {
    const ref = /"ref":"(e\d+)"/.exec(req.messages[0].content[1].text)?.[1];
    return { usage: {}, content: [tour++ ? { type: "tool_use", name: "terminer", input: { resultat: "envoyee", action: "aucune", raison: "ok" } } : { type: "tool_use", name: "cliquer", input: { ref, journal: "x" } }] };
  } } } };
  await envoyerCandidature({ consigne: "x", lien: `http://127.0.0.1:${srv.address().port}/`, fichiers: {}, noterClic: async () => { note++; return true; } }, nav, async () => {}, claude);
  assert.equal(note, 1, bouton);
  await nav.browser.close(); srv.close();
}
console.log("✓ D. clic final noté");
