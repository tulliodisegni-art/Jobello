// Coach+ : le serveur des agents. Il se réveille quand la base l'appelle (/reveil), envoie les candidatures
// en attente une par une, écrit l'avancement dans l'écran « En direct », puis s'éteint quand il n'y a plus rien.
//
// Variables d'environnement (secrets de l'hébergeur, jamais dans le code) :
//   SUPABASE_URL            https://plfxbkyxgjeovxlahasg.supabase.co
//   SUPABASE_SECRET_KEY     clé secrète (service_role) de la base Jobolino
//   ANTHROPIC_API_KEY       clé Claude d'OFFICINA DISEGNI
//   COACHPLUS_CLE           secret partagé avec la base (Vault « coachplus_cle ») pour /reveil
//   AGENTS_EN_PARALLELE     (facultatif) 2 par défaut
//   SESSIONS_CLE            clé de chiffrement des connexions gardées (32 octets en base64 : openssl rand -base64 32)
//   ADRESSE_PUBLIQUE        (facultatif) https://jobolino-agents.fly.dev, l'adresse que l'appli appelle pour « Prends la main »

import { societeExclue } from "./exclusions.mjs";
import http from "node:http";
import { iaPour, iaTous } from "./ia.mjs";
import { demandesPour, demandesTous } from "./demandes.mjs";
import { contactsPour, purgerContacts, opposer, compteurOpposition } from "./contact.mjs";
import { reglagesMails } from "./proprio.mjs";
import { demarrerReception } from "./reception.mjs";
import { createClient } from "@supabase/supabase-js";
import { ouvrirNavigateur, lancerChromium, borne } from "./navigateur.mjs";
import Anthropic from "@anthropic-ai/sdk";
import { envoyerCandidature, MODELE } from "./agent.mjs";
import { phraseArret, ficheArret } from "./preuve.mjs";
import { dejaPartie, raisonDoublon } from "./doublon.mjs";
import { controlerAvantEnvoi, offreDe, patchAutreOffre, telecharger, directeur, today, plusJours, decisionBloque, misEnPause, texteDecision } from "./controles.mjs";
import { routesChrome, attenteNavigateur, noterRefus, dejaRefuse } from "./chrome.mjs";
import { noterClicEnvoi, finirSur } from "./clic.mjs";
import { creerCapture, purger, oublier } from "./capture.mjs";
import { menage } from "./casier.mjs";
import { trouverSiteEmployeur, cacheDocs, lienSansPartenaire } from "./site-employeur.mjs";
import { ouvrirMain, routeMain, suivreTravail, demandeMain, mainsOuvertes, CORS, proprietaire, lireCorps } from "./main.mjs";
import { lireSession, garderSession } from "./sessions.mjs";
import { creerAvances } from "./avance.mjs";
import { estDemo, RES_DEMO } from "./demo.mjs";
import { chercherTous, consignesPerso } from "./chercheur.mjs";
import { veilleTous } from "./veille.mjs";
import { lireOffrePour } from "./lire-offre.mjs";
import { lireArret, lireProfil, lireEnvoi, plusAEnvoyer, travailCoupe } from "./arret.mjs";
import { dossiersTous, dossierCoupe, SYSTEME_DOSSIER, A_TRAITER } from "./dossier.mjs";
import { pageAppli, pdfCandidature, fichiersAJour } from "./pdf.mjs";
import { courrierTous, lienConnexion, retourConnexion, confirmerConnexion, deconnecter, adresseSansGmail, demandesEnAttente, cles as clesGoogle } from "./gmail.mjs";

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false }, db: { schema: "public" } });
const cp = sb.schema("coachplus");
const PARALLELE = +(process.env.AGENTS_EN_PARALLELE || 2);
const ARRET_INACTIF_MS = 4 * 60e3;
const ADRESSE = (process.env.ADRESSE_PUBLIQUE || "https://jobolino-agents.fly.dev").replace(/\/$/, "");
// 30/12/2026 : Google ne valide que des adresses sur un domaine à nous (« Google n'a pas validé cette appli ») : le retour de Google
// passe par jobolino.officinadisegni.fr (même serveur). Cette adresse doit être dans « URI de redirection » du client Google.
const ADRESSE_GOOGLE = (process.env.ADRESSE_GOOGLE || "https://jobolino.officinadisegni.fr").replace(/\/$/, "");
const PAGES_SOURCE = "https://tulliodisegni-art.github.io/Jobello/";
const PAGES = { "/": "decouvrir.html", "/decouvrir": "decouvrir.html", "/confidentialite": "confidentialite.html", "/conditions": "cgu.html", "/mentions-legales": "mentions-legales.html", "/supprimer-compte": "supprimer-compte.html" };
const cachePages = new Map();
async function pagePublique(fichier) {
  const c = cachePages.get(fichier); if (c && Date.now() - c.t < 600e3) return c.h;
  const r = await fetch(PAGES_SOURCE + fichier); if (!r.ok) throw new Error("page " + r.status);
  // liens relatifs (images, styles, appli, autres pages) : vers l'appli en ligne
  // sauf les pages servies ici et les ancres (#tarifs), qui restent sur notre domaine : Google vérifie que la confidentialité y est
  const ici = Object.entries(PAGES).filter(([k]) => k !== "/decouvrir");
  const h = (await r.text()).replace(/<head([^>]*)>/i, `<head$1><base href="${PAGES_SOURCE}">`)
    .replace(/href="([\w-]+\.html)?(#[\w-]*)?"/g, (tout, page, ancre) => {
      const trouve = ici.find(([, f]) => f === (page || fichier));
      return trouve && (page || ancre) ? `href="${ADRESSE_GOOGLE}${trouve[0]}${ancre || ""}"` : tout;
    });
  cachePages.set(fichier, { t: Date.now(), h });
  return h;
}
let dernierTravail = Date.now(), recherche = null, courrier = null, veille = null;
const oppositionPermise = compteurOpposition(); // garde-fou : 10 demandes par heure et par connexion, 200 en tout
const iaEnCours = new Set(), dossiersEnCours = new Set();
let receptions = 0;   // mails transférés en cours de traitement

