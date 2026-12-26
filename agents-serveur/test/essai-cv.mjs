// CV adapté (index.html, tailorCV) et annonce en anglais (annonceEn) : les fonctions de l'appli, chargées telles quelles.
// L'en-tête n'est jamais modifié ni supprimé (sauf « CV » seul et les mentions personnelles) ; titre et profil sont ajoutés.
import fs from "node:fs";
import assert from "node:assert/strict";

const s = fs.readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const bloc = (de, a) => { const i = s.indexOf(de), j = s.indexOf(a, i); assert.ok(i >= 0 && j > i, "repère introuvable : " + de); return s.slice(i, j); };
const normTxt = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const state = { profil: {} };
const { tailorCV, annonceEn } = new Function("normTxt", "state", bloc("const CV_RUB1", "/* Ce qu'on sait de la société") + bloc("function annonceEn(", "/* Ce qui part au recruteur") + "return { tailorCV, annonceEn };")(normTxt, state);

const T = "Assistante administrative", P = "Profil adapté à cette offre.";
const EXP = "EXPÉRIENCE\nSecrétaire · 2001 - 2020\nAccueil et courrier.";
// [nom du cas, nom de la fiche, CV, lignes qui doivent rester telles quelles, textes qui doivent disparaître, textes gardés]
const CAS = [
  ["nom sur 2 lignes", "Emma Blanc", "EMMA\nBLANC\nGraphiste\n06 12 34 56 78\nemma@mail.fr\nLyon\n" + EXP, ["EMMA", "BLANC", "Graphiste", "06 12 34 56 78", "emma@mail.fr", "Lyon"]],
  ["nom + métier sur la 2e ligne", "Romain Le Gall", "ROMAIN\nLE GALL Graphiste indépendant\n06 11 22 33 44 · romain@exemple.fr\nNantes\nE X P\n" + EXP, ["ROMAIN", "LE GALL Graphiste indépendant", "06 11 22 33 44 · romain@exemple.fr", "Nantes"]],
  ["Curriculum vitae + Madame", "Sylvie Martin", "CURRICULUM VITAE\nMadame Sylvie MARTIN\nNée le 14 mars 1965 (61 ans) - mariée, 2 enfants\n12 avenue Borriglione, 06100 Nice\nTél : 06 12 34 56 78 - sylvie@mail.fr\n" + EXP, ["Madame Sylvie MARTIN", "12 avenue Borriglione, 06100 Nice", "Tél : 06 12 34 56 78 - sylvie@mail.fr"], ["CURRICULUM", "Née le", "61 ans", "mariée", "enfants"]],
  ["ville seule en 2e ligne", "Emma Blanc", "Emma Blanc\nLyon\nemma@mail.fr\nFORMATION\nBAC", ["Emma Blanc", "Lyon", "emma@mail.fr"]],
  ["résidence sans numéro", "Jean Petit", "Jean Petit\nRésidence Les Pins, bât B\njean@mail.fr\n\nCOMPÉTENCES\nWord", ["Jean Petit", "Résidence Les Pins, bât B", "jean@mail.fr"]],
  ["contacts sur une ligne", "Aïcha Benali", "Aïcha Benali\nAide-soignante\nNice · 06 00 00 00 00 · aicha@mail.fr · Permis B\nProfil\nAncien profil.\n" + EXP, ["Aïcha Benali", "Aide-soignante", "Nice · 06 00 00 00 00 · aicha@mail.fr · Permis B"], ["Ancien profil."]],
  ["CV anglais", "John Smith", "John Smith\nOffice assistant\nDate of birth: March 3, 1990\nNationality: British (native English speaker)\njohn@mail.com\nPROFESSIONAL EXPERIENCE\nClerk · 2012 - 2020", ["John Smith", "Office assistant", "john@mail.com", "native English speaker"], ["Date of birth", "1990", "British"]],
  ["sans rubrique", "Paul Durand", "Paul Durand\nPlombier\n10 rue des Lilas\n69000 Lyon\n06 12 12 12 12\npaul@mail.fr\nJ'ai travaillé dix ans chez Durand et fils.", ["Paul Durand", "Plombier", "10 rue des Lilas", "69000 Lyon", "06 12 12 12 12", "paul@mail.fr"]],
  ["nom absent du CV", "Nora Haddad", "Vendeuse\n06 55 55 55 55\nnora.haddad@mail.fr\n" + EXP, ["Nora Haddad", "Vendeuse", "06 55 55 55 55", "nora.haddad@mail.fr"]],
  ["bloc informations personnelles", "Marc Roux", "Marc Roux\nMaçon\nmarc@mail.fr\nFORMATION\nCAP\nINFORMATIONS PERSONNELLES\nNé le 2 mai 1970\nNationalité française\nMarié, trois enfants\nÂge : 56 ans\nPermis B\nLOISIRS\nPêche", ["Marc Roux", "Maçon", "marc@mail.fr", "Permis B", "Pêche"], ["Né le", "Nationalité", "Marié", "56 ans"]],
  ["mission gardée dans l'expérience", "Léa Morel", "Léa Morel\nAssistante sociale\nCélibataire, 34 ans\nlea@mail.fr\nEXPÉRIENCES PROFESSIONNELLES\n• Situation familiale des bénéficiaires : évaluation et suivi\nMarié\n2 enfants\n2 ans d'expérience", ["Léa Morel", "Assistante sociale", "lea@mail.fr", "• Situation familiale des bénéficiaires : évaluation et suivi", "Marié", "2 enfants", "2 ans d'expérience"], ["Célibataire", "34 ans"]],
  ["nationalité et langue", "Li Wei", "Li Wei\nTraductrice\nNationalité : chinoise (chinois langue maternelle)\nPacsée, 1 enfant\nli@mail.fr\nLANGUES\nAnglais courant", ["Li Wei", "Traductrice", "chinois langue maternelle", "li@mail.fr", "Anglais courant"], ["Nationalité", "Pacsée"]],
  ["état civil avant la 1re rubrique", "Sam Noir", "Sam Noir\nCuisinier\nÉtat civil\nNé(e) le 1er juin 1988\nMarié(e)\nsam@mail.fr\n" + EXP, ["Sam Noir", "Cuisinier", "sam@mail.fr"], ["1988", "Marié"]],
  ["nom en colonnes, sans contact en haut", "Romain Le Gall", "ROMAIN\nLE GALL\nGraphiste\n" + EXP + "\nLANGUES\nAnglais", ["ROMAIN", "LE GALL", "Graphiste"]],
  ["CV seul et métier au-dessus du nom", "Sylvie Martin", "CV\nAide à domicile\nSylvie MARTIN, 61 ans, célibataire, nationalité française\nsylvie@mail.fr\nMon profil\nTexte.", ["Aide à domicile", "Sylvie MARTIN", "sylvie@mail.fr"], ["61 ans", "célibataire", "nationalité"]],
  ["profil en minuscules et rubrique mixte", "Zoé Lin", "Zoé Lin\nBoulangère\nzoe@mail.fr\nPROFIL\nVieux texte.\nINFORMATIQUE ET LANGUES\nWord", ["Zoé Lin", "Boulangère", "zoe@mail.fr", "Word"], ["Vieux texte."]],
  ["étudiant", "Tom Ray", "Tom Ray\nÉlève ingénieur\nRecherche une alternance de 12 mois à partir de septembre 2027\ntom@mail.fr\nFORMATION\nINSA", ["Tom Ray", "Élève ingénieur", "Recherche une alternance de 12 mois à partir de septembre 2027", "tom@mail.fr"]],
];
for (const [nom, fiche, cv, gardes, partis = []] of CAS) {
  state.profil = { nom: fiche };
  const r = tailorCV(cv, T, P), L = r.split("\n");
  for (const g of gardes) assert.ok(r.includes(g), `${nom} : « ${g} » a disparu\n${r}`);
  for (const p of partis) assert.ok(!r.includes(p), `${nom} : « ${p} » devrait être retiré\n${r}`);
  assert.equal(L.filter((l) => l.includes(T)).length, 1, `${nom} : titre une fois\n${r}`);
  assert.ok(r.includes(P), `${nom} : profil adapté\n${r}`);
  for (const mot of fiche.split(" ")) assert.ok(normTxt(r.replace(/\S*@\S*/g, "")).includes(normTxt(mot)), `${nom} : nom « ${mot} »\n${r}`);
}
// le titre déjà écrit dans l'en-tête n'est pas répété
state.profil = { nom: "Emma Blanc" };
assert.equal(tailorCV("Emma Blanc\n" + T + "\nemma@mail.fr\n" + EXP, T, P).split(T).length, 2);

