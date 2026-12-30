// 27/12/2026 : offres hors métier proposées à Tullio (« Ingénieur qualité logiciel » pour « Ingénieur conception qualification »). Sans réseau ni clé.
import fs from "node:fs";
import assert from "node:assert/strict";
import { horsInformatique } from "../src/exclusions.mjs";
import { correspond, noterMots, parMots } from "../src/veille.mjs";

const POSTES = ["Ingénieur R&D dispositifs médicaux", "Ingénieur validation essais", "Ingénieur conception qualification", "Ingénieur études mécaniques"];
const REFUSES = ["INGENIEUR QUALITE LOGICIEL F/H CDI", "INGÉNIEUR D’ÉTUDES OPTIQUES F/H CDI", "CDI - Ingénieur étude en électricité CFO/CFA (F/H)",
  "Ingénieur(e) Qualité Projet Installation & Mise en Service (H/F)", "Ingénieur Processus/Qualité F/H  - CDD"];
const GARDES = ["Ingénieur en analyses et tests mécaniques (H/F)", "Ingénieur·e Conception et Calculs Mécaniques – Modules de Turbine", "Ingénieur d’Équipements Mécaniques - H/F",
  "Ingénieur BE Conception d'Outillages - Spatial (f/h)", "CDI - Ingénieure / Ingénieur d'essais aérothermiques", "Ingénieur Essais - Missile Air Défense F/H",
  "Ingénieur(e) Qualification Validation - Life Sciences (H/F) (CDI)"];
for (const t of REFUSES) assert.equal(correspond(t, POSTES), "", "devrait être refusé : " + t);
for (const t of GARDES) assert.ok(correspond(t, POSTES), "devrait passer : " + t);
// autres métiers : un mot du métier suffit quand le poste n'a que des mots génériques à côté
for (const [t, q] of [["Infirmier de nuit H/F", "Infirmière"], ["Vendeur H/F", "Vendeuse"], ["Rédacteur web", "Rédactrice"], ["Ingénieur dispositif médical", "Ingénieur R&D dispositifs médicaux"], ["Chef de projet", "Chef de projet"], ["Travaux publics : maçon", "Maçonne"]])
  assert.equal(correspond(t, [q]), q, t);
assert.ok(noterMots({ titre: "Chef de projet", description: "" }, {}, "Chef de projet").score >= 50);
assert.equal(correspond("Assistante de direction", ["Assistant de direction"]), "Assistant de direction");
assert.equal(correspond("Chef de projet informatique", ["Chef de projet BTP"]), "");
// le score par mots ne compte plus « ingénieur » ni « études »
assert.ok(noterMots({ titre: "Ingénieur études optiques", description: "" }, {}, "Ingénieur études mécaniques").score < 50);
assert.ok(noterMots({ titre: "Ingénieur études mécaniques", description: "" }, {}, "Ingénieur études mécaniques").score >= 50);
// seules les offres automatiques notées par mots sont revues ; jamais une offre ajoutée à la main ni déjà notée par Claude
assert.ok(parMots({ url: "https://x/1", titre: "a", auto: true, pourquoi: "Proche de ta recherche « x »." }));
assert.ok(!parMots({ url: "https://x/2", titre: "a", pourquoi: "Proche de ta recherche « x »." }));
assert.ok(!parMots({ url: "https://x/3", titre: "a", auto: true, noteIA: true, pourquoi: "Proche de ta recherche « x »." }));
assert.ok(parMots({ url: "https://x/4", titre: "a", auto: true, pourquoi: "Reçue par ton alerte Indeed" }), "30/12 : une offre d'alerte pas encore notée est revue aussi");
// ---------- 30/12/2026 : pas de poste d'informatique pour qui n'en cherche pas ----------
{
  const T = { postes: POSTES }, D = { postes: ["Développeur web"] };
  const INFO = ["INGENIEUR QUALITE LOGICIEL F/H CDI", "Ingénieur Validation Logiciel (H/F)", "Développeur Full Stack", "Software Validation Engineer", "Data Engineer - Essais", "Développeuse web", "Technicien informatique"];
  for (const titre of INFO) { assert.equal(horsInformatique(T, { titre }), true, titre); assert.equal(horsInformatique(D, { titre }), false, "développeur : " + titre); }
  for (const titre of ["Ingénieur essais mécaniques", "Ingénieur développement produit", "Ingénieur commercial logiciel", "Développeur commercial", "Développeur foncier", "Assistante administrative", "Ingénieur conception - Data Center"]) assert.equal(horsInformatique(T, { titre }), false, titre);
  for (const q of ["Ingénieur test et validation", "Chef de projet digital", "Administrateur systèmes et réseaux", "Data analyst", "Ingénieur systèmes embarqués"]) assert.equal(horsInformatique({ postes: [q] }, { titre: INFO[1] }), false, q);
  assert.equal(horsInformatique({ postes: [] }, { titre: INFO[0] }), false, "aucun poste visé : rien n'est écarté");
  const bloc = (f) => { const s = fs.readFileSync(new URL(f, import.meta.url), "utf8"), i = s.indexOf("// metier-info : début"), j = s.indexOf("// metier-info : fin"); assert.ok(i > 0 && j > i, f); return s.slice(i, j); };
  assert.equal(bloc("../../supabase/functions/offres/index.ts"), bloc("../src/exclusions.mjs"), "offres/index.ts ≠ exclusions.mjs");
}
// ---------- lecture du CV (accueil.js, les vraies fonctions) ----------
{
  const s = fs.readFileSync(new URL("../../accueil.js", import.meta.url), "utf8");
  const entre = (a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j); };
  const normTxt = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const { rangerOutils, sansNotions } = new Function("normTxt", entre("  const uniq =", "  const opts") + entre("  const METHODE", "  /* Brouillon") + entre("  function sansDoublons", "  function fusion(") + "return { rangerOutils, sansNotions };")(normTxt);
  const F = { competences: ["SOLIDWORKS Simulation", "Usinage"], logiciels: ["SolidWorks (pièces, assemblages)", "SOLIDWORKS PDM", "CATIA V5", "Rétroconception", "CAO 3D", "SolidWorks", "CATIA", "SOLIDWORKS Simulation"] };
  rangerOutils(F);
  assert.deepEqual(F, { competences: ["Usinage", "Rétroconception", "CAO 3D"], logiciels: ["SolidWorks (pièces, assemblages)", "SOLIDWORKS PDM", "CATIA V5", "SOLIDWORKS Simulation"] });
  const n = sansNotions("Excel, notions d'Ansys, SolidWorks\nAbaqus (notions), CATIA\nNotions : Python, SQL\nBases de données MySQL\nInitiation à MATLAB · Word");
  for (const x of ["Excel", "SolidWorks", "CATIA", "MySQL", "Word"]) assert.ok(n.includes(x), x + " : " + n);
  for (const x of ["Ansys", "Abaqus", "Python", "MATLAB"]) assert.ok(!n.includes(x), x + " : " + n);
}
console.log("essai-offres-adaptees : OK");