// Clés du serveur (appels de la base, connexions gardées) : rangées dans le coffre de Supabase, lues au démarrage.
// Ainsi l'hébergeur n'a besoin que de 3 secrets (ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SECRET_KEY).
// Une variable d'environnement, si elle est mise, garde la priorité.
try {
  const { data, error } = await cp.rpc("cles_serveur");
  if (error) throw error;
  if (!process.env.COACHPLUS_CLE && data && data.coachplus) process.env.COACHPLUS_CLE = data.coachplus;
  if (!process.env.SESSIONS_CLE && data && data.sessions) process.env.SESSIONS_CLE = data.sessions;
  if (!process.env.GOOGLE_CLIENT_ID && data && data.google_id) process.env.GOOGLE_CLIENT_ID = data.google_id;
  if (!process.env.GOOGLE_CLIENT_SECRET && data && data.google_secret) process.env.GOOGLE_CLIENT_SECRET = data.google_secret;
  if (!process.env.JOOBLE_KEY && data && data.jooble) process.env.JOOBLE_KEY = data.jooble;
} catch (e) { console.error("clés du coffre :", e.message || e); }

// Notification sur le téléphone : la personne n'a peut-être pas l'appli ouverte quand l'agent a besoin d'elle
async function notifier(owner, candId, c, raison) {
  const { error } = await sb.from("push_queue").upsert({
    user_id: owner, app: "jobello", key: "main:" + candId + ":" + Date.now(), kind: "agents", send_at: new Date().toISOString(),
    title: "Ton agent a besoin de toi (" + (c.entreprise || "candidature") + ")",
    body: raison + " Ouvre Jobolino : tu le fais, puis il continue tout seul.",
    url: "./?direct=1",
  });
  if (error) console.error("notification :", error.message);
}

// La personne a touché « Annuler l'envoi » (envoi.statut = pause), l'a reprise, ou a supprimé la candidature : l'agent s'arrête.
// Lecture limitée à une toutes les 3 secondes, sauf juste avant un clic. En cas d'erreur de lecture, on continue (on ne bloque pas un envoi pour rien).
const lecturesAnnul = new Map();
async function annuleeParLaPersonne(owner, path, frais = false, debut = "") {
  const k = owner + "/" + path, m = lecturesAnnul.get(k);
  if (!frais && m && Date.now() - m.le < 3000) return m.oui; // avant un clic (peut-être « Envoyer ») : toujours relu
  const { data, error } = await lireEnvoi(sb, owner, path);
  // 25/12/2026 4e passe : arrêt ou accord IA retiré pendant le travail : l'agent s'arrête avant son prochain clic
  if (await lireArret(sb, owner)) { lecturesAnnul.set(k, { le: Date.now(), oui: true }); return true; }
  if (error) return false;
  // pause, candidature supprimée, ou fiche qui n'est plus « en cours » pour CE travail (reprise puis reprise par un autre agent) :
  // ce travail s'arrête, pour qu'une candidature ne soit jamais envoyée deux fois
  // 25/12/2026 4e passe, tour 7 : pareil si la candidature n'est plus « à envoyer » (abandon, envoyée à la main…)
  const oui = travailCoupe(data, debut);
  lecturesAnnul.set(k, { le: Date.now(), oui });
  return oui;
}

// L'offre chez l'employeur quand le lien est un site d'annonces (alerte mail, swipe)
const lireCiblesDe = async (owner) => ((await sb.from("docs").select("data").eq("owner", owner).eq("col", "cibles")).data || []).map((x) => x.data || {});
const chercheurDe = (owner, c) => async (url) => trouverSiteEmployeur({ url, titre: c.poste, entreprise: c.entreprise, ville: c.ville, contrat: c.contrat, description: c.description }, { client: new Anthropic(), cibles: await lireCiblesDe(owner), cache: cacheDocs(sb, owner) });

// 30/12/2026 (Tullio) : le site de l'employeur ouvert dès le swipe, pendant que l'appli écrit le CV et la lettre (avance.mjs)
let agentsAuTravail = 0;
const avances = creerAvances({ sb, cp, places: () => PARALLELE - agentsAuTravail, lienDe: async (owner, c) => lienSansPartenaire(c, await lireCiblesDe(owner)), chercheurDe,
  actif: () => { dernierTravail = Date.now(); } });

