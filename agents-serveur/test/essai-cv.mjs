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
  ["nom sur 2 lignes", "Emma Blanc", "EMMA\nBLANC\nGraphiste\n06 12 34 56 78\nemma@mail.fr\nLyon\n" + EXP, ["EMMA", "BLANC", "06 12 34 56 78", "emma@mail.fr", "Lyon"], ["Graphiste"]],
  ["nom + métier sur la 2e ligne", "Romain Le Gall", "ROMAIN\nLE GALL Graphiste indépendant\n06 11 22 33 44 · romain@exemple.fr\nNantes\nE X P\n" + EXP, ["ROMAIN", "LE GALL Graphiste indépendant", "06 11 22 33 44 · romain@exemple.fr", "Nantes"]],
  ["Curriculum vitae + Madame", "Sylvie Martin", "CURRICULUM VITAE\nMadame Sylvie MARTIN\nNée le 14 mars 1965 (61 ans) - mariée, 2 enfants\n12 avenue Borriglione, 06100 Nice\nTél : 06 12 34 56 78 - sylvie@mail.fr\n" + EXP, ["Madame Sylvie MARTIN", "12 avenue Borriglione, 06100 Nice", "Tél : 06 12 34 56 78 - sylvie@mail.fr"], ["CURRICULUM", "Née le", "61 ans", "mariée", "enfants"]],
  ["ville seule en 2e ligne", "Emma Blanc", "Emma Blanc\nLyon\nemma@mail.fr\nFORMATION\nBAC", ["Emma Blanc", "Lyon", "emma@mail.fr"]],
  ["résidence sans numéro", "Jean Petit", "Jean Petit\nRésidence Les Pins, bât B\njean@mail.fr\n\nCOMPÉTENCES\nWord", ["Jean Petit", "Résidence Les Pins, bât B", "jean@mail.fr"]],
  ["contacts sur une ligne", "Aïcha Benali", "Aïcha Benali\nAide-soignante\nNice · 06 00 00 00 00 · aicha@mail.fr · Permis B\nProfil\nAncien profil.\n" + EXP, ["Aïcha Benali", "Nice · 06 00 00 00 00 · aicha@mail.fr · Permis B"], ["Ancien profil.", "Aide-soignante"]],
  ["CV anglais", "John Smith", "John Smith\nOffice assistant\nDate of birth: March 3, 1990\nNationality: British (native English speaker)\njohn@mail.com\nPROFESSIONAL EXPERIENCE\nClerk · 2012 - 2020", ["John Smith", "john@mail.com", "native English speaker"], ["Date of birth", "1990", "British", "Office assistant"]],
  ["sans rubrique", "Paul Durand", "Paul Durand\nPlombier\n10 rue des Lilas\n69000 Lyon\n06 12 12 12 12\npaul@mail.fr\nJ'ai travaillé dix ans chez Durand et fils.", ["Paul Durand", "10 rue des Lilas", "69000 Lyon", "06 12 12 12 12", "paul@mail.fr"]],
  ["nom absent du CV", "Nora Haddad", "Vendeuse\n06 55 55 55 55\nnora.haddad@mail.fr\n" + EXP, ["Nora Haddad", "Vendeuse", "06 55 55 55 55", "nora.haddad@mail.fr"]],
  ["bloc informations personnelles", "Marc Roux", "Marc Roux\nMaçon\nmarc@mail.fr\nFORMATION\nCAP\nINFORMATIONS PERSONNELLES\nNé le 2 mai 1970\nNationalité française\nMarié, trois enfants\nÂge : 56 ans\nPermis B\nLOISIRS\nPêche", ["Marc Roux", "marc@mail.fr", "Permis B", "Pêche"], ["Né le", "Nationalité", "Marié", "56 ans", "Maçon"]],
  ["mission gardée dans l'expérience", "Léa Morel", "Léa Morel\nAssistante sociale\nCélibataire, 34 ans\nlea@mail.fr\nEXPÉRIENCES PROFESSIONNELLES\n• Situation familiale des bénéficiaires : évaluation et suivi\nMarié\n2 enfants\n2 ans d'expérience", ["Léa Morel", "lea@mail.fr", "• Situation familiale des bénéficiaires : évaluation et suivi", "Marié", "2 enfants", "2 ans d'expérience"], ["Célibataire", "34 ans", "Assistante sociale"]],
  ["nationalité et langue", "Li Wei", "Li Wei\nTraductrice\nNationalité : chinoise (chinois langue maternelle)\nPacsée, 1 enfant\nli@mail.fr\nLANGUES\nAnglais courant", ["Li Wei", "chinois langue maternelle", "li@mail.fr", "Anglais courant"], ["Nationalité", "Pacsée", "Traductrice"]],
  ["état civil avant la 1re rubrique", "Sam Noir", "Sam Noir\nCuisinier\nÉtat civil\nNé(e) le 1er juin 1988\nMarié(e)\nsam@mail.fr\n" + EXP, ["Sam Noir", "sam@mail.fr"], ["1988", "Marié", "Cuisinier"]],
  ["nom en colonnes, sans contact en haut", "Romain Le Gall", "ROMAIN\nLE GALL\nGraphiste\n" + EXP + "\nLANGUES\nAnglais", ["ROMAIN", "LE GALL"], ["Graphiste"]],
  ["CV seul et métier au-dessus du nom", "Sylvie Martin", "CV\nAide à domicile\nSylvie MARTIN, 61 ans, célibataire, nationalité française\nsylvie@mail.fr\nMon profil\nTexte.", ["Aide à domicile", "Sylvie MARTIN", "sylvie@mail.fr"], ["61 ans", "célibataire", "nationalité"]],
  ["profil en minuscules et rubrique mixte", "Zoé Lin", "Zoé Lin\nBoulangère\nzoe@mail.fr\nPROFIL\nVieux texte.\nINFORMATIQUE ET LANGUES\nWord", ["Zoé Lin", "zoe@mail.fr", "Word"], ["Vieux texte.", "Boulangère"]],
  ["étudiant", "Tom Ray", "Tom Ray\nÉlève ingénieur\nRecherche une alternance de 12 mois à partir de septembre 2027\ntom@mail.fr\nFORMATION\nINSA", ["Tom Ray", "Recherche une alternance de 12 mois à partir de septembre 2027", "tom@mail.fr"], ["Élève ingénieur"]],
  // relecture 13 : naissance retirée partout, blocs « Infos perso » / « Divers », pièges du banc reverif13
  ["une ligne avec pipes et âge", "Karim Ali", "Karim ALI | 52 ans | Marié | Chauffeur PL | 06 12 34 56 78\nPARCOURS PROFESSIONNEL\nChauffeur · 2000-2024\nLivraisons.", ["Chauffeur PL", "06 12 34 56 78", "Livraisons."], ["52 ans", "Marié"]],
  ["rubrique CONTACT avant le nom", "Inès Faure", "CONTACT\n06 12 34 56 78\nines@mail.fr\nNée le 3 avril 1999\nLyon\nPROFIL\nVieux.\nINÈS FAURE\nVendeuse\nEXPÉRIENCES\nVente", ["ines@mail.fr", "Lyon", "INÈS FAURE", "Vente"], ["1999", "Vieux."]],
  ["sans rubrique, naissance ligne 7", "Paul Roy", "Paul Roy\nCariste\n3 rue des Prés\n69000 Lyon\n06 00 00 00 00\npaul@mail.fr\nNé le 4 mai 1970\nDix ans chez Geodis.\nCACES 1 3 5", ["3 rue des Prés", "69000 Lyon", "Dix ans chez Geodis.", "CACES 1 3 5"], ["1970", "Cariste"]],
  ["personnes mariées et 3 enfants en expérience", "Eva Lune", "Eva Lune\nNounou\neva@mail.fr\nEXPÉRIENCE\nGarde à domicile\n3 enfants\nSituation familiale des bénéficiaires : suivi", ["Eva Lune", "3 enfants", "Situation familiale des bénéficiaires : suivi"], ["Nounou"]],
  ["Infos personnelles après les expériences", "Luc Bon", "Luc Bon\nVigile\nluc@mail.fr\nEXPÉRIENCE\nAgent · 2010\nRondes.\nINFOS PERSONNELLES\nNé le 1 mai 1968\nMarié, 2 enfants\nCENTRES D'INTÉRÊT\nVélo", ["Rondes.", "Vélo"], ["1968", "Marié", "2 enfants"]],
  ["Divers", "Luc Bon", "Luc Bon\nluc@mail.fr\nFORMATION\nCAP\nDivers\nNé le 1 mai 1968 · Permis B\nNationalité : française\n2 enfants\nÂge : 56 ans", ["Permis B", "CAP"], ["1968", "Nationalité", "2 enfants", "56 ans"]],
  ["Infos perso et date de naissance n'importe où", "Luc Bon", "Luc Bon\nluc@mail.fr\nFORMATION\nCAP\nLOISIRS\nDate de naissance : 1er mai 1968\nDate of birth 1 May 1968\nVélo\nInfos perso\nMarié", ["Vélo"], ["1968", "naissance", "birth", "Marié"]],
  ["âge et célibataire sans enfant", "Ana Diaz", "Ana DIAZ\n56 ans – Célibataire sans enfant\nNationalité : Française\nPermis B – véhiculée\nana@mail.fr\nFORMATION\nBTS", ["Permis B – véhiculée", "ana@mail.fr"], ["56 ans", "Célibataire", "Nationalité"]],
  ["nationalité et bilingue", "Ana Diaz", "Ana Diaz\nNationalité : espagnole et française, bilingue\nana@mail.fr\nFORMATION\nBTS", ["ana@mail.fr", "BTS"], ["bilingue", "Nationalité"]],
  ["nom à particule, métier après le téléphone", "Jean de La Fontaine", "Jean DE LA FONTAINE\n06 12 34 56 78\njean@mail.fr\nAuteur\nEXPÉRIENCES\nFables", ["Jean DE LA FONTAINE", "06 12 34 56 78", "Auteur", "Fables"]],
  ["ville après le métier sur la même ligne", "Emma Blanc", "Emma Blanc\nGraphiste · Nantes\nemma@mail.fr\nFORMATION\nBAC", ["Emma Blanc", "Graphiste · Nantes", "emma@mail.fr"]],
  // revérification 14 : « Divers » dans la rubrique Expérience, et naissance sur une ou deux lignes
  ["poste « Divers » dans l'expérience", "Eva Lune", "Eva Lune\neva@mail.fr\nEXPÉRIENCE\nDivers\n• Situation familiale des bénéficiaires : suivi\n• État civil : accueil du public", ["Situation familiale des bénéficiaires : suivi", "État civil : accueil du public"]],
  ["« Naissance : » avec la date", "Luc Bon", "Luc Bon\nluc@mail.fr\nFORMATION\nCAP\nNaissance : 12/05/1980\nPermis B", ["CAP", "Permis B"], ["Naissance", "1980"]],
  ["date de naissance à la ligne suivante", "Luc Bon", "Luc Bon\nluc@mail.fr\nDate de naissance\n12 mai 1980\nFORMATION\nCAP\nLOISIRS\nDate de naissance :\n12/05/1980\nVélo", ["luc@mail.fr", "CAP", "Vélo"], ["naissance", "1980"]],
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
// une seule ligne de titre : l'ancienne est remplacée ; « Lyon », « Montpellier » ou « Permis B » sous le nom ne le sont pas
state.profil = { nom: "Clara Martin" };
assert.equal(tailorCV("Clara MARTIN\nCHARGÉE DE COMMUNICATION\nclara@mail.fr\n" + EXP, T, P).split("\n")[1], T);
for (const l of ["Montpellier", "Permis B", "Recherche une alternance"]) assert.ok(tailorCV("Clara Martin\n" + l + "\nclara@mail.fr\n" + EXP, T, P).includes(l), l);
// revérification 14 : une ligne sous le nom qui n'est pas QUE un intitulé reste, et le titre adapté est ajouté
for (const l of ["Graphiste, Nantes", "Vendeuse à Nantes", "Vendeuse, Permis B", "Infirmière (Toulouse)", "Quartier des Chartrons", "Secteur Grand Lyon", "Travailleur handicapé (RQTH)", "Meilleur ouvrier de France", "Fumeur non"]) {
  const r = tailorCV("Clara Martin\n" + l + "\nclara@mail.fr\n" + EXP, T, P);
  assert.ok(r.split("\n").includes(l), l + "\n" + r);
  assert.ok(r.includes(T), l);
}
// 26/12/2026 : un intitulé suivi d'un mot de plus (ville, permis) n'est jamais remplacé
for (const l of ["Vendeuse Nantes", "Comptable Saint-Nazaire", "Chauffeur VL et PL", "Cariste Rouen", "Vendeuse confirmée"]) {
  const r = tailorCV("Clara Martin\n" + l + "\nclara@mail.fr\n" + EXP, T, P);
  assert.ok(r.split("\n").includes(l), l + "\n" + r); assert.ok(r.includes(T), l);
}
for (const l of ["Aide-soignante", "Aide à domicile", "Chargée de communication", "Élève ingénieur", "Assistante sociale", "Infirmière", "Assistante de direction", "Office assistant"]) assert.ok(!tailorCV("Clara Martin\n" + l + "\nclara@mail.fr\n" + EXP, T, P).split("\n").includes(l), l);
// revérification 16 : ces intitulés sont bien remplacés (pas deux titres à la suite)
state.profil = { nom: "Clara Martin" };
for (const l of ["Chef de projet", "Préparateur de commandes", "Auxiliaire de puériculture", "Chargée de recrutement", "Chauffeur livreur", "Responsable de magasin", "Conseillère de vente", "Développeur full stack", "Chef de Projet", "CHARGÉE DE CLIENTÈLE", "Agent d'entretien", "Employé de libre-service", "Responsable des ressources humaines"]) {
  const r = tailorCV("Clara Martin\n" + l + "\nclara@mail.fr\n" + EXP, T, P);
  assert.equal(r.split("\n")[1], T, l + "\n" + r);
}
for (const l of ["Responsable de magasin Nantes", "Chef de projet Bordeaux", "Chargée de mission Aix-en-Provence", "Chauffeur de PL", "Assistante de direction disponible", "Vendeuse de Saint-Nazaire"]) {
  const r = tailorCV("Clara Martin\n" + l + "\nclara@mail.fr\n" + EXP, T, P);
  assert.ok(r.split("\n").includes(l), l + "\n" + r);
}
// revérification 17 : après « de », un employeur, une école ou un sigle : la ligne est gardée
for (const l of ["Employée de Carrefour", "Étudiant de l'ESSEC", "Agent de sécurité SSIAP", "Vendeuse de Créteil", "Ingénieur de Polytechnique"]) {
  const r = tailorCV("Clara Martin\n" + l + "\nclara@mail.fr\n" + EXP, T, P);
  assert.ok(r.split("\n").includes(l), l + "\n" + r); assert.ok(r.includes(T), l);
}
for (const l of ["Chef de projet", "CHEF DE PROJET", "Chargé de recrutement RH"]) assert.equal(tailorCV("Clara Martin\n" + l + "\nclara@mail.fr\n" + EXP, T, P).split("\n")[1], T, l);
/* Majuscules : sigles gardés, un seul mot non touché */
const casseTitre = new Function("state", bloc("const CV_SIGLES", "/* Qui je suis, en une") + "return casseTitre;")(state);
for (const [a, b] of [["CHU DE NICE", "CHU de Nice"], ["CHARGÉE DE COMMUNICATION", "Chargée de communication"], ["AGENT SNCF", "Agent SNCF"], ["AIDE-SOIGNANTE EN EHPAD", "Aide-soignante en EHPAD"],
  ["DÉVELOPPEUR PHP", "Développeur PHP"], ["CHARGÉ DE MISSION RSE", "Chargé de mission RSE"], ["PDG", "PDG"], ["INFIRMIÈRE", "Infirmière"], ["COMPTABLE", "Comptable"], ["BAC PRO ASSP", "BAC pro ASSP"], ["ASSP", "ASSP"], ["SNCF", "SNCF"], ["EHPAD", "EHPAD"], ["AESH", "AESH"], ["McDonald équipier", "McDonald équipier"]]) assert.equal(casseTitre(a), b, a);
