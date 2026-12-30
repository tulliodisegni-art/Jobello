// La veille de tous les comptes : adaptateurs, robots.txt, rythme, tri, 3 par groupe, quota Jooble, un passage complet. Sans réseau ni clé.
import fs from "node:fs";
import assert from "node:assert/strict";
import { ADAPTATEURS, detecter, completer, creerLecteur, creerJooble, creerFranceTravail, lireRobots, permis, hoteInterdit, UA } from "../src/veille-sources.mjs";
import { CATALOGUE, villeOffre, choisirSources, trier, limiterGroupes, occupes, fusionner, modeDe, quotaPassage, veillePour, veilleTous, lireSources } from "../src/veille.mjs";
import { filtrer } from "../src/alertes.mjs";

const lit = (f) => fs.readFileSync(new URL("./fixtures/veille/" + f, import.meta.url), "utf8");
const MAINTENANT = new Date("2026-12-25T06:00:00Z");

// Un internet de fixtures : [motif, réponse] ; tout le reste répond 404
const PAGES = [
  ["boards-api.greenhouse.io/v1/boards/", "greenhouse.json"], ["api.lever.co/v0/postings/", "lever.json"], ["apply.workable.com/api/v1/widget/", "workable.json"],
  ["teamtailor.com/jobs.rss", "teamtailor.rss"], ["jobs.personio.de/xml", "personio.xml"], ["/wday/cxs/exemple/Carrieres/jobs", "workday.json"], ["/wday/cxs/exemple/Carrieres/job/", "workday-detail.json"],
  ["recruitingCEJobRequisitions?", "oracle.json"], ["successfactors.eu/search/", "successfactors.html"], ["carrieres.exemple.fr/offres", "page.html"],
  ["jooble.org/api/", "jooble.json"], ["offresdemploi/v2/offres/search", "france-travail.json"],
];
const appels = [];
let horloge = 0;
const faux = async (url, init) => {
  appels.push({ url, init, t: horloge });
  const rep = (status, texte = "", headers = {}) => ({ status, text: async () => texte, headers: { get: (k) => headers[k] || null } });
  if (url.endsWith("/robots.txt")) return url.includes("ferme.exemple") ? rep(200, "User-agent: *\nDisallow: /\n") : url.includes("panne.exemple") ? rep(503) : rep(404);
  if (url.includes("oauth2/access_token")) return rep(200, '{"access_token":"jeton"}');
  if (url.includes("geo.api.gouv.fr")) return rep(200, '[{"code":"94080"}]');
  if (url.includes("redirige.exemple")) return rep(302, "", { location: "https://www.linkedin.com/jobs" });
  if (url.includes("refus.exemple")) return rep(403);
  const p = PAGES.find(([m]) => url.includes(m));
  return p ? rep(200, lit(p[1])) : rep(404);
};
const lecteur = () => creerLecteur({ fetch: faux, interne: async (u) => /localhost|127\./.test(u), maintenant: () => horloge, attendre: async (ms) => { horloge += ms; } });

// ---------- robots.txt et lecture polie ----------
{
  const rb = lireRobots("User-agent: *\nDisallow: *motsCles=*\nDisallow: /a/\nAllow: /a/b\n");
  assert.equal(permis(rb, "/offres/recherche?motsCles=x"), false);
  assert.equal(permis(rb, "/a/c"), false); assert.equal(permis(rb, "/a/b"), true); assert.equal(permis(rb, "/offres"), true);
  const lire = lecteur();
  await assert.rejects(lire("https://ferme.exemple.fr/x"), /robots/);
  await assert.rejects(lire("https://panne.exemple.fr/x"), /robots/, "robots.txt en panne : on ne lit pas");
  await assert.rejects(lire("https://api.smartrecruiters.com/v1/x"), /exclu/);
  await assert.rejects(lire("https://redirige.exemple.fr/"), /exclu/, "une redirection vers un site exclu n'est pas suivie");
  await assert.rejects(lire("http://localhost/x"), /interne/);
  await assert.rejects(lire("https://refus.exemple.fr/a"), /403/);
  await assert.rejects(lire("https://refus.exemple.fr/b"), /refusé/, "après un refus, on n'insiste pas");
  for (const u of ["https://fr.indeed.com/jobs", "https://www.welcometothejungle.com/x", "https://candidat.francetravail.fr/offres/recherche?motsCles=x", "https://x.recruitee.com"]) assert.ok(hoteInterdit(u), u);
  appels.length = 0; horloge = 1e6;
  await Promise.all([1, 2, 3].map((i) => lire(`https://boards-api.greenhouse.io/v1/boards/b${i}/jobs`)));
  const t = appels.filter((a) => a.url.includes("greenhouse")).map((a) => a.t);
  assert.ok(t.every((x, i) => !i || x - t[i - 1] >= 1000), "1 requête par seconde et par site : " + t);
  assert.ok(appels.every((a) => a.init.headers["User-Agent"] === UA));
}

