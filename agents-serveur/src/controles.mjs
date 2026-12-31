// Coach+ : ce qu'on vérifie avant d'envoyer une candidature, que ce soit le serveur (index.mjs) ou le Chrome de la
// personne (chrome.mjs) qui l'envoie. Une seule écriture de ces règles : les deux chemins s'arrêtent aux mêmes endroits.

import { societeExclue, RAISON_EXCLUE } from "./exclusions.mjs";
import { horsFiche } from "./fiche.mjs";
import { pageDe } from "./bonne-offre.mjs";
import { lienFichierAutorise } from "./navigateur.mjs";
import { MODELE } from "./agent.mjs";
import { dejaPartie, dejaSupprimee, liensDe, raisonDoublon } from "./doublon.mjs";
const RAISON_PAR_MAIL = "Ta candidature part déjà par e-mail à cette entreprise : je ne remplis pas le formulaire en plus.";
import { estDemo } from "./demo.mjs";
import { partieALaMain, pageConfirmation, RAISON_SEMBLE_PARTIE } from "./preuve.mjs";
import { lireArret, lireProfil, veilleDiscrete } from "./arret.mjs";

export const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
export const plusJours = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export async function telecharger(f, owner) {
  if (!lienFichierAutorise(f.url, owner)) throw new Error("lien de fichier refusé");
  const r = await fetch(f.url, { redirect: "error" });
  if (!r.ok) throw new Error("PDF illisible (" + r.status + ")");
  const buffer = Buffer.from(await r.arrayBuffer());
  if (buffer.length > 15e6) throw new Error("PDF trop lourd");
  return { nom: f.nom || (f.type === "cv" ? "CV.pdf" : "Lettre.pdf"), buffer };
}

// Écran « En direct » : docs path direct/<id> (même forme que les agents de Tullio, lue par direct.js)
export function directeur(sb, owner, candId, c) {
  const path = "direct/" + candId, journal = [];
  const base = { entreprise: c.entreprise || "", poste: c.poste || "", agent: "coachplus" };
  let n = 0, chaine = Promise.resolve(), main = null, url = "", capture = null, diag = null;
  const ecrire = (extra = {}) => (chaine = chaine.then(() => sb.from("docs").upsert({ owner, path, col: "direct", data: { ...base, journal, main, url, ...(capture ? { capture } : {}), ...(diag ? { diag } : {}), majLe: new Date().toISOString(), ...extra } }).then(() => {}, () => {})));
  return {
    // n = l'étape réelle (1 à 7, ETAPES de direct.js), donnée par l'agent : elle ne recule jamais ; sans elle, inchangée
    ligne: (t, etape) => { if (Number.isInteger(etape)) n = Math.max(n, Math.min(7, etape)); journal.push({ le: new Date().toISOString(), qui: "postuleur", n, t: String(t).slice(0, 120) }); return ecrire(); },
    // la page était déjà ouverte (avance.mjs) : son journal continue ici
    reprendre: (L, u) => { journal.unshift(...L); n = L.reduce((m, x) => Math.max(m, x.n || 0), n); if (u) url = u; return ecrire(); },
    // la page où est l'agent : l'appli peut ouvrir la même. Écrite seulement quand elle change.
    adresse: (u) => (u === url ? chaine : ((url = u), ecrire())),
    // « Prends la main » : { id, serveur, action, raison, jusqua } tant que la personne doit agir, sinon null
    main: (m) => { main = m; return ecrire(); },
    // la dernière image de la page (capture.mjs) : { chemin, le }, { vide, raison, le } si le site ne s'affiche pas, sinon rien
    capture: (x) => { if (!x && !capture) return chaine; capture = x; return ecrire(); },
    // page restée blanche : ce que le site n'a pas donné (navigateur.mjs, echecsDe), gardé après la fin pour trouver la cause
    diag: (L) => { diag = L && L.length ? L : ["aucune erreur"]; return ecrire(); },
    fin: () => { main = null; capture = null; return ecrire({ fin: new Date().toISOString() }); },
  };
}