async function traiterUne() {
  const { data: job, error } = await cp.rpc("prendre");
  if (error) { console.error("prendre :", error.message); return false; }
  if (!job) return false;
  dernierTravail = Date.now();
  const { envoi_id, owner, path, data: c } = job, candId = path.split("/")[1];
  const dir = directeur(sb, owner, candId, c);
  console.log(`[${envoi_id}] ${c.entreprise} · ${c.poste}`);
  let nav = null, res, capture = null;
  const finTravail = suivreTravail(owner, candId);
  let etatAgent = {}; // clic d'envoi, réponses données, fichiers joints (preuve.mjs)
  const controle = await controlerAvantEnvoi({ sb, cp, envoi_id, owner, path, c, dir });
  if (!controle) { await avances.abandonner(owner, c.lien); finTravail(); dernierTravail = Date.now(); return true; }
  const { demo, reglages } = controle;
  // prise par le Chrome de la personne puis abandonnée (ordinateur éteint) : le site refuse le serveur, inutile d'essayer
  // ou site qui l'a déjà refusé cette semaine (Safran, 30/12 : relancé trois fois pour rien)
  const cible = c.lienPostuler || c.envoi.lienOffre || c.lien;
  if (!demo && (c.envoi.par === "chrome" || dejaRefuse(c.envoi, cible))) {
    const { error: e11 } = await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: { envoi: { statut: "bloquee", action: "navigateur", raison: "Ce site refuse notre serveur.", fin: new Date().toISOString(), par: "" } }, p_histo: [], p_suivi: { resultat: "annulee", action: "navigateur", raison: "attend Chrome", etapes: 0, modele: MODELE, jetons: {}, cout_usd: 0 } });
    if (e11) console.error(`[${envoi_id}] finir (navigateur) :`, e11.message);
    await avances.abandonner(owner, c.lien); finTravail(); await dir.fin(); dernierTravail = Date.now(); return true;
  }
  if (demo) { finTravail(); res = RES_DEMO; await dir.ligne("Compte de démonstration : l'agent montre ce qu'il ferait, rien n'est envoyé."); }
  else try {
    const fichiers = {};
    for (const f of await fichiersAJour({ sb, owner, candId, c, lancer: lancerChromium })) if (f.url && (f.type === "cv" || f.type === "lettre")) fichiers[f.type] = await telecharger(f, owner);
    // la page ouverte dès le swipe, si elle est toujours là ; sinon, un navigateur neuf comme avant
    const avance = await avances.reprendre(owner, c);
    if (avance) { nav = avance.nav; etatAgent = avance.suivi; await dir.reprendre(avance.journal, avance.adresse()); }
    else nav = await ouvrirNavigateur(await lireSession(cp, owner).catch(() => null));
    capture = creerCapture({ sb, owner, envoiId: envoi_id, dir });
    // La personne fait elle-même l'étape (connexion, compte, robot, question), puis l'agent continue
    const main = async ({ action, raison, page }) => {
      const dit = phraseArret(raison, etatAgent, etatAgent.clicEnvoi ? "pas_sur" : "pas_parti");
      const r = await ouvrirMain({ owner, action, raison: action === "demande" ? raison : dit, candId, page, fichiers, suivi: etatAgent, prevenir: async (m) => {
        await dir.main({ ...m, serveur: ADRESSE });
        if (action !== "demande") await notifier(owner, candId, c, dit); // « Prendre la main » : la personne est déjà devant
      } });
      await dir.main(null);
      await garderSession(cp, owner, nav.context); // connexion gardée pour les fois suivantes, même si la personne a fermé avant la fin
      return r;
    };
    const consigne = [c.envoi.consigne, consignesPerso(reglages.profil)].filter(Boolean).join("\n\n");
    // offre sur un site qui interdit les robots (alerte mail, swipe) : d'abord le site de l'employeur
    const lienVu = lienSansPartenaire(c, await lireCiblesDe(owner));
    const chercherEmployeur = chercheurDe(owner, c);
    const dejaEnvoyee = async (url) => {
      const d = await dejaPartie(sb, owner, candId, [url], { ...c, lienPostuler: url });
      return typeof d === "string" ? raisonDoublon(d) : d !== false;
    };
    const noterClic = () => noterClicEnvoi(sb, owner, path, envoi_id);
    const tache = { dejaCompte: !!c.envoi.dejaCompte, compteAttendu: ["inscription", "compte", "connexion"].includes(c.envoi.action), suivi: etatAgent, chercherEmployeur, dejaEnvoyee, noterClic, consigne, lien: lienVu, lienOrigine: c.lienOrigine || "", offre: offreDe(c, lienVu, reglages.profil), diag: dir.diag, adresse: dir.adresse, capture: capture.prendre, demandeMain: () => { const le = c.envoi.mainLe; c.envoi.mainLe = ""; return demandeMain(owner, candId, le); }, entreprise: c.entreprise, poste: c.poste, source: c.source, fichiers, main, annule: async (frais) => (frais && !!societeExclue((await lireProfil(sb, owner)) || reglages.profil, { entreprise: c.entreprise, groupe: c.groupe })) || annuleeParLaPersonne(owner, path, frais, c.envoi.debut),
      exclue: (societe) => societeExclue(reglages.profil, { entreprise: societe }) };
    // 31/12/2026 (tour 6) : au-delà d'1 h 15 (travail, dossier et « Prendre la main » compris), l'agent est bloqué : la place est rendue
    res = await borne(avance ? avance.continuer(tache, dir) : envoyerCandidature(tache, nav, dir.ligne), 75 * 60e3);
    await garderSession(cp, owner, nav.context);
  } catch (e) {
    console.error(`[${envoi_id}]`, e);
    res = { resultat: "bloquee", action: "site", raison: "L'agent a rencontré une erreur technique sur ce site.", page: etatAgent.onglet?.url() || c.lien, etapes: 0, jetons: {}, coutUsd: 0, erreur: true, etat: etatAgent.clicEnvoi || etatAgent.postule?.poste ? "pas_sur" : "pas_parti" };
  } finally { finTravail(); await avances.abandonner(owner, c.lien); try { await nav?.browser.close(); } catch {} } // avances : sans effet si la page a été reprise
  // « pas sûr » : la dernière image reste (22 h au plus, purge de la base) pour vérifier ; sinon elle part avec la candidature
  const image = res?.etat === "pas_sur" ? await capture?.garder() : "";
  if (!image) await capture?.effacer();

  const maintenant = new Date().toISOString(), d = today();
  const ok = res.resultat === "envoyee";
  const etat = ok ? "parti" : res.etat || "pas_parti";
  const arretFiche = { ...ficheArret(etatAgent, etat, res.extrait), capture: image || "" };
  if (!ok && res.action !== "exclue" && res.resultat !== "annulee") res.raison = phraseArret(res.raison, etatAgent, etat);
  if (demo) {
    // l'écran montre le parcours complet (comme une vraie candidature), et dit partout que rien n'est parti
    const patch = { statut: "envoyee", dateEnvoi: d, envoi: { statut: "envoyee", fin: maintenant, via: "Démonstration (rien n'est parti)", demo: true } };
    const histo = [{ date: d, texte: "Démonstration : ton agent Coach+ aurait envoyé cette candidature. Rien n'est parti (compte de démonstration)." }];
    const { error: e3 } = await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: patch, p_histo: histo, p_suivi: { resultat: "demo", action: "", raison: "demo", etapes: 0, modele: MODELE, jetons: {}, cout_usd: 0 } });
    if (e3) console.error(`[${envoi_id}] finir (démo) :`, e3.message);
    await dir.fin(); dernierTravail = Date.now(); return true;
  }
  // Annulée par la personne (pendant le travail, ou juste avant le résultat) : on laisse sa pause telle quelle
  if (!ok && (res.resultat === "annulee" || await annuleeParLaPersonne(owner, path, true, c.envoi.debut))) {
    const { data: f } = await lireEnvoi(sb, owner, path);   // pause mise sur la fiche pendant le travail : l'envoi passe en pause
    const dec = decisionBloque(f?.decision) ? f.decision : "", close = plusAEnvoyer(f);
    // 31/12/2026 (tour 6) : recherche en pause ou agent arrêté pendant le travail : la fiche passe en pause elle aussi (sinon « en cours » sans fin)
    const arrete = !dec && !close && f?.statut === "en_cours" && (!f.debut || f.debut === c.envoi.debut);
    // un envoi déjà noté « envoyée » ou en pause par la personne reste tel quel
    const { error: e4 } = await cp.rpc("finir", { p_envoi_id: envoi_id, p_patch: arrete || ((dec || close) && f.statut === "en_cours") ? { envoi: { ...misEnPause(maintenant, "valide").envoi, ...(arrete ? { parArret: true } : {}), ...arretFiche } } : etatAgent.clicEnvoi ? { envoi: arretFiche } : {}, p_histo: [{ date: d, texte: close ? "Ton agent Coach+ s'est arrêté : cette candidature n'est plus « à envoyer »" : dec ? texteDecision(dec) : arrete ? "Ton agent Coach+ s'est arrêté : ta recherche est en pause ou ton agent est arrêté. Reprends l'envoi sur la fiche quand tu veux" : "Ton agent Coach+ s'est arrêté : tu as annulé l'envoi" }], p_suivi: { resultat: "annulee", action: "", raison: "annulée par la personne", etapes: res.etapes || 0, modele: res.modele || MODELE, jetons: res.jetons || {}, cout_usd: res.coutUsd || 0 } });
    if (e4) console.error(`[${envoi_id}] finir (annulée) :`, e4.message);
    await dir.fin(); dernierTravail = Date.now();
    console.log(`[${envoi_id}] annulée par la personne`);
    return true;
  }
  const ACTION = { compte: "compte", inscription: "inscription", connexion: "connexion", captcha: "main", question: "main", case: "main", offre_fermee: "main", site: "main" };
  const parToi = res.action === "toi" && etat !== "pas_sur";   // « à envoyer par toi » : dossier prêt, lien de l'offre d'origine
  const patch = !ok && res.action === "offre" ? patchAutreOffre(c, res, maintenant)
    : !ok && res.action === "exclue"
    ? { envoi: { statut: "pause", pauseLe: maintenant, annuleLe: maintenant, avant: "valide", exclue: true, raison: res.raison } }
    : ok
    ? { statut: "envoyee", dateEnvoi: d, prochaineRelance: plusJours(d, 7), envoi: { statut: "envoyee", fin: maintenant, via: res.parPersonne ? "toi" : "Agent Coach+" } }
    : parToi
      ? { envoi: { statut: "bloquee", fin: maintenant, action: "main", parToi: true, raison: res.raison, page: res.page, reprise: "" } }
    : res.action === "offre_fermee"
      ? { envoi: { statut: "bloquee", fin: maintenant, action: "main", raison: res.raison, page: res.page } }
      : { envoi: { statut: "bloquee", fin: maintenant, action: ACTION[res.action] || "main", raison: res.raison, page: res.page, reprise: res.page } };
  if (patch.envoi && !parToi) patch.envoi.parToi = false;
  patch.envoi.offreRefusee ||= "";
  if (res.offreVue && res.action !== "offre") patch.envoi.offreOk = res.offreVue; // déjà comparée : une reprise sur le formulaire seul passe
  // coachplus.finir fusionne l'envoi : tout est réécrit à chaque fin, rien ne reste d'un essai précédent
  Object.assign(patch.envoi, arretFiche);
  // 26/12/2026 : le site refuse notre serveur (et rien n'a pu partir) : c'est le Chrome de la personne qui la fera
  const auNavigateur = !ok && reglages.profil.coachplus?.chrome !== false && attenteNavigateur(res, res.employeur?.lienPostuler || c.lienPostuler || c.envoi.lienOffre || c.lien);
  if (auNavigateur) patch.envoi = { ...auNavigateur, ...noterRefus(res.page || c.lienPostuler || c.lien), raison: phraseArret(auNavigateur.raison, etatAgent, "pas_parti"), ...arretFiche, fin: maintenant, page: res.page, reprise: res.page };
  const histo = [{ date: d, texte: res.parPersonne ? "Candidature envoyée par toi, depuis la fenêtre de ton agent" : ok ? "Candidature envoyée par ton agent Coach+" : auNavigateur ? "Ce site refuse notre serveur : ta candidature attend ton ordinateur (Chrome avec Jobolino)" : parToi ? "À envoyer par toi : " + res.raison : "Ton agent Coach+ s'est arrêté : " + res.raison }];
  if (res.employeur && res.action !== "offre") {
    Object.assign(patch, { lienOrigine: res.employeur.lienOrigine, lienPostuler: res.employeur.lienPostuler });
    histo.unshift({ date: d, texte: "Offre retrouvée sur le site de " + res.employeur.societe });
  }
  // envoyée par la personne : pas comptée sur son pass (comme « J'ai envoyé moi-même »)
  const suivi = { resultat: res.erreur ? "erreur" : res.parPersonne ? "annulee" : res.resultat, action: res.action, raison: res.raison, etapes: res.etapes, modele: res.modele || MODELE, jetons: res.jetons, cout_usd: res.coutUsd };
  const { error: e2 } = await finirSur(cp, { p_envoi_id: envoi_id, p_patch: patch, p_histo: histo, p_suivi: suivi });
  if (e2) console.error(`[${envoi_id}] finir (5 essais) :`, e2.message); // l'envoi noté avant le clic la gardera « à vérifier »
  if (parToi) {
    const { error: e8 } = await sb.from("push_queue").upsert({ user_id: owner, app: "jobello", key: "partoi:" + candId, kind: "agents", send_at: maintenant,
      title: "À envoyer par toi (" + (c.entreprise || "candidature") + ")", body: res.raison, url: "./?ouvrir=" + candId });
    if (e8) console.error("notification :", e8.message);
  }
  if (!ok) await dir.ligne("Arrêt : " + res.raison);
  await dir.fin();
  console.log(`[${envoi_id}] ${res.resultat} (${res.action}) en ${res.etapes} étapes, ${res.coutUsd} $`);
  dernierTravail = Date.now();
  if (ok) contactApresEnvoi(owner);
  return true;
}

