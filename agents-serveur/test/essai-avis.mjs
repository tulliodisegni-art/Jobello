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

/* 26/12/2026, revérification 18 : intitulés, société lue, titre partagé, trous, villes, relance sans société */
const CV_METIERS = new Function(bloc(app, "const CV_METIERS", "function cvEstMetier") + "return CV_METIERS;")();
const BV = (s) => bloc(s, "// villes : début", "// villes : fin");
for (const f of ["agents-serveur/src/chercheur.mjs", "supabase/functions/offres/index.ts"]) assert.equal(BV(lire(f)), BV(app), f + " : découpe des villes différente");
const { villesEcrites, estZone } = new Function(BV(app) + "return { villesEcrites, estZone };")();
for (const [t, v] of [["Lot et Garonne", []], ["Lot-et-Garonne, Agen", ["Agen"]], ["Seine et Marne", []], ["Maine et Loire ou Angers", ["Angers"]], ["Ille et Vilaine et Rennes", ["Rennes"]], ["Saône et Loire", []],
  ["Tarn et Garonne; Loir et Cher; Eure et Loir", []], ["Indre et Loire / Meurthe et Moselle / Seine et Oise", []], ["Gironde", []], ["Bretagne, Occitanie", []], ["autour de Nantes", ["Nantes"]], ["Nantes et alentours", ["Nantes"]],
  ["Lyon et Grenoble", ["Lyon", "Grenoble"]], ["les alentours de Lille", ["Lille"]], ["Bordeaux (33), Toulouse ou Pau", ["Bordeaux", "Toulouse", "Pau"]], ["Vienne", ["Vienne"]]]) assert.deepEqual(villesEcrites(t).villes, v, t);
assert.deepEqual(villesDe({ ville: "Lille", fiche: { villeRecherche: "Gironde" } }), []);
assert.deepEqual(villesDe({ ville: "Lille", fiche: { villeRecherche: "les alentours" } }), ["Lille"]);

// intitulés : le filtre « phrase SMS » ne vaut que pour la fiche, et laisse passer les vrais titres
const sms = new Function("state", "window", bloc(app, "/* 26/12/2026 : un intitulé écrit comme un SMS", "const estTechnique") + "return { posteEnPhrase, posteSur, intitulePropose, domaineSMS };")(state, {});
for (const t of ["Alternance - Marketing digital H/F", "Alternance BTS MCO", "Alternance BTS NDRC", "Apprentissage boulangerie", "Alternance Data Analyst", "Alternance Contrôle de gestion", "Alternance Ressources Humaines", "Alternance QHSE",
  "Alternance Achats", "Recherche et développement", "Recherche clinique", "Chargé de recherche de fonds", "Travail social", "Emploi à domicile", "Stage développeur web"]) assert.equal(sms.posteEnPhrase(t), false, t);
for (const t of ["jcherche alternance elec", "je recherche un emploi", "recherche un stage", "Recherche une alternance", "recherche d'emploi", "recherche de stage", "à la recherche d’un job", "cherche alternance", "Alternance", "un stage en compta", "CDI", "Travail"]) assert.equal(sms.posteEnPhrase(t), true, t);
assert.equal(sms.intitulePropose("Alternance Contrôle de gestion H", "", ""), "Alternance Contrôle de gestion H"); // non reconnu : texte saisi, pas vide
assert.equal(sms.intitulePropose("jcherche alternance elec", "", ""), "Électricien en alternance");

// le message rendu pour le poste d'une offre
const msg = new Function("state", "window", "genreMoi", "reconversion", "villeProfil", "piecesMsg", "annonceEn", "casseTitre", "metierProfil", "dispo", "tempsPartiel", "partielPct", "recoPhrase", "dePoste",
  bloc(app, "/* 26/12/2026 : un intitulé écrit comme un SMS", "const estTechnique") + bloc(app, "function candMessage(c) {", "const letterMetaFields") + "return { candMessage, letterObjet };")(
  state, {}, () => "", () => null, () => "", () => ({ cv: true, fr: "Mon CV est joint.", en: "" }), () => false, (x) => x, () => "Comptable", () => "", () => false, () => "", () => "", (x) => (/^[aeiouyéèêàâîôûh]/i.test(x) ? "d'" : "de ") + x);
