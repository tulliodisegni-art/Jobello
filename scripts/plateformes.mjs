// Fabrique plateformes.js (appli) depuis agents-serveur/src/plateformes.json (liste partagée avec le serveur).
// Usage : node scripts/plateformes.mjs
import { readFileSync, writeFileSync } from "node:fs";
const lire = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
const liste = JSON.parse(lire("../agents-serveur/src/plateformes.json"));

// Les plateformes utiles à une personne : { une: 12 au plus à montrer, plus: le reste }
function choix(profil) {
  var p = profil || {}, f = p.fiche || {};
  var t = " " + [p.titre].concat(p.postes || [], f.secteurs || []).filter(Boolean).join(" ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ") + " ";
  var REGLES = {
    sante: / (sante|infirmi\w*|aide soignant\w*|soignant\w*|pharma\w*|medecin|medica\w*|laboratoire|auxiliaire de vie|kine\w*|clinique|hopital|sages? femmes?|maieuticien\w*|ides?|idels?|ibodes?|iades?|puericult\w*|brancardi\w*|ambulanci\w*|ash|as de (nuit|jour)) /,
    social: / (social\w*|educateur\w*|educatrice\w*|animat\w*|creche|petite enfance|auxiliaire de vie|aide a domicile) /,
    commerce: / (vente|vendeu\w*|commercial\w*|caissi\w*|magasin|boutique|retail|commerce|clientele|distribution) /,
    hotellerie: / (hotel\w*|restauration|restaurant\w*|serveu\w*|cuisin\w*|barman|barmaid|receptionniste|patissi\w*|boulang\w*) /,
    logistique: / (logisti\w*|cariste|preparat\w*|magasinier\w*|chauffeur\w*|livreur\w*|transport\w*|supply|entrepot|manutention\w*) /,
    btp: / (btp|chantier|travaux|macon\w*|genie civil|batiment|electricien\w*|plombier\w*|chauffagiste|architect\w*) /,
    compta: / (comptab\w*|finance\w*|paie|audit\w*|controle de gestion|controleu\w* de gestion|tresor\w*|banque) /,
    informatique: / (developpeu\w*|developer|informati\w*|data|devops|logiciel\w*|software|web|cybersecurite|reseaux?) /,
    public: / (secteur public|fonction publique|collectivite\w*|mairie|ministere|territorial\w*) /,
    interim: / (interim\w*|cariste|preparat\w*|manutention\w*|magasinier\w*) /,
    cadre: / (cadre|ingenieur\w*|directeu\w*|directrice|manager|chef\w* de projet) /,
    agricole: / (agric\w*|agronom\w*|viticol\w*|maraich\w*|horticol\w*|paysagiste|elevage|forestier\w*) /,
  };
  var a = {};
  Object.keys(REGLES).forEach(function (k) { if (REGLES[k].test(t)) a[k] = 1; });
  if ((f.contrats || []).indexOf("Intérim") >= 0) a.interim = 1;
  if (f.objectif === "alternance" || f.objectif === "stage") a.alternance = 1;
  var rang = function (x) { return x.alerte_mail === "oui" ? 0 : 1; };
  var communs = function (x) { return x.metiers.filter(function (m) { return a[m]; }).length; };
  var L = window.JB_PLATEFORMES.filter(function (x) { return x.alerte_url; });
  // un métier précis (santé, BTP…) passe devant « cadre », « intérim » et « public »
  var poids = function (x) { return x.metiers.reduce(function (n, m) { return n + (!a[m] ? 0 : m === "cadre" || m === "interim" || m === "public" ? 2 : 3); }, 0); };
  var metier = L.filter(communs).sort(function (x, y) { return poids(y) - poids(x) || rang(x) - rang(y); });
  var gen = L.filter(function (x) { return x.metiers.indexOf("general") >= 0 && !communs(x); }).sort(function (x, y) { return rang(x) - rang(y); });
  // 6 places au moins pour le métier quand il y en a, les grands sites généralistes toujours présents
  var une = metier.slice(0, 6);
  une = une.concat(gen.slice(0, 10 - une.length));
  une = une.concat(metier.slice(6, 6 + 10 - une.length));
  return { une: une, plus: metier.concat(gen).filter(function (x) { return une.indexOf(x) < 0; }) };
}

export const source = "// Fichier fabriqué par scripts/plateformes.mjs : ne pas le modifier à la main.\n" +
  "window.JB_PLATEFORMES = [\n" + liste.map((x) => "  " + JSON.stringify(x)).join(",\n") + "\n];\n" +
  "window.jbPlateformesPour = " + choix.toString() + ";\n";
if (process.argv[1] && process.argv[1].endsWith("plateformes.mjs")) writeFileSync(new URL("../plateformes.js", import.meta.url), source);
