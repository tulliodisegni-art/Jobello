// L'agent ne postule jamais à une autre offre que celle de la fiche (30/12/2026, Safran). Sans réseau ni clé Claude.
// 1) les règles ; 2) le garde (avant de remplir, avant d'envoyer) ; 3) le vrai parcours du serveur sur un faux site ; 4) la fiche après l'arrêt.
process.env.AGENTS_ESSAI_LOCAL = "1";
import http from "node:http";
import assert from "node:assert/strict";
import { jugerOffre, gardeOffre, anneesMax, pageDe, RAPPEL_DEBUT, RAPPEL_ENVOI, MAX_RAPPELS } from "../src/bonne-offre.mjs";
import { offreDe, patchAutreOffre } from "../src/controles.mjs";
import { envoyerCandidature } from "../src/agent.mjs";
import { ouvrirNavigateur } from "../src/navigateur.mjs";

const DEP = { "moissy cramayel": "77", chateaufort: "78", paris: "75", vincennes: "94", versailles: "78" };
const outils = { departement: async (v) => DEP[v] || "" };
const profil = { fiche: { contrats: ["CDI"], experience: "3 à 5 ans" } };
const FICHE = { poste: "Ingénieur essais mécaniques H/F", entreprise: "Safran", ville: "Moissy-Cramayel (77)", contrat: "CDI", profil };
const lu = (x) => ({ meme_offre: "oui", titre: FICHE.poste, lieu: "Moissy-Cramayel", contrat: "CDI", experience_min: 0, ouverte: "oui", difference: "", ...x });
const juger = (o, x) => jugerOffre({ ...FICHE, premiere: true, ...o }, lu(x), outils);

// ---------- 1. les règles ----------
{
  assert.deepEqual(await juger({}, {}), {});
  let r = await juger({}, { lieu: "Châteaufort (78)" });
  assert.equal(r.action, "offre"); assert.match(r.raison, /Lieu : Moissy-Cramayel \(77\) sur ta fiche, Châteaufort \(78\) sur la page/);
  assert.equal((await juger({ demandee: true }, { lieu: "Châteaufort, France" })).action, "offre", "relancée à la main : une autre offre s'arrête quand même");
  assert.match((await juger({}, { contrat: "Stage" })).raison, /Contrat : CDI sur ta fiche, Stage/);
  assert.match((await juger({}, { meme_offre: "non", difference: "Un autre poste" })).raison, /Un autre poste\./);
  assert.match((await juger({}, { titre: "Comptable fournisseurs" })).raison, /Poste :/, "« oui » de l'agent, mais intitulé sans rapport");
  // ce qu'on ne sait pas n'arrête rien quand la page vient de l'annonce, mais une adresse collée doit être vérifiée
  const vide = { meme_offre: "incertain", titre: "", lieu: "", contrat: "" };
  assert.deepEqual(await juger({ sure: true }, vide), {});
  assert.match((await juger({}, vide)).raison, /Je ne peux pas vérifier/);
  assert.deepEqual(await juger({ premiere: false }, vide), {}, "formulaire seul après une première vérification");
  for (const lieu of ["2 Locations", "France", "Île-de-France", "Télétravail", "Ville Inconnue"]) assert.deepEqual(await juger({}, { lieu }), {}, lieu);
  assert.deepEqual(await juger({}, { lieu: "Paris, Moissy-Cramayel" }), {}, "un des lieux de la page");
  assert.equal((await juger({ sure: true }, { ouverte: "non" })).action, "offre_fermee");
  assert.deepEqual(await juger({ confirmee: true }, { meme_offre: "non", lieu: "Châteaufort (78)" }), {}, "la personne a confirmé");
  assert.equal((await juger({ confirmee: true }, { ouverte: "non" })).action, "offre_fermee");
  // la fiche de la personne : expérience, seulement si elle n'a pas relancé à la main
  r = await juger({}, { experience_min: 8 });
  assert.equal(r.hors, true); assert.match(r.raison, /au moins 8 ans, ta fiche dit « 3 à 5 ans »/);
  assert.deepEqual(await juger({ demandee: true }, { experience_min: 8 }), {});
  assert.deepEqual(await juger({}, { experience_min: 5 }), {});
  assert.equal((await juger({ contrat: "" }, { contrat: "CDD" })).hors, true, "contrat absent de l'annonce, écrit sur la page");
  assert.deepEqual([anneesMax("3 à 5 ans"), anneesMax("Débutant (moins d'1 an)"), anneesMax("Plus de 10 ans"), anneesMax("")], [5, 1, null, null]);
  assert.notEqual(pageDe("https://a.fr/o?id=1"), pageDe("https://a.fr/o?id=2")); assert.equal(pageDe("https://a.fr/o/?utm_source=x"), pageDe("https://a.fr/o"));
  console.log("✓ 1. autre lieu, autre contrat, autre poste, offre fermée, trop d'expérience : arrêt");
}

