// Essai sans réseau : « Connecter mon Gmail », lecture des mails recruteurs, envoi des mails validés.
// Faux Google (fetch), faux Claude, fausse base en mémoire.
import assert from "node:assert/strict";
import crypto from "node:crypto";

process.env.COACHPLUS_CLE = "cle-essai";
process.env.SESSIONS_CLE = crypto.randomBytes(32).toString("base64");
process.env.GOOGLE_CLIENT_ID = "id-essai.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "secret-essai";
const G = await import("../src/gmail.mjs");
const { dechiffrer } = await import("../src/sessions.mjs");

// ---------- fausse base ----------
const tables = { docs: [], push_queue: [], gmail: [], envois: [], abonnes: [] };
const cles = { docs: ["owner", "path"], push_queue: ["user_id", "app", "key"], gmail: ["owner"] };
let avantMaj = null; // essai : ce que l'appli écrit entre la lecture du serveur et sa réservation
function q(nom) {
  const t = tables[nom]; let filtres = [], action = "select", val = null, opts = {};
  const garde = (r) => filtres.every((f) => f(r));
  const champ = (r, k) => k.split("->").reduce((o, x) => (o == null ? o : o[x.replace(/^>/, "")]), r);
  const b = {
    select() { return b; }, eq(k, v) { filtres.push((r) => { const x = champ(r, k); return (k.includes("->>") && x != null ? String(x) : x) === v; }); return b; }, is(k, v) { filtres.push((r) => (champ(r, k) ?? null) === v); return b; },
    or() { return b; },
    upsert(v, o = {}) { action = "upsert"; val = v; opts = o; return b; }, update(v) { action = "update"; val = v; return b; },
    insert(v) { action = "insert"; val = v; return b; }, delete() { action = "delete"; return b; },
    maybeSingle() { return Promise.resolve({ data: t.filter(garde)[0] || null, error: null }); },
    then(ok, ko) {
      let data = null;
      if (action === "select") data = t.filter(garde);
      if (action === "insert") t.push(...[].concat(val));
      if (action === "update" && nom === "docs") { avantMaj?.(); avantMaj = null; }
      if (action === "update") { const L = t.filter(garde); L.forEach((r) => Object.assign(r, structuredClone(val))); data = L.map((r) => ({ path: r.path })); }
      if (action === "delete") for (let i = t.length - 1; i >= 0; i--) if (garde(t[i])) t.splice(i, 1);
      if (action === "upsert") for (const v of [].concat(val)) {
        const i = t.findIndex((r) => cles[nom].every((k) => r[k] === v[k]));
        if (i < 0) t.push({ ...v }); else if (!opts.ignoreDuplicates) t[i] = { ...t[i], ...v };
      }
      return Promise.resolve({ data, error: null }).then(ok, ko);
    },
  };
  return b;
}
const sb = { from: q }, cp = { from: q, rpc: async () => ({ data: true, error: null }) };
const OWNER = "11111111-2222-3333-4444-555555555555";

// ---------- faux Google ----------
const envoyes = [];
let panneEnvoi = 0; // code HTTP rendu par Gmail à l'envoi
const b64 = (s) => Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
const MAILS = {
  m1: { id: "m1", threadId: "t1", payload: { headers: [{ name: "From", value: "Julie Martin <julie.martin@acme-industrie.fr>" }, { name: "Subject", value: "Votre candidature Ingénieur conception" }, { name: "Date", value: "Mon, 21 Dec 2026 10:00:00 +0100" }, { name: "Message-ID", value: "<abc@acme>" }],
    mimeType: "multipart/alternative", parts: [{ mimeType: "text/html", body: { data: b64("<p>Bonjour Monsieur Dupont,</p><p>Nous souhaitons vous rencontrer <b>mardi 29 décembre à 14h</b> sur Teams.</p>") } }] } },
  m2: { id: "m2", threadId: "t2", payload: { headers: [{ name: "From", value: "Promo <news@boutique.fr>" }, { name: "Subject", value: "-50 % ce week-end" }], mimeType: "text/plain", body: { data: b64("Soldes !") } } },
};
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url), rep = (j, st = 200) => ({ ok: st < 400, status: st, json: async () => j, arrayBuffer: async () => Buffer.from(j) });
  if (u.startsWith("https://oauth2.googleapis.com/token")) {
    const p = new URLSearchParams(opt.body);
    if (p.get("grant_type") === "authorization_code") return rep({ access_token: "acc", refresh_token: "ref-secret", scope: "x", id_token: "e30." + Buffer.from(JSON.stringify({ email: "testeur@gmail.com", email_verified: true })).toString("base64url") + ".sig" });
    return rep({ access_token: "acc2" });
  }
  if (u.includes("/users/me/profile")) return rep({ emailAddress: "testeur@gmail.com" });
  if (u.includes("/users/me/messages/send") && panneEnvoi) return rep({ error: { message: "panne" } }, panneEnvoi);
  if (u.includes("/users/me/messages/send")) { envoyes.push(JSON.parse(opt.body)); return rep({ id: "s" + envoyes.length }); }
  if (u.includes("/users/me/messages?")) return rep(new URL(u).searchParams.get("q").startsWith("in:sent") ? {} : { messages: [{ id: "m1" }, { id: "m2" }] });
  if (u.includes("/users/me/messages/m")) return rep(MAILS[u.match(/messages\/(m\d)/)[1]]);
  if (u.startsWith("https://x.supabase.co/storage/")) return rep("%PDF-1.4 faux pdf " + "x".repeat(2000));
  throw new Error("appel inattendu " + u);
};

