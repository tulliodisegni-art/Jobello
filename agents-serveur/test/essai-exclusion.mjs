// 26/12/2026 : entreprise exclue (employeur actuel) : jamais gardée par la veille ni les alertes, jamais envoyée par l'agent ni par mail.
// Sans clé ni réseau : faux Gmail, fausse base en mémoire ; pour index.mjs, un faux Supabase en HTTP sur 127.0.0.1.
import http from "node:http";
import fs from "node:fs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { societeExclue } from "../src/exclusions.mjs";
import { trier, fusionner } from "../src/veille.mjs";
import { filtrer } from "../src/alertes.mjs";
import { choixDe } from "../src/chercheur.mjs";
import * as G from "../src/gmail.mjs";
import * as R from "../src/reponses.mjs";

const O = "44444444-4444-4444-4444-444444444444";
const PIERRE = { fiche: { eviter: "Vinea Distribution (mon employeur actuel, ne jamais postuler), travail de nuit" } };
const CHAMP = { fiche: { jamaisContacter: "Vinea\nGroupe Orange, EDF", eviter: "" } };

// ---------- la règle ----------
for (const p of [PIERRE, CHAMP]) {
  for (const entreprise of ["Vinea Distribution", "VINÉA DISTRIBUTION SAS", "Vinea Distribution France", "Groupe Vinea Distribution"]) assert.ok(societeExclue(p, { entreprise }), entreprise);
  assert.ok(p === CHAMP || societeExclue(p, { entreprise: "VineaDistribution" }));
  assert.equal(societeExclue(p, { entreprise: "Garonne Santé" }), "");
  assert.ok(societeExclue(p, { entreprise: "", titre: "Directeur commercial chez Vinea Distribution" }));
  assert.ok(societeExclue(p, { entreprise: "", url: "https://careers.vinea-distribution.fr/offre/12" }) || p === CHAMP);
}
assert.ok(societeExclue(CHAMP, { entreprise: "Orange SA" })); assert.ok(societeExclue(CHAMP, { entreprise: "EDF" }));
assert.ok(societeExclue(CHAMP, { entreprise: "Filiale", groupe: "Vinea" }));
assert.ok(societeExclue({ fiche: { metierActuel: "Serveuse chez Le Bistrot Bleu" } }, { entreprise: "Le Bistrot Bleu" }));
assert.ok(societeExclue({ fiche: { eviter: "Décathlon" } }, { entreprise: "Decathlon France" }));
for (const [p, entreprise] of [[PIERRE, "France Travail"], [PIERRE, "Nuit Blanche"], [{ fiche: { eviter: "travail de nuit, BTP" } }, "France Travail"],
  [{ fiche: { jamaisContacter: "Air France" } }, "Air Liquide"], [{ fiche: { jamaisContacter: "EDF" } }, "Medfield"], [{}, "Vinea"], [{ fiche: { jamaisContacter: " , \n" } }, "Acme"]])
  assert.equal(societeExclue(p, { entreprise }), "", entreprise);
console.log("✓ Règle : nom exact, accents, SA / Group / France, employeur écrit dans « Ce que tu ne veux pas »");

// relecture du 26/12 : ce qui ne doit plus être écarté
for (const metierActuel of ["Aide à domicile chez des particuliers", "Vendeur chez un caviste", "Garde d'enfants chez moi", "Aide ménagère chez les particuliers", "Cuisinier chez le traiteur du coin"]) {
  const p = { fiche: { metierActuel } };
  for (const o of [{ entreprise: "Shiva", titre: "Aide ménagère chez des particuliers" }, { entreprise: "", titre: "Caviste", texte: "Poste chez un caviste, chez moi, chez le traiteur du coin" }])
    assert.equal(societeExclue(p, o), "", metierActuel);
}
assert.ok(societeExclue({ fiche: { metierActuel: "Caissière chez Carrefour" } }, { entreprise: "Carrefour" }));
assert.ok(societeExclue({ fiche: { metierActuel: "Vendeuse chez La Grande Récré" } }, { entreprise: "La Grande Récré" }));
for (const [eviter, entreprise] of [["conseil", "Conseil départemental du Rhône"], ["sécurité", "Sécurité sociale"], ["public", "Public Sénat"], ["travail", "France Travail"]])
  assert.equal(societeExclue({ fiche: { eviter } }, { entreprise }), "", eviter);
assert.equal(societeExclue({ fiche: { eviter: "conseil" } }, { entreprise: "", titre: "Agent d'accueil", texte: "Au sein du pôle chez conseil départemental" }), "");
assert.ok(societeExclue({ fiche: { eviter: "Sodexo" } }, { entreprise: "Sodexo SA" }));
for (const [eviter, entreprise] of [["pas Amazon", "Amazon"], ["éviter Sodexo", "Sodexo SA"], ["surtout pas chez Carrefour", "Carrefour"], ["jamais Sodexo", "Sodexo"], ["sauf Amazon", "Amazon France"], ["pas de Carrefour", "Carrefour"]])
  assert.ok(societeExclue({ fiche: { eviter } }, { entreprise }), eviter);
