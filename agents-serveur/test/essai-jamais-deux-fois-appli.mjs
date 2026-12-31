// « Jamais deux fois, jamais un faux statut » : tous les chemins côté appli. La vraie index.html, deux appareils, une fausse base
// partagée, réseau extérieur coupé. Un « ✗ TROU » = le code laisse passer : l'essai échoue exprès.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright";

const racine = fileURLToPath(new URL("../../", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const srv = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split("?")[0]), f = path.join(racine, p.endsWith("/") ? p + "index.html" : p);
  fs.readFile(f, (e, d) => { if (e) return r.writeHead(404).end(); r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }).end(d); });
}).listen(0, "127.0.0.1");
await new Promise((ok) => srv.once("listening", ok));

/* ---------- La fausse base, commune aux deux appareils ---------- */
const DB = new Map();
const FAUX = `window.supabase={createClient:()=>{const user={id:'u1',email:'a@ex.fr'};
const q=(t)=>{const f={};let op='select',rows=null,un=false;const p=new Proxy({},{get:(_,k)=>{
 if(k==='then')return(ok,ko)=>(async()=>{if(window.__lent&&t==='docs'){const n=window.__lent;window.__lent=0;await new Promise(o=>setTimeout(o,n));return{data:null,error:{message:'Failed to fetch'}}}if(window.__off)return{data:null,error:{message:'Failed to fetch'}};if(t!=='docs')return{data:un?null:[],error:null};
   const r=await window.__base(op,f,rows);if(window.__perdue&&op!=='select'){window.__perdue=false;return{data:null,error:{message:'Failed to fetch'}}}return{data:op==='select'?(un?r[0]||null:r):r,error:null}})().then(ok,ko);
 return(...a)=>{if(k==='eq')f[a[0]]=a[1];else if(k==='maybeSingle'||k==='single')un=true;else if(['upsert','insert','update','delete'].includes(k)){op=k;rows=a[0]}return p}}});return p};
const rpc=async(n)=>({data:n==='coachplus_etat'?{actif:true,palier:'mois',jusqu_au:'2030-01-01',passes:0}:null,error:null});
const ses=async()=>({data:{session:{access_token:'j',user}},error:null});
return{auth:{getSession:ses,getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:null})},from:q,rpc,schema:()=>({from:q,rpc}),
 functions:{invoke:async()=>({data:null,error:null})},channel:()=>{const c={on:()=>c,subscribe:()=>c,state:'joined',unsubscribe(){}};return c},removeChannel(){},realtime:{isConnected:()=>true},
 storage:{from:()=>({upload:async()=>({error:null}),download:async()=>({data:null,error:{}}),createSignedUrl:async()=>({data:null,error:{}})})}}}};`;
const base = (op, f, rows) => {
  if (op === "select") return [...DB].filter(([k]) => (!f.path || k === f.path) && (!f.col || k.slice(0, k.lastIndexOf("/")) === f.col)).map(([p, d]) => ({ path: p, data: structuredClone(d) }));
  if (op === "delete") DB.delete(f.path);
  else for (const x of [].concat(rows)) DB.set(x.path || f.path, structuredClone(x.data));
  return [];
};

const nav = await chromium.launch();
async function appareil(modele) {
  const ctx = await nav.newContext({ ...devices[modele], deviceScaleFactor: 1, locale: "fr-FR", serviceWorkers: "block" });
  await ctx.route((u) => !["127.0.0.1", "localhost"].includes(u.hostname), (r) => r.abort());
  await ctx.route("**/config.js", (r) => r.fulfill({ contentType: "text/javascript", body: "window.JOBELLO_CONFIG={url:'https://faux.supabase.co',key:'k'};" }));
  await ctx.route("**/vendor/supabase.js", (r) => r.fulfill({ contentType: "text/javascript", body: FAUX }));
  await ctx.addInitScript(() => { for (const [k, v] of [["jobello.auth", JSON.stringify({ user: { id: "u1", email: "a@ex.fr" } })], ["gate.jobello.ok", "1"], ["jobello.iaOk", "true"], ["jb.iaOk", "true"], ["jobello.compte.deja", "1"], ["td.deja", "1"]]) localStorage.setItem(k, v); });
  const page = await ctx.newPage();
  await page.exposeFunction("__base", base);
  page.demandes = []; page.accepte = true; // les « confirmer ? » de l'appli
  page.on("dialog", (d) => { page.demandes.push(d.message()); d[page.accepte ? "accept" : "dismiss"](); });
  await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await page.waitForFunction(() => window.jobelloConfierAgent && window.jobelloCoachPlus && window.jobelloCoachPlus() && typeof state !== "undefined" && state.loaded && state.db, null, { timeout: 20000 });
  return page;
}

/* ---------- Outils ---------- */
const jour = (n = 0) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const il_y_a = (min) => new Date(Date.now() - min * 60e3).toISOString();
const dors = (ms) => new Promise((ok) => setTimeout(ok, ms));
const lire = (id) => DB.get("candidatures/" + id);
const fiches = () => [...DB].filter(([k]) => k.startsWith("candidatures/")).map(([k, d]) => ({ id: k.slice(13), ...d }));
const poser = (id, d) => DB.set("candidatures/" + id, structuredClone(d));
const fiche = (plus = {}) => ({ poste: "Vendeuse", entreprise: "Fnac", ville: "Lyon", statut: "a_envoyer", lien: "https://emploi.exemple.fr/offre/1", historique: [{ date: jour(-1), texte: "Dossier créé" }], ...plus });
const envoi = (statut, plus = {}) => ({ statut, auto: true, agent: "coachplus", consigne: "consigne", valideLe: il_y_a(60), lienOffre: "https://emploi.exemple.fr/offre/1", ...plus });
const bloquee = (plus = {}) => envoi("bloquee", { action: "question", raison: "Une question attend ta réponse", fin: il_y_a(30), ...plus });
const PAS_SUR = { action: "main", etat: "pas_sur", raison: "Peut-être déjà partie : regarde tes mails", fin: il_y_a(1) };
const enMarche = (e) => ["valide", "en_cours"].includes(e?.statut);
let A, B;
const actualiser = async (p = A) => { await p.evaluate(() => window.jobelloRefresh()); await dors(450); };
/** Table rase (aux deux appareils), puis les fiches de l'essai. */
async function scene(cands = {}, autres = {}) {
  for (const p of [A, B]) await p.evaluate(() => { try { closeSheet(); } catch {} window.__off = false; window.__perdue = false; });
  await dors(150); DB.clear();
  DB.set("profil/main", { nom: "Ana", postes: ["vendeuse"], fiche: { ville: "Lyon" }, accordIA: { ok: true } });
  DB.set("documents/cv1", { type: "cv", titre: "CV", contenu: "Ana, vendeuse depuis 3 ans." });
  for (const [k, d] of Object.entries(autres)) DB.set(k, d);
  for (const [id, d] of Object.entries(cands)) poser(id, d);
  for (const p of [A, B]) { await actualiser(p); p.demandes = []; p.accepte = true; }
}
const ouvrir = async (id, p = A) => { await p.evaluate((id) => openCand(id), id); await dors(250); };
/** Touche n fois de suite (dans le même instant) le bouton de la fiche ; renvoie faux s'il n'existe pas. */
const toucher = async (sel, n = 1, p = A) => { const ok = await p.evaluate(([s, n]) => { const b = document.querySelector("#overlay " + s) || document.querySelector(s); if (!b) return false; for (let i = 0; i < n; i++) b.click(); return true; }, [sel, n]); await dors(600); return ok; };
const lignes = (id, motif) => (lire(id)?.historique || []).filter((h) => motif.test(h.texte)).length;
const confier = async (p = A) => { await p.evaluate(() => render()); await dors(1900); };