// ---------- faux Claude ----------
const client = { messages: { create: async (req) => {
  const u = { input_tokens: 2000, output_tokens: 200 };
  if (req.tools[0].name === "trier") { assert.match(req.messages[0].content, /\[m1\]/); return { content: [{ type: "tool_use", name: "trier", input: { recrutement: ["m1"] } }], usage: u }; }
  assert.match(req.messages[0].content, /mardi 29 décembre/);
  assert.match(req.messages[0].content, /c1 \| ACME Industrie/);
  return { content: [{ type: "tool_use", name: "lire_mail", input: { type: "entretien", entreprise: "ACME Industrie", poste: "Ingénieur conception", match: "c1", dateMail: "2026-12-21", canal: "", plateforme: "", expediteur: "Julie Martin, RH", emailExpediteur: "julie.martin@acme-industrie.fr", ville: "", refOffre: "", lienOffre: "",
    dateEntretien: "2026-12-29", heureEntretien: "14:00", typeEntretien: "Visio Teams", lienVisio: "", lieu: "", resume: "ACME t'invite à un entretien mardi 29 à 14 h sur Teams.", conseil: "Confirme le créneau.", objetMail: "Votre candidature Ingénieur conception", salutation: "Bonjour Madame Martin,", reponse: "Merci beaucoup pour votre message. Je serai ravi d'échanger avec vous mardi 29 décembre à 14 h sur Teams." } }], usage: u };
} } };

