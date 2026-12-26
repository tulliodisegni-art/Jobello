// Fonctions de l'appli, chargées telles quelles : avertissement au partage, salaire minimum, société lue dans un mail.
import fs from "node:fs";
import assert from "node:assert/strict";

const lire = (f) => fs.readFileSync(new URL("../../" + f, import.meta.url), "utf8");
const bloc = (s, de, a) => { const i = s.indexOf(de), j = s.indexOf(a, i); assert.ok(i >= 0 && j > i, "repère introuvable : " + de); return s.slice(i, j); };
const app = lire("index.html"), post = lire("postuler.js");
const normTxt = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const state = { profil: {} };

/* Avertissement au partage */
const aPrevenir = new Function("normTxt", "state", bloc(post, "function aPrevenir", "/* Entreprise exclue") + "return aPrevenir;")(normTxt, state);
const avis = (description, fiche = {}) => { state.profil = { titre: "Secrétaire", fiche: { faite: 1, eviter: "travail de nuit, démarchage, porte à porte", ...fiche } }; return aPrevenir({ titre: "Secrétaire", description }); };
for (const d of ["Pas de travail de nuit ni le week-end", "Aucun horaire de nuit", "Poste sans astreinte de nuit", "Jamais la nuit", "Table de nuit et chemise de nuit en rayon",
  "Pas de démarchage téléphonique", "Sans prospection ni démarchage", "Poste à temps plein ou temps partiel", "Temps partiel ou temps plein au choix", "Pas de temps partiel"]) assert.equal(avis(d), "", d);
assert.match(avis("Vous travaillez de jour ou de nuit"), /nuit/);
assert.match(avis("Sans diplôme, travail de nuit"), /travail de nuit/);
assert.match(avis("Sans permis et de nuit"), /nuit/);
assert.match(avis("Démarchage de clients en porte à porte"), /démarchage/);
assert.match(avis("Temps partiel possible"), /temps partiel/);
assert.match(avis("Contrat à temps plein", { tempsPartiel: true }), /temps plein/);
assert.equal(avis("Temps plein ou temps partiel", { tempsPartiel: true }), "");
// la négation ne porte que sur ce qui la suit tout de suite ; « temps plein ou partiel » ne prévient jamais
assert.match(avis("Sans expérience temps partiel"), /temps partiel/);
for (const d of ["Temps plein ou partiel", "Temps partiel ou complet", "Poste à temps plein/partiel", "CDI temps complet ou mi-temps"]) for (const tempsPartiel of [false, true]) assert.equal(avis(d, { tempsPartiel }), "", d);
assert.equal(avis("Pas d'horaires de nuit ni de démarchage"), "");

/* Salaire minimum */
const sal = new Function("window", "state", "proprio", bloc(app, "const kEur =", "const sousMinTag") + "return { sousMin, lireSalaire };")({}, state, () => false);
const sous = (min, offre) => { state.profil = { salaire: min }; return sal.sousMin({ salaire: offre }); };
for (const o of ["2 350 € brut par mois", "2550 €/mois", "2 600 € mensuel", "28 k€ brut / an", "30 000 € à 32 000 €"]) assert.equal(sous("2800 € brut par mois", o), true, o);
for (const o of ["3 000 € brut par mois", "35 000 € sur 13 mois", "34-38 k€", "", "N/A", "12,50 € de l'heure", "150 € par jour"]) assert.equal(sous("2800 € brut par mois", o), false, o);
assert.equal(sous("2800", "2 350 € par mois"), true);
assert.equal(sous("45 k€", "3 000 € brut par mois"), true);
assert.equal(sous("30 000 € brut par an", "2 600 € brut par mois"), false);
assert.equal(sous("1 900 € net par mois", "2 100 € brut par mois"), true); // 1 900 net, environ 2 436 brut
// « sur 13 mois » : treize mois comptés
assert.equal(sal.lireSalaire("2 500 € par mois sur 13 mois").an, 32.5);
assert.equal(sal.lireSalaire("2000 € brut + 13e mois").an, 26);
assert.equal(sal.lireSalaire("35 000 € sur 13 mois").an, 35);
assert.equal(sous("32 000 € brut par an", "2 500 € par mois sur 13 mois"), false);

/* Société lue dans un mail */
const noms = ["pasUneSociete", "societeDuMail", "rattacherMail", "mailChanges"];
const mail = new Function("normTxt", "state", "window", "isRelay", "todayISO", "fmt", "hFr", "jourMois", bloc(app, "/* Domaines de messagerie personnelle", "function drawMailResult") + "return {" + noms + "};")(normTxt, state, {
  JB_PLATEFORMES: JSON.parse("[" + bloc(lire("plateformes.js"), "  {\"id\"", "\n];") + "]") }, (m) => /indeed|linkedin|noreply|no-reply/i.test(m), () => "2026-12-26", (d) => d, (h) => h, (d) => d);
