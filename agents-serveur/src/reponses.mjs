// Réponses automatiques aux recruteurs et relances par e-mail, pour les testeurs / abonnés Coach+ (22/12/2026, demande de Tullio :
// « que tout soit pareil que pour moi, dans les moindres détails »). Les textes sont ceux de l'appli (replyText, relanceText dans index.html).
//
// - Réponses : SEULEMENT si la personne a coché « Répondre tout seul aux recruteurs » (profil.coachplus.reponsesAuto, décochée par défaut).
//   25/12/2026 4e passe : seulement pour un entretien, seulement si l'expéditeur correspond à la candidature, avec un texte écrit
//   par ce code (rien de ce que l'IA a lu dans le mail). Jour libre → on accepte ; déjà un entretien ce jour-là → 3 autres moments.
//   Tout le reste attend « Valider et envoyer ».
// - Relances : comme chez Tullio (seuls mails qui partent tout seuls, règle du 17/12), à la date de relance de la fiche, par e-mail
//   seulement quand on a la vraie adresse du recruteur (jamais une adresse relais), 2 relances au plus, puis on arrête.
//
// Le Gmail de Tullio n'est branché ici que si coachplus.config.proprio_par_appli est vrai (proprio.mjs).
// Ouvert à tout compte connecté, abonné ou non (25/12/2026). Limites des relances : 7 jours entre deux mails à la même
// personne, 2 par candidature, 8 par passage, 20 par jour.

import { societeExclue } from "./exclusions.mjs";
import { agentArrete, veilleDiscrete, candidatureFermee } from "./arret.mjs";

export const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
export const plusJours = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const okMail = (a) => /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(String(a || "").trim());
// adresses relais (et plateformes) : on n'y écrit jamais, le message n'arriverait à personne
export const relais = (a) => /no[-_.]?reply|ne[-_.]?pas[-_.]?repondre|do[-_.]?not[-_.]?reply|notification|mailer-daemon|@([^@]*\.)?(indeed|indeedemail|indeedmail|linkedin|hellowork|welcometothejungle|apec|glassdoor|meteojob|cadremploi|monster|jooble|smartrecruiters|workday|myworkday|taleo|successfactors|greenhouse|lever|teamtailor|jobteaser|francetravail|pole-emploi)\./i.test(String(a || ""));
// Refus net de Gmail (4xx) : le mail n'est pas parti. Coupure, délai, 408, 5xx ou réponse perdue : il a pu partir.
export const pasParti = (e) => e?.statut >= 400 && e.statut < 500 && e.statut !== 408;
const normTxt = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/* L'expéditeur du mail est-il connu de la candidature ? Adresse notée par la personne sur la fiche, ou domaine exactement au nom de la société
   (jamais pour une boîte grand public : n'importe qui peut ouvrir un Gmail). */
