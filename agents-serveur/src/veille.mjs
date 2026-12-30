// La veille d'offres de CHAQUE compte (Coach+ ou non), sur le modèle des veilles de Tullio : jusqu'à 40 sources choisies
// d'après SA recherche (ses sociétés cibles, les employeurs du catalogue qui lui correspondent, Jooble, France Travail),
// mêmes filtres que la fonction « offres », puis note de Claude Haiku (CV contre annonce, comme le chercheur) sur 40 offres
// au plus par jour, et rangement dans alertes/jour. Appelée par la base 3 fois par jour (POST /veille).
// Claude n'est utilisé que si la personne a donné son accord (profil.accordIA.ok) ET l'accord distinct pour les notes
// automatiques (profil.accordIA.veille) ; sinon, note par mots-clés. Budget global par jour : VEILLE_BUDGET_USD (3).
import { societeExclue, stageEnTrop, horsInformatique } from "./exclusions.mjs";
import { memeOffre } from "./doublon.mjs";
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import { cout } from "./agent.mjs";
import { gardeSesTaches } from "./proprio.mjs";
import { noterOffre, NOTEUR, choixDe, cleAppli, cvDeBase, texteProfil, tempsPleinSeul, distanceKm, villesDe, villesConnues, _pourEssais } from "./chercheur.mjs";
import { ADAPTATEURS, detecter, completer, creerLecteur, creerJooble, creerFranceTravail, creerServicePublic, hoteInterdit } from "./veille-sources.mjs";
import { ouvrirCatalogueAuto } from "./catalogue-auto.mjs";
import { marquerAnnonce, cacheDocs } from "./site-employeur.mjs";

export const CATALOGUE = JSON.parse(fs.readFileSync(new URL("./catalogue-employeurs.json", import.meta.url), "utf8"));
const { cle, normSoc } = _pourEssais;
export const MAX_SOURCES = 40, MAX_NOTES_JOUR = 40, MAX_PAR_GROUPE = 3, MAX_OFFRES = 40;
const REMPLIR_PAR_PASSAGE = 15;
const SEUIL = 50, FRAICHEUR_JOURS = 14;
const REVOIR_PAR_PASSAGE = 20;
// offre ajoutée par la recherche automatique et notée seulement sur les mots du titre (jamais une offre ajoutée à la main)
export const parMots = (o) => !!(o && o.auto && o.url && o.titre && !o.noteIA && /^(Proche de ta recherche|Reçue par ton alerte)/.test(String(o.pourquoi || "")));
const LOT = +process.env.VEILLE_LOT || 100;           // personnes au plus par passage
const MINUTES = +process.env.VEILLE_MINUTES || 45;    // au-delà, la suite au passage suivant
const ECART_H = 3;                                    // jamais deux passages rapprochés pour la même personne
const budgetJour = () => { const v = String(process.env.VEILLE_BUDGET_USD ?? "").trim(); return v && Number.isFinite(+v) ? +v : 3; }; // dollars Claude par jour, tous comptes

