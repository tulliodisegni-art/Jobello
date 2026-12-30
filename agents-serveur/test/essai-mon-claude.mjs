// Essai sans réseau : « Mon Claude postule » (mon-claude-regles.js). Le risque à écarter : une candidature envoyée deux fois,
// ou envoyée alors que la personne a dit stop. Données inventées.
import assert from "node:assert/strict";
import fs from "node:fs";
import { SANS_ROBOT, arret, avantEnvoi, bloquee, doublon, envoyee, etat, exclue, jugerPage, pasSur, peutNoter, prise } from "../../mon-claude-regles.js";
import { SANS_ROBOT as EXT } from "../../extension-chrome/page.js";

const J = "2026-12-30", T1 = "2026-12-30T10:00:00.000Z", T2 = "2026-12-30T10:05:00.000Z", T3 = "2026-12-30T11:00:00.000Z";
const F = [{ type: "cv", nom: "CV.pdf", url: "x" }];
const c = (id, envoi = {}, plus = {}) => ({ id, entreprise: "Acme " + id, poste: "Ingénieur", lien: "https://acme.fr/offre/" + id, statut: "a_envoyer", ...plus, envoi: { statut: "bloquee", action: "navigateur", agent: "coachplus", consigne: "…", fichiers: F, ...envoi } });

assert.equal(String(SANS_ROBOT), String(EXT), "même liste de sites interdits que l'extension");
for (const action of ["claude", "navigateur", "connexion", "compte", "inscription"]) assert.equal(etat(c("a", { action }), []), "prete");
for (const [e, p] of [[{ statut: "valide" }], [{ statut: "en_cours", par: "chrome" }], [{ statut: "pause" }], [{ statut: "envoyee" }], [{ action: "main" }], [{ parToi: true }], [{ fichiers: [] }], [{ consigne: "" }], [{ etat: "pas_sur" }],
  [{ raison: "Tu avais déjà postulé à cette offre : rien de nouveau n'est parti." }], [{}, { decision: "pause" }], [{}, { sansEnvoi: true }], [{}, { statut: "abandon" }], [{}, { lien: "https://fr.indeed.com/viewjob?jk=1" }], [{}, { lien: "" }], [{}, { lien: "http://acme.fr/1" }]])
  assert.equal(etat(c("a", e, p), []), "", JSON.stringify([e, p]));
console.log("✓ Seules les candidatures prêtes et permises sont proposées");

// prise : invisible pour le serveur (« valide ») et l'extension (« bloquee » + « navigateur »)
const p = { ...c("a"), ...prise(c("a"), T1) };
assert.equal(p.envoi.statut, "en_cours"); assert.equal(p.envoi.par, "claude"); assert.notEqual(p.envoi.agent, "coachplus", "le serveur la remettrait en file après 45 minutes");
assert.ok(peutNoter(p, false)); assert.equal(peutNoter(c("a", { statut: "pause" }), false), false); assert.equal(etat(p, [p]), "encours");
// même offre par le lien, ou même entreprise et même poste
for (const x of [c("b", { statut: "en_cours" }, { lien: c("a").lien }), c("b", { statut: "valide" }, { lien: c("a").lien }), c("b", {}, { statut: "refus", dateEnvoi: J, entreprise: "ACME A", lien: "https://autre.fr/2" })]) { assert.ok(doublon(c("a"), [c("a"), x])); assert.equal(etat(c("a"), [c("a"), x]), ""); }
assert.equal(doublon(c("a"), [c("a"), c("b", { statut: "envoyee" }, { statut: "envoyee", dateEnvoi: J })]), null);
assert.equal(doublon(c("a", {}, { lien: "https://s.fr/o?id=1" }), [c("b", { statut: "valide" }, { lien: "https://s.fr/o?id=2" })]), null);
console.log("✓ Jamais deux fois la même offre");

// dernière vérification
assert.ok(avantEnvoi(p, T1, {}, T2).patch);
for (const [x, d, pr] of [[p, T2, {}], [{ ...p, decision: "pause" }, T1, {}], [{ ...p, envoi: { ...p.envoi, statut: "pause" } }, T1, {}], [{ ...p, statut: "envoyee" }, T1, {}], [p, T1, { recherche: { mode: "pause" } }], [p, T1, { accordIA: { ok: false } }], [p, T1, { coachplus: { envoisAuto: false } }], [null, T1, {}]]) assert.ok(avantEnvoi(x, d, pr, T2).stop);
assert.equal(arret({ accordIA: { ok: true } }), "");
const v = { ...p, ...avantEnvoi(p, T1, {}, T2).patch };
assert.ok(pasSur(v.envoi), "après l'OK, un arrêt net laisse « à vérifier »");
const b2 = { ...v, ...bloquee(v, "autre", J, T3) };
assert.ok(pasSur(b2.envoi)); assert.equal(etat(b2, [b2]), ""); assert.match(b2.envoi.raison, /peut-être déjà partie/);
console.log("✓ Pause, arrêt ou doute : rien ne part, rien n'est refait");