// Dossier de compétences (bouton « Créer le dossier de compétences », 22/12/2026) : l'agent de candidature avec la consigne
// SYSTEME_DOSSIER, « Prends la main » compris ; la réponse au recruteur reste à valider (voir dossier.mjs)
function outilsDossier(owner) {
  const pousser = (key, title, body, url) => sb.from("push_queue").upsert({ user_id: owner, app: "jobello", key, kind: "envoi", send_at: new Date().toISOString(), title, body, url }, { onConflict: "user_id,app,key", ignoreDuplicates: true }).then(() => {}, () => {});
  return {
    pousser,
    async fichierCv(c, candId, profil, docs) {
      const f = (c.envoi?.fichiers || []).find((x) => x.type === "cv" && x.url);
      if (f) { try { return await telecharger(f, owner); } catch {} }
      const base = cvDeBaseDoc(docs, profil); if (!base) return null;
      const browser = await lancerChromium();
      try { const page = await pageAppli(browser); const [pdf] = await pdfCandidature(page, sb, owner, profil, candId + "-dossier", [["cv", base]]); return pdf ? await telecharger(pdf, owner) : null; }
      finally { await browser.close().catch(() => {}); }
    },
    async lancerAgent({ c, candId, lien, plateforme, consigne, fichiers }) {
      const dir = directeur(sb, owner, candId, { ...c, poste: "Dossier de compétences " + (plateforme || "") });
      const journal = [], ligne = (t, etape) => { journal.push(String(t)); return dir.ligne(t, etape); };
      let nav = null, res;
      try {
        nav = await ouvrirNavigateur(await lireSession(cp, owner).catch(() => null));
        const main = async ({ action, raison, page }) => {
          const r = await ouvrirMain({ owner, action, raison, candId, page, fichiers, prevenir: async (m) => { await dir.main({ ...m, serveur: ADRESSE }); await notifier(owner, candId, c, raison); } });
          await dir.main(null);
          if (r.ok) await garderSession(cp, owner, nav.context);
          return r;
        };
        // 25/12/2026 4e passe : agent arrêté, « Annuler », fiche en pause ou close : le dossier s'arrête à sa prochaine étape
        res = await envoyerCandidature({ systeme: SYSTEME_DOSSIER, consigne, lien, entreprise: c.entreprise, poste: "Dossier de compétences " + (plateforme || ""), fichiers, main, annule: () => dossierCoupe(sb, owner, candId) }, nav, ligne);
        await garderSession(cp, owner, nav.context);
        if (res.resultat === "envoyee") await ligne("Dossier enregistré ✓ Je prépare ta réponse, tu la valides");
      } catch (e) {
        console.error("dossier agent :", e.message);
        res = { resultat: "bloquee", action: "site", raison: "L'agent a rencontré une erreur technique sur ce site.", page: lien, jetons: {} };
      } finally { try { await nav?.browser.close(); } catch {} await dir.fin(); }
      return { res, journal };
    },
  };
}
function cvDeBaseDoc(docs, profil) {
  const cvs = docs.filter((d) => d.data && d.data.type === "cv");
  const parId = profil.fiche && profil.fiche.cvDocId && cvs.find((d) => d.path === "documents/" + profil.fiche.cvDocId);
  const d = parId || cvs.find((x) => /mon cv actuel/i.test(x.data.nom || "")) || cvs.filter((x) => !x.data.adapte).sort((a, b) => String(b.data.updatedAt || "").localeCompare(String(a.data.updatedAt || "")))[0];
  return d ? { ...d.data, id: d.path.split("/")[1] } : null;
}
async function lancerDossiers(owners) {
  for (const owner of owners) {
    if (dossiersEnCours.has(owner)) continue;
    dossiersEnCours.add(owner);   // verrou posé avant l'attente : deux appels proches ne traitent pas deux fois
    if ((await estDemo(sb, owner)) !== false) { dossiersEnCours.delete(owner); continue; }   // démo, ou on ne sait pas : plus tard   // compte de démonstration : pas d'agent sur un vrai site
    dernierTravail = Date.now();
    dossiersTous(sb, cp, [owner], outilsDossier).then((b) => b.length && console.log("dossiers :", JSON.stringify(b))).catch((e) => console.error("dossiers :", e.message))
      .finally(() => { dossiersEnCours.delete(owner); dernierTravail = Date.now(); });
  }
}
async function dossiersEnAttente() {
  const { data } = await sb.from("docs").select("owner").eq("col", "candidatures").in("data->dossierCompetences->>statut", A_TRAITER).limit(200);
  return [...new Set((data || []).map((d) => d.owner))];
}

