// Essai sans réseau (30/12/2026) : le casier judiciaire n'est jamais enregistré ni transmis à l'agent, et un mail parti
// tout seul dit qu'il vient d'un assistant IA. Données inventées.
import assert from "node:assert/strict";
import fs from "node:fs";
import { RX_CASIER, sansCasier, profilSansCasier, candSansCasier, menage } from "../src/casier.mjs";
import { avecMention } from "../src/reponses.mjs";
import { tacheDe, SYSTEME } from "../src/agent.mjs";
import { noterReponse } from "../src/preuve.mjs";

for (const q of ["Condamnations pénales inscrites à ton casier judiciaire ?", "Avez-vous déjà été condamné ?", "Have you ever been convicted of a crime?", "Any criminal record?", "Do you have any convictions?", "Antécédents judiciaires", "casierJudiciaire", "Poursuites pénales en cours ?", "Felony"]) assert.ok(RX_CASIER.test(q), q);
for (const q of ["Force de conviction ?", "Expérience en droit pénal ?", "D'accord pour une vérification des antécédents ?", "Permis B ?", "Une clause de non-concurrence en cours ?", "Pénalités de retard", "Délai de préavis"]) assert.ok(!RX_CASIER.test(q), q);

const appli = fs.readFileSync(new URL("../../reponses.js", import.meta.url), "utf8");
assert.ok(appli.includes("const RX_CASIER = " + String(RX_CASIER) + ";"), "même règle dans l'appli (reponses.js) et sur le serveur");
assert.doesNotMatch(appli, /k: "condamnations"/);
console.log("✓ Règle du casier : la même des deux côtés, sans attraper les autres questions");

const vieille = "Mes réponses\n- Condamnations pénales inscrites à ton casier judiciaire ? → Non, aucune\n- Permis B ? → Oui\n- Casier ? → vierge\nsuite de la réponse\n- Visa ? → Non\nNe paie rien";
assert.equal(sansCasier(vieille), "Mes réponses\n- Permis B ? → Oui\n- Visa ? → Non\nNe paie rien");
const regle = "Casier judiciaire, condamnations : ne réponds JAMAIS à ma place.\n- Permis B ? → Oui"; assert.equal(sansCasier(regle), regle);
const dit = tacheDe({ fichiers: {}, consigne: vieille }, "https://x.fr")[0].text;
assert.ok(!/aucune\n- Permis|vierge/.test(dit) && /Permis B/.test(dit));
assert.match(SYSTEME, /Casier judiciaire, condamnations, poursuites pénales : ne réponds JAMAIS/);
const suivi = {}; noterReponse(suivi, { label: "Avez-vous été condamné ?" }, "Non"); noterReponse(suivi, { label: "Ville" }, "Lyon"); assert.equal(suivi.reponses.length, 1);
console.log("✓ L'agent ne reçoit ni ne garde aucune réponse sur le casier");

const P = { nom: "Inès", reponses: { condamnations: "Non, aucune", permis: "Non", autres: [{ q: "Casier vierge ?", r: "Oui" }, { q: "Permis moto ?", r: "Non" }] }, reponsesFormulaires: { "Condamnations pénales inscrites à ton casier judiciaire ?": "Non, aucune", "Permis B ?": "Non" } };
assert.deepEqual(profilSansCasier(P), { nom: "Inès", reponses: { permis: "Non", autres: [{ q: "Permis moto ?", r: "Non" }] }, reponsesFormulaires: { "Permis B ?": "Non" } });
assert.equal(profilSansCasier({ reponses: { permis: "Non" } }), null); assert.equal(candSansCasier({ envoi: { consigne: regle } }), null);

// ménage : seulement les fiches concernées, jamais une fiche modifiée entre-temps ni une candidature en cours d'envoi
const docs = [
  { owner: "a", path: "profil/main", col: "profil", data: P, updated_at: "1" },
  { owner: "a", path: "candidatures/1", col: "candidatures", data: { envoi: { statut: "valide", consigne: vieille } }, updated_at: "1" },
  { owner: "a", path: "candidatures/2", col: "candidatures", data: { envoi: { statut: "en_cours", consigne: vieille } }, updated_at: "1" },
  { owner: "a", path: "candidatures/3", col: "candidatures", data: { envoi: { statut: "valide", consigne: vieille } }, updated_at: "1", bouge: true },
];
const effaces = [];
const sb = { from: () => { const f = []; let ecrit = null; const q = {
  select: () => q, or: () => q, order: () => q, eq: (k, v) => (f.push([k, v]), q), update: (p) => ((ecrit = p), q),
  range: async () => ({ data: structuredClone(docs.filter((d) => f.every(([k, v]) => d[k] === v))) }),
  then: (ok) => { const L = docs.filter((d) => f.every(([k, v]) => k === "updated_at" && d.bouge ? false : d[k] === v)); L.forEach((d) => Object.assign(d, ecrit)); ok({ data: L }); } }; return q; } };
const cp = { from: (t) => ({ delete: () => ({ lt: async (c, d) => (effaces.push([t, c, d.slice(0, 4)]), {}) }) }) };
assert.equal(await menage(sb, cp), 2);
assert.ok(!/condamn|vierge/i.test(JSON.stringify([docs[0].data, docs[1].data])) && /vierge/.test(docs[2].data.envoi.consigne) && /vierge/.test(docs[3].data.envoi.consigne));
assert.deepEqual(effaces.map((x) => x.slice(0, 2)), [["essais_pris", "le"], ["beta_appareils", "pris_le"]]); assert.equal(+effaces[0][2], new Date().getUTCFullYear() - 3);
console.log("✓ Ménage : ce qui était enregistré est effacé, sans écraser une fiche en mouvement");

assert.match(avecMention("Bonjour,\n\nTexte", { nom: "Inès  Martin" }), /^\[Message envoyé automatiquement par Jobolino, un assistant IA, au nom de Inès Martin\.\]\n\nBonjour,/);
assert.match(avecMention("Hello,\n\nText", {}), /^\[This message was sent automatically by Jobolino, an AI assistant, on behalf of the person signing below\.\]\n\nHello,/);
console.log("✓ Mail parti tout seul : mention de l'assistant IA en haut, en français ou en anglais");