// ---------- 2. le garde ----------
{
  const g = gardeOffre({ ...FICHE }, outils), A = "https://x.fr/offre/1", F = "https://x.fr/postuler";
  assert.equal(g.avant("cliquer", A, false), "", "naviguer reste permis");
  assert.equal(g.avant("remplir", A, false), RAPPEL_DEBUT);
  assert.deepEqual(await g.noter(lu({}), A), {});
  assert.equal(g.avant("remplir", F, false), "");
  assert.equal(g.avant("cliquer", F, true), RAPPEL_ENVOI, "relue sur la page d'où part la candidature");
  assert.equal((await g.noter(lu({ lieu: "Châteaufort (78)" }), F)).action, "offre");
  assert.deepEqual(await g.noter(lu({ meme_offre: "incertain", titre: "", lieu: "", contrat: "" }), F), {});
  assert.equal(g.avant("cliquer", F, true), "");
  const h = gardeOffre({ ...FICHE }, outils);
  for (let i = 0; i < MAX_RAPPELS; i++) assert.equal(h.avant("joindre", A, false), RAPPEL_DEBUT);
  assert.equal(h.avant("joindre", A, false), null, "un agent qui ne vérifie pas ne tourne pas sans fin");
  assert.equal(gardeOffre(null).avant("remplir", A, true), "", "dossier de compétences");
  console.log("✓ 2. rien n'est rempli ni envoyé avant la vérification");
}