const essais = [], essai = (titre, fn) => essais.push([titre, fn]);

/* ---------- Double appui ---------- */
essai("« C'est envoyé » touché deux fois : noté une seule fois", async () => {
  await scene({ c1: fiche({ sansEnvoi: true }) }); await ouvrir("c1");
  assert.ok(await toucher('[data-act="ap-sent"]', 3));
  assert.equal(lire("c1").statut, "envoyee"); assert.equal(lignes("c1", /Candidature envoyée/), 1);
});
essai("« Relance notée » : deux appuis, une seule relance", async () => {
  await scene({ c1: fiche({ statut: "envoyee", dateEnvoi: jour(-10), prochaineRelance: jour(-3) }) }); await ouvrir("c1");
  await A.evaluate(() => Promise.all([markRelanced(), markRelanced()])); await dors(300);
  assert.equal(lire("c1").statut, "relancee"); assert.equal(lignes("c1", /elanc/), 1);
});
essai("« Annuler l'envoi » touché deux fois : une seule pause, rien ne repart", async () => {
  await scene({ c1: fiche({ envoi: envoi("en_cours", { debut: il_y_a(1) }) }) }); await ouvrir("c1");
  assert.ok(await toucher('[data-ag="pause"]', 2));
  assert.equal(lire("c1").envoi.statut, "pause"); assert.equal(lignes("c1", /Envoi annulé/), 1);
});

/* ---------- Mise en route par l'appli ---------- */
essai("Deux appareils confient la même fiche en même temps : un seul envoi", async () => {
  await scene(); poser("c1", fiche({ coachplus: { auto: true } })); await Promise.all([actualiser(A), actualiser(B)]);
  await Promise.all([confier(A), confier(B)]);
  assert.equal(lire("c1").envoi?.statut, "valide"); assert.equal(lignes("c1", /Confiée/), 1);
});
essai("Même lien deux fois (suivi publicitaire en plus) : un seul part", async () => {
  await scene({ c1: fiche({ coachplus: { auto: true } }), c2: fiche({ coachplus: { auto: true }, lien: "https://emploi.exemple.fr/offre/1?utm_source=mail" }) });
  await confier();
  assert.equal(fiches().filter((c) => c.envoi?.statut === "valide").length, 1);
});
essai("Même société et même poste, deux liens différents (alerte mail + partage) : un seul part", async () => {
  await scene({ c1: fiche({ coachplus: { auto: true } }), c2: fiche({ coachplus: { auto: true }, lien: "https://autre-site.fr/annonce/987" }) });
  await confier();
  const n = fiches().filter((c) => c.envoi?.statut === "valide").length;
  assert.equal(n, 1, n + " envois en route pour la même offre Fnac · Vendeuse · Lyon");
  await confier(); const x = lire("c2"); assert.match(x.envoi?.raison || "", /même poste chez cette entreprise/, "l'autre dit pourquoi elle ne part pas");
  // c'est vraiment une autre offre : la personne le dit, elle part
  await actualiser(); A.accepte = false; await ouvrir("c2");
  A.accepte = true; assert.ok(await toucher('[data-ag="retry"]')); await dors(400);
  assert.match(A.demandes.join(" "), /bien une autre offre/); assert.deepEqual([lire("c2").envoi.statut, lire("c2").envoi.autreOffre], ["valide", true]);
});
essai("Candidature envoyée, supprimée, puis la même offre remise : pas confiée sans le dire", async () => {
  await scene({ c1: fiche({ statut: "envoyee", dateEnvoi: jour(-1), envoi: envoi("envoyee") }) });
  await A.evaluate(() => supprimerCand("c1")); await dors(400);
  poser("c2", fiche({ coachplus: { auto: true } })); await actualiser(); await confier();
  assert.ok(!enMarche(lire("c2").envoi), "l'agent repart postuler chez le même employeur (" + lire("c2").envoi?.statut + ")");
});
essai("Suppression puis « Annuler » : la fiche envoyée revient envoyée, rien ne repart", async () => {
  await scene({ c1: fiche({ statut: "envoyee", dateEnvoi: jour(-1), envoi: envoi("envoyee") }) });
  await A.evaluate(() => supprimerCand("c1")); await dors(300);
  await A.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^Annuler$/.test(b.textContent.trim()) && b.offsetParent)?.click()); await dors(700);
  assert.equal(lire("c1")?.statut, "envoyee"); await confier(); assert.equal(lire("c1").envoi.statut, "envoyee");
});
essai("Statut remis de « envoyée » à « à envoyer » : l'agent ne repart pas tout seul", async () => {
  await scene({ c1: fiche({ statut: "envoyee", dateEnvoi: jour(-1), coachplus: { auto: true }, envoi: envoi("envoyee") }) });
  await A.evaluate(async () => { const c = structuredClone(state.cands[0]); noterBase(c); setStatut("a_envoyer", c); await saveCand(c); }); await confier();
  assert.equal(lire("c1").statut, "a_envoyer"); assert.ok(!enMarche(lire("c1").envoi));
});

