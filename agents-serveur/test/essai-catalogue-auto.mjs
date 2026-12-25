// Catalogue qui grandit tout seul : interrupteur, plafond, filtrage des adresses, fusion. Sans réseau ni clé.
import assert from "node:assert/strict";
import { ouvrirCatalogueAuto, coupleDe, metierCle } from "../src/catalogue-auto.mjs";
import { choisirSources } from "../src/veille.mjs";
import { creerLecteur } from "../src/veille-sources.mjs";

const MAINTENANT = new Date("2026-12-25T06:00:00Z");
const profil = { accordIA: { ok: true }, postes: ["Infirmière H/F"], fiche: { faite: 1, ville: "Lyon", codePostal: "69003" } };

assert.equal(metierCle("Infirmière H/F"), "infirmiere");
assert.equal(metierCle("Vendeur (F/H/X) en magasin"), "vendeur en magasin");
assert.equal(coupleDe(profil, profil.postes).cle, "infirmiere|aura");
assert.equal(coupleDe({ fiche: { ville: "Ajaccio" } }, ["Cariste"]).cle, "cariste|ajaccio");
assert.equal(coupleDe(profil, []), null);

const appelsWeb = [];
const fauxWeb = async (url) => {
  appelsWeb.push(url);
  const rep = (status, texte = "") => ({ status, text: async () => texte, headers: { get: () => null } });
  if (url.endsWith("/robots.txt")) return url.includes("ferme.exemple") ? rep(200, "User-agent: *\nDisallow: /\n") : rep(404);
  if (url.includes("vide.exemple")) return rep(200, "<p>Rien</p>");
  return rep(200, '<a href="/offres/infirmiere-de-nuit-1234">Infirmière de nuit H/F</a>');
};
const lecteur = () => creerLecteur({ fetch: fauxWeb, interne: async (u) => /localhost|127\./.test(u), attendre: async () => {} });

function fausseBase({ config = { id: 1, catalogue_auto: true, catalogue_auto_usd_mois: 5 }, lignes = [], refuse = false } = {}) {
  const tables = { config: [config], catalogue_auto: lignes };
  return { tables, from: (t) => {
    const f = []; let effacer = false;
    const filtrees = () => tables[t].filter((l) => f.every((g) => g(l)));
    const q = {
      select: () => q, delete: () => { effacer = true; return q; },
      eq: (k, v) => { f.push((l) => l[k] === v); return q; },
      gte: (k, v) => { f.push((l) => Date.parse(l[k]) >= Date.parse(v)); return q; },
      maybeSingle: async () => ({ data: filtrees()[0] || null, error: null }),
      upsert: async (x) => { if (refuse) return { error: { message: "refusé" } }; const i = tables[t].findIndex((l) => l.cle === x.cle); if (i < 0) tables[t].push(x); else tables[t][i] = x; return { error: null }; },
      then: (ok) => { const d = filtrees(); if (effacer) tables[t] = tables[t].filter((l) => !d.includes(l)); ok({ data: d, error: null }); },
    };
    return q;
  } };
}

const PROPOSES = [
  { nom: "Hospices Civils", url: "https://chu.exemple.fr/offres" }, { nom: "Clinique du Parc", url: "https://clinique.exemple.fr/recrutement" },
  { nom: "Indeed", url: "https://fr.indeed.com/jobs?q=infirmiere" }, { nom: "Robots", url: "https://ferme.exemple.fr/offres" },
  { nom: "Interne", url: "http://127.0.0.1/offres" }, { nom: "Vide", url: "https://vide.exemple.fr/offres" }, { nom: "Faux", url: "pas une adresse" },
];
const requetes = [];
const usage = { input_tokens: 40000, output_tokens: 2000, server_tool_use: { web_search_requests: 5 } };
const client = { beta: { messages: { create: async (q) => {
  requetes.push(structuredClone(q));
  if (q.messages.length === 1) return { stop_reason: "pause_turn", content: [{ type: "server_tool_use", name: "web_search" }], usage, model: q.model };
  return { stop_reason: "tool_use", content: [{ type: "tool_use", name: "employeurs", input: { employeurs: PROPOSES } }], usage: { input_tokens: 1000, output_tokens: 1000 }, model: q.model };
} } } };
const ouvrir = (cp, c = client) => ouvrirCatalogueAuto(cp, { client: c, lire: lecteur(), maintenant: () => MAINTENANT });
const pour = async (cp, p = profil, c = client) => (await ouvrir(cp, c)).pour(p, p.postes);

