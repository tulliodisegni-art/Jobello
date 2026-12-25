// Temps plein / temps partiel : la même règle dans le chercheur (serveur) et dans « Mes chances » (atouts.js). Sans clé ni réseau.
import fs from "node:fs";
import assert from "node:assert/strict";
import { tempsPleinSeul } from "../src/chercheur.mjs";

const bloc = (f) => { const s = fs.readFileSync(new URL(f, import.meta.url), "utf8"); const a = s.indexOf("// règle horaire : début"), b = s.indexOf("// règle horaire : fin"); assert.ok(a >= 0 && b > a, f); return s.slice(a, b).split("\n").map((l) => l.trim()).join("\n"); };
const appli = bloc("../../atouts.js");
assert.equal(appli, bloc("../src/chercheur.mjs"), "la règle doit rester identique dans les deux fichiers");
assert.ok(!/\(\?<[=!]/.test(appli), "pas de lookbehind : les iPhone avant iOS 16.4 ne le comprennent pas");
const horaire = new Function(appli + "\nreturn horaire;")();

// attendu : "plein" (écartée si la personne cherche un temps partiel), "partiel" (avertissement sinon), "" (ni l'un ni l'autre)
const CAS = [
  ["", "Temps plein ou partiel"], ["", "Poste à temps plein ou partiel selon vos souhaits"], ["", "Temps plein ou temps partiel"], ["", "CDI temps complet ou partiel"],
  ["", "Temps plein / partiel"], ["", "Temps partiel ou complet"], ["", "Full-time or part-time"], ["", "Poste à 80 % ou temps plein"], ["", "Temps plein, 4/5e possible"],
  ["partiel", "Temps non complet (28h/35h)"], ["", "24h/35h hebdomadaires"], ["", "Contrat de 24 à 35 heures"], ["", "De 24 à 35 heures par semaine"],
  ["partiel", "Temps de travail : 17,5 h, soit un mi-temps"], ["", "Quotité 50 %, base 35 heures"], ["partiel", "Quotité 50 %"], ["", "Temps plein. Temps partiel possible."],
  ["", "Temps complet ou non complet"], ["", "Temps partiel possible"],
  ["plein", "CDI à temps plein"], ["plein", "Temps complet"], ["plein", "35h par semaine"], ["plein", "35h/semaine"], ["plein", "35 heures hebdomadaires"], ["plein", "35 heures par semaine"],
  ["plein", "Poste sur une base 35h"], ["plein", "39h"], ["plein", "CDI 35h du lundi au vendredi"], ["plein", "Full time position"], ["plein", "Horaires : 37,5 heures"],
  ["plein", "Temps plein, mutuelle prise en charge à 80 %"], ["plein", "Temps plein, 4/5 ans d'expérience"], ["plein", "Durée hebdomadaire : 35h avec RTT"],
  ["", "Mission avec 35 heures de formation incluse"], ["", "Réponse sous 35 h"], ["", "Réponse sous 135 h par semaine"], ["plein", "35h/semaine, soit 151,67 h par mois"], ["", "Mutuelle remboursée à 80 %"], ["", "Poste basé à Vincennes"],
  ["partiel", "Poste à temps partiel"], ["partiel", "20 h/semaine"], ["partiel", "24 heures par semaine"], ["partiel", "Contrat de 20h"], ["partiel", "Mi-temps le matin"],
];
let faux = 0;
for (const [attendu, texte] of CAS) {
  const o = { titre: "Assistant", description: texte }, h = horaire(o);
  if (h !== attendu) { faux++; console.log(`RATÉ « ${texte} » : attendu "${attendu}", lu "${h}"`); }
  assert.equal(tempsPleinSeul(o), h === "plein");
}
// dans le titre ou le type, la durée seule suffit
for (const [attendu, o] of [["plein", { titre: "Vendeur 35h" }], ["plein", { type: "Full-time" }], ["partiel", { titre: "Vendeur 24h" }], ["partiel", { type: "Temps partiel" }],
  ["partiel", { titre: "Caissier 80 %" }], ["", { type: "CDI temps plein", description: "4/5e possible" }], ["", { titre: "Assistant 24h/35h" }]]) {
  if (horaire(o) !== attendu) { faux++; console.log(`RATÉ ${JSON.stringify(o)} : attendu "${attendu}", lu "${horaire(o)}"`); }
}
assert.equal(faux, 0, `${faux} formulation(s) mal lue(s)`);
console.log(`Temps plein / partiel : ${CAS.length + 7} formulations lues comme prévu`);
