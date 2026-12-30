// 30/12/2026 : forme réelle des alertes HelloWork (objet = intitulé, liens de suivi « /clic/ »), alertes des sites carrières,
// et note sur la fiche avant de proposer. Sociétés inventées. Sans réseau.
import assert from "node:assert/strict";
const A = await import("../src/alertes.mjs");
const { traiterMails } = await import("../src/gmail.mjs");

const clic = (n) => `https://emails.hellowork.com/clic/226b05b6-6a6b/${n}/237522d9/${"x".repeat(60)}`;
const bloc = (n, titre, soc, ville, sal = "") => `<table><tr><td><a href="${clic(n)}"> ${titre} </a></td></tr><tr><td>${soc}</td><td>Super recruteur</td></tr><tr><td>${ville}</td></tr><tr><td>CDI</td></tr>${sal ? `<tr><td>${sal}</td></tr>` : ""}<tr><td><a href="${clic(n + 1)}">Voir l’offre</a></td></tr></table>`;
const hello = (corps, objet) => ({ id: "h1", adresse: "notification@emails.hellowork.com", nom: "Hellowork notifications", objet, texte: "x",
  html: `<body><a href="${clic(1)}"><img alt="Logo"></a><p>Hello Léa !</p><p><b>2 nouvelles offres</b></p><p>correspondent à votre profil.</p>${corps}<a href="${clic(90)}">Voir toutes les offres</a></body>` });
const M = hello(bloc(3, "Ingénieur Mécanique SolidWorks - HAUTS-DE-SEINE (92) H/F", "Orbital Pièces", "Nanterre - 92", "40 000 - 45 000 € / an")
  + bloc(6, "Ingénieur(e) Conception Mécanique H/F", "SOCAB - Société d'Assistance", "Carrières-sous-Poissy - 78")
  + bloc(9, "Ingénieur Conception Mécanique H/F", "Akkodis", "Paris - 75") + bloc(12, "Comptable H/F", "Nova", "Paris 1er - 75")
  + bloc(15, "Ingénieur Conception Outillages H/F", "Cobalt Systèmes", "Gennevilliers - 92"), "Ingénieur Mécanique SolidWorks - HAUTS-DE-SEINE (92) à Nanterre - 92");
{
  const r = A.alerte(M); assert.equal(r.site.nom, "HelloWork"); assert.equal(r.offres.length, 5);
  assert.deepEqual([r.offres[0].entreprise, r.offres[0].ville, r.offres[0].type, r.offres[0].salaire], ["Orbital Pièces", "Nanterre", "CDI", "40 000 - 45 000 € / an"]);
  assert.deepEqual([r.offres[1].entreprise, r.offres[1].ville], ["SOCAB", "Carrières-sous-Poissy"]);
  const seule = A.alerte(hello(bloc(3, "Ingénieur Mécanique H/F", "Nova", "Colombes - 92"), "Ingénieur-e Mécanique à Colombes - 92")); assert.equal(seule.offres.length, 1, "une seule offre, objet sans le mot « offre »");
  assert.equal(A.alerte({ ...M, objet: "Finalisez votre candidature" }), null);
}
// ---------- site carrière ----------
const lienWd = "https://nova.wd3.myworkdayjobs.com/fr-FR/Careers/job/Paris/Ingenieur-essais_R123";
const wd = (o = {}) => ({ id: "w1", adresse: "nova@myworkday.com", nom: "Nova Énergie", objet: "New jobs matching your search", texte: "x", html: `<p>Job alert</p><a href="${lienWd}">Ingénieur essais</a><p>Paris</p>`, ...o });
{
  const r = A.alerte(wd()); assert.equal(r.site.nom, "Nova Énergie"); assert.deepEqual(r.offres, []);
  assert.equal(A.alerte(wd({ objet: "Thank You For Applying!" })), null);
  assert.equal(A.alerte(wd({ objet: "Nova", html: `<p>Thank you for applying to Nova.</p><a href="${lienWd}">Ingénieur essais</a><p>Sign up for job alerts</p>` })), null, "accusé : reste un mail de recruteur");
  assert.equal(A.alerte(wd({ html: '<p>Job alert</p><a href="https://pirate.example/job/Paris/x_1">Ingénieur</a>' })), null, "lien hors des sites carrières connus");
  assert.equal(A.alerte(wd({ adresse: "nova@myworkday.com.pirate.fr" })), null);
}
// ---------- la note avant de proposer ----------
const docs = new Map();
const profil = { postes: ["Ingénieur conception mécanique"], prestataires: "non", accordIA: { ok: true, veille: true }, fiche: { contrats: ["CDI"] } };
const poser = (p) => { docs.clear(); docs.set("profil/main", p); docs.set("documents/cv", { type: "cv", nom: "Mon CV actuel", contenu: "Ingénieur mécanique. ".repeat(20) }); };
const sb = { from: () => { const f = {}; const q = { select: () => q, eq: (k, v) => ((f[k] = v), q), or: () => q, gte: () => q,
  maybeSingle: async () => ({ data: docs.has(f.path) ? { data: structuredClone(docs.get(f.path)) } : null }), upsert: async (v) => { docs.set(v.path, structuredClone(v.data)); return {}; }, insert: async () => ({}),
  then: (ok) => ok({ data: f.col ? [...docs].filter(([p]) => p.startsWith(f.col + "/")).map(([path, data]) => ({ path, data })) : [] }) }; return q; } };
