// 26/12/2026 (Sodern) : une candidature finie à la main jusqu'à la page de confirmation est « envoyée par toi », et l'agent
// n'est jamais relancé sur une page de confirmation. Sans réseau : base simulée.
import assert from "node:assert/strict";
import fs from "node:fs";
process.env.AGENTS_ESSAI_LOCAL = "1";
const P = await import("../src/preuve.mjs");
const { controlerAvantEnvoi } = await import("../src/controles.mjs");

// ---------- A. La même règle dans l'appli (direct.js) et sur le serveur ----------
const source = fs.readFileSync(new URL("../../direct.js", import.meta.url), "utf8");
const bloc = source.slice(source.indexOf("  const MOT = "), source.indexOf("  window.jobelloPageConfirmation"));
const appli = new Function(bloc + "return pageConfirmation;")();
const SODERN = "https://sodern.my.salesforce-sites.com/postulate/postulatesuccess?sfdcIFrameOrigin=null";
const oui = [SODERN, "https://x.fr/applysuccess", "https://x.fr/applicationSuccess", "https://x.fr/apply-success", "https://x.fr/success", "https://x.fr/f?status=success", "https://x.fr/merci", "https://x.fr/merci.html", "https://x.fr/merci-pour-votre-candidature",
  "https://x.fr/confirmation", "https://x.fr/candidature/confirmation-candidature", "https://x.fr/thank-you", "https://x.fr/thanks", "https://x.fr/thank-you-for-applying", "https://x.fr/applythankyou", "https://x.fr/candidature-envoyee", "https://x.fr/#/merci"];
const non = ["https://x.fr/jobs/customer-success", "https://x.fr/jobs/customer-success-manager", "https://x.fr/offres/responsable-success-client", "https://x.fr/success-story/metiers", "https://x.fr/jobs/client-success",
  "https://x.fr/offres/charge-de-confirmation-des-commandes", "https://x.fr/offre/123", "https://merci.fr/offre", "https://x.fr/applythankyou?status=alreadyApplied", "https://x.fr/f?success=false", "pas une adresse", ""];
for (const [nom, f] of [["serveur", P.pageConfirmation], ["appli", appli]]) {
  for (const u of oui) assert.ok(f(u), nom + " : " + u);
  for (const u of non) assert.ok(!f(u), nom + " : " + u);
}
console.log("✓ A. pages de confirmation reconnues, sans faux positifs (appli et serveur)");

// ---------- C. Le serveur avant de lancer l'agent ----------
async function passer(c) {
  const finis = [];
  const vide = () => { const b = { select: () => b, eq: () => b, in: () => b, maybeSingle: () => Promise.resolve({ data: null, error: null }), then: (ok) => Promise.resolve({ data: [], error: null }).then(ok) }; return b; };
  const sb = { from: vide, schema: () => ({ from: vide, rpc: async () => ({ data: null, error: null }) }), rpc: async () => ({ data: null, error: null }) };
  const cp = { from: vide, rpc: async (n, a) => { if (n === "finir") finis.push(a); return { data: null, error: null }; } };
  const r = await controlerAvantEnvoi({ sb, cp, envoi_id: 1, owner: "lea", path: "candidatures/c1", c, dir: { fin: async () => {}, ligne: async () => {} } }).catch(() => "suite");
  return { r, finis };
}
const fiche = (envoi, plus = {}) => ({ entreprise: "Sodern", poste: "Ingénieur", statut: "a_envoyer", lien: "https://x.fr/offre/1", ...plus, envoi: { statut: "en_cours", ...envoi } });
for (const [nom, c] of [
  ["relance depuis la page atteinte par la personne", fiche({ parMain: true, reprise: SODERN, page: SODERN }, { lienPostuler: SODERN })],
  ["confirmation notée par l'appli", fiche({ confirmeePage: SODERN })],
]) {
  const { r, finis } = await passer(c);
  assert.equal(r, null, nom); assert.equal(finis.length, 1, nom);
  const { p_patch: p, p_histo: h, p_suivi: s } = finis[0];
  assert.deepEqual([p.statut, p.envoi.statut, p.envoi.via, s.resultat, s.cout_usd], ["envoyee", "envoyee", "toi", "annulee", 0], nom);
  assert.equal((new Date(p.prochaineRelance) - new Date(p.dateEnvoi)) / 864e5, 7);
  assert.equal(h[0].texte, "Candidature envoyée par toi sur sodern.my.salesforce-sites.com");
}
// page atteinte par l'agent seul (pas dans lienPostuler) : jamais « envoyée » ; et s'il devait l'ouvrir : bloquée, raison claire
let { finis } = await passer(fiche({ parMain: true, reprise: SODERN, page: SODERN }));
assert.ok(finis.every((f) => f.p_patch.statut !== "envoyee"));
({ finis } = await passer(fiche({}, { lienPostuler: SODERN })));
assert.deepEqual([finis[0].p_patch.statut, finis[0].p_patch.envoi.statut, finis[0].p_patch.envoi.raison], [undefined, "bloquee", P.RAISON_SEMBLE_PARTIE]);
console.log("✓ C. envoyée par toi sans compter pour l'agent ; jamais d'agent sur une page de confirmation");