state.profil = { nom: "Inès Martel", titre: "Comptable" };
const offre = { poste: "Alternance - Marketing digital H/F", entreprise: "Decathlon" };
assert.match(msg.candMessage(offre), /ma candidature au poste d'Alternance - Marketing digital H\/F chez Decathlon/);
assert.doesNotMatch(msg.candMessage(offre), /en comptabilité/);
assert.equal(msg.letterObjet(offre), "Candidature au poste d'Alternance - Marketing digital H/F");

// société lue dans un texte d'annonce collé
const psd = new Function("CV_METIERS", "normTxt", "state", "window", BV(app) + bloc(app, "/* société : dans le doute, vide", "const nonLueBox") + "return posteSocieteDuTexte;")(CV_METIERS, normTxt, state, { jbVilles: "Nantes,Lyon,Boulogne-Billancourt,Saint-Herblain" });
for (const l of ["Nantes", "Vendeur / Nantes", "Boulogne-Billancourt, Île-de-France", "Mission d'intérim", "Intérim", "CDI", "CDD", "Alternance", "Profil recherché", "Missions", "CACES 1 3 5", "Gironde", "Saint-Herblain"])
  assert.equal(psd("Vendeur\n" + l).entreprise, "", l);
assert.equal(psd("Vendeur\nDecathlon · Nantes").entreprise, "Decathlon");
assert.deepEqual(psd("Alternance - Comptable - Lyon"), { poste: "Alternance - Comptable", entreprise: "" });

// titre partagé en morceaux « - »
const outilsSoc = new Function("normTxt", "state", "window", BV(app) + bloc(app, "/* société : dans le doute, vide", "function posteSocieteDuTexte") + "return { pasSociete, nomEmployeur, DOMAINE, employeurConnu, employeurDevine };")(normTxt, state, {});
const lirePartage = new Function("CV_METIERS", "pasSociete", "nomEmployeur", "DOMAINE", "normTxt", "employeurConnu", "employeurDevine", bloc(post, "  function lirePartage(texte) {", "  // article de presse") + "return lirePartage;")(CV_METIERS, outilsSoc.pasSociete, outilsSoc.nomEmployeur, outilsSoc.DOMAINE, normTxt, outilsSoc.employeurConnu, outilsSoc.employeurDevine);
for (const [t, titre, entreprise] of [["Alternance - Comptable - Lyon (69)", "Alternance - Comptable", ""], ["SPIE - Electricien en alternance - Grenoble (38)", "Electricien en alternance", "SPIE"],
  ["Electricien en alternance - SPIE - Grenoble (38)", "Electricien en alternance", "SPIE"], ["Stage - Communication", "Stage - Communication", ""], ["Marketing digital - Chargé de communication", "Marketing digital - Chargé de communication", ""],
  ["Comptable - Mazars", "Comptable", "Mazars"]]) { const r = lirePartage(t); assert.deepEqual([r.titre, r.entreprise], [titre, entreprise], t); }

// crochets : seuls les gabarits de l'appli ou de l'IA bloquent
const TROU = new Function(bloc(app, "const TROU = ", "const TROU_DE") + "return TROU;")();
for (const t of ["[à compléter : tes créneaux]", "[à compléter : jour et heure]", "[horaire à compléter]", "[tes créneaux]", "[time to fill in]", "[day and time to fill in]", "[Votre nom]", "[Prénom]", "[date]", "[...]"]) assert.ok(TROU.test(t), t);
for (const t of ["Développeur web [H/F]", "Comptable [PDF]", "[F/H/X]", "[CDI]", "[Réf. 123]"]) assert.ok(!TROU.test(t), t);

// relance du serveur sans société : ni « chez votre société » ni « at your company »
const { texteRelance } = await import("../src/reponses.mjs");
for (const c of [{ poste: "Comptable" }, { poste: "Comptable", historique: [{ texte: "Relance" }] }, { poste: "Accountant", langue: "en" }])
  assert.doesNotMatch(texteRelance(c, { nom: "Inès" }), /chez|votre société|your company| at /);
console.log("✓ revérification 18");

/* 26/12/2026, revérification 19 : société dans le doute vide, vrais employeurs gardés, régions, gabarits */
const villesAccueil = bloc(lire("accueil.js"), "const VILLES = \"", "\".split").slice("const VILLES = \"".length).split(",");
const outils = new Function("CV_METIERS", "normTxt", "state", "window", BV(app) + bloc(app, "/* société : dans le doute, vide", "const nonLueBox") + "return { posteSocieteDuTexte, pasSociete, nomEmployeur, DOMAINE, employeurConnu, employeurDevine };")(CV_METIERS, normTxt, state, { jbVilles: villesAccueil });
state.profil = {};
const partage = new Function("CV_METIERS", "pasSociete", "nomEmployeur", "DOMAINE", "normTxt", "employeurConnu", "employeurDevine", bloc(post, "  function lirePartage(texte) {", "  // article de presse") + "return lirePartage;")(CV_METIERS, outils.pasSociete, outils.nomEmployeur, outils.DOMAINE, normTxt, outils.employeurConnu, outils.employeurDevine);
for (const t of ["Développeur web - Occitanie", "Comptable - Lot-et-Garonne", "Comptable - La Défense", "Vendeur - Saint-Herblain", "Comptable - Nanterre - 92000 Nanterre", "Comptable - job post", "Comptable - job offer", "NUIT - Infirmier", "Intérim - Infirmier",
  "Comptable - Paris 8e", "Comptable - 59000", "Comptable - Bordeaux et Lyon", "Comptable - Mi-temps", "Marketing digital - Chargé de communication", "Ressources Humaines - Assistante"]) assert.equal(partage(t).entreprise, "", t);
for (const [t, entreprise, titre] of [["Carrefour - Vendeur", "Carrefour", "Vendeur"], ["Saint Jean Hôpital - Infirmier", "Saint Jean Hôpital", "Infirmier"], ["SPIE - Electricien", "SPIE", "Electricien"], ["Comptable - Mazars", "Mazars", "Comptable"]])
  assert.deepEqual([partage(t).entreprise, partage(t).titre], [entreprise, titre], t);
for (const l of ["Bordeaux et Lyon", "La Défense", "Paris 8e", "Villefontaine", "Mi-temps", "Travail temporaire", "Anglais courant", "Bac +2", "Petite enfance", "Débutant accepté", "Prise de poste immédiate", "Postulez maintenant", "Pôle Emploi", "France Travail", "Saint-Herblain", "Occitanie"])
  assert.equal(outils.posteSocieteDuTexte("Vendeur\n" + l).entreprise, "", l);
for (const l of ["Saint-Maclou", "Saint Maclou", "Saint-Germain Primeurs", "Notre Dame Hôpital", "Temps des Cerises", "Marks & Spencer"])
  assert.equal(outils.posteSocieteDuTexte("Vendeur\n" + l).entreprise, l, l);
assert.deepEqual(outils.posteSocieteDuTexte("Carrefour - Vendeur"), { poste: "Vendeur", entreprise: "Carrefour" });
assert.deepEqual(outils.posteSocieteDuTexte("Saint Jean Hôpital - Infirmier"), { poste: "Infirmier", entreprise: "Saint Jean Hôpital" });
for (const [t, v] of [["en Bretagne", []], ["dans le Nord", []], ["Toute la France", []], ["partout en France", []], ["sa région", []], ["Lyon et sa région", ["Lyon"]], ["Le Mans", ["Le Mans"]], ["La Rochelle", ["La Rochelle"]]]) assert.deepEqual(villesEcrites(t).villes, v, t);
for (const t of ["[montant]", "[lien]", "[dates]", "[horaires]", "[Signature]"]) assert.ok(TROU.test(t), t);
for (const t of ["[H/F]", "[PDF]"]) assert.ok(!TROU.test(t), t);
console.log("✓ revérification 19");

/* 26/12/2026, revérification 20 : « A - B » : société seulement à côté d'un métier, et jamais un service, un niveau ou un mot d'annonce */
for (const t of ["Comptable - Bruz", "Comptable - Cesson-Sévigné", "Developer - Full Stack", "Marketing Manager - United Kingdom", "Manager - Retail", "Store Manager - Greater London", "Nurse - Night Shift", "Waiter - Summer Job",
  "Infirmier - Urgences", "Infirmier - Pédiatrie", "Technicien - Maintenance Industrielle", "Développeur - Java", "Ingénieur - Junior", "Ingénieur - Senior", "Comptable - Expérimenté", "Serveur - Extra", "Comptable - Fixe + Primes",
  "Chauffeur - Poids Lourd", "Comptable - Grand Ouest", "Urgences - Infirmier"]) {
  assert.equal(partage(t).entreprise, "", t);
  assert.equal(outils.posteSocieteDuTexte(t).entreprise, "", t);
}
for (const [t, entreprise, titre] of [["Lidl - Équipier polyvalent", "Lidl", "Équipier polyvalent"], ["La Poste - Facteur", "La Poste", "Facteur"], ["E.Leclerc - Caissier", "E.Leclerc", "Caissier"], ["O2 - Aide ménagère", "O2", "Aide ménagère"],
  ["3M - Technicien", "3M", "Technicien"], ["Auchan - Hôte de caisse", "Auchan", "Hôte de caisse"], ["Software Engineer - Google", "Google", "Software Engineer"], ["Comptable - KPMG - Rennes", "KPMG", "Comptable"], ["Infirmier - CHU de Rennes", "CHU de Rennes", "Infirmier"]]) {
  const r = partage(t); assert.deepEqual([r.entreprise, r.titre], [entreprise, titre], t);
  const x = outils.posteSocieteDuTexte(t); if (!t.endsWith("Rennes")) assert.deepEqual([x.entreprise, x.poste], [entreprise, titre], "collé : " + t);
}
console.log("✓ revérification 20");
