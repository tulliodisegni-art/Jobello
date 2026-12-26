// 26/12/2026 : « voiture demandée » et rendez-vous lu dans les notes. Les fonctions sont extraites d'index.html.
import fs from "node:fs";
import assert from "node:assert/strict";

const src = fs.readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const fn = (nom) => { const a = src.indexOf(`function ${nom}(`); assert.ok(a >= 0, nom); return src.slice(a, src.indexOf("\n}\n", a) + 2); };

const state = { profil: { fiche: { voiture: false } } };
const exigeVoiture = new Function("state", fn("exigeVoiture") + "; return exigeVoiture;")(state);
for (const description of ["Vous êtes véhiculé(e).", "Personne véhiculée, travail en horaires décalés", "Véhicule personnel obligatoire", "Véhicule exigé", "Permis B + véhicule", "Permis B et voiture indispensable", "Être véhiculé est un plus", "Site non desservi"])
  assert.equal(exigeVoiture({ description }), true, description);
for (const [titre, description] of [["", "Nettoyage du véhicule en fin de tournée"], ["", "Véhicule de service fourni."], ["", "Vous soignez l'image véhiculée par l'agence."], ["Préparateur de véhicule", "Préparer les véhicules."], ["", "Permis B et véhicule de service fourni"], ["", "Pas besoin d'être véhiculé"], ["", "Les valeurs véhiculées par notre maison"], ["", "Véhicule personnel non requis"]])
  assert.equal(exigeVoiture({ titre, description }), false, description);
for (const voiture of [undefined, true]) { state.profil.fiche.voiture = voiture; assert.equal(exigeVoiture({ description: "Véhicule personnel obligatoire" }), false, "sans « Non » explicite"); }
console.log("✓ « voiture demandée » : seulement quand l'annonce l'exige, et seulement après un « Non » explicite");

const rdv = new Function(fn("rdvDansTexte") + "; return rdvDansTexte;")(), jour = new Date(2026, 11, 26, 10, 0);
for (const t of ["poste du lundi au vendredi de 9h à 17h", "prise de poste le 4 janvier", "réponse avant le 15 janvier", "poste à pourvoir au 1er mars", "horaires de 9h à 17h, mardi 29 décembre",
  "entretien très sympa : poste du lundi au vendredi de 9h à 17h, prise de poste le 4 janvier", "j'ai eu un appel, réponse avant le 15 janvier", "après l'entretien : poste à pourvoir au 1er mars"])
  assert.equal(rdv(t, jour), null, t);
assert.deepEqual(rdv("on voudrait vous voir mardi 29 decembre a 14h30", jour), { d: "2026-12-29", h: "14:30" });
assert.deepEqual(rdv("Ils me rappellent le 5 janvier à 10h", jour), { d: "2027-01-05", h: "10:00" });
assert.deepEqual(rdv("entretien mardi à 14h, poste du lundi au vendredi de 9h à 17h", jour), { d: "2026-12-29", h: "14:00" });
assert.deepEqual(rdv("rendez-vous le 30 décembre de 14h à 15h", jour), { d: "2026-12-30", h: "14:00" });
console.log("✓ Notes : un rendez-vous seulement quand elles en parlent ; horaires du poste et dates limites ignorés");

const G = new Function(src.match(/^const GROUPE_GENERIQUE = .*$/m)[0] + fn("groupeKey") + "; return groupeKey;")();
assert.notEqual(G("Compagnie Industrielle de Lyon"), G("Compagnie des Alpes"));
assert.notEqual(G("Centre Hospitalier de Vienne"), G("Centre Leclerc"));
assert.equal(G("Safran Aircraft Engines"), G("Safran Electronics"));
assert.equal(G("Groupe Safran"), G("Safran"));
console.log("✓ Limite par groupe : « Compagnie », « Centre »… comparés sur le nom entier");