assert.equal(societeExclue({ fiche: { eviter: "pas de conseil" } }, { entreprise: "Conseil départemental" }), "");
for (const eviter of ["boîte de nuit", "pas de boîtes de nuit", "bar (boîte de nuit)"])
  assert.equal(societeExclue({ fiche: { eviter } }, { entreprise: "", titre: "Aide-soignant de nuit", texte: "Poste de nuit en EHPAD" }), "", eviter);
for (const jamaisContacter of ["aucune", "Aucun", "rien", "non", "aucune pour le moment"])
  assert.equal(societeExclue({ fiche: { jamaisContacter } }, { entreprise: "", titre: "Vendeur", texte: "Aucune expérience demandée, rien à prévoir, non cadre" }), "", jamaisContacter);
console.log("✓ « chez des particuliers », mots de « Ce que tu ne veux pas », « boîte de nuit », « aucune » : rien d'écarté à tort");

// les trois copies du bloc sont identiques (appli, serveur, fonction offres)
const bloc = (f) => { const s = fs.readFileSync(new URL(f, import.meta.url), "utf8"); const x = s.slice(s.indexOf("// exclusions : début"), s.indexOf("// exclusions : fin")); assert.ok(x.length > 500, f); return x; };
assert.equal(bloc("../../index.html"), bloc("../src/exclusions.mjs"), "index.html ≠ exclusions.mjs");
assert.equal(bloc("../../supabase/functions/offres/index.ts"), bloc("../src/exclusions.mjs"), "offres/index.ts ≠ exclusions.mjs");
console.log("✓ Appli, serveur et fonction « offres » : même règle");

// ---------- veille, chercheur, alertes mail : jamais gardée ----------
const offre = (entreprise, n) => ({ url: "https://jobs.exemple.fr/" + n, titre: "Directeur commercial", entreprise, ville: "Toulouse", type: "CDI", date: new Date().toISOString().slice(0, 10), description: "" });
const brutes = [offre("Vinea Distribution", 1), offre("Garonne Santé", 2)];
for (const profil of [PIERRE, CHAMP]) {
  const t = trier(brutes, { profil, postes: ["Directeur commercial"], alertes: {}, cands: [] });
  assert.deepEqual(t.map((o) => o.entreprise), ["Garonne Santé"], "veille");
  assert.deepEqual(fusionner({ offres: [brutes[0]] }, [], [], { lues: [], profil }).offres, [], "une offre déjà là est retirée");
  assert.deepEqual(filtrer(brutes, { profil, site: "LinkedIn", jour: "2026-12-26" }).map((o) => o.entreprise), ["Garonne Santé"], "alerte mail");
  const ch = choixDe([{ path: "profil/main", data: profil }]);
  assert.equal(ch.refusee(brutes[0]), true); assert.equal(ch.refusee(brutes[1]), false);
}
console.log("✓ Veille, chercheur et alertes mail : l'offre de l'employeur exclu n'est jamais gardée");

