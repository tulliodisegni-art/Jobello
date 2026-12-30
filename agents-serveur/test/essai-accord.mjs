// 25/12/2026 4e passe, tour 3 : « rien ne part sans accord » côté serveur. Sans clé ni réseau : faux Claude, faux Gmail,
// fausse base en mémoire ; pour index.mjs, un faux Supabase en HTTP sur 127.0.0.1.
import http from "node:http";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chercherPour } from "../src/chercheur.mjs";
import * as R from "../src/reponses.mjs";
import * as G from "../src/gmail.mjs";

const O = "33333333-3333-3333-3333-333333333333";
const clone = (x) => structuredClone(x);
const chemin = (r, k) => k.split(/->>?/).reduce((o, x) => (o == null ? o : o[x]), r);
function base(docs) {
  const t = { docs, vues: [], envois: [], push_queue: [] };
  const cles = { docs: ["owner", "path"], vues: ["owner", "cle"], push_queue: ["user_id", "app", "key"] };
  const from = (nom) => {
    const f = []; let act = "select", val;
    const garde = (r) => f.every((x) => x(r));
    const faire = () => {
      const T = t[nom];
      if (act === "insert") T.push(...clone([].concat(val)));
      let touchees = null;
      if (act === "update") { const L = T.filter(garde); L.forEach((r) => Object.assign(r, clone(val))); touchees = L.map((r) => ({ path: r.path })); }
      if (act === "upsert") for (const v of clone([].concat(val))) { const i = T.findIndex((r) => cles[nom].every((k) => r[k] === v[k])); if (i < 0) T.push(v); else T[i] = { ...T[i], ...v }; }
      return { data: act === "select" ? clone(T.filter(garde)) : touchees, error: null };
    };
    const b = {
      select: () => b, eq: (k, v) => { f.push((r) => { const x = chemin(r, k); return (k.includes("->>") && x != null ? String(x) : x) === v; }); return b; }, is: (k, v) => (f.push((r) => (chemin(r, k) ?? null) === v), b),
      // or() : seulement les formes « path.eq.x » et « col.eq.y » sont filtrées
      or: (s) => { const p = s.split(","); if (p.every((x) => /^(path|col)\.eq\./.test(x))) f.push((r) => p.some((x) => { const [k, , ...v] = x.split("."); return r[k] === v.join("."); })); return b; },
      insert: (v) => ((act = "insert"), (val = v), b), update: (v) => ((act = "update"), (val = v), b), upsert: (v) => ((act = "upsert"), (val = v), b),
      maybeSingle: async () => ({ data: faire().data?.[0] || null, error: null }),
      then: (ok, ko) => Promise.resolve(faire()).then(ok, ko),
    };
    return b;
  };
  const storage = { from: () => ({ upload: async () => ({ error: null }), createSignedUrl: async (c) => ({ data: { signedUrl: "https://stockage/" + c }, error: null }), download: async () => ({ data: null, error: { message: "-" } }) }) };
  return { t, sb: { from, storage, schema: () => ({ from }) }, cp: { from } };
}
const ligne = (path, data) => ({ owner: O, path, col: path.split("/")[0], data });
const lire = (B, path) => B.t.docs.find((d) => d.path === path)?.data;

// ---------- chercheur : dernier OK, veille douce, « œil », refus ----------
const offre = (n, x = {}) => ({ url: "https://a.fr/" + n, titre: "Ingénieur mécanique " + n, entreprise: "Soc" + n, description: "CATIA", score: 60, ...x });
const u = { input_tokens: 10, output_tokens: 10 };
const claude = (avant = () => {}) => ({
  messages: { create: async () => ({ usage: u, content: [{ type: "tool_use", name: "noter", input: { score: 80, metier_compatible: true, prestataire: false, raison: "ok" } }] }) },
  beta: { messages: { create: async () => { avant(); return { usage: u, content: [{ type: "tool_use", name: "dossier", input: { langue: "fr", domaine: "Méca", lettre: "L", cv: "C", messageCandidature: "M", inviteRecruteur: "i", resume: "r", motsCles: [], score: 80, verdict: "fonce", analyseResume: "a", ats: "ok", competences: [] } }] }; } } },
});
const monde = ({ mode, envois = {}, gardees = [], vus = [], offres = [offre(1)] } = {}) => base([
  ligne("profil/main", { nom: "Marie", fiche: { cvDocId: "cv" }, ...(mode ? { recherche: { mode } } : {}) }),
  ligne("documents/cv", { type: "cv", nom: "Mon CV", contenu: "Ingénieure mécanique. ".repeat(20) }),
  ligne("alertes/jour", { offres: offres.map((o) => ({ ...o, description: (o.description || "") + " Mission du poste.".repeat(20) })), vus }), // annonces entières : un extrait n'est plus préparé
  ligne("demandes/envois", envois),
  ligne("demandes/gardees", { liste: gardees }),
]);
const passage = (B, c = claude(), appli = null) => chercherPour(B.sb, O, { reste: 200, joursRestants: 30 }, c, appli);
const cands = (B) => B.t.docs.filter((d) => d.col === "candidatures").map((d) => d.data);

