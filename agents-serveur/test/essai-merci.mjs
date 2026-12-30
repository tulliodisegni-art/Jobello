// 27/12/2026 (TerX, jobposting.pro) : la confirmation est reconnue après le clic d'envoi ; « déjà postulé » n'en est pas une ;
// un clic sans confirmation donne « pas sûr », avec la dernière page et les réponses (sans donnée sensible).
import assert from "node:assert/strict";
import http from "node:http";
process.env.AGENTS_ESSAI_LOCAL = "1";
const P = await import("../src/preuve.mjs");
const { envoyerCandidature } = await import("../src/agent.mjs");
const { ouvrirNavigateur } = await import("../src/navigateur.mjs");

// ---------- A. Les phrases ----------
for (const t of ["Merci pour votre candidature", "Merci\u00a0pour votre\u00a0candidature !", "Votre candidature a bien été envoyée.", "Votre candidature a été transmise", "Candidature envoyée", "Thank you for applying", "Application submitted", "Your application has been received."])
  assert.ok(P.confirmationApresClic("https://x.fr/", t), t);
for (const t of ["Vous avez déjà postulé. Merci pour votre candidature", "You have already applied. Thank you for applying", "Une fois votre candidature envoyée, vous recevrez un mail.", "Once your application has been submitted, we will review it.", "Candidatures envoyées", "Postuler"])
  assert.ok(!P.confirmationApresClic("https://x.fr/", t), t);
assert.ok(!P.confirmationApresClic("https://x.fr/", "Merci pour votre candidature", "Merci pour votre candidature"), "déjà là avant le clic");
const s = {};
for (const [label, type] of [["Prénom", "text"], ["Code postal", "text"], ["Mot de passe", "password"], ["Date de naissance", "text"], ["Code de vérification", "text"]]) P.noterReponse(s, { label, type }, "v");
assert.deepEqual(s.reponses.map((r) => r.libelle), ["Prénom", "Code postal"]);
assert.equal(P.phraseArret("Le site est lent", { reponses: s.reponses, fichiers: ["cv"] }, "pas_sur"), "Le site est lent. Déjà rempli : 2 champs remplis, CV joint. Envoi : pas sûr qu'elle soit partie, regarde tes mails avant de la refaire.");
console.log("✓ A. confirmations reconnues, « déjà postulé » écarté, réponses sans donnée sensible");

// ---------- B. L'agent (Claude simulé) : il remplit, clique « Envoyer », puis conclut ----------
const srv = http.createServer((q, r) => {
  r.setHeader("content-type", "text/html; charset=utf-8");
  const suite = { "/ok": "<h1>Merci pour votre candidature</h1>", "/muet": "<h1>Traitement en cours</h1>", "/deja": "<h1>Vous avez déjà postulé</h1>" }[q.url.split("?")[0].replace("/fin", "")];
  r.end(q.url.startsWith("/fin") ? suite : `<form action="/fin${q.url}"><label>Prénom <input name="p"></label><button>Envoyer ma candidature</button></form>`);
}).listen(0);
const nav = await ouvrirNavigateur();
const essai = async (chemin, fin) => {
  let n = 0;
  const claude = { beta: { messages: { create: async ({ messages }) => {
    const page = messages[0].content.at(-1).text, ref = (re) => page.split("\n").find((l) => l.startsWith("{") && re.test(l))?.match(/"ref":"([^"]+)"/)[1];
    const outil = (name, input) => ({ type: "tool_use", id: "t", name, input: { ...input, journal: "x" } });
    return { usage: {}, content: n++ ? [outil("terminer", fin)] : [outil("remplir", { ref: ref(/Prénom/), texte: "Léa" }), outil("cliquer", { ref: ref(/Envoyer/) })] };
  } } } };
  return envoyerCandidature({ consigne: "x", lien: `http://127.0.0.1:${srv.address().port}${chemin}`, fichiers: {} }, nav, async () => {}, claude);
};
const abandon = { resultat: "bloquee", action: "site", raison: "Je ne vois pas la suite." };
let r = await essai("/ok", abandon);
assert.deepEqual([r.resultat, r.etat], ["envoyee", "parti"]);
r = await essai("/muet", abandon);
assert.deepEqual([r.resultat, r.etat], ["bloquee", "pas_sur"]);
assert.match(r.extrait, /Traitement en cours/);
r = await essai("/deja", { resultat: "envoyee", action: "aucune", raison: "ok" });
assert.deepEqual([r.resultat, r.action], ["bloquee", "doublon"]);
await nav.browser.close(); srv.close();
console.log("✓ B. après le clic : merci → parti ; rien → pas sûr avec extrait ; déjà postulé → doublon");