// ---------- 3. le serveur, sur un faux site ----------
let recus = 0;
const srv = http.createServer((q, r) => {
  if (q.method === "POST") { recus++; q.resume(); r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return r.end("<h1>Merci pour votre candidature</h1><p>Votre candidature a bien été envoyée.</p>"); }
  const lieu = q.url.startsWith("/autre") ? "Châteaufort (78)" : "Moissy-Cramayel (77)";
  r.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  r.end(`<h1>Ingénieur essais mécaniques H/F</h1><p>${lieu}, CDI</p><form method="post" action="/envoi"><label>Prénom <input name="p" required></label><button>Envoyer ma candidature</button></form>`);
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const U = "http://127.0.0.1:" + srv.address().port, usage = { input_tokens: 10, output_tokens: 10 };
const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, etape: 3, ...input } });
const el = (t, re) => t.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).find((e) => re.test(`${e.label || ""} ${e.texte || ""}`));
/** presse = un agent qui oublie de vérifier et remplit tout de suite */
async function essai(chemin, { presse, lien = U + chemin, plus = {} } = {}) {
  const vus = []; recus = 0;
  const claude = { beta: { messages: { create: async (req) => {
    const t = req.messages[0].content.at(-1).text, tache = req.messages[0].content[0].text; vus.push(t);
    const rep = (...c) => ({ content: c, usage, stop_reason: "tool_use" });
    assert.match(tache, /L'offre que la personne a choisie/); assert.match(tache, /Moissy-Cramayel \(77\)/);
    if (/Merci pour votre candidature/.test(t)) return rep(tu("terminer", { resultat: "envoyee", action: "aucune", raison: "ok" }));
    if (!/verifier_offre →/.test(t) && !presse) return rep(tu("verifier_offre", lu({ lieu: /Châteaufort/.test(t) ? "Châteaufort (78)" : "Moissy-Cramayel (77)" })));
    presse = false;
    return rep(tu("remplir", { ref: el(t, /Prénom/).ref, texte: "Léa" }), tu("cliquer", { ref: el(t, /Envoyer/).ref, etape: 7 }));
  } } } };
  const nav = await ouvrirNavigateur();
  try { return { r: await envoyerCandidature({ consigne: "Prénom : Léa", poste: FICHE.poste, entreprise: "Safran", lien, offre: { ...FICHE, ...plus }, outilsOffre: outils, fichiers: {} }, nav, async () => {}, claude), vus, recus }; }
  finally { await nav.browser.close(); }
}
const [bon, mauvais, presse] = [await essai("/bonne"), await essai("/autre"), await essai("/autre", { presse: true })];
assert.deepEqual([bon.r.resultat, bon.recus, bon.r.offreVue], ["envoyee", 1, U + "/bonne"]);
for (const x of [mauvais, presse]) {
  assert.deepEqual([x.r.resultat, x.r.action, x.r.etat, x.recus], ["bloquee", "offre", "pas_parti", 0]);
  assert.match(x.r.raison, /Châteaufort/); assert.ok(!x.r.offreVue && !x.r.refuse && !x.r.risque);
}
assert.ok(presse.vus.some((t) => /REFUSÉ : avant de remplir/.test(t)));
srv.close();
console.log("✓ 3. bonne page : envoyée ; autre ville : rien de rempli, rien d'envoyé, même si l'agent oublie de vérifier");

// ---------- 4. la fiche ----------
{
  const c = { poste: "Ingénieur essais", ville: "Moissy-Cramayel (77)", lien: "https://candidat.francetravail.fr/offres/1", lienOrigine: "https://candidat.francetravail.fr/offres/1", lienPostuler: "https://safran.fr/191323", envoi: { statut: "en_cours", relanceLe: "x" } };
  assert.deepEqual(((o) => [o.sure, o.confirmee, o.demandee])(offreDe(c, c.lienPostuler, profil)), [false, false, true], "adresse collée : jamais crue sur parole");
  assert.equal(offreDe(c, c.lien, profil).sure, true);
  const p = patchAutreOffre(c, { raison: "Autre offre.", page: c.lienPostuler }, "2026-12-30T15:00:00Z");
  assert.deepEqual([p.lienPostuler, p.lienOrigine, p.envoi.lienOffre, p.envoi.offreRefusee, p.envoi.page, p.envoi.reprise], ["", "", c.lien, c.lienPostuler, c.lien, ""], "l'agent repart de l'annonce");
  const avant = patchAutreOffre({ ...c, lienOrigine: "https://employeur.fr/12" }, { raison: "x", page: c.lienPostuler }, "x");
  assert.equal(avant.lienPostuler, "https://employeur.fr/12", "le lien d'avant est remis");
  const ok = { ...c, envoi: { offreConfirmee: c.lienPostuler } };
  assert.equal(offreDe(ok, c.lienPostuler, profil).confirmee, true); assert.equal(offreDe(ok, "https://safran.fr/2", profil).confirmee, false);
  const h = patchAutreOffre(c, { hors: true, raison: "Expérience" }, "x");
  assert.deepEqual([h.envoi.statut, h.envoi.horsFiche, "lienPostuler" in h], ["pause", true, false]);
  console.log("✓ 4. la fiche repart de l'annonce d'origine");
}
console.log("Bonne offre : tout est bon.");