function travailler() {
  // 30/12/2026 (Tullio) : une place libre sert tout de suite. Avant, une 2e candidature attendait la fin de la 1re : le site ouvert
  // dès le swipe aurait attendu pour rien.
  for (let i = agentsAuTravail; i < PARALLELE; i++) voie();
}
async function voie() {
  agentsAuTravail++;
  try { while (await traiterUne()) { /* suivante */ } }
  catch (e) { console.error("travail :", e.message || e); }
  finally { agentsAuTravail--; dernierTravail = Date.now(); }
}

// Candidatures faites par le Chrome de la personne (site qui refuse le serveur)
const chrome = routesChrome({ sb, cp, actif: () => { dernierTravail = Date.now(); }, apresEnvoi: (owner) => contactApresEnvoi(owner) });
// 01/01/2027 : candidature partie : on cherche tout de suite à qui écrire (contact.mjs) ; en cas d'échec, le passage de chaque heure reprend
async function contactApresEnvoi(owner) {
  dernierTravail = Date.now();
  const { data: actif } = await cp.rpc("abonne_actif", { p_owner: owner }).then((r) => r, () => ({})); // Coach+ fini pendant l'envoi : rien
  if (actif === true) await contactsPour(sb, cp, owner).catch((e) => console.error("contact :", e.message)).finally(() => { dernierTravail = Date.now(); });
}