const ok = { ...v, ...envoyee(v, J, T3) };
assert.equal(ok.statut, "envoyee"); assert.equal(ok.envoi.agent, "coachplus"); assert.equal(b2.envoi.agent, "coachplus"); assert.equal(ok.prochaineRelance, "2027-01-06"); assert.equal(pasSur(ok.envoi), false);
const b1 = { ...p, ...bloquee(p, "connexion", J, T3) };
assert.equal(etat(b1, [b1]), "retour"); assert.equal(etat({ ...b1, envoi: { ...b1.envoi, relanceLe: "2026-12-30T12:00:00.000Z" } }, [b1]), "prete");
assert.ok(exclue({ fiche: { jamaisContacter: "Acme, Autre" } }, c("a"))); assert.ok(exclue({ fiche: { eviter: "pas Acme A" } }, c("a"))); assert.equal(exclue({ fiche: { jamaisContacter: "aucune", eviter: "nuit" } }, c("a")), false);
console.log("✓ Envoyée, bloquée, relancée par la personne, entreprise exclue");

// la page ouverte est-elle l'offre choisie ? (Safran, 30/12/2026)
const O = { poste: "Ingénieur Conception Mécanique H/F", entreprise: "Safran", ville: "Moissy-Cramayel (77)", contrat: "CDI" }, P = { fiche: { contrats: ["CDI"], experience: "3 à 5 ans" } };
const lu = (plus) => ({ meme: "oui", titre: "Ingénieur conception mécanique F/H", lieu: "Réau (77)", contrat: "CDI", ans: "3", ...plus });
const juge = (plus, o = {}, p = P) => jugerPage({ ...O, ...o }, lu(plus), p);
for (const [plus, o] of [[{}], [{ lieu: "" }], [{ lieu: "France" }], [{ lieu: "77550 Moissy-Cramayel" }], [{ lieu: "Moissy Cramayel" }], [{ contrat: "" }], [{ contrat: "Permanent" }], [{ contrat: "Durée indéterminée" }], [{ ans: "5" }], [{ lieu: "Paris 13e" }, { ville: "Paris" }], [{ lieu: "Massy (91)" }, { ville: "Île-de-France" }], [{ lieu: "La Défense" }, { ville: "La Défense (92)" }], [{}, { contrat: "Non précisé" }]]) assert.deepEqual(juge(plus, o), {}, JSON.stringify([plus, o]));
for (const [plus, o] of [[{ lieu: "Châteaufort (78)" }], [{ lieu: "Châteaufort" }], [{ lieu: "78117 Châteaufort" }], [{ ans: "6" }], [{ contrat: "CDD" }], [{ contrat: "Stage" }], [{ contrat: "CDD de 6 mois" }, { contrat: "Non précisé" }], [{ meme: "non" }], [{ meme: "incertain" }], [{ titre: "Acheteur projets industriels" }]]) assert.ok(juge(plus, o).stop, JSON.stringify([plus, o]));
for (const plus of [{ meme: "" }, { titre: " " }, { ans: "" }, { ans: "cinq" }]) assert.ok(juge(plus).manque);
assert.deepEqual(juge({ ans: "12", contrat: "CDD" }, { contrat: "" }, {}), {}, "sans fiche, rien à opposer");
const b3 = bloquee(p, "offre", J, T3, juge({ lieu: "Châteaufort (78)" }).stop);
assert.match(b3.envoi.raison, /Châteaufort/); assert.equal(b3.envoi.etat, "pas_parti"); assert.equal(etat({ ...p, ...b3 }, []), "", "une mauvaise offre n'est pas reproposée à Claude");
console.log("✓ Mauvais lieu, contrat, poste ou expérience : arrêt avant de remplir");

const www = fs.readFileSync(new URL("../../scripts/build_www.mjs", import.meta.url), "utf8");
for (const f of ["mon-claude.html", "mon-claude.js", "mon-claude-regles.js"]) assert.ok(www.includes(`"${f}"`), f + " hors de l'appli des stores");
