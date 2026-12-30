// « Il faut suivre la fiche » (30/12/2026) : ce qui ne va pas avec la fiche n'est pas proposé, et ne part pas tout seul.
import assert from "node:assert/strict";
import fs from "node:fs";
import { horsFiche, villeOffre, salaireAn } from "../src/fiche.mjs";
import { stageEnTrop } from "../src/exclusions.mjs";
import { controlerAvantEnvoi } from "../src/controles.mjs";

const KM = { "Le Plessis-Robinson": 16, Massy: 22, ECHIROLLES: 480, Toulouse: 590, Vincennes: 0 };
const distance = async (a, b) => (a === b ? 0 : KM[b] ?? null);
const profil = { fiche: { contrats: ["CDI"], ville: "Vincennes", typeEntreprise: "jamais" }, prestataires: "non", salaire: "45 000 € brut / an", conditions: { trajetMax: "40 min à 1 h" } };
const juge = (c, p = profil) => horsFiche(p, c, { distance });

// tri : l'intitulé suffit, même sans type (offres lues sur le site d'un employeur)
for (const [titre, type, trop] of [["Stage - Ingénieur Conception électrique (H/F)", "", true], ["Ingénieur Processus/Qualité F/H  - CDD", "", true], ["Ingénieur Essais F/H", "", false], ["CDI - Ingénieur Conception", "", false],
  ["Ingénieur", "Stage, 6 mois", true], ["Ingénieur", "Non précisé (probablement CDI)", false], ["Ingénieur apprentissage automatique", "", false], ["Ingénieur", "CDD ou CDI", false]])
  assert.equal(stageEnTrop(profil, { titre, type }), trop, titre + " / " + type);
assert.equal(stageEnTrop({ fiche: { contrats: ["Stage"] } }, { titre: "Stage mécanique" }), false, "stage voulu");
assert.equal(stageEnTrop({ fiche: { contrats: [] } }, { titre: "Ingénieur CDD" }), false, "rien de coché : un CDD reste proposé");

assert.equal(villeOffre("France, ECHIROLLES"), "ECHIROLLES"); assert.equal(villeOffre("Toulouse Area"), "Toulouse"); assert.equal(villeOffre("Le Plessis-Robinson (92)"), "Le Plessis-Robinson");
for (const v of ["2 Locations", "Île-de-France", "Télétravail", "France", ""]) assert.equal(villeOffre(v), "", v);
assert.deepEqual(["45 000 € brut / an", "38-42 k€", "2 500 € par mois", "15 €/heure", "selon profil"].map(salaireAn), [45000, 42000, 0, 0, 0]);

assert.equal(await juge({ poste: "Ingénieur Essais - Missile Air Défense F/H", contrat: "CDI", ville: "Le Plessis-Robinson (92)", salaire: "" }), "", "MBDA convient");
assert.match(await juge({ poste: "Ingénieur Conception", contrat: "Stage, 6 mois, à partir de février 2027", ville: "Massy" }), /^Contrat : stage, alors que ta fiche demande CDI/);
assert.match(await juge({ poste: "Ingénieur", contrat: "CDI", ville: "Toulouse Area" }), /^Lieu : Toulouse est à 590 km/);
assert.match(await juge({ poste: "Ingénieur", contrat: "CDI", ville: "Massy", salaire: "38-42 k€" }), /^Salaire : 42 k€/);
assert.match(await juge({ poste: "Ingénieur", contrat: "CDI", ville: "Massy", mode: "prestataire" }), /prestation/);
for (const c of [{ contrat: "", ville: "Introuvable" }, { contrat: "Non précisé", ville: "Île-de-France" }, { contrat: "CDI", ville: "Massy", salaire: "42-48 k€" }]) assert.equal(await juge({ poste: "Ingénieur", ...c }), "", "inconnu ou bon : ne bloque pas " + JSON.stringify(c));
assert.equal(await juge({ poste: "Ingénieur", contrat: "CDI", ville: "Toulouse" }, { ...profil, conditions: { ...profil.conditions, rayonKm: 0 } }), "", "toute la France choisie");
assert.equal(await juge({ poste: "Ingénieur", contrat: "CDI", ville: "Toulouse" }, { fiche: { ville: "Vincennes" } }), "", "aucun trajet dit : la distance ne bloque pas");

// juste avant l'envoi : en pause avec la raison ; « Reprendre » (parMain) passe
const faux = (tables) => ({ from: () => { const q = { v: {} }; const r = new Proxy(q, { get: (_, k) => k === "then" ? undefined : k === "maybeSingle" ? async () => ({ data: tables[q.v.path] ? { data: tables[q.v.path] } : null, error: null }) : (a, b) => { if (k === "eq") q.v[a] = b; return r; } }); return r; } });
for (const [parMain, part] of [[false, false], [true, true]]) {
  const finis = [], c = { poste: "Stage - Ingénieur", contrat: "Stage, 6 mois", entreprise: "Acme", lien: "https://employeur.fr/x", envoi: { statut: "en_cours", parMain } };
  const r = await controlerAvantEnvoi({ sb: faux({ "profil/main": profil }), cp: { rpc: async (n, a) => { finis.push(a); return {}; } }, envoi_id: 1, owner: "o", path: "candidatures/c1", c, dir: { fin: async () => {} } }).catch((e) => ({ erreur: e.message }));
  if (!part) { assert.equal(r, null); assert.deepEqual([finis[0].p_patch.envoi.statut, finis[0].p_patch.envoi.horsFiche], ["pause", true]); assert.match(finis[0].p_patch.envoi.raison, /stage/); }
  else assert.ok(!finis.some((x) => x.p_patch?.envoi?.horsFiche), "demandé à la main : la fiche ne bloque plus");
}
// l'appli lit la ville comme il faut (même règle que le serveur) et prend le trajet de la fiche quand la distance n'est pas choisie
const page = fs.readFileSync(new URL("../../index.html", import.meta.url), "utf8"), bout = page.slice(page.indexOf("const PAS_UNE_VILLE"), page.indexOf("const homeLieu"));
const lieuDe = new Function(bout + "; return lieuDe;")();
assert.deepEqual(["France, ECHIROLLES", "Toulouse Area", "Paris 12e", "33 - Bordeaux", "92350 Le Plessis-Robinson", "Saint-Médard-en-Jalles - Issac"].map((v) => lieuDe(v)?.nom), ["ECHIROLLES", "Toulouse", "Paris", "Bordeaux", "Le Plessis-Robinson", "Saint-Médard-en-Jalles"]);
for (const v of ["2 Locations", "Île-de-France", "France", "Gironde"]) assert.equal(lieuDe(v), null, v);
const rayon = (conditions) => new Function("state", page.slice(page.indexOf("const RAYON_TRAJET"), page.indexOf("const GEO_KEY")) + "; return rayonKm();")({ profil: { conditions } });
assert.deepEqual([rayon({ trajetMax: "40 min à 1 h" }), rayon({ trajetMax: "40 min à 1 h", rayonKm: 0 }), rayon({ rayonKm: 50 }), rayon({})], [30, 0, 50, 0]);
console.log("✓ fiche : contrat, lieu, salaire et prestataires contrôlés au tri et juste avant l'envoi");
