// Les durées des CV et lettres qui avancent avec le temps : le module (copie identique dans index.html),
// le passage de l'appli (documents figés, PDF importés) et la mise à jour juste avant l'envoi d'un agent. Sans réseau.
import fs from "node:fs";
import assert from "node:assert/strict";
import { jobelloDurees, dureesAJour, postesSansDebut } from "../src/durees.mjs";
import { fichiersAJour } from "../src/pdf.mjs";
import { cvDeBase } from "../src/chercheur.mjs";

const lire = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");
const bloc = (f) => { const s = lire(f), a = s.indexOf("// durées : début"), b = s.indexOf("// durées : fin"); assert.ok(a >= 0 && b > a + 500, f); return s.slice(a, b); };
assert.equal(bloc("../../index.html"), bloc("../src/durees.mjs"), "les deux blocs « durées » sont identiques");

const DEC = new Date(2026, 11, 30);
const maj = (t, o = {}) => { const r = dureesAJour(t, { maintenant: DEC, redigeLe: "2026-09-15", ...o }); assert.equal(dureesAJour(r, { maintenant: o.maintenant || DEC, redigeLe: "2026-09-15", ...o }), r, "idempotent : " + t); return r; };
const change = (avant, apres, o) => assert.equal(maj(avant, o), apres);
const intact = (t, o) => assert.equal(maj(t, o), t);

// a) poste en cours
change("Ingénieur Études Mécaniques · Sept. 2025 – aujourd’hui · 1 an", "Ingénieur Études Mécaniques · Sept. 2025 – aujourd’hui · 1 an et 4 mois");
change("Sept. 2025 aujourdʼhui · 1 an", "Sept. 2025 aujourdʼhui · 1 an et 4 mois");
change("**Ingénieur** · Sept. 2025 - aujourd'hui · 1 an", "**Ingénieur** · Sept. 2025 - aujourd'hui · 1 an et 4 mois");
change("Engineer · Sep. 2025 – present · 1 year", "Engineer · Sep. 2025 – present · 1 year 4 months");
change("Engineer · September 2025 to Present (1 year)", "Engineer · September 2025 to Present (1 year 4 months)");
change("Poste · 09/2025 - en cours - 3 mois\r", "Poste · 09/2025 - en cours - 1 an et 4 mois\r");
change("Poste · janvier 2025 – présent · 1 an", "Poste · janvier 2025 – présent · 2 ans");
change("Job · Jan 2025 – now · 1 year", "Job · Jan 2025 – now · 2 years");
change("Poste · mai 2026 – aujourd'hui · 3 mois", "Poste · mai 2026 – aujourd'hui · 8 mois");
intact("Poste · Sept. 2023 – sept. 2024 · 1 an");          // terminé
intact("Poste · Sept. 2025 – aujourd'hui");                // pas de durée : on n'en ajoute pas
intact("Poste · 2025 – aujourd'hui · 1 an");               // année seule
intact("Poste · Mars 2027 – aujourd'hui · 1 an");          // début à venir
intact("FORMATION\nMaster · Sept. 2025 – en cours · 2 ans"); // la durée d'un diplôme n'est pas une ancienneté