/* ---------- Texte ---------- */
export const norm = (s) => " " + String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/<[^>]+>/g, " ").replace(/[^a-z0-9+#]+/g, " ").trim() + " ";
const VIDES = new Set(["de", "des", "du", "la", "le", "les", "et", "en", "a", "au", "aux", "un", "une", "h", "f", "hf", "fh", "pour", "sur", "dans", "ou", "d", "l"]);
const mots = (s) => norm(s).trim().split(" ").filter((w) => w.length > 1 && !VIDES.has(w));
const contient = (txt, terme) => { const t = norm(terme).trim(); return !!t && txt.includes(" " + t + " "); };
const PRESTA = /\b(alten|altran|capgemini|segula|akkodis|expleo|assystem|ausy|aktor|amaris|modis|adecco|manpower|randstad|synergie|crit|start people|proman|interim|intérim|recrutement|ressources|cabinet|consulting|conseil|ingenierie|ingénierie|engineering|esn|hays|michael page|page personnel|robert half|spring|fed|kicklox|hireos|talents|carrieres|carrières|scalian|astek|apside|extia|abylsen|ekium|bertrandt)\b/i;
const MOTS_VIDES_POSTE = new Set(["charge", "chargee", "responsable", "assistant", "assistante", "senior", "junior", "confirme", "stage", "stagiaire", "alternance", "alternant", "poste", "emploi", "offre", "france", "groupe"]);
// 27/12/2026 : mots qui ne disent pas le métier (« Ingénieur études optiques » n'est pas « Ingénieur études mécaniques »)
const GENERIQUES = new Set(["ingenieur", "ingenieure", "ingenieurs", "engineer", "technicien", "technicienne", "etude", "etudes", "chef", "projet", "projets", "developpement", "manager", "cadre", "cdi", "cdd", "be", "rd", "r", "d", "expert", "experte", "specialiste", "consultant", "consultante", "lead", "principal"]);
const motsPoste = (q) => mots(q).filter((w) => w.length >= 3 && !MOTS_VIDES_POSTE.has(w));
// même mot au pluriel ou au féminin près, ou préfixe commun de 7 lettres (« quali » ne fait plus passer « qualité » pour « qualification »)
const racine = (w) => w.replace(/([^e])aux$/, "$1al").replace(/(es|s|x|e)$/, "").replace(/(ric|eus)$/, "eur").replace(/([oe])nn$/, "$1n"); // médicaux / médical, vendeuse / vendeur, rédactrice / rédacteur
const memeMot = (a, b) => a === b || racine(a) === racine(b) || (a.length >= 7 && b.length >= 7 && a.slice(0, 7) === b.slice(0, 7));
/** Mots du poste visé retrouvés dans le titre : tous, et ceux qui disent vraiment le métier. */
export function motsCommuns(titre, q) {
  const mt = mots(titre), m = motsPoste(q).length ? motsPoste(q) : mots(q);
  const h = m.filter((w) => mt.some((x) => memeMot(w, x)));
  return { m, h, specifiques: m.filter((w) => !GENERIQUES.has(w)), hSpec: h.filter((w) => !GENERIQUES.has(w)) };
}
// « assistant », « responsable » seuls : on garde le mot quand le poste n'en a pas d'autre
export function correspond(titre, postes) {
  let best = "", n = 0;
  for (const q of postes) {
    const { m, h, specifiques, hSpec } = motsCommuns(titre, q); if (!m.length) continue;
    if (specifiques.length && !hSpec.length) continue; // au moins un mot du métier
    if (h.length > n && h.length >= Math.min(2, m.length)) { n = h.length; best = q; }
  }
  return best;
}

/* ---------- Ce que la personne cherche ---------- */
const SECTEURS = {
  mecanique: / (mecani\w*|conception|bureau d etudes|essais|industrialisation|solidworks|catia|cao|r d|qualification|plasturgie|aeronautique|usinage) /,
  medical: / (medica\w*|biomedical\w*) /,
  sante: / (sante|infirmi\w*|ide|idel|ibode|iade|puericultr\w*|aide soignant\w*|soignant\w*|brancardi\w*|ambulanci\w*|sages? femmes?|orthophoniste|ergotherapeute|psychomotricien\w*|manipulat\w* radio|ehpad|pharma\w*|medecin|laboratoire|auxiliaire de vie|kine\w*|biologi\w*|clinique|hopital|ash|as de (nuit|jour)) /,
  btp: / (btp|chantier|travaux|macon\w*|genie civil|batiment|electricien\w*|plombier\w*|chauffagiste|architect\w*|immobilier) /,
  logistique: / (logisti\w*|cariste|preparat\w*|magasinier\w*|chauffeur\w*|livreur\w*|transport|supply|entrepot|approvisionn\w*|manutention\w*) /,
  commerce: / (vente|vendeu\w*|commercial\w*|caissi\w*|magasin|boutique|retail|marketing|commerce|clientele) /,
  informatique: / (developpeu\w*|developer|informati\w*|data|devops|logiciel|software|web|cybersecurite|reseaux?|systemes|product) /,
  support: / (comptab\w*|finance\w*|rh|ressources humaines|juri\w*|achats?|acheteu\w*|controle de gestion|controleu\w* de gestion|communication|assistant\w* de direction|qualite) /,
};
export function secteursDe(profil, postes) {
  const f = profil.fiche || {};
  const t = norm([profil.titre, ...postes, ...(Array.isArray(f.secteurs) ? f.secteurs : [f.secteurs])].filter(Boolean).join(" "));
  return Object.keys(SECTEURS).filter((k) => SECTEURS[k].test(t));
}
const DEPTS = { idf: [75, 77, 78, 91, 92, 93, 94, 95], aura: [1, 3, 7, 15, 26, 38, 42, 43, 63, 69, 73, 74], occitanie: [9, 11, 12, 30, 31, 32, 34, 46, 48, 65, 66, 81, 82], paca: [4, 5, 6, 13, 83, 84],
  normandie: [14, 27, 50, 61, 76], hdf: [2, 59, 60, 62, 80], pdl: [44, 49, 53, 72, 85], bretagne: [22, 29, 35, 56], na: [16, 17, 19, 23, 24, 33, 40, 47, 64, 79, 86, 87], ge: [8, 10, 51, 52, 54, 55, 57, 67, 68, 88], centre: [18, 28, 36, 37, 41, 45], bfc: [21, 25, 39, 58, 70, 71, 89, 90] };
const VILLES = { idf: "paris vincennes montreuil boulogne nanterre versailles saint denis creteil massy saclay evry cergy courbevoie issy", aura: "lyon grenoble clermont saint etienne annecy villeurbanne", occitanie: "toulouse montpellier nimes perpignan",
  paca: "marseille nice toulon aix avignon", normandie: "rouen caen havre", hdf: "lille amiens roubaix", pdl: "nantes angers mans", bretagne: "rennes brest", na: "bordeaux limoges poitiers", ge: "strasbourg metz nancy reims mulhouse", centre: "orleans tours", bfc: "dijon besancon" };
export function regionDe(profil) {
  // « Où tu cherches » renseigné : la région vient de là seulement, pas de l'adresse
  const f = profil.fiche || {}, cherche = String(f.villeRecherche || "").trim() ? villesDe(profil)[0] || "" : ""; // la 1re ville donne la région
  const texte = cherche || String(f.villeRecherche || "").trim() || [f.codePostal, profil.codePostal, f.ville, profil.ville, profil.mobilite].filter(Boolean).join(" ");
  const cp = texte.match(/\b(\d{5})\b/);
  if (cp) { const d = Math.floor(+cp[1] / 1000); const r = Object.keys(DEPTS).find((k) => DEPTS[k].includes(d)); if (r) return r; }
  const t = norm(texte);
  return Object.keys(VILLES).find((k) => VILLES[k].split(" ").some((v) => v.length > 3 && t.includes(" " + v + " "))) || "";
}

// Offres publiques : pour tout le monde, sauf si la fiche les écarte (« à éviter »)
export const accepteLePublic = (profil) => !/ (public|publique|fonction publique|fonctionnariat) /.test(norm(profil.fiche?.eviter));
/** Les offres du fichier qui vont à la personne : un de ses postes, dans sa région (la distance est vérifiée ensuite). */
export function publiquesPour(offres, profil, postes) {
  const regions = rayonDe(profil) === 0 ? [] : profil.fiche?.villeRecherche ? villesDe(profil).map((v) => regionDe({ fiche: { villeRecherche: v } })) : [regionDe(profil)];
  const toutes = !regions.length || regions.includes(""); // une ville dont on ne connaît pas la région : toute la France
  return offres.filter((o) => (toutes || regions.some((r) => DEPTS[r].includes(o.departement))) && correspond(o.titre, postes));
}

export { villesDe };
export const villeDe = (profil) => villesDe(profil)[0] || "";
const RAYON = { "30 min": 15, "45 min": 25, "40 min à 1 h": 30, "1 h": 35, "1 h 15": 45, "1 h 30": 60 };
export function rayonDe(profil) {
  const rk = profil.conditions?.rayonKm;
  return rk === 0 || rk === "0" ? 0 : Number(rk) || RAYON[profil.conditions?.trajetMax || ""] || 30; // 0 = toute la France
}

/** null si rien à faire maintenant (mêmes modes que la fonction « offres »). */
export function modeDe(profil, date = new Date()) {
  const rech = profil.recherche || {};
  let mode = ["pause", "douce", "oeil", "arret"].includes(rech.mode) ? rech.mode : "active";
  const jourParis = date.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  if (mode === "pause" && rech.jusqua && rech.jusqua < jourParis) mode = "douce";
  if (profil.veille?.active === false || mode === "pause" || mode === "arret") return null;
  if ((mode === "douce" || mode === "oeil") && new Date(jourParis + "T12:00:00Z").getUTCDay() !== 1) return null;
  if (mode === "oeil" && rech.cible?.frequence === "mois" && +jourParis.slice(8) > 7) return null;
  return mode;
}
export function postesDe(profil, mode) {
  const net = (l) => [...new Set((l || []).map((x) => String(x).trim()).filter(Boolean))];
  if (mode === "oeil" && net(profil.recherche?.cible?.postes).length) return net(profil.recherche.cible.postes).slice(0, 3);
  return net(profil.postes).slice(0, 5);
}

// « France, ECHIROLLES », « 94 - Vincennes » : la ville seule, pour mesurer la distance ("" si on ne sait pas)
export const villeOffre = (v) => String(v || "").split(/[,;]|\s[-–]\s/).map((x) => x.replace(/\b\d{2,5}\b/g, "").trim())
  .find((x) => x && !/^(france( métropolitaine)?|fr|[îi]le[- ]de[- ]france|\d+ locations?)$/i.test(x)) || "";

/** Les sources d'une personne : ses cibles d'abord, puis les employeurs trouvés pour son métier et son lieu (catalogue-auto.mjs),
    puis le catalogue fixe qui correspond à son métier et à sa région. */
export function choisirSources(profil, cibles, postes, { catalogue = CATALOGUE, max = MAX_SOURCES, reserve = 2, auto = [] } = {}) {
  const sansPresta = profil.prestataires === "non" || profil.fiche?.typeEntreprise === "jamais";
  const out = [], noms = new Set();
  const ajouter = (s) => { const k = normSoc(s.nom) || s.carriere; if (noms.has(k) || out.length >= max - reserve) return; noms.add(k); out.push(s); };
  for (const c of cibles || []) {
    if (!/^https?:\/\//.test(c.carriere || "") || (sansPresta && c.mode === "prestataire") || hoteInterdit(c.carriere)) continue;
    const connu = catalogue.find((e) => normSoc(e.nom) === normSoc(c.nom));
    ajouter({ nom: String(c.nom || ""), carriere: c.carriere, ats: connu && connu.carriere === c.carriere ? connu.ats : "", cible: true });
  }
  for (const e of auto) if (/^https?:\/\//.test(e.carriere || "") && !hoteInterdit(e.carriere)) ajouter({ nom: String(e.nom || ""), carriere: e.carriere, ats: e.ats || "", frOnly: true });
  const secteurs = secteursDe(profil, postes), region = regionDe(profil), partout = rayonDe(profil) === 0;
  catalogue.map((e, i) => {
    const communs = e.secteurs.filter((s) => secteurs.includes(s)).length;
    const ou = e.region === region ? 2 : e.region === "fr" ? 1 : partout ? 0.5 : -1;
    // « support » seul ne suffit pas à préférer : un métier précis passe devant
    const poids = e.secteurs.filter((s) => secteurs.includes(s) && s !== "support").length * 3 + communs;
    return { e, i, poids, ou, ok: communs > 0 && ou >= 0 && e.ats !== "non_lu" };
  }).filter((x) => x.ok).sort((a, b) => b.poids - a.poids || b.ou - a.ou || a.i - b.i).forEach((x) => ajouter(x.e));
  return out;
}

/** Lit les sources (les sites différents en même temps, chaque site à son rythme) : un échec n'arrête rien. */
export async function lireSources(lire, sources, postes, { maintenant = new Date() } = {}) {
  const lues = [], echecs = [], offres = [];
  let i = 0;
  const suivant = async () => {
    while (i < sources.length) {
      const s = sources[i++], rep = detecter(s.carriere, s.ats);
      if (!rep || rep.ats === "interdit") { echecs.push({ nom: s.nom, raison: "site exclu" }); continue; }
      try {
        const res = await ADAPTATEURS[rep.ats](lire, rep, { nom: s.nom, postes, maintenant });
        lues.push({ nom: s.nom, ats: rep.ats, n: res.length });
        for (const o of res) offres.push({ ...o, siteCarriere: true, groupe: s.groupe || s.nom, frOnly: !!s.frOnly });
      } catch (e) { echecs.push({ nom: s.nom, raison: String(e.message || e).slice(0, 80) }); }
    }
  };
  await Promise.all(Array.from({ length: 8 }, suivant));
  return { offres, lues, echecs };
}

/* ---------- Tri ---------- */
const FR = / (france|fr|paris|lyon|marseille|toulouse|lille|bordeaux|nantes|strasbourg|rennes|grenoble|nice|montpellier|ile de france|idf|vincennes|nanterre|boulogne|saclay|massy|velizy|courbevoie|issy|rouen|dijon|angers|reims|orleans|tours|metz|nancy|clermont|caen|brest|toulon|amiens|limoges|annecy|le havre) /;
const AILLEURS = / (usa|united states|etats unis|united kingdom|uk|england|germany|deutschland|allemagne|spain|espagne|italy|italie|poland|pologne|india|inde|china|chine|japan|mexico|brazil|canada|netherlands|belgium|belgique|suisse|switzerland|romania|morocco|maroc|tunisia|singapore|ireland|portugal|london|berlin|madrid|barcelona|milan|dubai|new york|boston|shanghai) /;
export function lieuOk(o) {
  if (o.source === "Jooble" || o.source === "France Travail") return true;
  const v = norm(o.ville);
  if (FR.test(v)) return true;
  if (AILLEURS.test(v)) return false;
  return !!o.frOnly || !!o.cible || o.source === "Site carrière";
}
export function typeContrat(o) {
  const t = norm(o.type), titre = norm(o.titre);
  if (/ (alternance|alternant\w*|apprenti(?!ssage (automatique|profond|par renforcement) )\w*|apprenticeship) /.test(t + titre)) return "Alternance";
  if (/ (stage|stagiaire|intern|internship) /.test(t + titre)) return "Stage";
  if (/ (interim|mis) /.test(t)) return "Intérim";
  if (/ (cdd|fixed term|temporary) /.test(t) || / cdd /.test(titre)) return "CDD";
  if (/ (cdi|permanent|unlimited) /.test(t) || / cdi /.test(titre)) return "CDI";
  if (/ freelance /.test(t)) return "Freelance";
  return "";
}
const cleSocTitre = (o) => normSoc(o.entreprise) + "|" + norm(o.titre).trim();

export function noterMots(o, fiche, recherche) {
  const desc = norm(o.titre + " " + o.description);
  const { m, h, specifiques, hSpec } = motsCommuns(o.titre, recherche), hits = specifiques.length ? hSpec : h, mt = specifiques.length ? specifiques : m; // « Chef de projet » : que des mots génériques, on les compte
  const savoirs = [...(fiche.logiciels || []), ...(fiche.competences || [])].filter((x) => contient(desc, x));
  let score = 35 + Math.round((hits.length / Math.max(1, mt.length)) * 35) + Math.min(20, savoirs.length * 5);
  if (o.mode === "prestataire" && fiche.typeEntreprise !== "egal") score -= 10;
  if (o.type === "CDI" && (fiche.contrats || []).includes("CDI")) score += 5;
  score = Math.max(10, Math.min(95, score));
  return { score, pourquoi: [`Proche de ta recherche « ${recherche} »`, savoirs.length ? `l'annonce parle de ${savoirs.slice(0, 3).join(", ")}` : ""].filter(Boolean).join(" ; ") + "." };
}

/** Les filtres de « offres » : vues, candidatures, prestataires, contrats, mots à éviter, 14 jours, doublons. */
export function trier(brutes, { profil, postes, alertes, cands, choix, maintenant = new Date() }) {
  const fiche = profil.fiche || {}, contrats = fiche.contrats || [];
  const sansPresta = profil.prestataires === "non" || fiche.typeEntreprise === "jamais";
  const eviter = String(fiche.eviter || "").split(/[,;\n]+/).map((x) => x.trim()).filter((x) => x.length > 2);
  const limite = new Date(maintenant.getTime() - FRAICHEUR_JOURS * 864e5).toISOString().slice(0, 10);
  const deja = [...(alertes.offres || []), ...cands.map((c) => ({ url: c.lien, entreprise: c.entreprise, titre: c.poste }))];
  const urls = new Set([...(alertes.vus || []), ...deja.map((o) => o.url)].filter(Boolean));
  const cles = new Set(deja.filter((o) => o.entreprise && o.titre).map(cleSocTitre));
  const out = [];
  // le site de l'employeur passe avant l'agrégateur quand la même offre est des deux côtés
  for (const o of [...brutes].sort((a, b) => (b.siteCarriere ? 1 : 0) - (a.siteCarriere ? 1 : 0))) {
    if (!o.url || !o.titre || !/^https?:\/\//.test(o.url) || urls.has(o.url) || choix?.refusee(o) || cands.some((c) => memeOffre(c, o))) continue;
    if (o.date && o.date < limite) continue;
    if (!lieuOk(o)) continue;
    const k = o.entreprise ? cleSocTitre(o) : o.url; if (cles.has(k)) continue;
    const txt = norm(o.titre + " " + o.description);
    if (eviter.some((e) => contient(txt, e))) continue;
    if (societeExclue(profil, o)) continue;
    const type = typeContrat(o);
    if (type && contrats.length && !contrats.includes(type)) continue;
    if (stageEnTrop(profil, { ...o, type }) || horsInformatique(profil, o)) continue;
    if (fiche.tempsPartiel === true && tempsPleinSeul(o)) continue;
    const mode = !o.siteCarriere && !o.public && PRESTA.test(o.entreprise) ? "prestataire" : "direct";
    if (mode === "prestataire" && sansPresta) continue;
    // le site d'un employeur liste tous ses métiers : il faut que l'intitulé corresponde (les recherches, elles, sont déjà ciblées)
    const exact = correspond(o.titre, postes), q = exact || (o.siteCarriere ? "" : postes[0]); if (!q) continue;
    cles.add(k); urls.add(o.url);
    const n = noterMots({ ...o, type, mode }, fiche, q);
    // 27/12/2026 : offre d'une recherche (Jooble…) dont le titre ne colle à aucun poste : seul Claude peut la garder
    out.push({ ...o, type, mode, recherche: q, score: n.score, pourquoi: n.pourquoi, ...(exact ? {} : { horsTitre: true }) });
  }
  return out.sort((a, b) => (a.mode === "prestataire" ? 1 : 0) - (b.mode === "prestataire" ? 1 : 0) || b.score - a.score || String(b.date || "").localeCompare(String(a.date || "")));
}

/* ---------- Au plus 3 offres par groupe (règle de Tullio) ---------- */
const GRANDS = ["safran", "thales", "airbus", "stellantis", "dassault", "alstom", "renault", "airliquide", "schneiderelectric", "eiffage", "vinci", "bouygues", "sanofi"];
export function groupeDe(o) {
  const k = normSoc(o.groupe || o.entreprise);
  return GRANDS.find((g) => k.startsWith(g)) || k;
}
/** Candidatures qui comptent déjà pour un groupe : envoyées depuis 30 jours, ou confiées à l'agent. */
export function occupes(cands, maintenant = new Date()) {
  const n = new Map(), limite = new Date(maintenant.getTime() - 30 * 864e5).toISOString().slice(0, 10);
  for (const c of cands) {
    const k = groupeDe({ entreprise: c.entreprise });
    const compte = (c.dateEnvoi && c.dateEnvoi >= limite) || (c.statut === "a_envoyer" && ["valide", "en_cours", "bloquee"].includes(c.envoi?.statut));
    if (k && compte) n.set(k, (n.get(k) || 0) + 1);
  }
  return n;
}
export function limiterGroupes(offres, pris = new Map(), max = MAX_PAR_GROUPE) {
  const n = new Map(pris), garde = new Set();
  for (const o of [...offres].sort((a, b) => (b.score || 0) - (a.score || 0) || String(b.date || "").localeCompare(String(a.date || "")))) {
    const k = groupeDe(o);
    if (k) { if ((n.get(k) || 0) >= max) continue; n.set(k, (n.get(k) || 0) + 1); }
    garde.add(o);
  }
  return offres.filter((o) => garde.has(o));
}

const versAlerte = (o) => ({ url: o.url, titre: o.titre, entreprise: o.entreprise, ville: o.ville, type: o.type, salaire: o.salaire, source: o.source, date: o.date || "",
  description: String(o.description || "").slice(0, 3500), recherche: o.recherche, auto: true, veille: true, score: o.score, verdict: o.score >= 75 ? "fonce" : o.score >= 50 ? "tente" : "bof",
  mode: o.mode, pourquoi: o.pourquoi, ...(o.lienPostuler ? { lienPostuler: o.lienPostuler } : {}), ...(o.lienOrigine ? { lienOrigine: o.lienOrigine } : {}), ...(o.siteCarriere ? { siteCarriere: true } : {}), ...(o.groupe ? { groupe: o.groupe } : {}), ...(o.noteIA ? { noteIA: true } : {}) });

export function fusionner(alertes, nouvelles, cands, { lues, maintenant = new Date(), profil = {} }) {
  const vus = alertes.vus || [], non = new Set(vus);
  const limite = new Date(maintenant.getTime() - FRAICHEUR_JOURS * 864e5).toISOString().slice(0, 10);
  const urls = new Set(nouvelles.map((o) => o.url));
  const anciennes = (alertes.offres || []).filter((o) => !societeExclue(profil, o) && !stageEnTrop(profil, o) && !(o.auto && horsInformatique(profil, o)) && !non.has(o.url) && !non.has(cleAppli(o)) && !urls.has(o.url) && !(o.auto && o.date && o.date < limite));
  const offres = limiterGroupes([...nouvelles, ...anciennes], occupes(cands, maintenant)).slice(0, MAX_OFFRES);
  const trouvees = offres.filter((o) => urls.has(o.url)).length;
  return { ...alertes, date: maintenant.toISOString().slice(0, 10), offres, vus: vus.slice(-400),
    // « le » reste celui de la fonction « offres » s'il existe : sa propre recherche n'est pas repoussée
    auto: { ...(alertes.auto || {}), le: alertes.auto?.le || maintenant.toISOString(), veilleLe: maintenant.toISOString(), trouvees: trouvees || alertes.auto?.trouvees || 0, source: lues.join(", ") } };
}

/* ---------- Le passage d'une personne ---------- */
const DOCS = "path.eq.profil/main,path.eq.alertes/jour,path.eq.demandes/envois,path.eq.demandes/gardees,col.eq.documents,col.eq.candidatures,col.eq.cibles";
async function lireDocs(sb, owner) {
  const { data, error } = await sb.from("docs").select("path, col, data").eq("owner", owner).or(DOCS);
  if (error) throw new Error("docs : " + error.message);
  return data || [];
}

export async function veillePour(sb, owner, outils, { notesRestantes = MAX_NOTES_JOUR, maintenant = new Date(), deja = false, budget = { depense: 0, max: Infinity } } = {}) {
  const { lire, jooble, ft, sp, client, distance = distanceKm } = outils;
  const cp = sb.schema("coachplus");
  const L = await lireDocs(sb, owner);
  const choix = choixDe(L), profil = choix.profil;
  const mode = modeDe(profil, maintenant);
  if (!mode) return { ignore: "veille arrêtée, en pause, ou pas son jour" };
  if (deja && mode !== "active") return { ignore: "veille " + mode + " : déjà passée aujourd'hui" };
  const postes = postesDe(profil, mode);
  // 26/12/2026 : un profil d'avant la fiche guidée (aucune fiche du tout) mais avec ses postes est cherché aussi ; une fiche commencée doit être finie
  if ((!profil.fiche?.faite && profil.fiche) || !postes.length) return { ignore: "fiche incomplète" };
  const cv = cvDeBase(L.filter((d) => d.col === "documents"), profil);
  // budget du jour atteint : pas de Claude, note par mots-clés
  const ia = !!client && profil.accordIA?.ok === true && profil.accordIA?.veille === true && !!cv && cv.texte.length >= 200 && budget.depense < budget.max;
  // notes du jour épuisées : avec Claude on n'ajouterait rien (pas de repli sur les mots-clés), inutile de lire les sources
  if (ia && notesRestantes <= 0) return { ignore: "notes du jour épuisées", notees: 0 };
  const alertes = L.find((d) => d.path === "alertes/jour")?.data || { offres: [], vus: [] };
  const cands = L.filter((d) => d.col === "candidatures").map((d) => d.data || {});
  const cibles = L.filter((d) => d.col === "cibles").map((d) => d.data || {});
  const villes = villesDe(profil), rayon = rayonDe(profil), lieux = rayon === 0 || rayon > 60 || !villes.length ? [""] : villes;
  const auto = outils.catalogueAuto ? await outils.catalogueAuto.pour(profil, postes) : [];
  const sources = choisirSources(profil, cibles, postes, { reserve: (jooble.actif ? 1 : 0) + (ft.actif ? 1 : 0), auto });
  const { offres: brutes, lues, echecs } = await lireSources(lire, sources, postes, { maintenant });
  for (const s of sources) if (s.cible) brutes.forEach((o) => { if (o.entreprise === s.nom) o.cible = true; });
  for (const [nom, src, args] of [["Jooble", jooble, postes.slice(0, 2).flatMap((q) => lieux.map((l) => [q, l]))], ["France Travail", ft, postes.slice(0, 3).flatMap((q) => lieux.map((l) => [q, l, rayon]))]]) {
    if (!src.actif) continue;
    let n = 0, ok = 0;
    for (const a of args) {
      try { const r = await src.chercher(...a); if (r) { ok++; n += r.length; brutes.push(...r); } }
      catch (e) { echecs.push({ nom, raison: String(e.message || e).replace(/api\/\S+/g, "api/…").slice(0, 80) }); }
    }
    if (ok) lues.push({ nom, ats: "api", n });
  }
  if (sp?.actif && accepteLePublic(profil)) {
    try { const r = publiquesPour(await sp.chercher(maintenant), profil, postes); brutes.push(...r); lues.push({ nom: "Choisir le service public", ats: "donnees", n: r.length }); }
    catch (e) { echecs.push({ nom: "Choisir le service public", raison: String(e.message || e).slice(0, 80) }); }
  }

  let candidates = trier(brutes, { profil, postes, alertes, cands, choix, maintenant });
  // déjà notées un autre jour : on ne repaie pas
  const vues = new Set(), cles = candidates.map(cle);
  for (let i = 0; i < cles.length; i += 200) {
    const { data, error } = await cp.from("veille_vues").select("cle").eq("owner", owner).in("cle", cles.slice(i, i + 200));
    if (error) throw new Error("veille_vues : " + error.message);
    (data || []).forEach((v) => vues.add(v.cle));
  }
  candidates = candidates.filter((o) => !vues.has(cle(o)));
  // un groupe déjà plein ne coûte rien ; on en examine au plus le double de la règle
  candidates = limiterGroupes(candidates, occupes(cands, maintenant), MAX_PAR_GROUPE * 2);

  const usage = { e: 0, s: 0, cl: 0, ce: 0 };
  const cvBloc = ia ? { type: "text", text: `CV de la personne :\n"""\n${cv.texte}\n"""\n\nFiche :\n${texteProfil(profil)}`, cache_control: { type: "ephemeral" } } : null;
  const sansPresta = profil.prestataires === "non" || profil.fiche?.typeEntreprise === "jamais";
  const nouvelles = []; let notees = 0, essais = 0;
  // 27/12/2026 : les offres déjà dans la file, notées seulement sur les mots du titre, sont revues d'abord (Claude si accord, sinon le nouveau tri par mots)
  const revues = new Map(); // url -> ce qui change dans l'offre, ou null pour la retirer
  // 30/12/2026 : le tri par mots, gratuit, passe d'abord sur TOUTE la file ; avant, une offre hors métier attendait son tour chez Claude
  const parMotsSeuls = (alertes.offres || []).filter(parMots);
  for (const o of parMotsSeuls) if (!correspond(o.titre, postes) || horsInformatique(profil, o)) revues.set(o.url, null);
  for (const o of ia ? parMotsSeuls.filter((x) => !revues.has(x.url)).slice(0, REVOIR_PAR_PASSAGE) : []) {
    if (!(budget.depense < budget.max && notees < notesRestantes)) break;
    const c = o.description ? o : await completer(lire, o);
    let r;
    try { r = await noterOffre(client, cvBloc, { ...o, description: c.description || "" }); } catch (e) { echecs.push({ nom: "Claude", raison: String(e.message || e).slice(0, 80) }); break; }
    usage.e += r.usage.input_tokens || 0; usage.s += r.usage.output_tokens || 0; usage.cl += r.usage.cache_read_input_tokens || 0; usage.ce += r.usage.cache_creation_input_tokens || 0;
    notees++;
    budget.depense += cout({ e: r.usage.input_tokens || 0, s: r.usage.output_tokens || 0, cl: r.usage.cache_read_input_tokens || 0, ce: r.usage.cache_creation_input_tokens || 0 }, NOTEUR);
    const n = r.n;
    if (!n) continue; // réponse illisible : on garde l'offre telle quelle, revue au prochain passage
    await cp.from("veille_vues").upsert({ owner, cle: cle(o), score: n.score });
    if (!n.metier_compatible || n.score < SEUIL || (sansPresta && n.prestataire)) { revues.set(o.url, null); continue; }
    revues.set(o.url, { ...(c.description && !o.description ? { description: c.description } : {}), score: n.score, pourquoi: n.raison, verdict: n.score >= 75 ? "fonce" : "tente", ...(n.prestataire ? { mode: "prestataire" } : {}), noteIA: true });
  }
  const departs = rayon ? await villesConnues(villes, distance) : []; // région, mot de trop : ignorés
  for (let o of candidates) {
    const claude = ia && budget.depense < budget.max; // relu à chaque offre : le budget peut s'épuiser en route
    if (claude && notees >= notesRestantes) break;
    if (!claude && nouvelles.length >= 25) break;
    if (essais++ >= MAX_NOTES_JOUR * 2) break;
    if (o.detail || !o.description) o = await completer(lire, o);
    const chez = villeOffre(o.ville);
    if (rayon && departs.length && chez) {
      const d = await Promise.all(departs.map((v) => distance(v, chez)));
      if (d.every((x) => x != null && x > rayon)) continue; // trop loin de toutes les villes cherchées
    }
    if (!claude) { if (o.score >= 50 && !o.horsTitre) nouvelles.push(o); continue; }
    let r;
    try { r = await noterOffre(client, cvBloc, o); } catch (e) { echecs.push({ nom: "Claude", raison: String(e.message || e).slice(0, 80) }); break; }
    usage.e += r.usage.input_tokens || 0; usage.s += r.usage.output_tokens || 0; usage.cl += r.usage.cache_read_input_tokens || 0; usage.ce += r.usage.cache_creation_input_tokens || 0;
    notees++;
    budget.depense += cout({ e: r.usage.input_tokens || 0, s: r.usage.output_tokens || 0, cl: r.usage.cache_read_input_tokens || 0, ce: r.usage.cache_creation_input_tokens || 0 }, NOTEUR);
    const n = r.n;
    await cp.from("veille_vues").upsert({ owner, cle: cle(o), score: n ? n.score : null });
    if (!n || !n.metier_compatible || n.score < SEUIL || (sansPresta && n.prestataire)) continue;
    nouvelles.push({ ...o, score: n.score, pourquoi: n.raison, mode: n.prestataire ? "prestataire" : o.mode, noteIA: true });
  }
  nouvelles.sort((a, b) => b.score - a.score);
  let garder = limiterGroupes(nouvelles, occupes(cands, maintenant)).map(versAlerte);
  if (mode === "douce") garder = garder.filter((o) => o.verdict === "fonce").slice(0, 5);
  if (mode === "oeil") garder = garder.filter((o) => o.verdict !== "bof").slice(0, 8).map((o) => ({ ...o, evolution: true }));
  // 26/12/2026 : offre repérée sur un site d'annonces : on dit AVANT le swipe si l'agent pourra postuler chez l'employeur.
  // Aussi les offres notées « à vérifier » par la recherche automatique et les alertes mail.
  const site = { lire, cibles, cache: cacheDocs(sb, owner), maintenant, departement: outils.departement };
  garder = await marquer(garder, site);
  const verifiees = new Map((await marquer((alertes.offres || []).filter((o) => o.aVerifier), site)).map((o) => [o.url, o]));
  // 26/12/2026 : offres déjà proposées sans aucun texte (Sodern) : on va chercher leur description, quelques-unes par passage
  const remplies = new Map();
  const semaine = new Date(maintenant.getTime() - 7 * 864e5).toISOString();
  for (const o of (alertes.offres || []).filter((x) => !x.description && x.url && !(x.texteEssaye > semaine)).slice(0, REMPLIR_PAR_PASSAGE)) {
    const c = await completer(lire, o);
    remplies.set(o.url, c.description ? c : { texteEssaye: maintenant.toISOString() }); // illisible : pas réessayée avant 7 jours
  }

  // relu juste avant d'écrire : offres passées à gauche ou arrêt décidé pendant le passage
  const F = await lireDocs(sb, owner);
  const fin = choixDe(F);
  if (modeDe(fin.profil, maintenant) === null) return { ignore: "arrêtée pendant le passage", notees, coutUsd: cout(usage, NOTEUR) };
  const frais = F.find((d) => d.path === "alertes/jour")?.data || { offres: [], vus: [] };
  // une offre retirée ne revient pas à la recherche du matin (qui saute « vus »)
  const retirees = (frais.offres || []).filter((o) => revues.get(o.url) === null && parMots(o)).map((o) => o.url);
  const doc = fusionner({ ...frais, vus: [...(frais.vus || []), ...retirees], offres: (frais.offres || []).map((o) => (o.aVerifier && verifiees.get(o.url)) || (!o.description && remplies.has(o.url) ? (remplies.get(o.url).description ? { ...o, description: remplies.get(o.url).description, ville: o.ville || remplies.get(o.url).ville || "" } : { ...o, texteEssaye: remplies.get(o.url).texteEssaye }) : o)).map((o) => ({ ...o, ...revues.get(o.url) })) }, garder.filter((o) => !fin.refusee(o)), cands, { lues: lues.map((s) => s.nom), maintenant, profil: fin.profil });
  const w = await sb.from("docs").upsert({ owner, path: "alertes/jour", col: "alertes", data: doc, updated_at: new Date().toISOString() }, { onConflict: "owner,path" });
  if (w?.error) throw new Error("écriture : " + w.error.message);
  return { trouvees: garder.length, notees, ia, coutUsd: cout(usage, NOTEUR), jetons: usage, sources: lues, echecs };
}

async function marquer(offres, outils) {
  const out = [];
  for (const o of offres) out.push(await marquerAnnonce(o, outils)); // une par une : chaque site à son rythme
  return out;
}

/* ---------- Le passage pour tout le monde ---------- */
async function tousLesProfils(sb) {
  const out = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from("docs").select("owner, data").eq("path", "profil/main").order("owner").range(de, de + 999);
    if (error) throw new Error("profils : " + error.message);
    out.push(...(data || []));
    if ((data || []).length < 1000) return out;
  }
}
/** Note du jour réparties entre les passages restants (7 h 30, 12 h 30, 17 h 30, heure de Paris). */
export function quotaPassage(dejaNotees, maintenant = new Date(), max = MAX_NOTES_JOUR) {
  const h = +maintenant.toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).slice(0, 2);
  return Math.ceil(Math.max(0, max - dejaNotees) / (h < 12 ? 3 : h < 17 ? 2 : 1));
}

/* 26/12/2026 (Tullio : « toutes les offres sont sur France Travail, alors que j'avais du Safran ») : la veille ne fait que
   proposer des offres (rien n'est envoyé) : elle tourne aussi pour son compte, à côté de sa veille Claude. Ses mails, réponses
   et relances restent à ses tâches Claude tant que coachplus.config.proprio_par_appli est faux (accesMails, proprio.mjs).
   Base muette (réglage illisible) : on saute, comme avant. */
async function veilleOuverte(cp, owner) {
  return (await gardeSesTaches(cp, owner)) !== null;
}

export async function veilleTous(sb, { client = new Anthropic(), lire = creerLecteur(), maintenant = () => new Date(), actif = () => {}, distance } = {}) {
  const cp = sb.schema("coachplus"), debut = Date.now();
  const auj = maintenant().toISOString().slice(0, 10); // le quota Jooble repart à minuit UTC
  const hier = new Date(maintenant().getTime() - 3 * 864e5).toISOString().slice(0, 10);
  const journal = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await cp.from("veille_journal").select("owner, jour, le, notees, cout_usd, data").gte("jour", hier).order("owner").order("jour").range(de, de + 999);
    // sans journal, pas de plafond par jour possible : on ne fait rien (lancer supabase/veille-serveur.sql)
    if (error) throw new Error("veille_journal : " + error.message);
    journal.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  const { data: q, error: eQ } = await cp.from("veille_quota").select("n").eq("jour", auj).eq("source", "jooble").maybeSingle();
  if (eQ) throw new Error("veille_quota : " + eQ.message);
  const jooble = creerJooble(lire, { utilise: q?.n || 0 }), ft = creerFranceTravail(lire), sp = creerServicePublic({ fetch: lire.fetch });
  // part de ce passage dans ce qui reste du quota du jour
  const total = jooble.max; jooble.max = jooble.utilise + quotaPassage(jooble.utilise, maintenant(), total);
  const dernier = new Map(), duJour = new Map();
  for (const l of journal) {
    if ((Date.parse(l.le) || 0) > (dernier.get(l.owner) || 0)) dernier.set(l.owner, Date.parse(l.le));
    if (l.jour === auj) duJour.set(l.owner, l);
  }
  const personnes = (await tousLesProfils(sb))
    .filter((p) => (p.data?.fiche?.faite || (p.data && !p.data.fiche)) && (p.data.postes || []).length && p.data.veille?.active !== false && modeDe(p.data, maintenant()))
    .filter((p) => maintenant().getTime() - (dernier.get(p.owner) || 0) >= ECART_H * 3600e3)
    .sort((a, b) => (dernier.get(a.owner) || 0) - (dernier.get(b.owner) || 0));
  // ce qui a déjà été dépensé aujourd'hui chez Claude, tous comptes confondus, puis tenu à jour pendant le passage
  const budget = { max: budgetJour(), depense: journal.reduce((t, l) => t + (l.jour === auj ? Number(l.cout_usd) || 0 : 0), 0) };
  let signale = false;
  const signaler = () => { if (!signale && budget.depense >= budget.max) { signale = true; console.log(`Veille : budget Claude du jour atteint (${budget.depense.toFixed(2)} / ${budget.max} USD), notes par mots-clés seulement`); } };
  signaler();
  const catalogueAuto = await ouvrirCatalogueAuto(cp, { client, lire, maintenant });
  const out = [];
  for (const { owner } of personnes) {
    if (out.length >= LOT || Date.now() - debut > MINUTES * 60e3) break;
    if (!(await veilleOuverte(cp, owner))) continue;
    actif();
    const avant = duJour.get(owner), depenseAvant = budget.depense;
    let r;
    try { r = await veillePour(sb, owner, { lire, jooble, ft, sp, client, distance, catalogueAuto }, { notesRestantes: quotaPassage(avant?.notees || 0, maintenant()), maintenant: maintenant(), deja: !!avant, budget }); }
    catch (e) { console.error("veille", owner.slice(0, 8), e.message); r = { erreur: String(e.message).slice(0, 200) }; }
    const ligne = { owner, jour: auj, le: maintenant().toISOString(), notees: (avant?.notees || 0) + (r.notees || 0), cout_usd: +(Number(avant?.cout_usd || 0) + budget.depense - depenseAvant).toFixed(4), // compté même si le passage échoue en route
      data: { passages: [...(avant?.data?.passages || []), r].slice(-5), ...(budget.depense >= budget.max ? { budgetAtteint: true } : {}) } };
    signaler();
    const e1 = (await cp.from("veille_journal").upsert(ligne))?.error;
    const e2 = jooble.actif ? (await cp.from("veille_quota").upsert({ jour: auj, source: "jooble", n: jooble.utilise }))?.error : null;
    out.push({ owner: owner.slice(0, 8), trouvees: r.trouvees, notees: r.notees, coutUsd: r.coutUsd, lues: r.sources?.length, echecs: r.echecs?.length, ignore: r.ignore, erreur: r.erreur });
    if (e1 || e2) { console.error("journal :", (e1 || e2).message); break; }
  }
  console.log("Veille :", JSON.stringify({ personnes: out.length, attente: personnes.length - out.length, resultats: out }));
  return out;
}