{ // refus : passée à gauche (adresse ou clé de l'appli), « Annuler l'envoi », « Arrêter », dossier seulement (même vieux de 30 j)
  const vieux = new Date(Date.now() - 30 * 864e5).toISOString();
  const B = monde({
    offres: [1, 2, 3, 4, 5, 6].map((n) => offre(n)),
    vus: [offre(1).url, "k:soc2|ingénieur mécanique 2"],
    envois: { pauses: [offre(3).url] },
    gardees: [{ url: offre(4).url, le: vieux, abandon: "arret" }, { url: offre(5).url, le: vieux, sansEnvoi: true }],
  });
  await passage(B);
  assert.deepEqual(cands(B).map((c) => c.lien), [offre(6).url], "seule l'offre jamais refusée");
  assert.equal(B.t.vues.length, 3, "l'offre 6 notée, les deux refus des notes retenus pour de bon");
  B.t.docs.find((d) => d.path === "demandes/gardees").data = { liste: [] };   // l'appli a effacé ses notes
  await passage(B);
  assert.equal(cands(B).length, 1, "toujours pas recréées");
  console.log("✓ Chercheur : aucune candidature pour une offre refusée");
}
{ // refus pendant que Claude écrit : rien n'est créé
  const B = monde();
  await passage(B, claude(() => { lire(B, "alertes/jour").vus = [offre(1).url]; }));
  assert.equal(cands(B).length, 0);
}
for (const mode of ["douce", "oeil"]) {
  const B = monde({ mode });
  const r = await passage(B, claude(), async () => { throw new Error("aucun PDF d'envoi ne doit être préparé"); });
  const [c] = cands(B);
  assert.equal(r.preparees, 1); assert.equal(r.pretes, 0);
  assert.equal(c.sansEnvoi, true); assert.equal(c.envoi, undefined);
  const g = lire(B, "demandes/gardees").liste[0];
  assert.ok(g.url === offre(1).url && g.sansEnvoi && g.cand, "la note que l'appli lit");
  assert.match(B.t.push_queue[0].body, /Rien n'est envoyé/);
  console.log(`✓ Chercheur, recherche « ${mode} » : dossier préparé, aucun envoi`);
}
// envoi : « valide » seul, « a_valider » avec le dernier OK (PDF faits par une fausse page de l'appli)
{
  const fausse = { evaluate: async (fn, arg) => (arg.cand ? "consigne" : arg.docs.map(([type]) => ({ type, nom: type + ".pdf", b64: Buffer.from("%PDF-1.4").toString("base64") }))) };
  for (const [envois, statut, texte] of [[{}, "valide", /commence à les envoyer/], [{ valider: true }, "a_valider", /sans ton OK/]]) {
    const B = monde({ envois });
    const r = await passage(B, claude(), async () => fausse);
    const [c] = cands(B);
    assert.equal(c.envoi?.statut, statut, JSON.stringify(r)); assert.equal(c.envoi.fichiers.length, 2);
    assert.match(B.t.push_queue[0].body, texte);
    console.log(`✓ Chercheur : envoi écrit « ${statut} »`);
  }
}

// ---------- relances ----------
{
  const c = [{ id: "r", statut: "envoyee", prochaineRelance: new Date(Date.now() - 864e5).toISOString().slice(0, 10), recruteur: { email: "rh@acme.fr" } }];
  assert.equal(R.aRelancer(c, {}).length, 1);
  assert.deepEqual(R.aRelancer(c, { recherche: { mode: "douce" } }), []);
  console.log("✓ Veille douce : aucune relance");
}

// ---------- mails validés, agent arrêté ----------
{
  globalThis.fetch = async () => new Response("%PDF-1.4 faux");
  const pdfs = ["cv", "lettre"].map((type) => ({ type, url: `https://x.supabase.co/storage/v1/object/sign/fichiers/${O}/envois/a-${type}.pdf?token=x` }));
  const t = new Date().toISOString();
  const rm = (x) => ({ valide: true, draft: "Bonjour", a: "rh@acme.fr", valideLe: t, ...x });
  const fiches = () => [
    ligne("candidatures/auto", { entreprise: "A", reponseMail: rm({ auto: true, envoyeAuto: true, seulLe: t, erreur: "échec d'avant" }) }),
    ligne("candidatures/main", { entreprise: "B", reponseMail: rm({ auto: true, a: "main@b.fr" }) }),
    ligne("candidatures/mail", { entreprise: "C", statut: "a_envoyer", envoi: { fichiers: pdfs }, mailCandidature: { statut: "valide", valide: true, a: "c@c.fr", texte: "x" } }),
  ];
  for (const profil of [{ recherche: { mode: "pause" } }, { recherche: { mode: "arret" } }, { accordIA: { ok: false } }, {}]) {
    const B = base([ligne("profil/main", profil), ...fiches()]), envoyes = [];
    const gm = { envoyer: async (m) => envoyes.push(m), chercher: async () => ({ messages: [] }) };
    await G.envoyerValides(B.sb, B.cp, { owner: O }, gm);
    const arrete = !!Object.keys(profil).length;
    assert.equal(envoyes.length, arrete ? 1 : 3, JSON.stringify(profil) + " " + envoyes.length);
    assert.ok(envoyes.some((m) => /main@b\.fr/.test(m)), "validée à la main : part toujours");
    // 30/12/2026 : partie toute seule = dite envoyée par un assistant IA ; validée par la personne = son texte, tel quel
    assert.equal(lire(B, "candidatures/main").reponseMail.draft, "Bonjour");
    if (!arrete) assert.match(lire(B, "candidatures/auto").reponseMail.draft, /^\[Message envoyé automatiquement par Jobolino, un assistant IA, au nom de .*\]\n\nBonjour$/);
    else assert.equal(lire(B, "candidatures/auto").reponseMail.draft, "Bonjour", "redevenue à valider : sans mention");
    if (arrete) {
      assert.equal(lire(B, "candidatures/auto").reponseMail.valide, false); assert.ok(!lire(B, "candidatures/auto").reponseMail.envoye);
      assert.equal(lire(B, "candidatures/mail").mailCandidature.statut, "a_valider");
      await G.envoyerValides(B.sb, B.cp, { owner: O }, gm);
      assert.equal(envoyes.length, 1, "rien à l'heure suivante");
    }
  }
  console.log("✓ Agent arrêté : ni réponse automatique ni candidature par e-mail ; le texte validé à la main part");
}

// ---------- index.mjs : fiche « en pause » ou « j'arrête » (le vrai serveur, contre un faux Supabase) ----------
for (const decision of ["pause", "stop"]) {
  const finis = [], ecrits = [];
  let pris = false, fini;
  const attendu = new Promise((ok) => (fini = ok));
  const faux = http.createServer((req, res) => {
    let corps = ""; req.on("data", (d) => (corps += d));
    req.on("end", () => {
      const url = new URL(req.url, "http://x"), rep = (x) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(x)); };
      if (url.pathname.endsWith("/rpc/cles_serveur")) return rep({});
      if (url.pathname.endsWith("/rpc/prendre")) { if (pris) return rep(null); pris = true; return rep({ envoi_id: 7, owner: O, path: "candidatures/c1", data: { entreprise: "Acme", poste: "X", decision, envoi: { statut: "en_cours", consigne: "c", fichiers: [] } } }); }
      if (url.pathname.endsWith("/rpc/finir")) { finis.push(JSON.parse(corps)); rep(null); return fini(); }
      if (url.pathname.startsWith("/auth/")) return rep({ id: O, email: "marie@exemple.fr" });
      if (req.method !== "GET") ecrits.push(url.pathname);
      rep([]);
    });
  }).listen(0, "127.0.0.1");
  await new Promise((ok) => faux.on("listening", ok));
  const port = () => String(20000 + Math.floor(Math.random() * 20000));
  const fils = spawn(process.execPath, [new URL("../src/index.mjs", import.meta.url).pathname], { env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${faux.address().port}`, SUPABASE_SECRET_KEY: "faux", ANTHROPIC_API_KEY: "faux", PORT: port(), SMTP_PORT: port(), NO_PROXY: "127.0.0.1" }, stdio: "ignore" });
  const limite = setTimeout(() => { fils.kill(); throw new Error("index.mjs n'a rien rendu"); }, 20000);
  await attendu; clearTimeout(limite); fils.kill(); faux.close();
  assert.equal(finis[0].p_patch.envoi.statut, "pause");
  assert.match(finis[0].p_histo[0].texte, /^Rien n'est parti/);
  assert.equal(finis[0].p_suivi.resultat, "annulee");
  console.log(`✓ Serveur : decision « ${decision} » : rien ne part, envoi remis en pause`);
}
console.log("✓ Accord : tous les essais sont passés");