// 25/12/2026 4e passe : « En pause » ou « J'arrête » sur la fiche (decision) : comme les relances, rien ne part
export const decisionBloque = (d) => d === "pause" || d === "stop";
export const misEnPause = (le, avant) => ({ envoi: { statut: "pause", pauseLe: le, annuleLe: le, avant } });
export const texteDecision = (d) => (d === "stop" ? "Rien n'est parti : tu as arrêté cette candidature" : "Rien n'est parti : tu as mis cette candidature en pause");

// 25/12/2026 4e passe, tour 4 : réglages du moment (veille, « dernier OK ») ; null = illisibles, rien ne part
async function reglagesEnvoi(sb, owner) {
  const profil = await lireProfil(sb, owner);
  const { data, error } = await sb.from("docs").select("data").eq("owner", owner).eq("path", "demandes/envois").maybeSingle();
  return profil === null || error ? null : { profil, valider: !!data?.data?.valider, parties: data?.data?.parties || [] };
}

/** L'offre de la fiche, à comparer avec la page où arrive l'agent (bonne-offre.mjs). lien : la page qu'il va ouvrir. */
export function offreDe(c, lien, profil) {
  const e = c.envoi || {}, ici = pageDe(lien);
  return { poste: c.poste, entreprise: c.entreprise, ville: c.ville, contrat: c.contrat, salaire: c.salaire, mode: c.mode, description: c.description, profil,
    sure: ici === pageDe(c.lien) || (!!e.offreOk && ici === pageDe(e.offreOk)), confirmee: !!e.offreConfirmee && ici === pageDe(e.offreConfirmee), demandee: !!(e.parMain || e.relanceLe) };
}
/** Ce n'est pas la bonne offre : la fiche repart de l'annonce d'origine, la mauvaise adresse est seulement gardée pour la montrer. */
export function patchAutreOffre(c, res, le) {
  if (res.hors) return { envoi: { ...misEnPause(le, "valide").envoi, horsFiche: true, raison: res.raison } };
  const vrai = c.lienOrigine || c.lien || "", autre = !!c.lienPostuler && pageDe(c.lienPostuler) !== pageDe(c.lien);
  return { ...(autre ? { lienPostuler: pageDe(vrai) === pageDe(c.lien) || pageDe(vrai) === pageDe(c.lienPostuler) ? "" : vrai, lienOrigine: "" } : {}),
    envoi: { statut: "bloquee", fin: le, action: "main", parToi: false, raison: res.raison, page: c.lien || vrai, reprise: "", offreRefusee: res.page || "", ...(autre ? { lienOffre: c.lien || "" } : {}), offreOk: "", offreConfirmee: "", par: "" } };
}

/**
 * La candidature prise (coachplus.prendre ou prendre_chrome) peut-elle partir ? Sinon, la fiche est mise à jour ici
 * (coachplus.finir) et la fonction renvoie null. Oui : { demo, reglages }.
 */