// 1. Connexion : lien signé, retour de Google, jeton chiffré
const lien = new URL(G.lienConnexion(OWNER, "https://srv"));
assert.equal(lien.searchParams.get("redirect_uri"), "https://srv/gmail/retour");
assert.match(lien.searchParams.get("scope"), /gmail\.send/);
const etat = lien.searchParams.get("state");
assert.match(await G.retourConnexion(cp, "/gmail/retour?code=c&state=" + etat.split(".")[0] + ".faussesignature" + "&scope=gmail.readonly%20gmail.send", "https://srv"), /gmail=erreur/, "signature fausse refusée");
assert.match(await G.retourConnexion(cp, "/gmail/retour?code=c&state=" + encodeURIComponent(etat) + "&scope=gmail.readonly", "https://srv"), /gmail=incomplet/, "envoi non coché");
const scopeOk = "&scope=" + encodeURIComponent("email https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send");
// Gmail ≠ adresse du compte : page de confirmation, rien d'enregistré avant « Oui »
const enAttente = await G.retourConnexion(cp, "/gmail/retour?code=c&state=" + encodeURIComponent(etat) + scopeOk, "https://srv", async () => "autre.personne@icloud.com");
assert.ok(enAttente.page && /testeur@gmail\.com/.test(enAttente.page) && /au•••@icloud\.com/.test(enAttente.page), "confirmation affichée");
assert.equal(tables.gmail.length, 0, "rien d'enregistré avant la confirmation");
const idAttente = enAttente.page.match(/name="id" value="([^"]+)"/)[1];
assert.match(await G.confirmerConnexion(cp, "id=" + idAttente + "&choix=non"), /gmail=annule/);
assert.equal(tables.gmail.length, 0, "refus : rien d'enregistré");
assert.match(await G.confirmerConnexion(cp, "id=" + idAttente + "&choix=oui"), /gmail=expire/, "un lien de confirmation ne sert qu'une fois");
const enAttente2 = await G.retourConnexion(cp, "/gmail/retour?code=c&state=" + encodeURIComponent(etat) + scopeOk, "https://srv", async () => "autre.personne@icloud.com");
assert.match(await G.confirmerConnexion(cp, "id=" + enAttente2.page.match(/name="id" value="([^"]+)"/)[1] + "&choix=oui"), /gmail-ok\.html\?gmail=ok/);
tables.gmail.length = 0;
// Gmail = adresse du compte : relié tout de suite
assert.match(await G.retourConnexion(cp, "/gmail/retour?code=c&state=" + encodeURIComponent(etat) + scopeOk, "https://srv", async () => "Testeur@gmail.com"), /gmail-ok\.html\?gmail=ok/);
const row = tables.gmail[0];
assert.equal(row.email, "testeur@gmail.com"); assert.ok(!row.jeton.includes("ref-secret")); assert.equal(dechiffrer(row.jeton).r, "ref-secret");
console.log("✓ Connexion Gmail (lien signé, jeton chiffré)");

// 2. Lecture : le mail du recruteur met la fiche à jour et prépare la réponse ; la pub est ignorée
tables.docs.push({ owner: OWNER, path: "candidatures/c1", col: "candidatures", data: { entreprise: "ACME Industrie", poste: "Ingénieur conception", statut: "envoyee", dateEnvoi: "2026-12-15", historique: [] } });
tables.docs.push({ owner: OWNER, path: "profil/main", col: "profil", data: { nom: "Jean Dupont" } });
let b = await G.courrierTous(sb, cp, client);
let c = tables.docs.find((d) => d.path === "candidatures/c1").data;
assert.equal(c.statut, "entretien"); assert.equal(c.dateEntretien, "2026-12-29"); assert.equal(c.heureEntretien, "14:00");
assert.equal(c.mails.length, 1); assert.equal(c.mails[0].gmailId, "m1"); assert.ok(c.mails[0].auto);
assert.equal(c.reponseMail.a, "julie.martin@acme-industrie.fr"); assert.ok(!c.reponseMail.valide, "jamais validée par le serveur");
assert.equal(envoyes.length, 0, "rien n'est envoyé sans validation");
assert.ok(tables.push_queue.some((p) => /Entretien avec ACME/.test(p.title)));
assert.deepEqual(tables.gmail[0].traites.sort(), ["m1", "m2"]);
assert.equal(tables.docs.filter((d) => d.col === "candidatures").length, 1, "la pub ne crée pas de fiche");
b = await G.courrierTous(sb, cp, client);
assert.equal(tables.docs.find((d) => d.path === "candidatures/c1").data.mails.length, 1, "un mail déjà lu n'est pas relu");
console.log("✓ Lecture des mails recruteurs (fiche à jour, réponse prête, pub ignorée)");

// 3. Envoi : seulement après « Valider et envoyer », texte exact, dans le fil du recruteur
c = tables.docs.find((d) => d.path === "candidatures/c1").data;
const texte = "Bonjour Madame Martin,\n\nMerci beaucoup, je serai là mardi à 14 h.\n\nBien cordialement,\nJean Dupont";
c.reponseMail = { ...c.reponseMail, draft: texte, valide: true, valideLe: "2026-12-21T12:00:00Z" };
c.mailAuto = { type: "merci", statut: "a_valider", a: "julie.martin@acme-industrie.fr" }; // pas validé : ne part pas
await G.courrierTous(sb, cp, client);
assert.equal(envoyes.length, 1);
assert.equal(envoyes[0].threadId, "t1");
const brut = Buffer.from(envoyes[0].raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
assert.match(brut, /To: julie\.martin@acme-industrie\.fr/); assert.match(brut, /In-Reply-To: <abc@acme>/);
const corpsB64 = brut.split("\r\n\r\n")[1].replace(/\r\n/g, "");
assert.equal(Buffer.from(corpsB64, "base64").toString("utf8"), texte, "texte validé envoyé tel quel");
c = tables.docs.find((d) => d.path === "candidatures/c1").data;
assert.ok(c.reponseMail.envoye); assert.equal(c.mailAuto.statut, "a_valider");
await G.courrierTous(sb, cp, client);
assert.equal(envoyes.length, 1, "pas de doublon");
console.log("✓ Envoi seulement de ce qui est validé, texte exact, sans doublon");

// 4. Candidature par e-mail validée : CV et lettre en PDF joints
tables.docs.push({ owner: OWNER, path: "candidatures/c2", col: "candidatures", data: { entreprise: "Beta SA", poste: "Technicien", statut: "a_envoyer", historique: [],
  envoi: { fichiers: [{ type: "cv", nom: "CV Jean Dupont.pdf", url: `https://x.supabase.co/storage/v1/object/sign/fichiers/${OWNER}/envois/c2-cv.pdf` }, { type: "lettre", nom: "Lettre.pdf", url: `https://x.supabase.co/storage/v1/object/sign/fichiers/${OWNER}/envois/c2-lettre.pdf` }] },
  mailCandidature: { statut: "valide", valide: true, a: "rh@beta.fr", objet: "Candidature Technicien", texte: "Madame, Monsieur,\nVeuillez trouver ma candidature.", valideLe: "x" } } });
await G.courrierTous(sb, cp, client);
assert.equal(envoyes.length, 2);
const brut2 = Buffer.from(envoyes[1].raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
assert.match(brut2, /multipart\/mixed/); assert.equal((brut2.match(/application\/pdf/g) || []).length, 2);
const c2 = tables.docs.find((d) => d.path === "candidatures/c2").data;
assert.equal(c2.statut, "envoyee"); assert.equal(c2.mailCandidature.statut, "envoye"); assert.equal(c2.canal, "email");
assert.ok(tables.envois.some((e) => e.cand_id === "c2" && e.resultat === "envoyee"));
console.log("✓ Candidature par e-mail validée, CV et lettre joints");

// 4 bis. Annulation entre la lecture et l'écriture « en cours » : rien n'est écrasé, rien ne part
const envoi = { fichiers: c2.envoi.fichiers };
const CAS = [
  ["reponseMail", { draft: "Bonjour.", a: "rh@beta.fr", valide: true, valideLe: "y" }, { valide: false }],
  ["mailAuto", { statut: "a_envoyer", valide: true, a: "rh@beta.fr", texteVoulu: "Merci pour notre échange." }, { statut: "annule", valide: false }],
  ["dossierCompetences", { statut: "reponse_validee", valide: true, a: "rh@beta.fr", reponse: "Dossier complété." }, { statut: "reponse_a_valider", valide: false }],
  ["mailCandidature", { statut: "valide", valide: true, a: "rh@beta.fr", objet: "o", texte: "t", valideLe: "y" }, { statut: "annule", valide: false }],
];
for (const [champ, valeur, annulation] of CAS) {
  const path = "candidatures/x-" + champ;
  tables.docs.push({ owner: OWNER, path, col: "candidatures", data: { entreprise: "Gamma", poste: "Technicien", statut: "a_envoyer", historique: [], envoi, [champ]: valeur } });
  const ligne = () => tables.docs.find((d) => d.path === path);
  const avant = envoyes.length;
  avantMaj = () => { ligne().data = { ...ligne().data, [champ]: { ...ligne().data[champ], ...annulation } }; };
  await G.courrierTous(sb, cp, client);
  assert.equal(avantMaj, null, champ + " : l'écriture a bien été tentée");
  assert.equal(envoyes.length, avant, champ + " : annulé à la dernière seconde, rien ne part");
  assert.deepEqual(ligne().data[champ], { ...valeur, ...annulation }, champ + " : l'annulation n'est pas écrasée");
  tables.docs.splice(tables.docs.indexOf(ligne()), 1);
}
console.log("✓ Annulation à la dernière seconde : jamais écrasée, rien ne part");

// 4 ter. « Je décline » validé mais l'envoi échoue : la fiche reprend son statut ; parti à un nouvel essai : abandonnée
for (const [code, retente] of [[500, false], [400, true]]) {
  const path = "candidatures/x-refus";
  tables.docs.push({ owner: OWNER, path, col: "candidatures", data: { entreprise: "Gamma", poste: "Technicien", statut: "abandon", historique: [], reponseMail: { mode: "decliner", statutAvant: "entretien", draft: "Je décline.", a: "rh@gamma.fr", valide: true, valideLe: "y" } } });
  const ligne = () => tables.docs.find((d) => d.path === path);
  panneEnvoi = code; await G.courrierTous(sb, cp, client);
  assert.equal(ligne().data.statut, "entretien", "statut rendu après un envoi raté " + code);
  assert.ok(ligne().data.reponseMail.erreur, "l'erreur est notée");
  assert.equal(ligne().data.reponseMail.valide, retente);
  panneEnvoi = 0;
  if (retente) { await G.courrierTous(sb, cp, client); assert.ok(ligne().data.reponseMail.envoye); assert.equal(ligne().data.statut, "abandon"); }
  tables.docs.splice(tables.docs.indexOf(ligne()), 1);
}
console.log("✓ Refus pas parti : statut rendu");

// 5. Déconnexion : jeton retiré chez Google et effacé
await G.deconnecter(cp, OWNER);
assert.equal(tables.gmail.length, 0);
console.log("✓ Déconnexion");