/* ---------- Fiche restée ouverte pendant que le serveur (ou l'autre appareil) avance : la base change sans que l'écran le sache ---------- */
essai("Fiche périmée « bloquée », en fait déjà envoyée : « Réessayer » ne la remet pas en route", async () => {
  await scene({ c1: fiche({ envoi: bloquee() }) }); await ouvrir("c1");
  poser("c1", fiche({ statut: "envoyee", dateEnvoi: jour(), envoi: envoi("envoyee") }));
  assert.ok(await toucher('[data-ag="retry"]'));
  assert.equal(lire("c1").statut, "envoyee"); assert.ok(!enMarche(lire("c1").envoi));
});
essai("Fiche périmée « bloquée », devenue « peut-être déjà partie » : « Réessayer » ne la renvoie pas", async () => {
  await scene({ c1: fiche({ envoi: bloquee() }) }); await ouvrir("c1");
  poser("c1", fiche({ envoi: bloquee(PAS_SUR) }));
  assert.ok(await toucher('[data-ag="retry"]'));
  assert.ok(!enMarche(lire("c1").envoi), "repartie (« " + lire("c1").envoi.statut + " »), l'avertissement « peut-être partie » est effacé");
});
essai("Fiche périmée « bloquée », un agent déjà au travail : « Réessayer » ne lance pas un 2e agent", async () => {
  await scene({ c1: fiche({ envoi: bloquee() }) }); await ouvrir("c1");
  const debut = il_y_a(0); poser("c1", fiche({ envoi: envoi("en_cours", { debut }) }));
  assert.ok(await toucher('[data-ag="retry"]'));
  assert.equal(lire("c1").envoi.statut, "en_cours", "l'envoi en cours est repassé « " + lire("c1").envoi.statut + " » : repris par un autre agent");
});
essai("« Envoyer » (dernier OK) sur une fiche annulée entre-temps sur l'autre appareil : rien ne part", async () => {
  await scene({ c1: fiche({ envoi: envoi("a_valider") }) }); await ouvrir("c1");
  poser("c1", fiche({ envoi: envoi("pause", { pauseLe: il_y_a(0), annuleLe: il_y_a(0) }) }));
  assert.ok(await toucher('[data-ag="ok"]'));
  assert.equal(lire("c1").envoi.statut, "pause", "l'annulation faite sur l'autre appareil est écrasée");
});
essai("« Non, l'agent termine » (Mes agents) alors que c'est devenu « peut-être partie » : ne relance pas", async () => {
  await scene({ c1: fiche({ envoi: bloquee() }) });
  poser("c1", fiche({ envoi: bloquee(PAS_SUR) }));
  await A.evaluate(() => window.jobelloApresBlocage("retry", "c1", "")); await dors(500);
  assert.ok(!enMarche(lire("c1").envoi), "relancée alors qu'elle est peut-être partie");
});

/* ---------- « Peut-être déjà partie » ---------- */
essai("« Peut-être déjà partie » : aucun bouton pour repartir sans dire « non, pas envoyée »", async () => {
  for (const e of [bloquee(PAS_SUR), envoi("pause", { ...PAS_SUR, pauseLe: il_y_a(1) })]) {
    await scene({ c1: fiche({ envoi: e }) }); await ouvrir("c1");
    for (const s of ['[data-ag="retry"]', '[data-ag="reprendre"]', '[data-ag="ok"]', '[data-ag="relancer-ici"]', '[data-ag="deja-compte"]']) assert.equal(await A.locator("#overlay " + s).count(), 0, s);
    assert.ok(!(await A.evaluate(() => window.jobelloRouvrirPage("c1", true))));
    await confier(); assert.ok(!enMarche(lire("c1").envoi));
  }
});

/* ---------- « Je finis tout moi-même », « Tu as envoyé ? » ---------- */
essai("« Tu as envoyé ? Oui » deux fois, puis sur un autre appareil : une seule fois « envoyée »", async () => {
  await scene({ c1: fiche({ envoi: bloquee() }) });
  await A.evaluate(() => Promise.all([window.jobelloApresBlocage("fait", "c1"), window.jobelloApresBlocage("fait", "c1")])); await dors(300);
  await B.evaluate(() => window.jobelloApresBlocage("fait", "c1")); await dors(300);
  assert.equal(lire("c1").statut, "envoyee"); assert.equal(lignes("c1", /envoyée par toi/), 1);
});
essai("« Je finis tout moi-même » pendant que l'agent tourne : il est mis en pause avant que le site s'ouvre", async () => {
  await scene({ c1: fiche({ envoi: envoi("en_cours", { debut: il_y_a(1) }) }) });
  assert.ok(await A.evaluate(() => window.jobelloPauseSite("c1"))); assert.equal(lire("c1").envoi.statut, "pause");
});
essai("Site fermé sans répondre à « Tu as envoyé ? » : « Reprendre l'envoi » repose la question", async () => {
  await scene({ c1: fiche({ envoi: bloquee() }) });
  await A.evaluate(() => window.jobelloPauseSite("c1")); await actualiser(); await ouvrir("c1"); A.demandes = []; A.accepte = false;
  assert.ok(await toucher('[data-ag="reprendre"]'));
  assert.ok(A.demandes.length && !enMarche(lire("c1").envoi), "repartie sans rien demander (" + lire("c1").envoi.statut + ")");
});
essai("« C'est envoyé » à la main pendant que l'agent travaille (fiche ouverte avant) : l'agent est arrêté", async () => {
  await scene({ c1: fiche({ sansEnvoi: true }) }); await ouvrir("c1");
  poser("c1", fiche({ envoi: envoi("en_cours", { debut: il_y_a(1) }) }));
  assert.ok(await toucher('[data-act="ap-sent"]'));
  assert.equal(lire("c1").statut, "envoyee"); assert.ok(!enMarche(lire("c1").envoi), "l'agent continue (" + lire("c1").envoi?.statut + ")");
});
const annuler = () => A.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^Annuler$/.test(b.textContent.trim()) && b.offsetParent)?.click()).then(() => dors(800));
essai("Déjà envoyée par l'agent, fiche périmée : « C'est envoyé » puis « Annuler » n'efface pas la preuve d'envoi", async () => {
  await scene({ c1: fiche({ sansEnvoi: true }) }); await ouvrir("c1");
  poser("c1", fiche({ statut: "envoyee", dateEnvoi: jour(), envoi: envoi("envoyee", { etat: "parti", fin: il_y_a(0) }) }));
  assert.ok(await toucher('[data-act="ap-sent"]')); await annuler();
  const c = lire("c1");
  assert.ok(c.statut === "envoyee" && c.envoi?.statut === "envoyee", `fiche revenue « ${c.statut} », envoi « ${c.envoi?.statut || "effacé"} » : elle peut repartir`);
});