// ---------- robots.txt sans retour en arrière, interdits, mémoire bornée ----------
{
  const rb = lireRobots("User-agent: *\nDisallow: /*a*a*a*a*a*a*b\n");
  const t0 = performance.now();
  assert.equal(permis(rb, "/" + "a".repeat(2000)), true);
  assert.ok(performance.now() - t0 < 50, "pas de ReDoS");
  assert.equal(permis(rb, "/aaaaaab"), false);
  const fin = lireRobots("User-agent: *\nDisallow: /*.pdf$\nDisallow: /exact$\nDisallow: /ab*ab$\n");
  assert.deepEqual(["/x/a.pdf", "/a.pdf?x", "/exact", "/exactement", "/ab", "/abab"].map((c) => permis(fin, c)), [false, true, false, true, true, false]);
  assert.equal(lireRobots("User-agent: *\n" + "Disallow: /x\n".repeat(900)).regles.length, 500);
  assert.equal(permis(lireRobots("User-agent: *\n#" + "-".repeat(70000) + "\nDisallow: /\n"), "/x"), true, "au-delà de 64 Ko : ignoré");
  for (const u of ["https://fr.indeed.com./x", "https://DE.Indeed.de/x", "https://uk.indeed.co.uk/x", "https://br.indeed.com.br/", "https://www.linkedin.cn/x", "https://www.glassdoor.be/x", "https://www.apec.fr./x"]) assert.ok(hoteInterdit(u), u);
  for (const u of ["https://indeed.exemple.fr/", "https://monindeed.com/"]) assert.ok(!hoteInterdit(u), u);
  const source = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8").split("\n").find((l) => l.startsWith("const INTERDITS = "));
  assert.equal(source("../../supabase/functions/offres/index.ts"), source("../src/veille-sources.mjs"), "même liste d'interdits dans la fonction offres");

  let lus = 0, coupe = false;
  const gros = async (url) => url.endsWith("/robots.txt") ? { status: 404, text: async () => "", headers: { get: () => null } }
    : { status: 200, headers: { get: () => null }, body: { getReader: () => ({ read: async () => { lus++; return { done: false, value: new Uint8Array(1000) }; }, cancel: async () => { coupe = true; } }) } };
  await assert.rejects(creerLecteur({ fetch: gros, interne: async () => false, attendre: async () => {}, corpsMax: 5000 })("https://gros.exemple.fr/"), /trop lourde/);
  assert.ok(coupe && lus === 6, "lecture coupée en route");

  const vus = [];
  const lire = creerLecteur({ fetch: async (u) => { vus.push(u); return { status: 200, text: async () => "ok", headers: { get: () => null } }; }, interne: async () => false, attendre: async () => {}, memoMax: 2 });
  for (const p of ["a", "b", "c", "c", "a"]) await lire("https://m.exemple.fr/" + p, { api: true });
  assert.deepEqual(vus.map((u) => u.split("/").pop()), ["a", "b", "c", "a"], "cache borné : la plus ancienne sort");
}

