// 27/12/2026 : offres hors métier proposées à Tullio (« Ingénieur qualité logiciel » pour « Ingénieur conception qualification »). Sans réseau ni clé.
import assert from "node:assert/strict";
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
assert.equal(correspond("Infirmier de nuit H/F", ["Infirmière"]), "Infirmier de nuit H/F" && "Infirmière");
assert.equal(correspond("Assistante de direction", ["Assistant de direction"]), "Assistant de direction");
assert.equal(correspond("Chef de projet informatique", ["Chef de projet BTP"]), "");
// le score par mots ne compte plus « ingénieur » ni « études »
assert.ok(noterMots({ titre: "Ingénieur études optiques", description: "" }, {}, "Ingénieur études mécaniques").score < 50);
assert.ok(noterMots({ titre: "Ingénieur études mécaniques", description: "" }, {}, "Ingénieur études mécaniques").score >= 50);
// seules les offres automatiques notées par mots sont revues ; jamais une offre ajoutée à la main ni déjà notée par Claude
assert.ok(parMots({ url: "https://x/1", titre: "a", auto: true, pourquoi: "Proche de ta recherche « x »." }));
assert.ok(!parMots({ url: "https://x/2", titre: "a", pourquoi: "Proche de ta recherche « x »." }));
assert.ok(!parMots({ url: "https://x/3", titre: "a", auto: true, noteIA: true, pourquoi: "Proche de ta recherche « x »." }));
assert.ok(!parMots({ url: "https://x/4", titre: "a", auto: true, pourquoi: "Reçue par ton alerte Indeed" }));
console.log("essai-offres-adaptees : OK");