/* ---------- Hors ligne, réponse perdue ---------- */
essai("Hors ligne : « C'est envoyé » et « Réessayer » n'écrivent rien, et rien n'est rejoué au retour", async () => {
  await scene({ c1: fiche({ sansEnvoi: true }), c2: fiche({ entreprise: "Darty", lien: "https://x.fr/2", envoi: bloquee() }) });
  for (const [id, s] of [["c1", '[data-act="ap-sent"]'], ["c2", '[data-ag="retry"]']]) {
    await ouvrir(id); await A.evaluate(() => (window.__off = true)); assert.ok(await toucher(s));
    await A.evaluate(() => { window.__off = false; dispatchEvent(new Event("online")); closeSheet(); }); await dors(500);
  }
  assert.equal(lire("c1").statut, "a_envoyer"); assert.equal(lire("c2").envoi.statut, "bloquee");
  assert.equal(await A.evaluate(() => state.cands.find((c) => c.id === "c1").statut), "a_envoyer", "l'écran ment");
});
essai("Réponse perdue après l'écriture d'une nouvelle candidature : le 2e essai ne crée pas de doublon", async () => {
  await scene();
  await A.evaluate(async () => { const c = Object.assign(blankCand(), { poste: "Caissière", entreprise: "Lidl" }); window.__perdue = true; await saveCand(c); await saveCand(c); });
  assert.equal(fiches().length, 1);
});

/* ---------- Mails ---------- */
const mail = (statut, plus = {}) => ({ statut, a: "rh@fnac.fr", objet: "Candidature", texte: "Bonjour, je vous adresse ma candidature pour ce poste.", ...plus });
const A_VERIFIER = "À vérifier par toi : l'envoi a été interrompu, il est peut-être déjà parti.";
essai("Mail de candidature validé deux fois : un seul envoi en attente", async () => {
  await scene({ c1: fiche({ sansEnvoi: true, mailCandidature: mail("a_valider") }) }); await ouvrir("c1");
  assert.ok(await toucher('[data-act="mc-ok"]', 2));
  assert.equal(lire("c1").mailCandidature.statut, "valide"); // un seul mail : le serveur lit ce seul statut
});
essai("Mail déjà parti par le serveur, fiche périmée : « Valider » ne le renvoie pas", async () => {
  await scene({ c1: fiche({ sansEnvoi: true, mailCandidature: mail("a_valider") }) }); await ouvrir("c1");
  poser("c1", fiche({ statut: "envoyee", dateEnvoi: jour(), mailCandidature: mail("envoye", { envoyeLe: il_y_a(0) }) }));
  assert.ok(await toucher('[data-act="mc-ok"]')); assert.equal(lire("c1").mailCandidature.statut, "envoye");
});
essai("« Je l'envoie moi-même » alors que le serveur est en train de l'envoyer : le mail ne s'ouvre pas", async () => {
  await scene({ c1: fiche({ sansEnvoi: true, mailCandidature: mail("valide", { valide: true }) }) }); await ouvrir("c1");
  await A.evaluate(() => { editing.mailCandidature.statut = "valide"; });
  poser("c1", fiche({ sansEnvoi: true, mailCandidature: mail("envoi_en_cours", { valide: true }) }));
  await A.evaluate(() => mailAMoi(document.createElement("button"), "mc", "moi")); await dors(400);
  assert.equal(lire("c1").mailCandidature.statut, "envoi_en_cours");
});
essai("Mail « à vérifier : peut-être déjà parti » : « Valider » demande d'abord « il n'est pas parti ? »", async () => {
  await scene({ c1: fiche({ sansEnvoi: true, mailCandidature: mail("erreur", { raison: A_VERIFIER }) }) }); await ouvrir("c1"); A.demandes = []; A.accepte = false;
  if (!(await toucher('[data-act="mc-ok"]'))) return;
  assert.ok(A.demandes.length && lire("c1").mailCandidature.statut !== "valide", "un seul appui et le mail repart");
});
essai("Fiche périmée : le serveur a marqué le mail « à vérifier », « Valider » ne le renvoie pas", async () => {
  await scene({ c1: fiche({ sansEnvoi: true, mailCandidature: mail("a_valider") }) }); await ouvrir("c1"); A.accepte = false;
  poser("c1", fiche({ sansEnvoi: true, mailCandidature: mail("erreur", { raison: A_VERIFIER }) }));
  assert.ok(await toucher('[data-act="mc-ok"]'));
  assert.notEqual(lire("c1").mailCandidature.statut, "valide", "revalidé par-dessus « peut-être déjà parti »");
});

/* ---------- La fiche ouverte suit l'agent ---------- */
essai("Fiche ouverte pendant que l'agent l'envoie : l'écran passe à « envoyée », le texte en cours de frappe reste", async () => {
  await scene({ c1: fiche({ envoi: bloquee() }) }); await ouvrir("c1");
  assert.ok(await A.evaluate(() => !!document.querySelector('#overlay [data-ag="retry"]')));
  poser("c1", fiche({ statut: "envoyee", dateEnvoi: jour(), updatedAt: new Date(Date.now() + 1000).toISOString(), envoi: envoi("envoyee", { fin: il_y_a(0) }) })); await actualiser(); await dors(300);
  assert.deepEqual(await A.evaluate(() => [editing.statut, !!document.querySelector('#overlay [data-ag="retry"]')]), ["envoyee", false]);
});
essai("« Relance notée » alors qu'un entretien vient d'arriver : l'entretien reste", async () => {
  await scene({ c1: fiche({ statut: "envoyee", dateEnvoi: jour(-10), prochaineRelance: jour(-3) }) }); await ouvrir("c1");
  poser("c1", fiche({ statut: "entretien", dateEnvoi: jour(-10), dateEntretien: jour(2), prochaineRelance: "" }));
  await A.evaluate(() => markRelanced()); await dors(300);
  assert.equal(lire("c1").statut, "entretien"); assert.equal(lire("c1").prochaineRelance, ""); assert.equal(lignes("c1", /elanc/), 1);
});
essai("Offre envoyée puis supprimée : « Confier à mon agent » prévient avant", async () => {
  await scene({ c1: fiche({ statut: "envoyee", dateEnvoi: jour(-1), envoi: envoi("envoyee") }) });
  await A.evaluate(() => supprimerCand("c1")); await dors(400);
  poser("c2", fiche({ cv: "cv1", dossierPret: true })); await actualiser(); A.accepte = false; A.demandes = [];
  await ouvrir("c2"); assert.ok(await toucher('[data-ag="confier"]')); await dors(300);
  assert.match(A.demandes.join(" "), /déjà envoyé une candidature à cette offre/); assert.ok(!enMarche(lire("c2").envoi));
});