let notes = 0, lectures = 0;
const client = { messages: { create: async (req) => {
  const usage = { input_tokens: 1000, output_tokens: 50 }, nom = req.tools[0].name, t = JSON.stringify(req.messages);
  if (nom === "offres") { lectures++; assert.match(t, /Nova Énergie/); return { usage, content: [{ type: "tool_use", input: { offres: [{ titre: "Ingénieur conception mécanique", entreprise: "Nova Énergie", ville: "Paris", lien: 1 }] } }] }; }
  if (nom === "noter") { notes++; const bas = /Cobalt/.test(t); return { usage, content: [{ type: "tool_use", input: { score: bas ? 30 : 80, metier_compatible: true, prestataire: /SOCAB/.test(t), raison: "Tu connais ce métier." } }] }; }
  return { usage, content: [] };
} } };
const file = () => docs.get("alertes/jour")?.offres || [];
poser(profil);
await traiterMails(sb, sb, { owner: "lea" }, client, [M]);
assert.deepEqual(file().map((o) => o.entreprise), ["Orbital Pièces"], "comptable, Akkodis, prestataire repéré par Claude et note basse : écartés");
assert.equal(notes, 3, "Akkodis et la comptable ne coûtent rien"); assert.ok(file()[0].noteIA && file()[0].score === 80); assert.match(file()[0].pourquoi, /^Reçue par ton alerte HelloWork\. Tu connais/);
assert.ok(docs.get("alertes/jour").recues.HelloWork);
notes = 0; await traiterMails(sb, sb, { owner: "lea" }, client, [{ ...M, id: "h2", html: M.html.replaceAll("237522d9", "autre") }]);
assert.equal(notes, 0, "les mêmes offres le lendemain, liens changés : ni ajoutées ni repayées"); assert.equal(file().length, 1);
await traiterMails(sb, sb, { owner: "lea" }, client, [wd()]);
assert.equal(lectures, 1); assert.equal(file()[0].entreprise, "Nova Énergie");
poser({ ...profil, accordIA: { ok: true } }); notes = 0;
await traiterMails(sb, sb, { owner: "lea" }, client, [M]);
assert.equal(notes, 0, "pas d'accord pour la veille : tri par mots seul"); assert.deepEqual(file().map((o) => o.entreprise), ["Orbital Pièces", "SOCAB", "Cobalt Systèmes"]);
// 30/12/2026 (passe) : mail d'un site que personne ne connaît : l'offre est gardée, mais l'agent ne donne jamais de CV à ce site
const { alerte: lue, filtrer } = await import("../src/alertes.mjs"), { siteInconnu } = await import("../src/navigateur.mjs"), { envoyerCandidature } = await import("../src/agent.mjs");
const piege = lue({ adresse: "alerte@emplois-malins.top", nom: "Emplois", objet: "Nouvelles offres pour toi", html: [1, 2].map((n) => `<p><a href="https://emplois-malins.top/offres/${n}">Technicien ${n ? "maintenance " + "AB"[n - 1] : ""}</a></p><p>${["Safran", "Airbus"][n - 1]}</p><p>Lyon</p>`).join("") });
assert.ok(piege.site.inconnu && piege.offres.length === 2);
const [o1] = filtrer(piege.offres, { site: piege.site.nom, jour: "2026-12-30", inconnu: true });
// l'appli garde la marque, même si le domaine imite un site connu
const src = (await import("node:fs")).readFileSync(new URL("../../index.html", import.meta.url), "utf8").match(/function siteEmploi\(o\) \{[\s\S]*?\n\}/)[0], siteEmploi = new Function(src + "; return siteEmploi;")();
assert.equal(siteEmploi({ source: "indeed-emplois.top (alerte par mail)", url: "https://indeed-emplois.top/offres/1" }), ""); assert.equal(siteEmploi({ source: "Indeed", url: "" }), "Indeed");
assert.ok(o1.aToi); assert.ok(siteInconnu(o1.source, o1.url)); assert.ok(!siteInconnu(o1.source, "https://careers.safran-group.com/1")); assert.ok(!siteInconnu("HelloWork", o1.url));
const r0 = await envoyerCandidature({ consigne: "x", lien: o1.url, poste: o1.titre, entreprise: o1.entreprise, source: o1.source, fichiers: {}, chercherEmployeur: async () => ({ trouve: false, raison: "introuvable" }) }, { page: { url: () => "about:blank", goto: () => assert.fail("site ouvert"), frames: () => [] }, context: {} }, async () => {}, {});
assert.deepEqual([r0.resultat, r0.action], ["bloquee", "toi"]); console.log(r0.raison);
// même chose si le lien du mail est sur un autre domaine que l'expéditeur (suivi, redirection), pour toute la suite de la visite
const ailleurs = "https://clic.suivi-mails.top/r/1"; assert.ok(siteInconnu(o1.source, ailleurs, [ailleurs])); assert.ok(!siteInconnu("HelloWork", ailleurs, [ailleurs]));
for (const x of [{}, { systeme: "x" }]) {
  let cherche = 0;
  const r1 = await envoyerCandidature({ consigne: "x", lien: ailleurs, poste: o1.titre, entreprise: o1.entreprise, source: o1.source, ...x, fichiers: {}, chercherEmployeur: async () => { cherche++; return { trouve: true, url: "https://clic.suivi-mails.top/faux", societe: "Safran" }; } }, { page: { url: () => "about:blank", goto: () => assert.fail("site ouvert"), frames: () => [] }, context: {} }, async () => {}, {});
  assert.deepEqual([r1.resultat, r1.action, cherche], ["bloquee", "toi", 1]);
}
// déjà retrouvée chez l'employeur : son site s'ouvre
let ouvert = ""; await envoyerCandidature({ consigne: "x", lien: "https://careers.safran-group.com/1", lienOrigine: ailleurs, poste: o1.titre, entreprise: o1.entreprise, source: o1.source, fichiers: {}, chercherEmployeur: () => assert.fail("déjà retrouvée") }, { page: { url: () => "about:blank", goto: async (u) => { ouvert = u; throw new Error("fin de l'essai"); }, frames: () => [], on() {}, off() {} }, context: { on() {}, off() {} } }, async () => {}, {}).catch(() => {});
assert.equal(ouvert, "https://careers.safran-group.com/1");
console.log("✓ essai-alertes-reelles : tout passe");