// ---------- un adaptateur par logiciel ----------
{
  const lire = lecteur(), postes = ["ingénieur mécanique"];
  const CAS = [
    ["greenhouse", "https://job-boards.greenhouse.io/exemple", "2026-12-20"], ["lever", "https://jobs.lever.co/exemple", "2026-12-20"], ["workable", "https://apply.workable.com/exemple/", "2026-12-18"],
    ["teamtailor", "https://exemple.teamtailor.com/jobs", "2026-12-21"], ["personio", "https://exemple.jobs.personio.de/", "2026-12-19"], ["workday", "https://exemple.wd3.myworkdayjobs.com/fr-FR/Carrieres", "2026-12-22"],
    ["oracle", "https://abc.fa.em2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/requisitions", "2026-12-22"], ["successfactors", "https://exemple.successfactors.eu/career", null], ["page", "https://carrieres.exemple.fr/offres", null],
  ];
  for (const [ats, url, date] of CAS) {
    const r = detecter(url); assert.equal(r.ats, ats, url);
    const offres = await ADAPTATEURS[ats](lire, r, { nom: "Exemple", postes, maintenant: MAINTENANT });
    assert.equal(offres.length, 1, ats);
    const o = offres[0];
    assert.ok(o.url.startsWith("https://") && o.titre && o.entreprise === "Exemple" && o.source, ats + " " + JSON.stringify(o));
    assert.equal(o.date, date, ats);
    if (o.detail) assert.ok((await completer(lire, o)).description, ats + " : texte complet");
  }
  assert.equal(detecter("https://jobs.smartrecruiters.com/X").ats, "interdit");
  assert.equal(detecter("https://careers.manomano.jobs/jobs", "teamtailor").ats, "teamtailor");
  const jooble = creerJooble(lire, { cle: "k", max: 2 });
  assert.equal((await jooble.chercher("comptable", "Paris"))[0].titre, "Comptable H/F");
  await jooble.chercher("Comptable ", "paris"); assert.equal(jooble.utilise, 1, "même mot et même ville : une seule requête pour tous");
  await jooble.chercher("juriste", "Paris"); assert.equal(await jooble.chercher("caissier", "Paris"), null, "quota atteint"); assert.equal(jooble.utilise, 2);
  assert.equal(await creerJooble(lire, { cle: "" }).chercher("x", "y"), null, "sans clé : source sautée");
  const ft = creerFranceTravail(lire, { id: "i", secret: "s" });
  assert.equal((await ft.chercher("comptable", "Vincennes", 30))[0].lienPostuler, "https://exemple.fr/postuler");
  assert.equal(creerFranceTravail(lire, { id: "", secret: "" }).actif, false);
  assert.ok(!appels.some((a) => a.url.includes("candidat.francetravail.fr")), "jamais la page de résultats (robots.txt)");
}

// ---------- catalogue et choix des sources ----------
{
  assert.ok(CATALOGUE.length >= 84);
  assert.equal(new Set(CATALOGUE.map((e) => e.nom)).size, CATALOGUE.length);
  for (const e of CATALOGUE) if (e.ats !== "non_lu") assert.equal(detecter(e.carriere, e.ats).ats, e.ats, e.nom);
  const profil = { fiche: { faite: 1, ville: "Vincennes", codePostal: "94300" }, postes: ["ingénieur conception mécanique"] };
  const cibles = [{ nom: "Ma cible", carriere: "https://carrieres.exemple.fr/offres" }, { nom: "Indeed", carriere: "https://fr.indeed.com/x" }, { nom: "Safran", carriere: "https://www.safran-group.com/fr/offres" }];
  const s = choisirSources(profil, cibles, profil.postes);
  assert.ok(s.length >= 30 && s.length <= 38, String(s.length));
  assert.equal(s[0].nom, "Ma cible"); assert.equal(s.filter((x) => x.nom === "Safran").length, 1); assert.ok(!s.some((x) => x.nom === "Indeed"));
  const inf = choisirSources({ fiche: { ville: "Créteil" }, postes: ["infirmière"] }, [], ["infirmière"]);
  assert.ok(inf.some((x) => x.nom === "La Maison de Santé (LMG)") && !inf.some((x) => x.nom === "MBDA"));
  const beaucoup = Array.from({ length: 60 }, (_, i) => ({ nom: "C" + i, carriere: "https://c" + i + ".exemple.fr/" }));
  assert.equal(choisirSources(profil, beaucoup, profil.postes).length, 38, "40 au plus, deux places gardées pour les API");
  const r = await lireSources(lecteur(), [{ nom: "A", carriere: "https://jobs.lever.co/a" }, { nom: "B", carriere: "https://ferme.exemple.fr/" }], ["ingénieur"], { maintenant: MAINTENANT });
  assert.equal(r.lues.length, 1); assert.equal(r.echecs.length, 1);
}