essai("« Confier » une autre offre de la même entreprise : la question, puis elle part", async () => {
  await scene({ c1: fiche({ statut: "envoyee", dateEnvoi: jour(-1), envoi: envoi("envoyee") }), c2: fiche({ cv: "cv1", dossierPret: true, lien: "https://emploi.exemple.fr/offre/2" }) });
  await ouvrir("c2"); assert.ok(await toucher('[data-ag="confier"]')); await dors(1500);
  assert.match(A.demandes.join(" "), /même poste chez cette entreprise[^]*autre offre/); assert.deepEqual([lire("c2").envoi?.statut, lire("c2").envoi?.autreOffre], ["valide", true]);
});
essai("Réponse « dossier de compétences » déjà partie, fiche périmée : « Valider » ne la renvoie pas", async () => {
  const dc = { statut: "reponse_a_valider", a: "rh@fnac.fr", reponse: "Bonjour, voici le dossier." };
  await scene({ c1: fiche({ statut: "envoyee", dossierCompetences: dc }) }); await ouvrir("c1");
  poser("c1", fiche({ statut: "envoyee", dossierCompetences: { ...dc, statut: "fait", valide: true, reponseEnvoyeeLe: il_y_a(1) } }));
  assert.ok(await toucher('[data-act="dc-ok"]')); await dors(300);
  assert.equal(lire("c1").dossierCompetences.statut, "fait"); assert.ok(lire("c1").dossierCompetences.reponseEnvoyeeLe);
});
essai("« J'ai eu un contact » en cours de saisie : une écriture de l'agent ne l'efface pas", async () => {
  await scene({ c1: fiche({ statut: "envoyee", dateEnvoi: jour(-3) }) }); await ouvrir("c1");
  const lu = () => A.evaluate(() => [...document.querySelectorAll("#hc-box select, #hc-box input[type=checkbox]")].map((x) => (x.type === "checkbox" ? x.checked : x.value)));
  assert.ok(await toucher('[data-act="hc-open"]')); await dors(300);
  const change = await A.evaluate(() => { const s = document.querySelector("#hc-box select"), k = document.querySelector("#hc-box input[type=checkbox]"); if (!s) return false; s.selectedIndex = s.options.length - 1; s.dispatchEvent(new Event("change", { bubbles: true })); if (k) { k.checked = !k.checked; k.dispatchEvent(new Event("change", { bubbles: true })); } return true; });
  assert.ok(change, "formulaire introuvable"); const avant = await lu();
  poser("c1", { ...lire("c1"), notes: "écrit ailleurs", updatedAt: new Date(Date.now() + 2000).toISOString() }); await actualiser(); await dors(300);
  assert.deepEqual(await lu(), avant);
});

/* ---------- Tous les gestes sur un envoi, alors que c'est déjà parti (règle commune, partiEntreTemps) ---------- */
const DEPART = { statut: "envoyee", dateEnvoi: jour(-3) };
const mailC = (p) => ({ a: "rh@fnac.fr", objet: "Candidature", texte: "Bonjour, je vous adresse ma candidature.", valide: true, ...p });
for (const [nom, geste, avant, apres, lu] of [
  ["Annuler l'envoi, candidature envoyée", '[data-ag="pause"]', { envoi: envoi("en_cours", { debut: il_y_a(1) }) }, { ...DEPART, envoi: envoi("envoyee", { fin: il_y_a(0) }) }, (c) => [c.statut, c.envoi.statut]],
  ["Annuler l'envoi, « peut-être partie »", '[data-ag="pause"]', { envoi: envoi("en_cours", { debut: il_y_a(2) }) }, { envoi: bloquee(PAS_SUR) }, (c) => [c.envoi.statut, c.envoi.etat, c.envoi.raison]],
  ["Annuler le mail de candidature", '[data-act="mc-cancel"]', { sansEnvoi: true, mailCandidature: mailC({ statut: "valide" }) }, { ...DEPART, sansEnvoi: true, mailCandidature: mailC({ statut: "envoye", envoyeLe: il_y_a(0) }) }, (c) => [c.statut, c.mailCandidature.statut]],
  ["Annuler la réponse « dossier de compétences »", '[data-act="dc-cancel"]', { ...DEPART, dossierCompetences: { a: "rh@fnac.fr", reponse: "Voici le dossier.", statut: "reponse_validee", valide: true } }, { ...DEPART, dossierCompetences: { a: "rh@fnac.fr", reponse: "Voici le dossier.", statut: "fait", valide: true, reponseEnvoyeeLe: il_y_a(0) } }, (c) => [c.dossierCompetences.statut, !!c.dossierCompetences.reponseEnvoyeeLe]],
  ["Annuler la réponse au recruteur", '[data-act="rp-annuler"]', { ...DEPART, reponseMail: { a: "rh@fnac.fr", draft: "Merci pour votre message.", valide: true, valideLe: il_y_a(5), auto: true } }, { ...DEPART, reponseMail: { a: "rh@fnac.fr", draft: "Merci pour votre message.", valide: true, auto: true, envoye: jour(), envoyeAuto: true } }, (c) => [!!c.reponseMail.envoye, c.reponseMail.valide]],
]) essai("Fiche périmée, « " + nom + " » : rien n'est effacé, la fiche se remet à jour", async () => {
  await scene({ c1: fiche(avant) }); await ouvrir("c1"); poser("c1", fiche(apres));
  assert.ok(await toucher(geste), "bouton absent"); await dors(400);
  assert.deepEqual(lu(lire("c1")), lu(fiche(apres)));
  assert.deepEqual(lu(await A.evaluate(() => structuredClone(state.cands[0]))), lu(fiche(apres)), "liste"); assert.deepEqual(lu(await A.evaluate(() => structuredClone(editing))), lu(fiche(apres)), "fiche ouverte");
  await toucher('[data-ag="reprendre"]'); assert.ok(!enMarche(lire("c1").envoi));
});