// PDF : la première réalisation n'est pas prise pour la société
const { docBlocks } = new Function("normTxt", "state", bloc("const CV_RUB1", "/* Ce qu'on sait de la société") + bloc("const CV_ACTION", "function paperHTML(") + "return { docBlocks };")(normTxt, state);
const styles = (role, l1) => docBlocks("Clara\nMétier\nEXPÉRIENCE PROFESSIONNELLE\n" + role + "\n" + l1 + "\nSuivi du budget", "cv").slice(-2).map((b) => b.k);
assert.deepEqual(styles("Chargée de communication · Agence X · 2015 - 2020", "Communiqués de presse"), ["li", "li"]);
assert.deepEqual(styles("Vendeuse chez Fnac · 2015 - 2020", "Caisse et rayon"), ["li", "li"]);
assert.deepEqual(styles("Chargée de communication · 2015 - 2020", "Rédaction de communiqués"), ["li", "li"]);
assert.deepEqual(styles("Chargée de communication · janvier 2015 - mars 2020", "Agence X, Lyon"), ["org", "li"]);
assert.deepEqual(styles("Assistante · 2015 - 2020", "Société Générale"), ["org", "li"]);
// revérification 14 : les 4 sociétés du rapport, et un nom commun sans majuscule propre
assert.deepEqual(styles("Cuisinier - Chef de partie · 2015 - 2020", "Le Bistrot du Port, Nice"), ["org", "li"]);
for (const soc of ["Aide à domicile du Var (ADMR)", "Entretien Services Plus", "Accueil et Vie"]) assert.deepEqual(styles("Aide à domicile - Auxiliaire de vie · 2015 - 2020", soc), ["org", "li"], soc);
assert.deepEqual(styles("Chargée de communication · 2015 - 2020", "Communiqués de presse"), ["li", "li"]);
assert.deepEqual(styles("Comptable - paie · 2015 - 2020", "Gestion du logiciel SAP"), ["li", "li"]);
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