// ---------- tri, doublons, 3 par groupe ----------
const o = (n, plus = {}) => ({ url: "https://e.fr/" + n, titre: "Ingénieur mécanique " + n, entreprise: "Exemple", ville: "Paris, France", type: "", date: "2026-12-22", description: "", source: "Lever", siteCarriere: true, score: 70, ...plus });
{
  const brutes = [o("ok"), o("vue"), o("candidature"), o("vieille", { date: "2026-12-01" }), o("usa", { ville: "Boston, USA" }), o("stage", { titre: "Stage ingénieur mécanique" }),
    o("eviter", { description: "Poste en chaudronnerie" }), o("autre", { titre: "Juriste" }), o("presta", { entreprise: "Alten", siteCarriere: false, source: "Jooble" }),
    o("double", { siteCarriere: false, source: "Jooble", titre: "Ingénieur mécanique ok", url: "https://jooble.org/x" })];
  const t = trier(brutes, { profil: { prestataires: "non", fiche: { contrats: ["CDI"], eviter: "chaudronnerie" } }, postes: ["ingénieur mécanique"],
    alertes: { vus: ["https://e.fr/vue"], offres: [] }, cands: [{ lien: "https://e.fr/candidature" }], maintenant: MAINTENANT });
  assert.deepEqual(t.map((x) => x.url), ["https://e.fr/ok"]);
  const six = [1, 2, 3, 4, 5].map((i) => o(i, { entreprise: "Safran Aircraft Engines", score: 50 + i })).concat(o(6, { entreprise: "Safran Electronics", score: 99 }));
  assert.deepEqual(limiterGroupes(six).map((x) => x.score), [54, 55, 99]);
  const cands = [{ entreprise: "Safran", dateEnvoi: "2026-12-20" }, { entreprise: "Safran", statut: "a_envoyer", envoi: { statut: "valide" } }, { entreprise: "Safran", dateEnvoi: "2026-10-01" }];
  assert.equal(limiterGroupes(six, occupes(cands, MAINTENANT)).length, 1);
  const d = fusionner({ offres: six, vus: ["https://e.fr/6"], auto: { le: "x" } }, [o(7, { entreprise: "Safran", score: 60, auto: true })], [], { lues: ["Lever A"], maintenant: MAINTENANT });
  assert.equal(d.offres.length, 3); assert.ok(d.offres.every((x) => x.url !== "https://e.fr/6")); assert.equal(d.auto.source, "Lever A"); assert.equal(d.auto.le, "x");
  assert.equal(fusionner({ offres: Array.from({ length: 45 }, (_, i) => o("a" + i, { entreprise: "S" + i })) }, [], [], { lues: [], maintenant: MAINTENANT }).offres.length, 40);
  assert.equal(modeDe({ recherche: { mode: "pause" } }, MAINTENANT), null);
  assert.equal(modeDe({ recherche: { mode: "douce" } }, MAINTENANT), null, "le 25/12/2026 est un vendredi");
  assert.equal(modeDe({ recherche: { mode: "douce" } }, new Date("2026-12-28T06:00:00Z")), "douce");
  assert.deepEqual([0, 14, 27].map((n, i) => quotaPassage(n, new Date(["2026-12-25T06:00:00Z", "2026-12-25T11:00:00Z", "2026-12-25T16:00:00Z"][i]))), [14, 13, 13]);
}

assert.deepEqual(["France, ECHIROLLES", "94 - Vincennes", "Saint-Denis, France", "2 Locations", "Paris"].map(villeOffre), ["ECHIROLLES", "Vincennes", "Saint-Denis", "", "Paris"]);