/* ---------- Tour 5 (31/12/2026) ---------- */
essai("Mail de candidature validé, puis « Abandon » ou « En pause » : il ne part plus", async () => {
  for (const [p, attendu] of [[{ statut: "abandon", decision: "stop" }, "annule"], [{ decision: "pause" }, "a_valider"]]) {
    await scene({ c1: fiche({ sansEnvoi: true, mailCandidature: mailC({ statut: "valide" }) }) }); await ouvrir("c1");
    await A.evaluate((p) => saveCand(Object.assign(editing, p)), p); await dors(300);
    assert.deepEqual([lire("c1").mailCandidature.statut, lire("c1").mailCandidature.valide], [attendu, false]);
  }
  // le valider à nouveau, c'est reprendre la candidature : il part pour de vrai
  await actualiser(); await ouvrir("c1"); assert.ok(await toucher('[data-act="mc-ok"]')); await dors(300);
  assert.deepEqual([lire("c1").decision, lire("c1").mailCandidature.statut], ["continuer", "valide"]);
});
essai("Fiche arrêtée « même poste » : elle ne fait pas douter de l'original, et l'accueil dit « À toi de choisir »", async () => {
  const raison = "Tu as déjà une candidature pour le même poste chez cette entreprise : « Vendeuse · Fnac »";
  await scene({ c1: fiche({ envoi: bloquee({ action: "site", raison: "Erreur du site" }) }), c2: fiche({ lien: "https://emploi.exemple.fr/offre/2", envoi: bloquee({ action: "main", etat: "pas_parti", raison }) }) });
  await A.evaluate(() => { try { go("today"); } catch {} render(); }); await dors(400);
  const t = await A.evaluate(() => document.body.innerText); assert.ok(/À toi de choisir/.test(t) && !/À finir toi-même/.test(t), "étiquette de l'accueil");
  await ouvrir("c1"); assert.ok(await toucher('[data-ag="retry"]')); await dors(400);
  assert.doesNotMatch(A.demandes.join(" "), /même poste/); assert.equal(lire("c1").envoi.statut, "valide");
});
essai("Même poste mis en pause ou abandonné : la question dit vrai (pas « déjà une candidature »)", async () => {
  for (const [p, mot] of [[{ envoi: envoi("pause", { pauseLe: il_y_a(5) }) }, /mis en pause une candidature pour le même poste/], [{ statut: "abandon", decision: "stop" }, /abandonné une candidature pour le même poste/]]) {
    await scene({ c1: fiche(p), c2: fiche({ lien: "https://emploi.exemple.fr/offre/2", envoi: bloquee() }) });
    A.accepte = false; await ouvrir("c2"); assert.ok(await toucher('[data-ag="retry"]')); await dors(300);
    assert.match(A.demandes.join(" "), mot); assert.doesNotMatch(A.demandes.join(" "), /\.\. /); assert.ok(!enMarche(lire("c2").envoi));
  }
});

/* ---------- Tour 6 (31/12/2026) : hors ligne, rien ne reste à moitié noté ---------- */
for (const [nom, geste, plus, champ] of [
  ["Annuler la réponse au recruteur", '[data-act="rp-annuler"]', { ...DEPART, reponseMail: { a: "rh@fnac.fr", draft: "Merci pour votre message.", valide: true, valideLe: il_y_a(5), auto: true } }, "reponseMail"],
  ["Annuler la réponse « dossier »", '[data-act="dc-cancel"]', { ...DEPART, dossierCompetences: { a: "rh@fnac.fr", reponse: "Voici le dossier.", statut: "reponse_validee", valide: true } }, "dossierCompetences"],
  ["Valider la réponse « dossier »", '[data-act="dc-ok"]', { ...DEPART, dossierCompetences: { a: "rh@fnac.fr", reponse: "Bonjour, voici le dossier rempli.", statut: "reponse_a_valider" } }, "dossierCompetences"],
]) essai("Hors ligne, « " + nom + " » : rien n'est enregistré plus tard avec un autre geste", async () => {
  await scene({ c1: fiche(plus) }); await ouvrir("c1"); const avant = lire("c1")[champ];
  await A.evaluate(() => (window.__off = true)); assert.ok(await toucher(geste), "bouton absent"); await dors(300);
  await A.evaluate(() => { window.__off = false; });
  assert.deepEqual(await A.evaluate((k) => structuredClone(editing[k]), champ), avant, "la fiche ouverte ment");
  await A.evaluate(() => { editing.notes = "autre geste"; return saveCand(editing); }); await dors(300);
  assert.deepEqual(lire("c1")[champ], avant); assert.equal(lire("c1").notes, "autre geste");
});
essai("Hors ligne, « Je l'ai envoyé moi-même » : rien n'est noté, même avec le geste suivant", async () => {
  await scene({ c1: fiche({ sansEnvoi: true, mailCandidature: mail("a_valider") }), c2: fiche({ ...DEPART, entreprise: "Darty", lien: "https://x.fr/2", reponseMail: { type: "demande", a: "rh@darty.fr", date: jour(-1), objet: "Votre candidature", draft: "Bonjour, voici ma réponse." } }) });
  for (const [id, geste] of [["c1", "mc-sent"], ["c2", "rp-sent"]]) {
    await ouvrir(id); const avant = lire(id);
    await A.evaluate((g) => { window.__off = true; const b = document.createElement("button"); b.dataset.act = g; b.className = "essai-clic"; document.querySelector("#overlay form, #overlay .sheet, #overlay").appendChild(b); }, geste);
    assert.ok(await toucher(".essai-clic")); await dors(400); await A.evaluate(() => { window.__off = false; });
    assert.deepEqual(await A.evaluate(() => [editing.statut, editing.dateEnvoi || "", editing.mailCandidature?.statut || "", editing.reponseMail?.envoye || ""]), [avant.statut, avant.dateEnvoi || "", avant.mailCandidature?.statut || "", ""], geste);
    await A.evaluate(() => { editing.notes = "autre geste"; return saveCand(editing); }); await dors(300);
    assert.deepEqual([lire(id).statut, lire(id).mailCandidature?.statut, lire(id).reponseMail?.envoye, lire(id).notes], [avant.statut, avant.mailCandidature?.statut, undefined, "autre geste"], geste);
  }
});
essai("Remerciement et dossier validés, puis candidature abandonnée : retenus ; les valider ensuite marche", async () => {
  await scene({ c1: fiche({ ...DEPART, mailAuto: { type: "merci", statut: "a_envoyer", valide: true, a: "rh@fnac.fr", texteVoulu: "Merci pour notre échange." }, dossierCompetences: { a: "rh@fnac.fr", reponse: "Voici le dossier.", statut: "reponse_validee", valide: true } }) }); await ouvrir("c1");
  await A.evaluate(() => saveCand(Object.assign(editing, { statut: "abandon", decision: "stop" }))); await dors(300);
  assert.deepEqual([lire("c1").mailAuto.statut, lire("c1").dossierCompetences.statut], ["a_valider", "reponse_a_valider"]);
  await A.evaluate(() => { editing.dossierCompetences = { ...editing.dossierCompetences, statut: "reponse_validee", valide: true }; return saveCand(editing); }); await dors(300);
  assert.equal(lire("c1").dossierCompetences.statut, "reponse_validee");
});
essai("Mail devenu « peut-être parti » : « Valider » deux fois de suite sur la fiche périmée demande avant", async () => {
  await scene({ c1: fiche({ sansEnvoi: true, mailCandidature: mail("a_valider") }) }); await ouvrir("c1"); A.accepte = false; A.demandes = [];
  poser("c1", fiche({ sansEnvoi: true, mailCandidature: mail("erreur", { raison: A_VERIFIER }) }));
  await toucher('[data-act="mc-ok"]'); await dors(400); await toucher('[data-act="mc-ok"]'); await dors(400);
  assert.notEqual(lire("c1").mailCandidature.statut, "valide"); assert.ok(A.demandes.length, "aucune question");
});