http.createServer(async (req, res) => {
  if ((req.url || "").startsWith("/main/")) {
    try { if (await routeMain(sb, req, res)) return; } catch (e) { console.error("main :", e.message); if (!res.headersSent) res.writeHead(500, CORS).end(); return; }
  }
  if ((req.url || "").startsWith("/chrome/")) {
    try { await chrome.route(req, res); } catch (e) { console.error("chrome :", e.message); if (!res.headersSent) res.writeHead(500).end(); }
    return;
  }
  // Images de page restées plus de 22 h (appelée par la base, supabase/captures-agent.sql)
  if (req.method === "POST" && req.url === "/captures/purge") {
    if (!process.env.COACHPLUS_CLE || req.headers["x-cle"] !== process.env.COACHPLUS_CLE) { res.writeHead(403).end(); return; }
    dernierTravail = Date.now();
    try { const n = await purger(sb, (await lireCorps(req, 100_000)).chemins); res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, effacees: n })); }
    catch (e) { console.error("captures :", e.message || e); if (!res.headersSent) res.writeHead(500).end(); }
    return;
  }
  if (req.method === "POST" && req.url === "/reveil") {
    if (!process.env.COACHPLUS_CLE || req.headers["x-cle"] !== process.env.COACHPLUS_CLE) { res.writeHead(403).end(); return; }
    travailler();
    res.writeHead(202, { "content-type": "application/json" }).end('{"ok":true}');
    return;
  }
  // Le chercheur : trouve les offres à 50 % et plus et prépare les dossiers (appelé par la base deux fois par jour)
  if (req.method === "POST" && req.url === "/chercher") {
    if (!process.env.COACHPLUS_CLE || req.headers["x-cle"] !== process.env.COACHPLUS_CLE) { res.writeHead(403).end(); return; }
    if (!recherche) { dernierTravail = Date.now(); recherche = chercherTous(sb, undefined, lancerChromium).catch((e) => console.error("chercheur :", e)).finally(() => { recherche = null; dernierTravail = Date.now(); }); }
    res.writeHead(202, { "content-type": "application/json" }).end('{"ok":true}');
    return;
  }
  // La veille d'offres de tous les comptes (appelée par la base 3 fois par jour, voir supabase/veille-serveur.sql)
  if (req.method === "POST" && req.url === "/veille") {
    if (!process.env.COACHPLUS_CLE || req.headers["x-cle"] !== process.env.COACHPLUS_CLE) { res.writeHead(403).end(); return; }
    if (!veille) { dernierTravail = Date.now(); veille = veilleTous(sb, { actif: () => { dernierTravail = Date.now(); } }).catch((e) => console.error("veille :", e.message)).finally(() => { veille = null; dernierTravail = Date.now(); }); }
    res.writeHead(202, { "content-type": "application/json" }).end('{"ok":true}');
    return;
  }
  // « Connecter mon Gmail » : l'appli demande le lien Google (jeton de la personne), Google revient sur /gmail/retour
  if ((req.url || "").startsWith("/gmail/")) {
    const chemin = (req.url || "").split("?")[0];
    if (req.method === "OPTIONS") { res.writeHead(204, CORS).end(); return; }
    dernierTravail = Date.now(); // la personne est en train de relier son Gmail : pas d'arrêt au milieu
    try {
      if (chemin === "/gmail/retour" && req.method === "GET") {
        const emailCompte = async (o) => { const { data } = await sb.auth.admin.getUserById(o); return data?.user?.email || ""; };
        const aller = await retourConnexion(cp, req.url, ADRESSE_GOOGLE, emailCompte);
        if (aller && aller.page) { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "referrer-policy": "no-referrer" }).end(aller.page); return; }
        res.writeHead(302, { location: aller, "cache-control": "no-store" }).end(); return;
      }
      if (chemin === "/gmail/confirmer" && req.method === "POST") {
        let corps = ""; for await (const m of req) { corps += m; if (corps.length > 2000) break; }
        res.writeHead(303, { location: await confirmerConnexion(cp, corps), "cache-control": "no-store" }).end(); return;
      }
      if ((chemin === "/gmail/lien" || chemin === "/gmail/deconnecter" || chemin === "/gmail/adresse") && req.method === "POST") {
        const owner = await proprietaire(sb, req);
        if (!owner) { res.writeHead(403, CORS).end(); return; }
        if (chemin === "/gmail/adresse") {   // sans Gmail : juste l'adresse Jobolino où faire suivre ses mails
          const { data: actif } = await cp.rpc("abonne_actif", { p_owner: owner });
          if (!actif && !(await reglagesMails(cp))?.pourTous) { res.writeHead(403, CORS).end(); return; }
          const source = (new URL(req.url, "https://x").searchParams.get("source") || "").toLowerCase();
          res.writeHead(200, { ...CORS, "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(await adresseSansGmail(cp, owner, source))); return;
        }
        if (chemin === "/gmail/deconnecter") { const r = await deconnecter(cp, owner); res.writeHead(200, { ...CORS, "content-type": "application/json" }).end(JSON.stringify({ ok: true, revoque: r?.revoque !== false })); return; }
        if (!clesGoogle().id) { res.writeHead(503, CORS).end(); return; }
        res.writeHead(200, { ...CORS, "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ url: lienConnexion(owner, ADRESSE_GOOGLE) })); return;
      }
    } catch (e) { console.error("gmail :", e.message); if (!res.headersSent) res.writeHead(500, CORS).end(); return; }
    res.writeHead(404, CORS).end(); return;
  }
  // Toutes les heures : lit les mails des recruteurs et envoie ce que les personnes ont validé
  if (req.method === "POST" && req.url === "/mails") {
    if (!process.env.COACHPLUS_CLE || req.headers["x-cle"] !== process.env.COACHPLUS_CLE) { res.writeHead(403).end(); return; }
    if (!courrier) { dernierTravail = Date.now(); courrier = courrierTous(sb, cp).then((b) => console.log("mails :", JSON.stringify(b))).catch((e) => console.error("mails :", e))
      .then(() => iaTous(sb, cp)).then((b) => b.length && console.log("ia :", JSON.stringify(b))).catch((e) => console.error("ia :", e))
      .then(() => purgerContacts(sb)).then((n) => n && console.log("contacts non gardés effacés :", n)).catch((e) => console.error("contact :", e.message))
      .then(() => demandesTous(sb, cp)).then((b) => b.length && console.log("demandes :", JSON.stringify(b))).catch((e) => console.error("demandes :", e))
      .then(() => dossiersEnAttente()).then(lancerDossiers).catch((e) => console.error("dossiers :", e.message)).finally(() => { courrier = null; dernierTravail = Date.now(); }); }
    res.writeHead(202, { "content-type": "application/json" }).end('{"ok":true}');
    return;
  }
  // Prépa d'entretien, 5 questions, « Qui sont-ils ? » : l'appli prévient dès qu'elle a mis une demande dans demandes/ia
  if ((req.url || "").split("?")[0] === "/ia") {
    if (req.method === "OPTIONS") { res.writeHead(204, CORS).end(); return; }
    if (req.method !== "POST") { res.writeHead(405, CORS).end(); return; }
    try {
      const owner = await proprietaire(sb, req);
      const { data: actif } = owner ? await cp.rpc("abonne_actif", { p_owner: owner }) : { data: false };
      if (!owner || !actif) { res.writeHead(403, CORS).end(); return; }
      if (!iaEnCours.has(owner)) { iaEnCours.add(owner); dernierTravail = Date.now(); iaPour(sb, cp, owner).catch((e) => console.error("ia :", e.message))
        .then(() => contactsPour(sb, cp, owner)).catch((e) => console.error("contact :", e.message))
        .then(() => demandesPour(sb, cp, owner)).catch((e) => console.error("demandes :", e.message)).finally(() => { iaEnCours.delete(owner); dernierTravail = Date.now(); }); }
      res.writeHead(202, { ...CORS, "content-type": "application/json" }).end('{"ok":true}');
    } catch (e) { console.error("ia :", e.message); if (!res.headersSent) res.writeHead(500, CORS).end(); }
    return;
  }
  // « Ne plus être proposé » (opposition.html) : sans compte, n'importe qui peut s'opposer
  if ((req.url || "").split("?")[0] === "/opposition") {
    if (req.method === "OPTIONS") { res.writeHead(204, CORS).end(); return; }
    if (req.method !== "POST") { res.writeHead(405, CORS).end(); return; }
    try {
      if (!oppositionPermise(req.headers["fly-client-ip"] || req.socket.remoteAddress)) { res.writeHead(429, CORS).end(); return; }
      dernierTravail = Date.now();
      const r = await opposer(sb, cp, await lireCorps(req, 1000));
      res.writeHead(200, { ...CORS, "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(r));
    } catch (e) { console.error("opposition :", e.message); if (!res.headersSent) res.writeHead(500, CORS).end(); }
    return;
  }
  // Offre proposée sans texte : l'appli demande sa description avant de préparer le dossier (voir lire-offre.mjs)
  // Compte supprimé : ses images de candidature partent tout de suite (capture.mjs), sans attendre le filet des 24 h
  if ((req.url || "").split("?")[0] === "/captures/oublier") {
    if (req.method === "OPTIONS") { res.writeHead(204, CORS).end(); return; }
    if (req.method !== "POST") { res.writeHead(405, CORS).end(); return; }
    try {
      const owner = await proprietaire(sb, req);
      if (!owner) { res.writeHead(403, CORS).end(); return; }
      dernierTravail = Date.now();
      const n = await oublier(sb, owner);
      res.writeHead(200, { ...CORS, "content-type": "application/json" }).end(JSON.stringify({ ok: true, effacees: n }));
    } catch (e) { console.error("captures, oubli :", e.message || e); if (!res.headersSent) res.writeHead(500, CORS).end(); }
    return;
  }
  if ((req.url || "").split("?")[0] === "/lire-offre") {
    if (req.method === "OPTIONS") { res.writeHead(204, CORS).end(); return; }
    if (req.method !== "POST") { res.writeHead(405, CORS).end(); return; }
    try {
      const owner = await proprietaire(sb, req);
      if (!owner) { res.writeHead(403, CORS).end(); return; }
      dernierTravail = Date.now();
      const r = await lireOffrePour(sb, owner, (await lireCorps(req, 4000)).url);
      res.writeHead(200, { ...CORS, "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(r));
    } catch (e) { console.error("lire-offre :", e.message); if (!res.headersSent) res.writeHead(500, CORS).end(); }
    return;
  }
  // Le site de l'employeur dès le swipe : ouvrir, suivre, fermer (avance.mjs)
  if ((req.url || "").split("?")[0] === "/avance") {
    try { await avances.route(req, res); } catch (e) { console.error("avance :", e.message); if (!res.headersSent) res.writeHead(500, CORS).end(); }
    return;
  }
  // « Créer le dossier de compétences » : l'appli prévient dès que la personne a touché le bouton (ou collé le lien)
  if ((req.url || "").split("?")[0] === "/dossier") {
    if (req.method === "OPTIONS") { res.writeHead(204, CORS).end(); return; }
    if (req.method !== "POST") { res.writeHead(405, CORS).end(); return; }
    try {
      const owner = await proprietaire(sb, req);
      const { data: actif } = owner ? await cp.rpc("abonne_actif", { p_owner: owner }) : { data: false };
      if (!owner || !actif) { res.writeHead(403, CORS).end(); return; }
      lancerDossiers([owner]);
      res.writeHead(202, { ...CORS, "content-type": "application/json" }).end('{"ok":true}');
    } catch (e) { console.error("dossier :", e.message); if (!res.headersSent) res.writeHead(500, CORS).end(); }
    return;
  }
  // Pages publiques de Jobolino sur le domaine d'OFFICINA DISEGNI (exigé par Google) : copie des pages de l'appli
  const page = PAGES[(req.url || "").split("?")[0]];
  if (req.method === "GET" && page) {
    try {
      const h = await pagePublique(page);
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=600" }).end(h);
    } catch (e) { console.error("page :", e.message); res.writeHead(502).end(); }
    return;
  }
  if (req.url === "/sante") { res.writeHead(200).end("ok"); return; }
  res.writeHead(404).end();
}).listen(+(process.env.PORT || 8080), () => { console.log("Agents Coach+ prêts"); travailler(); menage(sb, cp).then((n) => n && console.log("ménage : réponses sur le casier effacées dans", n, "fiches")).catch((e) => console.error("ménage :", e.message)); });

// Réception des mails transférés (port 25 côté internet, 2525 dans la machine)
demarrerReception({ sb, cp, occupe: (oui) => { receptions = Math.max(0, receptions + (oui ? 1 : -1)); dernierTravail = Date.now(); } });

// Extinction quand il n'y a plus de travail : l'hébergeur le rallume au prochain /reveil
setInterval(() => { if (!agentsAuTravail && !recherche && !courrier && !veille && !iaEnCours.size && !dossiersEnCours.size && !receptions && !mainsOuvertes() && !avances.ouvertes() && !chrome.enCours() && !demandesEnAttente() && Date.now() - dernierTravail > ARRET_INACTIF_MS) { console.log("Plus rien à faire : arrêt"); process.exit(0); } }, 30e3);