const GRAND_PUBLIC = /^(gmail|googlemail|yahoo|hotmail|outlook|live|msn|icloud|me|mac|orange|wanadoo|free|sfr|neuf|laposte|proton|protonmail|aol|gmx|mail|yandex|zoho)$/;
export function expediteurConnu(a, c) {
  const adr = String(a || "").trim().toLowerCase();
  if (!c || !okMail(adr) || relais(adr)) return false;
  // seulement les adresses écrites par la personne (pas c.contact ni c.mails, remplis aussi par le serveur à la lecture d'un mail)
  const notees = [c.recruteur?.email, c.email, c.mailCandidature?.a]
    .join(" ").toLowerCase().match(/[^\s@<>,;:()"'·]+@[^\s@<>,;:()"'·]+\.[a-z]{2,}/g) || [];
  if (notees.includes(adr)) return true;
  const parts = adr.split("@")[1].split(".");
  let i = parts.length - 2; if (i > 0 && /^(co|com|org|net|gouv|asso)$/.test(parts[i])) i--;
  const dom = String(parts[i] || "").replace(/[^a-z0-9]/g, "");
  if (!dom || GRAND_PUBLIC.test(dom)) return false;
  return [c.entreprise, c.groupe].some((n) => {
    const x = normTxt(n).replace(/\b(sas|sasu|sa|sarl|group|groupe|france)\b/g, "").replace(/ /g, "");
    // égalité stricte (« acme-evil.com » n'est pas « Acme ») et extension courante (« acme.xyz » ne compte pas)
    return x.length >= 2 && dom === x && /^(fr|com|eu|net|org|io|co|be|ch|lu|ca|de|uk|it|es)$/.test(parts[parts.length - 1]);
  });
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const jour = (d) => new Date(d + "T12:00:00Z");
const dayFr = (d) => d ? `${JOURS[jour(d).getUTCDay()]} ${jour(d).getUTCDate()} ${MOIS[jour(d).getUTCMonth()]}` : "";
const jourMois = (d) => d ? `${jour(d).getUTCDate()} ${MOIS[jour(d).getUTCMonth()]}` : "";
const dayEn = (d) => d ? jour(d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }) : "";
const dateEnL = (d) => d ? jour(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }) : "";
const hFr = (h) => h ? String(h).replace(/^0(\d)/, "$1").replace(":", " h ").replace(/ h 00$/, " h") : "";
const hEn = (h) => { const [H, M] = String(h).split(":").map(Number), h12 = H % 12 || 12; return `${h12}${M ? ":" + String(M).padStart(2, "0") : ""} ${H < 12 ? "am" : "pm"}`; };
const dePoste = (x) => (/^[aeiouyéèêàâîôûh]/i.test(x) ? "d'" : "de ") + x;
const posteNet = (c) => String(c.poste || "").replace(/\s*\(?\b[FHMW]\s*\/\s*[FHMW]\b\)?\s*$/i, "").trim();

/* Créneaux (appli : dispoRule / rpCreneaux). Sans horaires dans le profil, une personne en recherche est libre en journée. */
function dispoRule(profil) {
  const d = profil.dispos;
  if (!d) return { soir: "09:00", tt: [1, 2, 3, 4, 5] };
  return { soir: d.soir || "17:00", tt: Array.isArray(d.teletravail) ? d.teletravail.map(Number) : [5] };
}
const occupe = (d, c, cands) => cands.some((x) => x.id !== c.id && x.dateEntretien === d && !["refus", "abandon"].includes(x.statut));
function creneaux(c, profil, cands, pre = 3) {
  const { tt } = dispoRule(profil), out = []; let d = today(), n = 0;
  while (out.length < 9 && n++ < 30) {
    d = plusJours(d, 1); const wd = jour(d).getUTCDay();
    if (wd >= 1 && wd <= 5 && d !== c.reponseMail?.dateProp && !/-(12-25|01-01|05-01|07-14|08-15|11-01|11-11)$/.test(d)) out.push({ d, p: tt.includes(wd) ? "journee" : "soir", on: false });
  }
  let k = 0; out.forEach((x) => { if (k < pre && !occupe(x.d, c, cands)) { x.on = true; k++; } });
  return out;
}
const rpEn = (R) => /^(dear|hello|hi)\b/i.test(R.salut || "") || /\b(thank you|available|interview|please)\b/i.test(R.texte || "");
function slotLabel(x, en, profil) {
  const { soir } = dispoRule(profil);
  if (en) return `on ${dayEn(x.d)} ${x.p === "journee" ? "between 9 am and 6 pm" : "from " + hEn(soir)}`;
  return `le ${dayFr(x.d)} ${x.p === "journee" ? "entre 9 h et 18 h" : "à partir de " + hFr(soir)}`;
}
const rpJoin = (a, en) => a.length > 1 ? a.slice(0, -1).join(", ") + (en ? " or " : " ou ") + a[a.length - 1] : a[0] || "";
const signature = (profil, mail) => [profil.nom || "", profil.telephone, mail ? profil.email : ""].filter(Boolean).join("\n");

/** 30/12/2026 (règlement IA, art. 50, oui de Tullio) : un mail parti sans que la personne l'ait validé dit, en haut, qu'il vient
 *  d'un assistant IA et pour qui. Ajoutée au moment de l'envoi : une réponse redevenue « à valider » ne la porte pas. */
export function avecMention(texte, profil) {
  const nom = String(profil?.nom || "").replace(/\s+/g, " ").trim();
  const m = /^(dear|hello|hi)\b/i.test(String(texte).trim())
    ? `[This message was sent automatically by Jobolino, an AI assistant, on behalf of ${nom || "the person signing below"}.]`
    : `[Message envoyé automatiquement par Jobolino, un assistant IA, au nom de ${nom || "la personne qui signe ci-dessous"}.]`;
  return `${m}\n\n${texte}`;
}

/** Texte de la réponse, comme replyText dans l'appli. */
export function texteReponse(c, profil, { sansIA = false } = {}) {
  const R = c.reponseMail, en = rpEn(R), besoin = R.mode === "autre" || R.type === "entretien";
  let body = R.texte;
  if (besoin) {
    const dispo = rpJoin((R.creneaux || []).filter((x) => x.on).map((x) => slotLabel(x, en, profil)), en);
    const t = c.typeEntretien || "", via = /teams/i.test(t) ? (en ? " on Teams" : " sur Teams") : /zoom/i.test(t) ? (en ? " on Zoom" : " sur Zoom") : /meet/i.test(t) ? (en ? " on Google Meet" : " sur Google Meet") : /phone|t.l.phone/i.test(t) ? (en ? " by phone" : " par téléphone") : "";
    if (R.mode === "autre") {
      const prop = R.dateProp ? (en ? ` on ${dayEn(R.dateProp)}${R.heureProp ? " at " + hEn(R.heureProp) : ""}` : ` le ${dayFr(R.dateProp)}${R.heureProp ? " à " + hFr(R.heureProp) : ""}`) : (en ? " at the proposed time" : " au moment proposé");
      body = en ? `Thank you very much for your message, I would be glad to talk with you. Unfortunately I am not available${prop}.` + (dispo ? ` I could however make myself available ${dispo}.` : " Could you suggest another time?")
        : `Merci beaucoup pour votre message, je suis ravi de pouvoir échanger avec vous. Je ne suis malheureusement pas disponible${prop}.` + (dispo ? ` Je pourrais en revanche me libérer ${dispo}.` : " Pourriez-vous me proposer un autre moment ?");
    } else if (sansIA && R.dateProp) {
      // réponse automatique : acceptation écrite par le code (jour, heure, format), jamais le texte de l'IA
      const quand = en ? ` on ${dayEn(R.dateProp)}${R.heureProp ? " at " + hEn(R.heureProp) : ""}` : ` le ${dayFr(R.dateProp)}${R.heureProp ? " à " + hFr(R.heureProp) : ""}`;
      body = en ? `Thank you for your message. I am pleased to confirm our interview${quand}${via}. I look forward to speaking with you.`
        : `Merci beaucoup pour votre message. Je vous confirme notre entretien${quand}${via}. Au plaisir d'échanger avec vous.`;
    } else if (R.type === "entretien" && R.dateProp) {
      body = R.texte + (dispo ? (en ? ` Should this time no longer suit you, I would also be available ${dispo}.` : ` Si ce créneau ne vous convenait plus, je suis aussi disponible ${dispo}.`) : "");
    } else body = en ? `Thank you for your message, I would be glad to talk with you${via}. ` + (dispo ? `I am available ${dispo}. Please let me know which slot suits you best.` : "Could you suggest a few slots that suit you?")
      : `Merci beaucoup pour votre message, je serais ravi d'échanger avec vous${via}. ` + (dispo ? `Je suis disponible ${dispo}. Dites-moi le moment qui vous convient le mieux.` : "Pourriez-vous me proposer quelques créneaux ?");
  }
  return `${sansIA ? (en ? "Hello," : "Bonjour,") : R.salut || "Bonjour,"}\n\n${body}\n\n${en ? "Best regards" : "Bien cordialement"},\n${signature(profil)}`;
}

/**
 * Case cochée : la réponse préparée pour ce mail est validée toute seule (elle part dans le même passage).
 * @returns {boolean} vrai si la réponse est validée
 */
export function validerSeul(c, profil, cands, avant = null) {
  const R = c.reponseMail;
  if (!(profil.coachplus && profil.coachplus.reponsesAuto) || !R || R.valide || R.envoye || !String(R.texte || "").trim()) return false;
  // 25/12/2026 4e passe, tour 4 : agent arrêté, veille, ou fiche close (avant ou après ce mail) : la réponse reste à valider
  if (agentArrete(profil) || veilleDiscrete(profil) || candidatureFermee(c) || candidatureFermee(avant) || societeExclue(profil, c)) return false;
  // 25/12/2026 4e passe : un entretien seulement, d'un expéditeur que la candidature connaissait AVANT ce mail
  if (R.type !== "entretien" || !okMail(R.a) || relais(R.a) || !expediteurConnu(R.a, avant)) return false;
  // 26/12/2026 : aucune date proposée par le recruteur (il demande les disponibilités) : jamais de créneau choisi à sa place
  if (!R.dateProp) return false;
  // Jamais d'envoi tout seul vers une adresse qui n'est pas l'expéditeur réel du mail (adresse lue dans le texte, ou ancienne réponse)
  if (R.aSure !== true) return false;
  if (R.dateProp && (!/^\d{4}-\d{2}-\d{2}$/.test(R.dateProp) || Number.isNaN(Date.parse(R.dateProp)) || R.dateProp < today())) return false;
  if (R.heureProp && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(R.heureProp)) return false;
  const conflit = R.type === "entretien" && R.dateProp && occupe(R.dateProp, c, cands);
  if (conflit) R.mode = "autre";
  if (R.mode === "autre" || R.type === "entretien") R.creneaux = creneaux(c, profil, cands, R.type === "entretien" && R.dateProp && R.mode !== "autre" ? 0 : 3);
  const draft = texteReponse(c, profil, { sansIA: true }).trim();
  const slots = (R.creneaux || []).filter((x) => x.on).map((x) => slotLabel(x, false, profil).replace(/^le /, ""));
  const objet = String(R.objetRecu || "").trim() || `Entretien, ${c.poste || ""}`;   // l'objet du recruteur, pas celui de l'IA
  const le = new Date().toISOString();   // seulLe = valideLe : validée par la case, pas par la personne (gmail.mjs)
  c.reponseMail = { ...R, objet, draft, valide: true, valideLe: le, seulLe: le, auto: true, envoyeAuto: true, creneauxProposes: slots };
  if (conflit && c.dateEntretien === R.dateProp) { c.dateEntretien = ""; c.heureEntretien = ""; c.entretienAConfirmer = true; }
  c.historique = [...(c.historique || []), { date: today(), texte: R.mode === "autre" ? `Réponse automatique : tu avais déjà un entretien ce jour-là, autres moments proposés (${slots.join(", ")})` : R.dateProp ? `Réponse automatique : entretien du ${jourMois(R.dateProp)} accepté` : "Réponse automatique : tes disponibilités proposées" }];
  return true;
}

/* ---------- Relances (appli : relanceText, relanceTextEn, relLang, recruiterOf) ---------- */
function langue(c) {
  for (const k of ["langueRelance", "langueMerci"]) if (c[k] === "en" || c[k] === "fr") return c[k];
  if (c.langue === "en" || (c.langueDocs === "en" && c.langue !== "fr")) return "en";
  if (c.langue === "fr") return "fr";
  const m = [...(c.mails || [])].reverse().find((x) => x.texte && !relais(x.email || "")) || [...(c.mails || [])].reverse().find((x) => x.texte);
  const t = " " + normTxt(m?.texte || "") + " ";
  const en = (t.match(/ (?:the|and|your|you|we|our|interview|thank|regards|would|with)(?= )/g) || []).length, fr = (t.match(/ (?:le|la|les|vous|nous|votre|entretien|merci|cordialement|avec|pour)(?= )/g) || []).length;
  return en > fr + 2 ? "en" : "fr";
}
// Boîte grand public (Gmail, Orange…) : rien ne dit que c'est l'employeur (un proche peut écrire « ta candidature chez Acme ? »)
const grandPublic = (a) => { const p = String(a || "").trim().toLowerCase().split("@")[1]?.split(".") || []; return p.slice(0, -1).some((x) => GRAND_PUBLIC.test(x)); };
/** La vraie adresse du recruteur (jamais une adresse relais de plateforme). */
export function adresseRecruteur(c, moi = []) {
  const miennes = new Set(moi.map((a) => String(a || "").trim().toLowerCase()).filter(Boolean));
  const ok = (a) => okMail(a) && !relais(a) && !miennes.has(String(a).trim().toLowerCase());
  if (ok(c.recruteur?.email)) return c.recruteur.email.trim();
  // Une adresse lue dans le texte d'un mail (« écrivez à x@… ») ne reçoit jamais d'envoi tout seul. Seul l'expéditeur réel
  // compte (x.reel, posé par le serveur) : un mail collé dans l'appli ne l'est jamais.
  // 30/12/2026 (tour 2) : d'abord l'employeur reconnu, puis l'adresse à qui la candidature est partie, puis un autre expéditeur
  // professionnel (cabinet) ; jamais une boîte grand public que la personne n'a pas notée elle-même.
  const douteux = (x) => x.reel && grandPublic(x.email) && !expediteurConnu(x.email, c);
  const lues = new Set((c.mails || []).flatMap((x) => (x.reel && !douteux(x) ? [x.emailLu] : [x.email, x.emailLu])).filter(Boolean).map((a) => String(a).trim().toLowerCase()));
  const recus = [...(c.mails || [])].reverse().filter((x) => x.reel && ok(x.email) && !douteux(x));
  const m = recus.find((x) => expediteurConnu(x.email, c)); if (m) return m.email.trim();
  if (c.mailCandidature && c.mailCandidature.envoyeLe && ok(c.mailCandidature.a)) return c.mailCandidature.a.trim();
  if (recus[0]) return recus[0].email.trim();
  const t = [c.email, c.contact].join(" ").match(/[^\s@<>,;:()"']+@[^\s@<>,;:()"']+\.[a-z]{2,}/gi) || [];
  return t.find((a) => ok(a) && !lues.has(a.trim().toLowerCase())) || "";
}
const nbRelances = (c) => (c.historique || []).filter((h) => /^relanc(?!e repouss)/i.test(h.texte || "")).length;
const apresEntretien = (c) => c.statut === "entretien" && !!c.dateEntretien && c.dateEntretien < today();

const MAX_PAR_JOUR = 20;
const jourParis = (le) => { const d = new Date(le); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }); };
/** Jour du dernier mail parti vers cette personne, toutes candidatures confondues ("" = jamais). */
export function dernierEnvoi(cands, a) {
  const x = String(a || "").trim().toLowerCase();
  return cands.flatMap((c) => [[c.relanceAuto?.a, c.relanceAuto?.le], [c.reponseMail?.a, c.reponseMail?.envoyeLe], [c.mailAuto?.a, c.mailAuto?.envoyeLe], [c.mailCandidature?.a, c.mailCandidature?.envoyeLe], [c.relanceMail?.a, c.relanceMail?.envoyeLe]])
    .filter(([vers, le]) => le && String(vers || "").trim().toLowerCase() === x).map(([, le]) => jourParis(le)).sort().pop() || "";
}

export function texteRelance(c, profil) {
  const sig = signature(profil, true), deja = nbRelances(c), ref = c.refOffre;
  if (langue(c) === "en") {
    const salut = c.contact && !/@|\d{4}/.test(c.contact) ? `Dear ${c.contact},` : "Hello,";
    const poste = posteNet(c) || "engineering", at = c.entreprise ? " at " + c.entreprise : "", r = ref ? ` (ref. ${ref})` : "", quand = c.dateEnvoi ? ` on ${dateEnL(c.dateEnvoi)}` : "";
    if (apresEntretien(c)) return `${salut}\n\nI am following up after our interview on ${dateEnL(c.dateEntretien)} for the ${poste} position. I would be glad to hear how the process is moving forward.\n\nThe role still interests me very much, and I remain available for the next step whenever it suits you.\n\nBest regards,\n${sig}`;
    if (deja >= 1) return `${salut}\n\nI am getting back to you one last time about my application for the ${poste} position${at}${r}.\n\nIf the position has already been filled, a short reply would be enough. Otherwise, I am still very interested and happy to talk whenever it suits you.\n\nBest regards,\n${sig}`;
    return `${salut}\n\nI applied${quand} for the ${poste} position${at}${r}, and I wanted to ask where the recruitment process stands.\n\nThe role still interests me very much. If it helps, I would be happy to have a call or a video meeting.\n\nBest regards,\n${sig}`;
  }
  const qui = c.contact && !/@|\d{4}/.test(c.contact) ? `Bonjour ${c.contact},` : "Bonjour,";
  const quand = c.dateEnvoi ? ` le ${jourMois(c.dateEnvoi)}` : "", poste = c.poste || "…", chez = c.entreprise ? " chez " + c.entreprise : "", r = ref ? ` (réf. ${ref})` : "";
  const kw = (c.motsCles || []).filter((k) => String(k).length < 40).slice(0, 1).map((k) => { const w = String(k).trim(); return /^[A-ZÀ-Ý][a-zà-ÿ'’-]*$/.test(w.split(/\s+/)[0]) && !/^[A-Z0-9]{2,}/.test(w) ? w[0].toLowerCase() + w.slice(1) : w; });
  if (apresEntretien(c)) return `${qui}\n\nJe reviens vers vous après notre entretien du ${jourMois(c.dateEntretien)} pour le poste ${dePoste(posteNet(c))}. J'aimerais savoir où en est la suite du processus.\n\nCe poste m'intéresse toujours beaucoup et je reste disponible pour la prochaine étape, au moment qui vous arrange.\n\nBien cordialement,\n${sig}`;
  if (deja >= 1) return `${qui}\n\nJe reviens une dernière fois vers vous au sujet de ma candidature au poste ${dePoste(poste)}${chez}${r}.\n\nSi le poste est déjà pourvu, un mot de votre part me suffit. Sinon, je reste très intéressé et disponible pour en parler quand cela vous arrange.\n\nBien cordialement,\n${sig}`;
  return `${qui}\n\nJ'ai postulé${quand} au poste ${dePoste(poste)}${chez}${r} et je voulais savoir où en était le recrutement.\n\nLe poste m'intéresse toujours beaucoup${kw.length ? `, en particulier pour la partie ${kw[0]}` : ""}. Si cela peut vous être utile, je suis disponible pour un échange au téléphone ou en visio.\n\nBien cordialement,\n${sig}`;
}

/** « Ne pas relancer » choisi dans « À faire » (c.sansRelance = date du choix) ; un entretien fixé depuis ouvre une nouvelle étape. Même règle : index.html */
export const sansRelance = (c) => !!c.sansRelance && !(c.dateEntretien && c.dateEntretien > c.sansRelance);

/** Les candidatures à relancer aujourd'hui (même règle que « Relancer X » dans l'appli). */
export function aRelancer(cands, profil, moi = []) {
  const miennes = [...moi, profil.email];
  if (profil.coachplus?.relancesAuto === false) return [];   // interrupteur « Relancer tout seul » (allumé par défaut)
  // sans lecture des mails, on relancerait quelqu'un qui a peut-être répondu ; les fiches d'avant une coupure restent à la main
  if (profil.coachplus?.lectureMails === false) return [];
  const repris = String(profil.coachplus?.lectureMailsRepriseLe || "").slice(0, 10);
  const rech = profil.recherche || {};
  if (["pause", "arret", "oeil", "douce"].includes(rech.mode)) return [];
  if (agentArrete(profil)) return [];   // 25/12/2026 4e passe, tour 2 : accord IA retiré = plus aucune relance non plus
  const t = today();
  // 25/12 : une échéance passée depuis plus de 14 jours (vieille candidature, transfert tout juste réglé) ne part pas toute seule
  const vieille = (() => { const d = new Date(t + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 14); return d.toISOString().slice(0, 10); })();
  return cands.filter((c) => (["envoyee", "relancee"].includes(c.statut) || apresEntretien(c)) && !["stop", "pause"].includes(c.decision) && !sansRelance(c)
    && !societeExclue(profil, c) && c.prochaineRelance && c.prochaineRelance <= t && c.prochaineRelance >= vieille && !c.relancePar && !c.archive && nbRelances(c) < 2 && adresseRecruteur(c, miennes)
    && !(c.relanceAuto && c.relanceAuto.enCours) && !["a_envoyer", "envoi_en_cours"].includes(c.relanceMail?.statut) && (!repris || String(c.dateEnvoi || "") > repris));
}

/** Envoie les relances du jour depuis le Gmail de la personne. */
export async function relancer({ sb, owner, gm, mime, profil, lireCands, relire, ecrire, reserver = async (c) => { await ecrire(c); return true; }, pousser, max = 8, moi = [] }) {
  const faits = [];
  // elle a pu partir : comptée comme faite (jamais refaite le lendemain), à vérifier par la personne
  const interrompue = async (c, a, texte) => {
    const dit = "À vérifier par toi : la relance a été interrompue, elle est peut-être déjà partie. Regarde tes mails envoyés.", dernier = nbRelances(c) >= 1;
    if (c.statut !== "entretien") c.statut = "relancee";
    c.prochaineRelance = dernier ? "" : plusJours(today(), 7);
    c.relanceAuto = { le: new Date().toISOString(), a, texte, aVerifier: true };
    c.historique = [...(c.historique || []), { date: today(), texte: `Relance${a ? " à " + a : ""} : ${dit}` }];
    await ecrire(c);
    await pousser(sb, owner, "a-verifier:" + c.id + ":" + today(), `À vérifier : ${c.entreprise || "une relance"}`, dit, "./?ouvrir=" + c.id);
  };
  let depart = await lireCands();
  // serveur arrêté pendant l'envoi : la marque « en cours » ne se levait jamais et la fiche n'était plus relancée, sans un mot
  const restees = depart.filter((c) => c.relanceAuto?.enCours && !(Date.now() - Date.parse(c.relanceAuto.enCours) < 15 * 60e3) && ["envoyee", "relancee", "entretien"].includes(c.statut));
  for (const c0 of restees) { const c = await relire(c0.id); if (c?.relanceAuto?.enCours === c0.relanceAuto.enCours) await interrompue(c, c.relanceAuto.a || "", c.relanceAuto.texte || ""); }
  if (restees.length) depart = await lireCands();
  const duJour = depart.filter((c) => c.relanceAuto?.le && !c.relanceAuto.erreur && jourParis(c.relanceAuto.le) === today()).length;
  for (const c0 of aRelancer(depart, profil, moi)) {
    if (faits.length >= max || duJour + faits.length >= MAX_PAR_JOUR) break;
    let c = await relire(c0.id); if (!c || !aRelancer([c], profil, moi).length) continue;
    const a = adresseRecruteur(c, [...moi, profil.email]), dernier = nbRelances(c) >= 1, en = langue(c) === "en";
    let tente = false, texte = "";
    try {
      const ecrit = dernierEnvoi(await lireCands(), a);
      if (ecrit && plusJours(ecrit, 7) > today()) { c.prochaineRelance = plusJours(ecrit, 7); await ecrire(c); continue; }
      const deja = await gm.chercher(`in:sent to:${a} newer_than:6d`);
      if ((deja.messages || []).length) { c.prochaineRelance = plusJours(today(), 7); await ecrire(c); continue; }
      texte = avecMention(texteRelance(c, profil), profil);
      c.relanceAuto = { enCours: new Date().toISOString(), a, texte }; if (!(await reserver(c))) continue; // une autre machine s'en occupe
      const fil = [...(c.mails || [])].reverse().find((m) => m.gmailThread && (m.email || "").toLowerCase() === a.toLowerCase());
      const brut = mime({ a, objet: en ? `My application for the ${posteNet(c) || c.poste || ""} position`.replace(/\s+/g, " ") : `Ma candidature au poste ${dePoste(c.poste || "")}`.trim(), texte });
      tente = true; await gm.envoyer(brut, fil ? fil.gmailThread : undefined);
      c = await relire(c.id);
      if (c.statut !== "entretien") c.statut = "relancee";
      c.prochaineRelance = dernier ? "" : plusJours(today(), 7);
      c.relanceAuto = { le: new Date().toISOString(), a, texte };
      c.historique = [...(c.historique || []), { date: today(), texte: `Relance envoyée (e-mail à ${a}, depuis ton Gmail)${dernier ? " : dernière relance" : ""}` }];
      await ecrire(c); faits.push("relance:" + c.id);
      await pousser(sb, owner, "relance:" + c.id + ":" + today(), `J'ai relancé ${c.entreprise || "le recruteur"}`, `Relance envoyée à ${a} depuis ton Gmail.${dernier ? " C'était la dernière." : " Prochaine dans 7 jours s'il ne répond pas."}`, "./?ouvrir=" + c.id);
    } catch (e) {
      console.error("relance :", e.message);
      c = await relire(c.id);
      if (c && tente && !pasParti(e)) {
        await interrompue(c, a, texte);
      } else if (c) { c.relanceAuto = { erreur: String(e.message).slice(0, 120), le: new Date().toISOString() }; c.prochaineRelance = plusJours(today(), 1); await ecrire(c); }
    }
  }
  return faits;
}