/* ---------- Tour 8 (31/12/2026) : tout geste pas enregistré est défait ---------- */
for (const [nom, geste, plus] of [
  ["Pause", "rel-pause", DEPART], ["Abandonner", "rel-stop", DEPART], ["Refus reçu", "rel-refus", DEPART], ["Plus tard", "rel-later", { ...DEPART, prochaineRelance: jour(-1) }],
  ["J'accepte le poste", "offre-ok", { ...DEPART, statut: "offre", offre: { date: jour(-1) } }],
]) essai("Hors ligne, « " + nom + " » (deux fois) : rien ne s'écrit avec le geste suivant", async () => {
  await scene({ c1: fiche(plus) }); await ouvrir("c1"); const avant = lire("c1");
  await A.evaluate((g) => { window.__off = true; const b = document.createElement("button"); b.dataset.act = g; b.dataset.confirm = "1"; b.className = "essai-clic"; document.querySelector("#overlay .sheet, #overlay").appendChild(b); }, geste);
  assert.ok(await toucher(".essai-clic")); await dors(300); await toucher(".essai-clic"); await dors(300); await A.evaluate(() => { window.__off = false; });
  await A.evaluate(() => { editing.notes = "autre geste"; return saveCand(editing); }); await dors(300);
  const lu = (c) => [c.statut, c.decision || "", c.prochaineRelance || "", c.issue || "", c.dateReponse || "", c.historique.map((h) => h.texte)];
  assert.deepEqual(lu(lire("c1")), lu(avant)); assert.equal(lire("c1").notes, "autre geste");
});
essai("Tri : « oui » en ligne, « ↶ » hors ligne, puis « non » : l'offre n'est plus gardée et rien ne part", async () => {
  const offres = [1, 2, 3].map((i) => ({ url: "https://emploi.exemple.fr/o/" + i, titre: "Vendeuse " + i, entreprise: "Zara" + i, lieu: "Lyon", score: 85, texte: "Vente en magasin" }));
  const sw = async (x) => { assert.ok(await A.evaluate((x) => { const b = [...document.querySelectorAll(`[data-sw="${x}"]`)].find((e) => e.offsetParent); b?.click(); return !!b; }, x), x); await dors(900); };
  await scene({}, { "alertes/jour": { offres, date: jour() } }); await A.evaluate(() => { state.sample = { json: async () => ({}) }; render(); }); await dors(700);
  await sw("open"); await sw("yes"); const url = DB.get("demandes/gardees").liste[0].url;
  await A.evaluate(() => { window.__off = true; }); await sw("undo"); assert.ok(await A.evaluate((u) => window.jobelloRefusee(u), url), "retenu sur l'appareil");
  await A.evaluate(() => { window.__off = false; dispatchEvent(new Event("online")); }); await dors(900); await sw("no"); await sw("close"); await dors(700);
  const g = (DB.get("demandes/gardees").liste || []).find((x) => x.url === url); assert.ok(!g || g.sansEnvoi || g.abandon, "toujours gardée « oui »");
  assert.ok(!(await A.evaluate(() => window.jobelloEnPreparation().map((x) => x.url))).includes(url)); assert.ok(!fiches().some((c) => c.lien === url && enMarche(c.envoi)));
});