export async function controlerAvantEnvoi({ sb, cp, envoi_id, owner, path, c, dir }) {
  const candId = path.split("/")[1];
  // 26/12/2026 (Sodern) : la personne a fini elle-même jusqu'à la page de confirmation : « envoyée par toi », comme le bouton
  // « J'ai envoyé moi-même ». Pas un envoi de l'agent (resultat « annulee ») : rien n'est compté sur son pass.
  const aLaConfirmation = partieALaMain(c);
  if (aLaConfirmation) {
    const d = today(), site = new URL(aLaConfirmation).hostname.replace(/^www\./, "");
    const { error: e12 } = await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: { statut: "envoyee", dateEnvoi: d, prochaineRelance: plusJours(d, 7), envoi: { statut: "envoyee", fin: new Date().toISOString(), via: "toi", raison: "", parToi: false } }, p_histo: [{ date: d, texte: "Candidature envoyée par toi sur " + site }], p_suivi: { resultat: "annulee", action: "", raison: "envoyée par la personne (page de confirmation)", etapes: 0, modele: MODELE, jetons: {}, cout_usd: 0 } });
    if (e12) console.error(`[${envoi_id}] finir (envoyée par la personne) :`, e12.message);
    await dir.fin(); return null;
  }
  // jamais d'agent sur une page de confirmation (même ordre que lienSansPartenaire : ce qu'il ouvrirait)
  if (pageConfirmation(c.lienPostuler || c.envoi.lienOffre || c.lien)) {
    const { error: e13 } = await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: { envoi: { statut: "bloquee", fin: new Date().toISOString(), action: "main", parToi: false, raison: RAISON_SEMBLE_PARTIE, etat: "pas_sur", reponses: [], extrait: "", capture: "" } }, p_histo: [{ date: today(), texte: RAISON_SEMBLE_PARTIE }], p_suivi: { resultat: "annulee", action: "", raison: "page de confirmation", etapes: 0, modele: MODELE, jetons: {}, cout_usd: 0 } });
    if (e13) console.error(`[${envoi_id}] finir (confirmation) :`, e13.message);
    await dir.fin(); return null;
  }
  const demo = await estDemo(sb, owner);   // null = on ne sait pas : rien ne part, la personne relance
  if (demo === null) {
    await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: { envoi: { statut: "bloquee", fin: new Date().toISOString(), action: "main", raison: "Problème technique passager : relance l'envoi dans quelques minutes.", etat: "pas_parti" } }, p_histo: [], p_suivi: { resultat: "erreur", action: "", raison: "demo inconnu", etapes: 0, modele: MODELE, jetons: {}, cout_usd: 0 } });
    await dir.fin(); return null;
  }
  // 25/12/2026 4e passe : profil relu juste avant d'envoyer (pause, arrêt, accord IA retiré) ; illisible = rien ne part
  const arret = await lireArret(sb, owner);
  const reglages = arret === "" ? await reglagesEnvoi(sb, owner) : null;
  if (arret !== "" || !reglages) {
    const le = new Date().toISOString(), inconnu = arret === null || arret === "";
    const patch = inconnu
      ? { envoi: { statut: "bloquee", fin: le, action: "main", raison: "Problème technique passager : relance l'envoi dans quelques minutes.", etat: "pas_parti" } }
      : { envoi: { statut: "pause", pauseLe: le, annuleLe: le, avant: "valide" } };
    const texte = inconnu ? [] : [{ date: today(), texte: arret === "accord" ? "Rien n'est parti : tu as retiré ton accord pour Claude" : "Rien n'est parti : ton agent Coach+ est arrêté" }];
    const { error: e5 } = await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: patch, p_histo: texte, p_suivi: { resultat: inconnu ? "erreur" : "annulee", action: "", raison: inconnu ? "profil illisible" : "agent arrêté : " + arret, etapes: 0, modele: MODELE, jetons: {}, cout_usd: 0 } });
    if (e5) console.error(`[${envoi_id}] finir (arrêt) :`, e5.message);
    await dir.fin(); return null;
  }
  // 26/12/2026 : entreprise exclue par la personne (son employeur actuel…) : rien ne part, jamais
  const exclue = societeExclue(reglages.profil, { entreprise: c.entreprise, groupe: c.groupe, titre: c.poste, url: c.lienPostuler || c.envoi.lienOffre || c.lien });
  if (exclue) {
    const le = new Date().toISOString(), raison = RAISON_EXCLUE(exclue);
    const { error: e10 } = await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: { envoi: { statut: "pause", pauseLe: le, annuleLe: le, avant: "valide", exclue: true, raison } }, p_histo: [{ date: today(), texte: raison }], p_suivi: { resultat: "annulee", action: "", raison: "entreprise exclue", etapes: 0, modele: MODELE, jetons: {}, cout_usd: 0 } });
    if (e10) console.error(`[${envoi_id}] finir (exclue) :`, e10.message);
    await dir.fin(); return null;
  }
  if (decisionBloque(c.decision)) {
    const { error: e6 } = await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: misEnPause(new Date().toISOString(), "valide"), p_histo: [{ date: today(), texte: texteDecision(c.decision) }], p_suivi: { resultat: "annulee", action: "", raison: "candidature : " + c.decision, etapes: 0, modele: MODELE, jetons: {}, cout_usd: 0 } });
    if (e6) console.error(`[${envoi_id}] finir (pause) :`, e6.message);
    await dir.fin(); return null;
  }
  // 25/12/2026 4e passe, tour 4 : « valide » depuis avant la veille ou le « dernier OK » : ne part que si demandé à la main
  // (envoi.parMain : « Confier », « Envoyer », « Réessayer », « Reprendre » ; relanceLe : relancé par la personne)
  const aLaMain = !!(c.envoi.parMain || c.envoi.relanceLe);
  // « Mes automatismes » : envois de l'agent coupés (coachplus.envoisAuto) : la fiche passe en pause, « Reprendre » la fait partir
  const retenue = aLaMain ? "" : veilleDiscrete(reglages.profil) ? "veille" : reglages.profil.coachplus?.envoisAuto === false ? "coupe" : reglages.valider ? "ok" : "";
  if (retenue) {
    const [patch, texte, raison] = retenue === "veille" ? [misEnPause(new Date().toISOString(), "valide"), "Rien n'est parti : ta recherche est en veille", "recherche en veille"]
      : retenue === "coupe" ? [{ envoi: { ...misEnPause(new Date().toISOString(), "valide").envoi, parArret: true } }, "Rien n'est parti : tu as coupé les envois de ton agent", "envois coupés"]
      : [{ envoi: { statut: "a_valider" } }, "Rien n'est parti : ton agent Coach+ attend ton OK pour l'envoyer", "dernier OK demandé"];
    const { error: e7 } = await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: patch, p_histo: [{ date: today(), texte }], p_suivi: { resultat: "annulee", action: "", raison, etapes: 0, modele: MODELE, jetons: {}, cout_usd: 0 } });
    if (e7) console.error(`[${envoi_id}] finir (retenue) :`, e7.message);
    await dir.fin(); return null;
  }
  // 30/12/2026 : l'annonce lue ne va pas avec la fiche (stage, trop loin, sous le salaire…) : en pause avec la raison. « Reprendre » = oui de la personne
  const hors = aLaMain ? "" : await horsFiche(reglages.profil, c).catch(() => "");
  if (hors) {
    const le = new Date().toISOString(), raison = "Rien n'est parti. " + hors;
    const { error: e14 } = await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: { envoi: { ...misEnPause(le, "valide").envoi, horsFiche: true, raison } }, p_histo: [{ date: today(), texte: raison }], p_suivi: { resultat: "annulee", action: "", raison: "hors fiche", etapes: 0, modele: MODELE, jetons: {}, cout_usd: 0 } });
    if (e14) console.error(`[${envoi_id}] finir (hors fiche) :`, e14.message);
    await dir.fin(); return null;
  }
  // tour 11 : cette adresse (ou, 26/12, la même offre chez la même société) a déjà reçu une candidature : rien ne part
  const lienVise = c.lienPostuler || c.envoi.lienOffre || c.lien;
  // 30/12/2026 (tour 2) : la candidature part (ou est partie) par e-mail : pas de formulaire en plus
  const parMail = !demo && ["envoi_en_cours", "envoye"].includes(c.mailCandidature?.statut);
  const doublon = demo ? false : parMail || await dejaPartie(sb, owner, candId, [lienVise, ...liensDe(c)], c)
    .then((d) => (d === false && !aLaMain && dejaSupprimee(reglages.parties, c) ? "proche" : d));
  if (doublon !== false) {
    const raison = parMail ? RAISON_PAR_MAIL : doublon ? raisonDoublon(doublon) : "Problème technique passager : relance l'envoi dans quelques minutes.";
    const { error: e9 } = await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: { envoi: { statut: "bloquee", fin: new Date().toISOString(), action: "main", parToi: false, raison, etat: "pas_parti", reponses: [], extrait: "", capture: "" } }, p_histo: doublon ? [{ date: today(), texte: raison }] : [], p_suivi: { resultat: doublon ? "annulee" : "erreur", action: "", raison: doublon ? "doublon" : "doublon inconnu", etapes: 0, modele: MODELE, jetons: {}, cout_usd: 0 } });
    if (e9) console.error(`[${envoi_id}] finir (doublon) :`, e9.message);
    await dir.fin(); return null;
  }
  return { demo, reglages };
}