/* Annonce en anglais */
const en = (d) => annonceEn({ description: d });
assert.equal(en("We are a small design studio looking for a Graphic Designer. Fluent English required. Please include your portfolio with the application, we review every one of them."), true);
assert.equal(en("We are looking for a warehouse operator. You will pick and pack orders."), true);
assert.equal(en("Join our team and help us with the daily work of the shop."), true);
assert.equal(en("Nous recherchons un graphiste pour notre studio. Anglais courant exigé (Fluent English required). Vous travaillerez avec les équipes marketing."), false);
assert.equal(en("Poste de Sales Manager au sein de notre équipe. Vous êtes à l'aise avec les outils CRM et le marketing digital."), false);
assert.equal(en("Chargé de communication : réseaux sociaux, community management, reporting. CDI à Lyon."), false);
assert.equal(annonceEn({ description: "We are looking for you.", langue: "fr" }), false);
/* Lignes coupées recollées (accueil.js), mais jamais une liste de mots courts sans puces */
const a = fs.readFileSync(new URL("../../accueil.js", import.meta.url), "utf8");
const recoller = new Function(a.slice(a.indexOf("const court = (l)"), a.indexOf("const TITRES =", a.indexOf("const court = (l)"))) + "return recoller;")();
const liste = "Secrétariat, accueil des visiteurs, classement et\narchivage\nexcel\nword";
assert.equal(recoller(liste), liste);
assert.equal(recoller("Agenda du directeur, organisation des réunions et\nfacturation.\nFORMATION"), "Agenda du directeur, organisation des réunions et facturation.\nFORMATION");

console.log(`✓ essai-cv : ${CAS.length} CV adaptés et langue des annonces`);