/* ---------- Tour 9 (31/12/2026) : ce que la règle du tour 8 défait, et quand ---------- */
const ENTRETIEN = { statut: "entretien", dateEnvoi: jour(-20), dateEntretien: jour(-1), heureEntretien: "10:00", typeEntretien: "Sur place", lieuEntretien: "3 rue des Lilas", notesEntretien: "NOTES", contact: "Mme Roy", prepa: { questions: ["Q1"] } };
const suite = async (m) => { await A.evaluate((m) => document.querySelector(`#overlay [data-act="suite-mode"][data-mode="${m}"]`).click(), m); await dors(300); };
for (const [m, sel] of [["offre", "suite-offre"], ["refus", "suite-refus"]]) essai("Entretien, « " + m + " » hors ligne puis un autre geste : notes, lieu et préparation restent", async () => {
  await scene({ c1: fiche(ENTRETIEN) }); await ouvrir("c1"); await suite(m);
  await A.evaluate(() => { window.__off = true; }); assert.ok(await toucher(`[data-act="${sel}"]`)); await A.evaluate(() => { window.__off = false; });
  await A.evaluate(() => { editing.notes = "autre geste"; return saveCand(editing); }); await dors(300); const c = lire("c1");
  assert.deepEqual([c.statut, c.notesEntretien, c.lieuEntretien, c.prepa?.questions, (c.entretiens || []).length, c.notes], ["entretien", "NOTES", "3 rue des Lilas", ["Q1"], 0, "autre geste"]);
});
essai("Réseau lent : un premier geste échoue après que l'offre a été notée : l'offre est bien enregistrée", async () => {
  await scene({ c1: fiche(ENTRETIEN) }); await ouvrir("c1");
  await A.evaluate(() => { window.__lent = 2500; }); assert.ok(await toucher('[data-act="ni-sent"]')); await suite("offre");
  await A.evaluate(() => { document.querySelector("#su-sal").value = "2100 €"; }); assert.ok(await toucher('[data-act="suite-offre"]')); await dors(2500); const c = lire("c1");
  assert.equal(c.statut, "offre"); assert.match(JSON.stringify(c.offre), /2100/); assert.equal(c.entretiens?.[0]?.notes, "NOTES");
});
essai("Tri : « oui » puis « ↶ » hors ligne : aucun dossier créé au retour du réseau", async () => {
  const offres = [1, 2, 3].map((i) => ({ url: "https://emploi.exemple.fr/n/" + i, titre: "Vendeuse " + i, entreprise: "Kiabi" + i, lieu: "Lyon", score: 85, texte: "Vente en magasin" }));
  const sw = async (x) => { assert.ok(await A.evaluate((x) => { const b = [...document.querySelectorAll(`[data-sw="${x}"]`)].find((e) => e.offsetParent); b?.click(); return !!b; }, x), x); await dors(900); };
  await scene({}, { "alertes/jour": { offres, date: jour() } }); await A.evaluate(() => { state.sample = { json: async () => ({}) }; render(); }); await dors(700);
  await sw("open"); await A.evaluate(() => { window.__off = true; }); await sw("yes"); await sw("undo");
  await A.evaluate(() => { window.__off = false; dispatchEvent(new Event("online")); }); await dors(1500); await sw("close"); await dors(700);
  assert.deepEqual((DB.get("demandes/gardees")?.liste || []).map((x) => x.url), []); assert.equal(fiches().length, 0);
});

/* ---------- Tour 10 (31/12/2026) ---------- */
essai("Tri : « oui » en ligne puis coupure : l'écran dit que cette offre partira, et « Ne rien envoyer » l'arrête", async () => {
  const offres = [1, 2, 3].map((i) => ({ url: "https://emploi.exemple.fr/t/" + i, titre: "Vendeuse " + i, entreprise: "Celio" + i, lieu: "Lyon", score: 85, texte: "Vente en magasin" }));
  const sw = async (x) => { assert.ok(await A.evaluate((x) => { const b = [...document.querySelectorAll(`[data-sw="${x}"]`)].find((e) => e.offsetParent); b?.click(); return !!b; }, x), x); await dors(900); };
  await scene({}, { "alertes/jour": { offres, date: jour() } }); await A.evaluate(() => { state.sample = { json: async () => ({}) }; render(); }); await dors(700);
  await sw("open"); await sw("yes"); const url = DB.get("demandes/gardees").liste[0].url; await A.evaluate(() => { window.__off = true; }); await sw("yes"); await sw("no"); await dors(600);
  const t = await A.evaluate(() => document.querySelector("#sw-ov .sw-end").innerText); assert.match(t, /1 offre est déjà gardée : elle partira quand le réseau revient. L'autre reviendra/); assert.doesNotMatch(t, /rien ne part/);
  await sw("rien"); await A.evaluate(() => { window.__off = false; dispatchEvent(new Event("online")); }); await dors(1500);
  const g = (DB.get("demandes/gardees").liste || []).find((x) => x.url === url); assert.ok(!g || g.sansEnvoi || g.abandon, "elle part quand même"); assert.ok(!fiches().some((c) => enMarche(c.envoi)));
});
essai("Offre acceptée : la fiche ne dit plus « à toi de répondre »", async () => {
  await scene({ c1: fiche({ statut: "offre", dateEnvoi: jour(-20), offre: { date: jour(-1) }, issue: "acceptee" }) }); await ouvrir("c1");
  const t = await A.evaluate(() => document.querySelector("#overlay").innerText); assert.match(t, /Offre acceptée/); assert.doesNotMatch(t, /à toi de répondre/);
});
essai("« Un autre entretien » pas enregistré : le lien et le nom du nouveau ne restent pas, les notes tapées oui", async () => {
  await scene({ c1: fiche(ENTRETIEN) }); await ouvrir("c1");
  await A.evaluate(async () => { window.__off = true; const c = editing; c.notesEntretien = "TAPÉ"; archiveRound(c); Object.assign(c, { dateEntretien: "2027-02-01", lienVisio: "https://meet.google.com/abc", avecQui: "M. Bernard", lieuEntretien: "" }); await saveCand(c); window.__off = false; c.notes = "autre geste"; await saveCand(c); });
  const c = lire("c1"); assert.deepEqual([c.dateEntretien, c.lienVisio || "", c.avecQui || "", c.lieuEntretien, c.notesEntretien, (c.entretiens || []).length, c.notes], [ENTRETIEN.dateEntretien, "", "", "3 rue des Lilas", "TAPÉ", 0, "autre geste"]);
});

/* ---------- Déroulement ---------- */
let trous = 0;
try {
  A = await appareil("iPhone 14"); B = await appareil("Pixel 7");
  const seul = process.env.SEUL;
  for (const [titre, fn] of essais) {
    if (seul && !titre.includes(seul)) continue;
    try { await fn(); console.log("✓ " + titre); } catch (e) { trous++; console.log("✗ TROU : " + titre + "\n    " + String(e.message).split("\n")[0].slice(0, 200)); }
  }
} finally { await nav.close(); srv.close(); srv.closeAllConnections(); }
console.log(`${essais.length} chemins, ${trous} trou(s)`);
process.exit(trous ? 1 : 0);