// b) total d'expérience
const CV = (total, debutActuel = "Sept. 2025") => `Jeanne Exemple
Ingénieure
PROFIL
${total}
EXPÉRIENCE PROFESSIONNELLE
Ingénieure · ${debutActuel} – aujourd'hui · 1 an
Luxotica, Paris — CDI

Année sabbatique · Sept. 2024 – sept. 2025
Voyage

Ingénieure validation · Sept. 2023 – sept. 2024 · 1 an
IDI — Alternance
Encadrement de stagiaires

Apprentie ingénieure · Sept. 2020 – sept. 2023 · 3 ans
Plastic Omnium — Alternance

Assistante · Juin 2019 – août 2019 · 3 mois
Valeo — Stage

Stage ouvrier · Juil. 2018 – sept. 2018 · 3 mois
Usine
FORMATION
Diplôme d'ingénieur · 2018 - 2023
COMPÉTENCES
CATIA`;
const phrase = "**5 ans d’expérience** en R&D, dont 3 ans en validation";
const d26 = maj(CV(phrase));
assert.ok(d26.includes(phrase), "reste 5 en déc. 2026");
assert.ok(d26.includes("aujourd'hui · 1 an et 4 mois"));
assert.ok(maj(CV(phrase), { maintenant: new Date(2027, 5, 1) }).includes(phrase), "encore 5 en juin 2027 (71 mois)");
const d27 = maj(CV(phrase), { maintenant: new Date(2027, 6, 1) });
assert.ok(d27.includes("**6 ans d’expérience** en R&D, dont 3 ans en validation"), "6 quand le calcul l'atteint");
const tard = { maintenant: new Date(2028, 6, 1) };
for (const t of ["plus de 5 ans d'expérience", "3 à 5 ans d'expérience", "dont 5 ans d'expérience en validation", "4 ans d'expérience"]) assert.ok(maj(CV(t), tard).includes(t), t);
assert.ok(maj(CV("5 années d'expérience"), tard).includes("7 années d'expérience"));
assert.ok(maj(CV("5 years of R&D experience"), tard).includes("7 years of R&D experience"));
{ // 30/12/2026 (passe) : l'exigence de l'annonce et une période finie n'avancent pas ; la phrase d'à côté, si
  const cv = "EXPÉRIENCE\nVendeuse · Févr. 2024 – aujourd'hui", o = { cvTexte: cv, redigeLe: "2026-12-15", maintenant: new Date(2027, 1, 1) };
  for (const t of ["Poste demandant 2 ans d'expérience minimum.", "Votre annonce demande 2 ans d'expérience.", "2 ans d'expérience en Allemagne (2019-2021).", "You require 2 years of experience.", "Vous cherchez une personne avec 2 ans d'expérience.", "2 ans d'expérience exigés."]) assert.equal(dureesAJour(t, o), t);
  assert.equal(dureesAJour("Vous demandez 2 ans d'expérience. J'ai 2 ans d'expérience en vente.", o), "Vous demandez 2 ans d'expérience. J'ai 3 ans d'expérience en vente.");
  // passe du 30/12 (contrôle final) : « je recherche », « exigeant » ou une période plus courte dans la phrase n'arrêtent pas son total
  for (const t of ["Forte de 2 ans d'expérience en soins, je souhaite rejoindre votre équipe.", "Avec 2 ans d'expérience, je recherche un poste de nuit.", "2 ans d'expérience en service exigeant.", "Je souhaite mettre mes 2 ans d'expérience à votre service."])
    assert.equal(dureesAJour(t, o), t.replace("2 ans", "3 ans"));
}
assert.ok(dureesAJour(CV(phrase), tard).includes(phrase), "sans redigeLe : total inchangé");
assert.ok(maj(CV(phrase) + "\n\nEXPÉRIENCES ANCIENNES\nVendeuse · 2015 - 2017\nMagasin", tard).includes(phrase), "période en années seules : on ne recompte pas");

// c) lettres
const cvTexte = CV(phrase);
change("En poste depuis un an chez Luxotica.", "En poste depuis un an chez Luxotica.", { cvTexte, maintenant: new Date(2027, 1, 1) });
change("En poste depuis un an chez Luxotica.", "En poste depuis deux ans chez Luxotica.", { cvTexte, maintenant: new Date(2027, 8, 1) });
change("Ingénieure depuis 1 an.", "Ingénieure depuis 2 ans.", { cvTexte, maintenant: new Date(2027, 8, 1) });
change("I have been working at Luxotica for one year.", "I have been working at Luxotica for two years.", { cvTexte, maintenant: new Date(2027, 8, 1) });
for (const t of ["depuis 3 ans", "depuis un an et 2 mois", "I worked there for one year."]) intact(t, { cvTexte, maintenant: new Date(2027, 8, 1) });
change("Depuis 3 mois chez Luxotica.", "Depuis 8 mois chez Luxotica.", { cvTexte: "Poste · Mai 2026 – aujourd'hui", redigeLe: "2026-07-01" });

// d) disponibilité
change("Disponible à partir du 1er décembre 2026.", "Disponible immédiatement.");
change("Je suis disponible dès le **1er janvier 2026**.", "Je suis disponible **immédiatement**.");
change("I am available from January 1, 2026.", "I am available immediately.");
change("I am available from 1 March 2026.", "I am available immediately.");
for (const t of ["Disponible à partir du 1er janvier 2027", "Disponible sous 3 mois", "available from January 1, 2027"]) intact(t);