const soc = mail.societeDuMail;
state.cands = [];
state.profil = { nom: "Sylvie Martin" };
const s = (entreprise, emailExpediteur, texte, expediteur = "") => soc({ entreprise, emailExpediteur, texte, expediteur });
for (const [e, m, t, x] of [["Jean Dupont", "x@gmail.com", "Cordialement,\nJean Dupont"], ["Madame Durand", "d.durand@gmail.com", "Cordialement\nMadame Durand"], ["Sylvie Martin", "rh@acme.fr", "Bonjour Sylvie Martin,"],
  ["Julie Moreau", "julie.moreau@acme.fr", "Julie Moreau", "Julie Moreau, RH"], ["Meteojob", "x@meteojob.com", "Meteojob"], ["Monster", "x@monster.fr", "Monster"], ["Workday", "acme@myworkday.com", "Workday"], ["Taleez", "x@taleez.com", "Taleez"],
  ["SmartRecruiters", "x@smartrecruiters.com", "SmartRecruiters"], ["Pôle emploi", "a@pole-emploi.fr", "Pôle emploi"], ["France Travail", "a@francetravail.fr", "France Travail"], ["Indeed Apply", "x@indeedemail.com", "Indeed Apply"],
  ["Jooble", "x@jooble.org", "Jooble"], ["Teamtailor", "x@teamtailor.com", "Teamtailor"], ["Lever", "x@lever.co", "Lever"]]) assert.equal(s(e, m, t, x), "", e + " " + m);
for (const [e, m, t, x] of [["Acme", "x@gmail.com", "Cordialement,\nPaul\nAcme"], ["Clinique Saint-Antoine", "rh@clinique-saintantoine.fr", "x", "Service RH"], ["CHU de Nice", "rh@chu-nice.fr", "CHU de Nice"],
  ["Boulangerie Martin", "a@orange.fr", "Cordialement\nBoulangerie Martin"], ["Adecco", "x@adecco.fr", "Adecco"], ["Geodis", "rh@geodis.com", "x", "Geodis"]]) assert.equal(s(e, m, t, x), e, e);

// revérification 16 : de vraies sociétés ne sont plus effacées
const refusee = (entreprise, emailExpediteur = "", expediteur = "") => mail.pasUneSociete({ entreprise, emailExpediteur, expediteur });
for (const [e, m, x] of [["Société Générale", "ne-pas-repondre@myworkday.com", "Société Générale"], ["Leroy Merlin", "", "Leroy Merlin"], ["Leroy Merlin", "notifications@indeedemail.com", "Leroy Merlin"],
  ["Leroy Merlin", "no-reply@smartrecruiters.com", "Leroy Merlin"], ["Leroy Merlin", "julie@gmail.com", "Julie"], ["La Poste", "noreply@taleez.com", "La Poste"], ["Louis Vuitton", "x@lvmh.com", "Louis Vuitton"], ["Yves Rocher", "", "Yves Rocher"],
  ["La Banque Postale", "", "La Banque Postale"], ["Orange", "x@orange.com", "Orange"], ["Free", "rh@free.fr", "Free"], ["Saint Gobain", "x@gmail.com", ""], ["Saint Gobain", "x@gmail.com", "Saint Gobain RH"], ["EY", "rh@ey.com", "EY"],
  ["Indeed Formation Conseil", "x@ifc.fr", ""]]) assert.equal(refusee(e, m, x), false, e + " " + m);
for (const [e, m, x] of [["Jean Dupont", "x@gmail.com", "Jean Dupont"], ["Julie Moreau", "julie.moreau@free.fr", "Julie Moreau"], ["Karim Haddad", "k.h@hotmail.fr", "Karim Haddad"], ["Indeed", "x@indeed.com", "Indeed"], ["LinkedIn", "", "LinkedIn"], ["Welcome to the Jungle", "x@wttj.co", ""]]) assert.equal(refusee(e, m, x), true, e + " " + m);
// refus « Société Générale » via @myworkday.com : rangé sur la candidature envoyée, pas de nouvelle fiche, refus appliqué
for (const m of ["ne-pas-repondre@myworkday.com", "societegenerale@myworkday.com", "x@gmail.com"]) {
  state.cands = [{ id: "sg", entreprise: "Société Générale", statut: "envoyee", historique: [] }, { id: "d", entreprise: "Disney", statut: "envoyee" }];
  const r = mail.rattacherMail({ type: "refus", entreprise: "Société Générale", emailExpediteur: m, expediteur: "Société Générale", match: "" });
  assert.equal(r.entreprise, "Société Générale"); assert.equal(r.match, "sg");
  assert.ok(mail.mailChanges(state.cands[0], r).some(([k, v]) => k === "statut" && v === "refus"), m);
}
// « EY » ne se range pas sur « Disney »
assert.equal(mail.rattacherMail({ entreprise: "EY", emailExpediteur: "rh@ey.com", match: "" }).match, "");
// offre d'embauche : salaire et date limite rangés dans la fiche
const off = mail.mailChanges({ entreprise: "Mazars", statut: "entretien" }, { type: "offre", salaire: "44 000 € brut par an", dateLimite: "2027-01-29", dateMail: "2026-12-26" }).find((x) => x[0] === "offre");
assert.deepEqual(off[1], { salaire: "44 000 € brut par an", limite: "2027-01-29", date: "2026-12-26" });

/* « Où tu cherches » passe avant « Ta ville » pour la recherche */
const { villesDe, villeDe, regionDe } = await import("../src/veille.mjs");
const ines = { codePostal: "59000", ville: "Lille", fiche: { ville: "Lille (59)", villeRecherche: "Bordeaux (33), Toulouse" } };
assert.deepEqual(villesDe(ines), ["Bordeaux", "Toulouse"]); assert.equal(villeDe(ines), "Bordeaux"); assert.equal(regionDe(ines), "na");
assert.deepEqual(villesDe({ fiche: { ville: "Lille (59)" } }), ["Lille"]);

console.log("✓ essai-avis : avertissement au partage, salaire minimum, société du mail");