// interrupteur faux ou absent : aucun appel, catalogue fixe seul (même si une liste existe)
for (const config of [{ id: 1, catalogue_auto: false }, { id: 1 }]) {
  const cp = fausseBase({ config, lignes: [{ cle: "infirmiere|aura", employeurs: [{ nom: "X", carriere: "https://x.exemple.fr/" }], cree_le: MAINTENANT.toISOString(), cout_usd: 0 }] });
  assert.deepEqual(await pour(cp), []);
}
// plafond du mois atteint : aucun appel ; la dépense d'un mois passé ne compte pas
assert.deepEqual(await pour(fausseBase({ lignes: [{ cle: "a|idf", employeurs: [], cree_le: "2026-12-02T00:00:00Z", cout_usd: 5 }] })), []);
// sans accord IA, ou écriture impossible : aucun appel
assert.deepEqual(await pour(fausseBase(), { ...profil, accordIA: undefined }), []);
assert.deepEqual(await pour(fausseBase({ refuse: true })), []);
assert.equal(requetes.length, 0);
assert.equal(appelsWeb.length, 0);

// une recherche : seules les pages autorisées et lisibles sont gardées
const cp = fausseBase({ lignes: [{ cle: "a|idf", employeurs: [], cree_le: "2026-11-30T00:00:00Z", cout_usd: 50 }] });
const trouves = await pour(cp);
assert.deepEqual(trouves.map((e) => e.nom), ["Hospices Civils", "Clinique du Parc"]);
assert.equal(requetes.length, 2, "la réponse en pause est reprise");
assert.equal(requetes[0].model, "claude-sonnet-5-5");
assert.ok(requetes[0].tools.some((t) => t.type === "web_search_20260318") && requetes[0].messages[0].content.includes("Auvergne-Rhône-Alpes"));
assert.ok(!appelsWeb.some((u) => u.includes("indeed") || u.includes("127.0.0.1") || u === "https://ferme.exemple.fr/offres"), "rien de lu chez les exclus");
const ligne = cp.tables.catalogue_auto.find((l) => l.cle === "infirmiere|aura");
assert.equal(ligne.employeurs.length, 2);
assert.equal(ligne.cout_usd, +((41000 * 2 + 3000 * 10) / 1e6 + 5 * 0.01).toFixed(4));
// entrée récente : pas de nouvel appel ; après 60 jours : rafraîchie
await pour(cp); assert.equal(requetes.length, 2);
ligne.cree_le = "2026-10-01T00:00:00Z";
cp.tables.catalogue_auto = [ligne]; await pour(cp); assert.equal(requetes.length, 4);

// 10 nouveaux couples au plus par passage
{
  const auto = await ouvrir(fausseBase({ config: { id: 1, catalogue_auto: true, catalogue_auto_usd_mois: 1000 } }));
  requetes.length = 0;
  for (let i = 0; i < 12; i++) await auto.pour(profil, ["métier " + i]);
  assert.equal(requetes.length, 20);
}
// Claude injoignable : rien n'est retenu, on réessaiera
{
  const base = fausseBase();
  assert.deepEqual(await pour(base, profil, { beta: { messages: { create: async () => { throw new Error("529"); } } } }), []);
  assert.equal(base.tables.catalogue_auto.length, 0);
}
// fusion : les hôpitaux passent avant le catalogue fixe, après les cibles de la personne
const s = choisirSources(profil, [{ nom: "Ma cible", carriere: "https://cible.exemple.fr/" }], profil.postes, { auto: [...trouves, { nom: "Indeed", carriere: "https://fr.indeed.com/x" }] });
assert.deepEqual(s.slice(0, 3).map((x) => x.nom), ["Ma cible", "Hospices Civils", "Clinique du Parc"]);
assert.ok(!s.some((x) => x.nom === "Indeed") && s.length <= 38);
console.log("Catalogue auto : interrupteur, plafond, sites exclus, robots.txt, 60 jours, fusion");