// poste sans date de début
const sans = "EXPÉRIENCE\nIngénieur · aujourd'hui · 1 an\nLuxotica, Paris\nAutre · Sept. 2023 – sept. 2024 · 1 an";
assert.deepEqual(postesSansDebut(sans), ["Ingénieur · aujourd'hui · 1 an"]);
const ecrit = jobelloDurees.ecrireDebut(sans, "Ingénieur · aujourd'hui · 1 an", "2025-09");
assert.equal(maj(ecrit).split("\n")[1], "Ingénieur · Sept. 2025 – aujourd'hui · 1 an et 4 mois");
assert.equal(jobelloDurees.ecrireDebut("A · 2025 - present · 1 year", "A · 2025 - present · 1 year", "2025-09"), "A · Sept. 2025 - present · 1 year");
assert.deepEqual(postesSansDebut(ecrit), []);
// parcours.js retrouve un bloc dont la durée a avancé
assert.equal(jobelloDurees.sansDuree("Poste · Sept. 2025 – aujourd'hui · 1 an et 4 mois"), jobelloDurees.sansDuree("Poste · Sept. 2025 – aujourd'hui · 1 an"));
assert.notEqual(jobelloDurees.sansDuree("Poste · Sept. 2023 – sept. 2024 · 1 an"), jobelloDurees.sansDuree("Poste · Sept. 2023 – sept. 2024 · 2 ans"));
// le CV de base donné à l'IA est recalculé
assert.match(cvDeBase([{ path: "documents/c", data: { type: "cv", contenu: "A · Janv. 2020 – aujourd'hui · 1 an", updatedAt: "2021-01-01" } }], {}).texte, /aujourd'hui · \d+ ans/);

/* ---------- l'appli : passage à l'ouverture ---------- */
{
  const html = lire("../../index.html"), i = html.indexOf("/* ---------- Les durées qui avancent"), j = html.indexOf("async function downloadDoc(", i);
  assert.ok(i > 0 && j > i);
  const POSTE = "Ingénieur · Sept. 2020 – aujourd'hui · 1 an", base = (id, type, x = {}) => ({ id, type, contenu: POSTE, updatedAt: "2021-09-01T00:00:00Z", ...x });
  const docs = [base("libre", "cv"), base("envoye", "cv", { adapte: true }), base("modele", "cv"), base("pdf", "cv", { pdfGenere: true, assetId: "a" }), base("importe", "cv", { assetId: "b" }), base("colonnes", "cv", { assetId: "c", colonnes: true }), base("ouvert", "cv")];
  const cands = [{ id: "k", cv: "modele", cvAdapte: "envoye", statut: "envoyee" }, { id: "l", cv: "libre", statut: "a_envoyer" }];
  const ecrits = {}, stock = {}, state = { docs, cands, profil: {}, assets: {}, loaded: true, docsVu: true, profilVu: true };
  const ref = (col, id) => ({ col, id, update: async (p) => { (ecrits[id] ||= []).push(p); } });
  state.db = { collection: (col) => ({ doc: (id) => ref(col, id) }) };
  const relire = async (r) => { const x = (r.col === "documents" ? docs : cands).find((d) => d.id === r.id); return { exists: !!x, data: () => structuredClone(x) }; };
  const app = new Function("state", "relire", "editing", "sheetKind", "cvEnColonnes", "makePdfFor", "todayISO", "renderBientot", "dureesAJour", "jobelloDurees", "localStorage",
    html.slice(i, j) + "return { majDurees };")(state, relire, { id: "ouvert" }, "doc", (d) => !!(d.colonnes && d.assetId && !d.pdfGenere), async () => ({ assetId: "neuf", fichier: "CV.pdf" }), () => "2026-12-30", () => {}, dureesAJour, jobelloDurees,
    { getItem: (k) => stock[k], setItem: (k, v) => (stock[k] = v) });
  await app.majDurees();
  assert.deepEqual(Object.keys(ecrits).sort(), ["importe", "libre", "modele", "pdf"], "le CV de base avance ; ni le CV adapté envoyé, ni les colonnes, ni celui ouvert");
  assert.equal(ecrits.libre[0].dureesLe, "2026-12-30");
  assert.equal(ecrits.libre[0].versionPrecedente.contenu, POSTE);
  assert.equal(ecrits.libre[0].updatedAt, undefined);
  assert.equal(ecrits.pdf[0].pdfAJour, false); assert.equal(ecrits.pdf[1].assetId, "neuf"); assert.equal(ecrits.pdf[1].pdfAJour, true);
  assert.equal(ecrits.importe.length, 1); assert.equal(ecrits.importe[0].dureesPerimees, true); assert.equal(ecrits.importe[0].assetId, undefined);
  assert.equal(stock["jb-durees"], undefined, "un document ouvert : on repassera");
}

/* ---------- serveur : juste avant qu'un agent joigne les PDF ---------- */
function monde({ statutAutre = "a_envoyer", casse = false, colonnes = false, adapte = false } = {}) {
  const lignes = {
    "documents/cv": { type: "cv", contenu: "Ingénieur · Sept. 2025 – aujourd'hui · 1 an", updatedAt: "2026-09-01T00:00:00Z", adapte, ...(colonnes ? { colonnes: true, assetId: "orig" } : {}) },
    "documents/l": { type: "lettre", contenu: "Bonjour.", updatedAt: "2026-09-01T00:00:00Z" },
    "candidatures/autre": { cv: "cv", statut: statutAutre },
    "profil/main": {},
  };
  const ecrits = [];
  const sb = {
    from: () => {
      const f = {}; let patch = null;
      const q = { select: () => q, update: (x) => { patch = x; return q; }, eq: (k, v) => { f[k] = v; return q; },
        maybeSingle: async () => ({ data: lignes[f.path] ? { data: structuredClone(lignes[f.path]) } : null }),
        then: (ok) => { if (patch) { ecrits.push(f.path); lignes[f.path] = patch.data; return ok({}); } return ok({ data: Object.entries(lignes).filter(([p]) => p.startsWith(f.col + "/")).map(([, data]) => ({ data })) }); } };
      return q;
    },
    storage: { from: () => ({ upload: async () => ({}), createSignedUrl: async (p) => ({ data: { signedUrl: "https://neuf/" + p } }) }) },
  };
  let lances = 0, faits = [];
  const page = { route: async () => {}, goto: async () => {}, waitForFunction: async () => {}, evaluate: async (_f, a) => { faits = a.docs; return a.docs.map(([type]) => ({ type, nom: type + ".pdf", b64: "QQ==" })); } };
  const lancer = async () => { lances++; if (casse) throw new Error("pas de navigateur"); return { newContext: async () => ({ newPage: async () => page }), close: async () => {} }; };
  const c = { statut: "a_envoyer", cv: "cv", lettre: "l", envoi: { fichiers: [{ type: "cv", url: "vieux-cv" }, { type: "lettre", url: "vieille-l" }], fichiersLe: "2026-09-02T00:00:00Z" } };
  return { args: { sb, owner: "o", candId: "k", c, lancer, maintenant: DEC }, lignes, ecrits, lances: () => lances, faits: () => faits };
}
{
  const m = monde(), r = await fichiersAJour(m.args);
  assert.equal(r[0].url, "https://neuf/o/envois/k-cv.pdf"); assert.equal(r[1].url, "vieille-l", "la lettre n'a pas changé");
  assert.deepEqual(m.ecrits, ["documents/cv"]); assert.equal(m.lignes["documents/cv"].dureesLe, "2026-12-30");
  assert.ok(m.faits()[0][1].contenu.endsWith("1 an et 4 mois"));
}
for (const o of [{ statutAutre: "envoyee", adapte: true }, { colonnes: true }]) { const m = monde(o), r = await fichiersAJour(m.args); assert.equal(r[0].url, "vieux-cv"); assert.equal(m.lances(), 0); assert.deepEqual(m.ecrits, []); }
{ const m = monde(); m.lignes["documents/cv"].contenu = "Ingénieur · Sept. 2025 – aujourd'hui · 1 an et 4 mois"; await fichiersAJour(m.args); assert.equal(m.lances(), 0, "rien ne change : pas de navigateur"); }
{ const m = monde({ casse: true }), err = console.error; let dit = ""; console.error = (...a) => (dit += a.join(" ")); const r = await fichiersAJour(m.args); console.error = err; assert.equal(r[0].url, "vieux-cv"); assert.match(dit, /les fichiers existants partent/); }

{ const m = monde({ statutAutre: "envoyee" }), r = await fichiersAJour(m.args); assert.equal(r[0].url, "https://neuf/o/envois/k-cv.pdf", "CV de base déjà utilisé ailleurs : il avance"); }

/* ---------- iPhone avant iOS 16.4 : « (?<! » illisible, l'appli doit quand même s'ouvrir ---------- */
{
  const html = lire("../../index.html"), bloc = html.slice(html.indexOf("// durées : début"), html.indexOf("// durées : fin"));
  for (const l of html.split("\n")) if (/\(\?<[!=]/.test(l) && !/^\s*(\/\*|\/\/)/.test(l)) assert.ok(/rx\(|const (DATE|PRESENT|SEP) = "/.test(l), "recherche illisible avant iOS 16.4 : " + l.slice(0, 120));
  assert.ok(!/(^|[(,=\s])\/(?![/*])[^\n`"]*\(\?<[!=]/m.test(bloc.replace(/\/\*[^]*?\*\//g, "")), "jamais entre barres obliques");
  class Vieux extends RegExp { constructor(s, f) { if (/\(\?<[!=]/.test(String(s))) throw new SyntaxError("Invalid regular expression: invalid group specifier name"); super(s, f); } }
  const v = new Function("RegExp", bloc + "return jobelloDurees;")(Vieux), t = "Ingénieur · Sept. 2025 – aujourd'hui · 1 an";
  assert.equal(v.dureesAJour(t, { maintenant: DEC, redigeLe: "2026-09-01" }), t); assert.deepEqual(v.postesSansDebut(t), []); assert.equal(v.sansDuree(t), t); assert.equal(v.ecrireDuree(16, false), "1 an et 4 mois");
}

console.log("✓ essai-durees : tout passe");
