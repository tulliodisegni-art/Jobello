// Entreprises que la personne ne veut jamais contacter (26/12/2026). Aucune offre gardée,
// aucun envoi par l'agent, aucun mail.
// exclusions : début — bloc identique dans index.html, agents-serveur/src/exclusions.mjs et supabase/functions/offres/index.ts (essai-exclusion.mjs le vérifie)
/* Deux sources seulement : « Entreprises à ne jamais contacter » (fiche.jamaisContacter) et « Ce que tu ne veux pas » */
const exNet = (s) => {
  let v = String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b([a-z])\./g, "$1").replace(/[^a-z0-9]+/g, " ").trim().replace(/^(le |la |les )?(groupe|group) /, "");
  for (;;) { // formes juridiques et « Group », « France » à la fin (« Air France », « Banque de France » restent entiers)
    const m = v.match(/^(.*) (sas|sasu|sa|sarl|eurl|se|inc|ltd|gmbh|group|groupe|france)$/);
    if (!m || m[1].length < (m[2] === "france" ? 4 : 2) || /(^| )(de|du|d|en)$/.test(m[1])) return v;
    v = m[1];
  }
};
function exclusTermes(profil) {
  const p = profil || {}, f = p.fiche || {}, T = [];
  const sans = (s) => String(s || "").replace(/\([^)]*\)?/g, " ");
  // sur : écrit comme une entreprise (champ dédié, ou dit tel) ; sinon un mot de « Ce que tu ne veux pas » (4 lettres au moins)
  const ajoute = (brut, sur, nom) => { const v = exNet(brut); if (v.length >= (sur ? 2 : 4)) T.push({ v, sur, nom: String(nom || brut).replace(/\s+/g, " ").trim() }); };
  const VIDE = /^(aucune?|rien|non|neant|personne|pas|ras|nc|na|n a|aucune? (entreprise|societe))( pour (le moment|l instant))?$/; // « aucune » n'est pas une société
  const societe = (x) => { if (!VIDE.test(exNet(x))) ajoute(sans(x), true); };
  [].concat(f.jamaisContacter || []).join("\n").split(/[,;\n]+/).forEach(societe);
  // le métier actuel (« … chez X ») n'exclut rien : beaucoup veulent une mobilité interne
  // « Vinea Distribution (mon employeur actuel, ne jamais postuler) » : la parenthèse dit que c'est une entreprise
  const DIT = /employeur|entreprise|soci[eé]t[eé]|bo[iî]te|postuler|contacter/i;
  const dit = (s) => DIT.test(s.replace(/bo[iî]tes? de nuit/gi, " ")); // « boîte de nuit » est un lieu, pas « ma boîte »
  String(f.eviter || "").replace(/\(([^)]*)\)?/g, (_, d) => (dit(d) ? " \u0001 " : " ")).split(/[,;\n]+/).forEach((x) => {
    const sur = x.indexOf("\u0001") >= 0 || dit(x), brut = x.replace(/\u0001/g, " ");
    // « pas Amazon », « éviter Sodexo », « surtout pas chez Carrefour » : le nom sans ces mots
    if (!sur) return ajoute(brut.replace(/^\s*(?:(?:pas d['’]|(?:et|surtout|jamais|sauf|[ée]viter|pas chez|pas de|pas|chez)\s+)\s*)+/i, ""), false);
    ajoute(exNet(brut).replace(/\b(mon|ma|mes|employeur|actuel|actuelle|entreprise|societe|boite|ne|pas|jamais|surtout|postuler|contacter|chez|a|mon)\b/g, " "), true, brut);
  });
  return T;
}
/** La société exclue que touche cette offre ou candidature ("" = aucune). o : { entreprise, groupe, titre, poste, url, lien, texte } */
function societeExclue(profil, o) {
  const T = exclusTermes(profil);
  if (!T.length || !o) return "";
  const dans = (a, b) => (" " + a + " ").indexOf(" " + b + " ") >= 0;
  const noms = [o.entreprise, o.groupe].map(exNet).filter(Boolean), titre = exNet(o.titre || o.poste), texte = exNet(o.texte);
  const hote = String(o.url || o.lien || "").replace(/^[a-z]+:\/\//i, "").split(/[/?#]/)[0].toLowerCase().replace(/[^a-z0-9]/g, "");
  const t = T.find((t) => {
    const colle = t.v.replace(/ /g, "");
    if (noms.some((n) => n.replace(/ /g, "") === colle)) return true;
    // un mot de « Ce que tu ne veux pas » ne vise une société que si c'est son nom entier (« conseil » ≠ « Conseil départemental »)
    if (!t.sur) return false;
    if (noms.some((n) => dans(n, t.v) || (n.length >= 3 && dans(t.v, n)))) return true;
    if (dans(titre, "chez " + t.v) || dans(texte, "chez " + t.v)) return true;
    // société pas encore connue (offre partagée) : nom de l'entreprise dans l'intitulé, le texte partagé ou l'adresse du site
    if (t.v.length < 4) return false;
    return dans(texte, t.v) || (!noms.length && (dans(titre, t.v) || (colle.length >= 5 && hote.indexOf(colle) >= 0)));
  });
  return t ? t.nom : "";
}
// exclusions : fin
// stages : début — bloc identique dans index.html, agents-serveur/src/exclusions.mjs et supabase/functions/offres/index.ts (essai-veille.mjs le vérifie)
// Aucun type de contrat choisi et personne pas étudiante : ni stage ni alternance proposés (un VIE reste proposé).
const MOTS_STAGE = / (stages?|stagiaires?|interns?|internships?|alternances?|alternante?s?|apprentie?s?|apprentissage(?! automatique| profond| par renforcement)|apprenticeship) /;
const platStage = (x) => " " + String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim() + " ";
function pasEtudiant(profil) {
  const p = profil || {}, f = p.fiche || {};
  if ((f.contrats || []).length) return false; // des contrats choisis : le filtre par contrat suffit
  if (f.objectif) return f.objectif !== "stage" && f.objectif !== "alternance";
  return !(p.periodes || []).length && !(p.postes || []).some((q) => MOTS_STAGE.test(platStage(q)));
}
// 30/12/2026 (un stage proposé à Tullio, qui n'a coché que CDI) : le contrat écrit dans le type ou l'intitulé compte partout.
// Les offres lues sur le site d'un employeur n'ont pas de type : seul l'intitulé le dit. Rien d'écrit : on garde.
function contratsDe(o) {
  const x = platStage([o.type, o.contrat, o.titre, o.poste].filter(Boolean).join(" ")), L = [];
  if (/ (alternances?|alternante?s?|apprentie?s?|apprentissage(?! automatique| profond| par renforcement)|apprenticeship) /.test(x) || o.alternance) L.push("Alternance");
  if (/ (stages?|stagiaires?|interns?|internships?) /.test(x)) L.push("Stage");
  if (/ (cdd|fixed term) /.test(x)) L.push("CDD");
  if (/ (interim|interimaire) /.test(x)) L.push("Intérim");
  if (/ (cdi|permanent) /.test(x)) L.push("CDI");
  if (/ freelance /.test(x)) L.push("Freelance");
  return L;
}
/* o : { titre, type, alternance } */
function stageEnTrop(profil, o) {
  const voulus = ((profil || {}).fiche || {}).contrats || [], lus = contratsDe(o);
  if (voulus.length) return !!lus.length && !lus.some((c) => voulus.includes(c));
  return pasEtudiant(profil) && (!!o.alternance || MOTS_STAGE.test(platStage(o.type)) || MOTS_STAGE.test(platStage(o.titre)));
}
// stages : fin
// metier-info : début — bloc identique dans agents-serveur/src/exclusions.mjs et supabase/functions/offres/index.ts (essai-offres-adaptees.mjs le vérifie)
// 30/12/2026 (« Ingénieur qualité logiciel » proposé à Tullio, ingénieur mécanique) : un poste d'informatique ou de logiciel n'est
// proposé que si un des postes visés touche à ce domaine. Un développeur, un testeur ou un chef de projet digital garde tout.
const INFO_OFFRE = / (logiciels?|softwares?|informatiques?|devops|cloud|cyber\w*|full ?stack|front ?end|back ?end|data(?! ?cent)|saas) /;
const INFO_DEV = / (developpeu(?:r|se)s?|developers?)(?! (?:commercia\w*|foncier\w*|immobilier\w*|d affaires|affaires|economique|de marche)) /;
const INFO_TECHNIQUE = / (ingenieure?s?|engineers?|technicien(?:ne)?s?|architectes?|testeu(?:r|se)s?|administrat(?:eur|rice)s?) /;
const INFO_VENTE = / (commercia\w*|ventes?|avant vente|sales|presales|business) /;
const INFO_VISE = / (logiciels?|softwares?|informati\w*|developpeu\w*|developers?|dev|devops|cloud|cyber\w*|full ?stack|front ?end|back ?end|data|donnees|web|digital\w*|numerique|saas|it|si|ia|ai|qa|tests?|testeu\w*|systemes?|reseaux?|embarque\w*|electronique|automati\w*|robotique|scrum|agile|product|erp|sap) /;
/* o : { titre } */
function horsInformatique(profil, o) {
  const postes = ((profil || {}).postes || []).filter((q) => String(q || "").trim()), t = platStage((o || {}).titre || (o || {}).poste);
  if (!postes.length || postes.some((q) => INFO_VISE.test(platStage(q)))) return false;
  return INFO_DEV.test(t) || (INFO_TECHNIQUE.test(t) && INFO_OFFRE.test(t) && !INFO_VENTE.test(t));
}
// metier-info : fin

export const RAISON_EXCLUE = (nom) => `Exclue par toi (${nom}) : rien n'est envoyé à cette entreprise.`;
export { exNet, exclusTermes, societeExclue, pasEtudiant, stageEnTrop, contratsDe, horsInformatique };