// ---------- un passage complet, fausse base et faux Claude ----------
function fausseBase(docs, journal = []) {
  const tables = { docs, veille_vues: [], veille_journal: journal, veille_quota: [], abonnes: [], config: [{ id: 1 }] };
  const from = (t) => {
    const f = [], q = {
      select: () => q, order: () => q, range: () => q, or: () => q, gte: () => q,
      eq: (k, v) => { f.push((l) => l[k] === v); return q; },
      in: (k, v) => { f.push((l) => v.includes(l[k])); return q; },
      maybeSingle: async () => ({ data: tables[t].filter((l) => f.every((g) => g(l)))[0] || null, error: null }),
      upsert: async (x) => { const cles = { docs: ["owner", "path"], veille_vues: ["owner", "cle"], veille_journal: ["owner", "jour"], veille_quota: ["jour", "source"] }[t]; const i = tables[t].findIndex((l) => cles.every((k) => l[k] === x[k])); if (i < 0) tables[t].push(x); else tables[t][i] = x; return { error: null }; },
      then: (ok) => ok({ data: tables[t].filter((l) => f.every((g) => g(l))), error: null }),
    };
    return q;
  };
  return { from, schema: () => ({ from }), tables };
}
{
  const owner = "u1";
  const profil = { postes: ["ingénieur mécanique"], accordIA: { ok: true, veille: true }, fiche: { faite: 1, ville: "Paris", codePostal: "75001", contrats: ["CDI"] } };
  const docs = () => [
    { owner, path: "profil/main", col: "profil", data: structuredClone(profil) },
    { owner, path: "documents/cv", col: "documents", data: { type: "cv", nom: "CV", contenu: "Ingénieur mécanique, SolidWorks. ".repeat(20) } },
    { owner, path: "cibles/a", col: "cibles", data: { nom: "Cible A", carriere: "https://jobs.lever.co/a" } },
  ];
  let notes = 0;
  const client = { messages: { create: async () => { notes++; return { content: [{ type: "tool_use", input: { score: 82, metier_compatible: true, prestataire: false, raison: "Ton CV colle." } }], usage: { input_tokens: 5000, output_tokens: 300 } }; } } };
  const outils = { lire: lecteur(), jooble: creerJooble(lecteur(), { cle: "" }), ft: creerFranceTravail(lecteur(), { id: "" }), client, distance: async () => null };
  let sb = fausseBase(docs());
  const r = await veillePour(sb, owner, outils, { maintenant: MAINTENANT });
  assert.ok(r.ia && r.notees > 0 && r.coutUsd > 0, JSON.stringify(r));
  const alerte = sb.tables.docs.find((d) => d.path === "alertes/jour").data;
  assert.ok(alerte.offres.some((x) => x.entreprise === "Cible A" && x.score === 82 && x.verdict === "fonce" && x.auto));
  assert.ok(alerte.auto.source.includes("Cible A"));
  const avant = notes; await veillePour(sb, owner, outils, { maintenant: MAINTENANT }); assert.equal(notes, avant, "rien n'est noté deux fois");
  notes = 0; await veillePour(fausseBase(docs()), owner, outils, { maintenant: MAINTENANT, notesRestantes: 2 }); assert.equal(notes, 2, "plafond de notes");
  const sans = docs(); delete sans[0].data.accordIA; notes = 0;
  const s = await veillePour(fausseBase(sans), owner, outils, { maintenant: MAINTENANT });
  assert.ok(!s.ia && notes === 0 && s.trouvees > 0, "sans accord : rien chez Claude, note par mots-clés");

  const general = docs(); general[0].data.accordIA = { ok: true }; notes = 0;
  const g = await veillePour(fausseBase(general), owner, outils, { maintenant: MAINTENANT });
  assert.ok(!g.ia && notes === 0 && g.trouvees > 0, "accord général sans l'accord des notes automatiques : mots-clés");
  const epuise = await veillePour(fausseBase(docs()), owner, { ...outils, lire: async () => { throw new Error("lecture inutile"); } }, { maintenant: MAINTENANT, notesRestantes: 0 });
  assert.ok(epuise.ignore && !epuise.echecs, "plus de note possible : rien n'est lu");

  // 30/12/2026 : la file notée sur les mots du titre est revue par Claude ; refusée = retirée pour de bon, ajoutée à la main = intacte
  const file = () => docs().concat({ owner, path: "alertes/jour", col: "alertes", data: { vus: ["v"], offres: [
    { url: "https://f.fr/ok", titre: "Ingénieur mécanique bureau", entreprise: "F1", auto: true, aVerifier: true, score: 58, pourquoi: "Proche de ta recherche « x »." },
    { url: "https://f.fr/non", titre: "Ingénieur qualité logiciel", entreprise: "F2", auto: true, score: 58, pourquoi: "Proche de ta recherche « x »." },
    { url: "https://f.fr/main", titre: "Pâtissier", entreprise: "F3", score: 58, pourquoi: "Proche de ta recherche « x »." }] } });
  const juge = { messages: { create: async (q) => { const non = JSON.stringify(q).includes("Offre : Ingénieur qualité logiciel"); return { content: [{ type: "tool_use", input: { score: non ? 20 : 82, metier_compatible: !non, prestataire: false, raison: "Ton CV colle." } }], usage: { input_tokens: 5000, output_tokens: 300 } }; } } };
  let f = fausseBase(file()); await veillePour(f, owner, { ...outils, client: juge }, { maintenant: MAINTENANT });
  let doc = f.tables.docs.find((d) => d.path === "alertes/jour").data; const par = (u) => doc.offres.find((x) => x.url === u);
  assert.ok(par("https://f.fr/ok").noteIA && par("https://f.fr/ok").score === 82 && par("https://f.fr/ok").pourquoi === "Ton CV colle.", "revue par Claude");
  assert.ok(!par("https://f.fr/non") && doc.vus.includes("https://f.fr/non") && doc.vus.includes("v"), "refusée : retirée, ne revient pas");
  assert.equal(par("https://f.fr/main").score, 58, "ajoutée à la main : intacte");
  const fs2 = file(); delete fs2[0].data.accordIA; f = fausseBase(fs2); await veillePour(f, owner, outils, { maintenant: MAINTENANT });
  doc = f.tables.docs.find((d) => d.path === "alertes/jour").data;
  assert.ok(par("https://f.fr/ok") && !par("https://f.fr/non") && par("https://f.fr/main"), "sans accord : nouveau tri par mots");

  // budget global du jour : la dépense d'un autre compte compte, et il s'arrête aussi en cours de passage
  const jour = MAINTENANT.toISOString().slice(0, 10), autre = { owner: "u2", jour, le: MAINTENANT.toISOString(), notees: 40, cout_usd: 3, data: {} };
  const tous = (base) => veilleTous(base, { client, lire: lecteur(), maintenant: () => MAINTENANT, distance: async () => null });
  notes = 0; let b = fausseBase(docs(), [autre]);
  const [plein] = await tous(b);
  assert.ok(notes === 0 && plein.trouvees > 0, "budget atteint : mots-clés seulement");
  assert.equal(b.tables.veille_journal[1].data.budgetAtteint, true);
  process.env.VEILLE_BUDGET_USD = "0.000001"; notes = 0; b = fausseBase(docs());
  await tous(b); delete process.env.VEILLE_BUDGET_USD;
  assert.equal(notes, 1, "le budget s'épuise en route : plus de note ensuite");
  assert.ok(b.tables.veille_journal[0].cout_usd > 0);

  sb = fausseBase(docs());
  const passage = () => veilleTous(sb, { client, lire: lecteur(), maintenant: () => MAINTENANT, distance: async () => null });
  assert.equal((await passage()).length, 1);
  assert.ok(sb.tables.veille_journal[0].notees > 0 && sb.tables.veille_journal[0].data.passages[0].sources.length);
  assert.equal((await passage()).length, 0, "pas deux passages rapprochés");

  // 26/12/2026 : le compte de Tullio a la veille (offres seulement), interrupteur proprio_par_appli éteint ou allumé ; base muette : sauté
  const sien = () => docs().map((d) => ({ ...d, owner: "36cd7f8d-6cb5-4dcc-8a44-b915f98212f2" }));
  for (const abonnes of [[], [{ owner: sien()[0].owner, source: "manuel", jusqu_au: null }]]) {
    b = fausseBase(sien()); b.tables.abonnes.push(...abonnes);
    assert.equal((await tous(b)).length, 1, "interrupteur éteint : veille quand même");
    b = fausseBase(sien()); b.tables.abonnes.push(...abonnes);
    b.tables.config[0].proprio_par_appli = true;
    assert.equal((await tous(b)).length, 1, "interrupteur allumé");
  }
  b = fausseBase(docs()); delete b.tables.abonnes;
  assert.equal((await tous(b)).length, 0, "base muette : sauté");
}
// ---------- aucun contrat choisi et pas étudiant : ni stage ni alternance ----------
{
  const titres = ["Ingénieur mécanique", "Ingénieur mécanique - Stage", "Stagiaire ingénieur mécanique", "Mechanical engineer intern", "Internship ingénieur mécanique", "Alternance ingénieur mécanique",
    "Alternant(e) ingénieur mécanique", "Apprenti ingénieur mécanique", "Apprentissage ingénieur mécanique", "VIE ingénieur mécanique", "Ingénieur mécanique apprentissage automatique"];
  const brutes = titres.map((titre, i) => ({ url: "https://e.fr/s" + i, titre, entreprise: "Soc" + i, ville: "Paris", type: "", description: "", siteCarriere: false }));
  brutes.push({ url: "https://e.fr/type", titre: "Ingénieur mécanique", entreprise: "Autre", ville: "Paris", type: "intern", description: "" });
  const passe = (profil) => trier(brutes, { profil, postes: ["ingénieur mécanique"], alertes: {}, cands: [], maintenant: MAINTENANT }).map((x) => x.titre).sort();
  const senior = [titres[0], titres[9], titres[10]].sort();
  assert.deepEqual(passe({}), senior, "aucune fiche");
  assert.deepEqual(passe({ fiche: { contrats: [] } }), senior, "contrats vides");
  for (const p of [{ fiche: { objectif: "stage" } }, { fiche: { objectif: "alternance", contrats: [] } }, { periodes: [{ type: "stage" }] }, { postes: ["alternance mécanique"] }])
    assert.equal(passe(p).length, brutes.length, "étudiant : rien d'écarté " + JSON.stringify(p));
  assert.ok(passe({ fiche: { contrats: ["Stage"] } }).includes(titres[1]), "contrats choisis : comme avant");
  const offres = [{ url: "https://e.fr/a", titre: "Stage mécanique", entreprise: "A", type: "" }, { url: "https://e.fr/b", titre: "Ingénieur", entreprise: "B", type: "Alternance" }, { url: "https://e.fr/c", titre: "Ingénieur", entreprise: "C", type: "CDI" }];
  assert.deepEqual(filtrer(offres, { profil: {}, site: "Indeed", jour: "2026-12-25" }).map((x) => x.entreprise), ["C"], "alerte mail");
  assert.deepEqual(fusionner({ offres }, [], [], { lues: [], maintenant: MAINTENANT }).offres.map((x) => x.entreprise), ["C"], "offres déjà proposées");
  const bloc = (f) => { const s = fs.readFileSync(new URL(f, import.meta.url), "utf8"); const x = s.slice(s.indexOf("// stages : début"), s.indexOf("// stages : fin")); assert.ok(x.length > 500, f); return x; };
  for (const f of ["../../index.html", "../../supabase/functions/offres/index.ts"]) assert.equal(bloc(f), bloc("../src/exclusions.mjs"), f + " : règle des stages différente");
}
for (const f of ["veille.mjs", "veille-sources.mjs", "exclusions.mjs"]) assert.ok(!/\(\?<[=!]/.test(fs.readFileSync(new URL("../src/" + f, import.meta.url), "utf8")), "pas de lookbehind");
console.log(`Veille : adaptateurs, robots.txt, tri, 3 par groupe, quota Jooble, passage complet (catalogue : ${CATALOGUE.length} employeurs)`);