// ---------- aucun mail ----------
const chemin = (r, k) => k.split(/->>?/).reduce((o, x) => (o == null ? o : o[x]), r);
function base(docs) {
  const t = { docs, envois: [], push_queue: [] };
  const from = (nom) => {
    const f = []; let act = "select", val;
    const faire = () => {
      const T = (t[nom] ||= []), garde = (r) => f.every((x) => x(r));
      let data = null;
      if (act === "select") data = structuredClone(T.filter(garde));
      if (act === "update") { const L = T.filter(garde); L.forEach((r) => Object.assign(r, structuredClone(val))); data = L.map((r) => ({ path: r.path })); }
      if (act === "insert") T.push(...structuredClone([].concat(val)));
      if (act === "upsert") for (const v of structuredClone([].concat(val))) { const i = T.findIndex((r) => r.owner === v.owner && r.path === v.path); if (i < 0) T.push(v); else T[i] = { ...T[i], ...v }; }
      return { data, error: null };
    };
    const b = {
      select: () => b, or: () => b, eq: (k, v) => { f.push((r) => { const x = chemin(r, k); return (k.includes("->>") && x != null ? String(x) : x) === v; }); return b; }, is: (k, v) => (f.push((r) => (chemin(r, k) ?? null) === v), b),
      insert: (v) => ((act = "insert"), (val = v), b), update: (v) => ((act = "update"), (val = v), b), upsert: (v) => ((act = "upsert"), (val = v), b),
      maybeSingle: async () => ({ data: faire().data?.[0] || null, error: null }),
      then: (ok, ko) => Promise.resolve(faire()).then(ok, ko),
    };
    return b;
  };
  return { t, sb: { from }, cp: { from }, lire: (p) => t.docs.find((d) => d.path === p)?.data };
}
const ligne = (path, data) => ({ owner: O, path, col: path.split("/")[0], data });
{
  globalThis.fetch = async () => new Response("%PDF-1.4 faux");
  const pdfs = ["cv", "lettre"].map((type) => ({ type, url: `https://x.supabase.co/storage/v1/object/sign/fichiers/${O}/envois/a-${type}.pdf` }));
  const fiches = (entreprise) => [
    ligne("candidatures/r", { entreprise, historique: [], reponseMail: { valide: true, a: "rh@vinea.fr", draft: "Bonjour" } }),
    ligne("candidatures/t", { entreprise, historique: [], mailAuto: { statut: "a_envoyer", valide: true, a: "rh@vinea.fr", texteVoulu: "Merci" } }),
    ligne("candidatures/d", { entreprise, historique: [], dossierCompetences: { statut: "reponse_validee", valide: true, a: "rh@vinea.fr", reponse: "Voici" } }),
    ligne("candidatures/m", { entreprise, statut: "a_envoyer", historique: [], mailCandidature: { statut: "valide", valide: true, a: "rh@vinea.fr", texte: "x" }, envoi: { fichiers: pdfs } }),
  ];
  for (const [entreprise, n] of [["Vinea Distribution", 0], ["Garonne Santé", 4]]) {
    const B = base([ligne("profil/main", PIERRE), ...fiches(entreprise)]); let partis = 0;
    const gm = { envoyer: async () => partis++, chercher: async () => ({ messages: [] }) };
    await G.envoyerValides(B.sb, B.cp, { owner: O }, gm);
    await G.envoyerValides(B.sb, B.cp, { owner: O }, gm);
    assert.equal(partis, n, entreprise + " : mails partis");
    if (!n) {
      assert.equal(B.lire("candidatures/m").mailCandidature.statut, "annule");
      assert.match(B.lire("candidatures/m").mailCandidature.raison, /^Exclue par toi/);
      assert.equal(B.lire("candidatures/r").reponseMail.valide, false);
      assert.match(B.lire("candidatures/t").historique.at(-1).texte, /^Exclue par toi/);
    }
  }
  const hier = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const c = [{ id: "r", entreprise: "Vinea Distribution", statut: "envoyee", prochaineRelance: hier, recruteur: { email: "rh@vinea.fr" } }];
  assert.equal(R.aRelancer(c, {}).length, 1);
  assert.equal(R.aRelancer(c, PIERRE).length, 0, "aucune relance");
  console.log("✓ Aucun mail à l'employeur exclu : réponse, remerciement, dossier, candidature, relance");
}

// ---------- l'agent (le vrai index.mjs, faux Supabase) : un envoi « valide » est refusé ----------
for (const [nom, data] of [["société de la fiche", { entreprise: "Vinea Distribution", poste: "Directeur commercial" }], ["société absente, nom dans l'intitulé", { entreprise: "", poste: "Directeur commercial chez Vinea Distribution" }]]) {
  const finis = []; let pris = false, fini;
  const rendu = new Promise((ok) => (fini = ok));
  const faux = http.createServer((req, res) => {
    let corps = ""; req.on("data", (d) => (corps += d));
    req.on("end", () => {
      const url = new URL(req.url, "http://x"), rep = (x) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(x)); };
      if (url.pathname.endsWith("/rpc/cles_serveur")) return rep({});
      if (url.pathname.endsWith("/rpc/prendre")) { if (pris) return rep(null); pris = true; return rep({ envoi_id: 7, owner: O, path: "candidatures/c1", data: { ...data, envoi: { statut: "en_cours", consigne: "c", fichiers: [], parMain: true } } }); }
      if (url.pathname.endsWith("/rpc/finir")) { finis.push(JSON.parse(corps)); rep(null); return fini(); }
      if (url.pathname.startsWith("/auth/")) return rep({ id: O, email: "pierre@exemple.fr" });
      if (url.searchParams.get("path") === "eq.profil/main") return rep([{ data: PIERRE }]);
      rep([]);
    });
  }).listen(0, "127.0.0.1");
  await new Promise((ok) => faux.on("listening", ok));
  const port = () => String(20000 + Math.floor(Math.random() * 20000));
  const fils = spawn(process.execPath, [new URL("../src/index.mjs", import.meta.url).pathname], { env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${faux.address().port}`, SUPABASE_SECRET_KEY: "faux", ANTHROPIC_API_KEY: "faux", PORT: port(), SMTP_PORT: port(), NO_PROXY: "127.0.0.1" }, stdio: "ignore" });
  const limite = setTimeout(() => { fils.kill(); throw new Error("index.mjs n'a rien rendu"); }, 20000);
  await rendu; clearTimeout(limite); fils.kill(); faux.close();
  assert.equal(finis[0].p_patch.envoi.statut, "pause", nom);
  assert.equal(finis[0].p_patch.envoi.exclue, true);
  assert.match(finis[0].p_patch.envoi.raison, /^Exclue par toi/);
  assert.equal(finis[0].p_suivi.raison, "entreprise exclue");
  console.log(`✓ Agent, ${nom} : rien ne part, « Exclue par toi »`);
}
console.log("✓ Exclusion : tous les essais sont passés");
process.exit(0);
