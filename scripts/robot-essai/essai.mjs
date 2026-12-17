// Essai complet du robot Jobolino, sans réseau ni vraie clé : faux Supabase, faux Claude, faux Stripe et faux site d'offre
// (mock.mjs), avec la VRAIE fonction robot (Deno) et la VRAIE extension (copie d'essai) dans Chromium.
// Usage : DENO=/chemin/vers/deno node scripts/robot-essai/essai.mjs   (Playwright et Chromium installés)
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { demarrer, journal, db, JETON, UID } from "./mock.mjs";
import crypto from "node:crypto";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../.."), EXT = path.join(os.tmpdir(), "jobolino-robot-essai");
fs.rmSync(EXT, { recursive: true, force: true });
fs.cpSync(path.join(REPO, "extension"), EXT, { recursive: true });
const man = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
man.host_permissions.push("http://127.0.0.1/*", "https://*/*", "http://*/*");
man.content_scripts[0].matches.push("http://127.0.0.1:54321/site/app/*");
fs.writeFileSync(path.join(EXT, "manifest.json"), JSON.stringify(man, null, 2));

await demarrer();
const env = { ...process.env, SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_SERVICE_ROLE_KEY: "srv", ROBOT_CLAUDE_URL: "http://127.0.0.1:54321", ROBOT_STRIPE_URL: "http://127.0.0.1:54321", NO_PROXY: "127.0.0.1,localhost", DENO_NO_UPDATE_CHECK: "1", no_proxy: "127.0.0.1,localhost" };
const deno = spawn(process.env.DENO || "deno", ["run", "--allow-net", "--allow-env", "--no-lock", path.join(REPO, "supabase/functions/robot/index.ts")], { env, stdio: ["ignore", "pipe", "pipe"] });
let dlog = ""; deno.stdout.on("data", (d) => (dlog += d)); deno.stderr.on("data", (d) => (dlog += d));
for (let i = 0; i < 60 && !/Listening/.test(dlog); i++) await new Promise((r) => setTimeout(r, 250));

const ctx = await chromium.launchPersistentContext("", { headless: true, channel: "chromium", args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--no-proxy-server"] });
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent("serviceworker");
await sw.evaluate(async (j) => { await chrome.storage.local.set({ api: "http://127.0.0.1:8000", app: "http://127.0.0.1:54321/site/app/", jeton: j, heures: [] }); }, JETON);

const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) process.exitCode = 1; };
try {
  // 1. Envoi réel (abonné Coach+ 20)
  const bilan = await sw.evaluate(() => passage(false));
  console.log("Bilan envoi :", JSON.stringify(bilan));
  if (process.env.DEBUG) for (const b of journal.claude.filter((x) => /sonnet/.test(x.model))) console.log("----\n" + b.messages[0].content.split("\nTexte de la page")[0] + "\n" + b.messages[0].content.split("Journal :")[1]);
  const recu = journal.recu[0] || {};
  ok(bilan && bilan.envoyee === 1, "une candidature envoyée");
  ok(recu.prenom === "Camille" && recu.nom === "Martin" && recu.email === "camille@example.org", "identité remplie");
  ok(recu.dispo === "Sous 1 mois", "liste déroulante choisie");
  ok(recu.cv === "CV Camille Martin.pdf" && recu.cvTaille > 20 && recu.lettre === "Lettre Camille Martin.pdf", "CV et lettre joints");
  ok(/bureau d'études/.test(recu.motivation || ""), "question libre écrite par le rédacteur (Opus)");
  ok(recu.consent === true && recu.news === false, "consentement coché, newsletter jamais");
  const env1 = db.robot_envois.find((e) => e.candidature === "c1");
  ok(env1 && env1.statut === "envoyee" && env1.cout_usd > 0, `suivi serveur : ${env1?.statut}, ${env1?.etapes} étapes, coût ${env1?.cout_usd?.toFixed(4)} $`);
  const c1 = db.docs.find((d) => d.path === "candidatures/c1").data;
  ok(c1.statut === "envoyee" && c1.envoi.via === "robot Jobolino" && c1.prochaineRelance, "fiche passée en Envoyée avec relance");
  const nav = journal.claude.find((b) => /sonnet/.test(b.model)), ecr = journal.claude.find((b) => /opus/.test(b.model));
  ok(nav && nav.output_config?.format?.type === "json_schema" && nav.fallbacks === "default" && nav.system[1].cache_control, "navigation : sortie JSON, secours, cache");
  ok(ecr && ecr.model === "claude-opus-5-5" && !ecr.thinking, "rédaction en Opus 5.5");
  const h = await sw.evaluate(async () => (await chrome.storage.local.get("historique")).historique);
  ok(h && h[0] && h[0].statut === "envoyee", "historique de l'extension");

  // 2. Rien de plus à envoyer : la liste est vide
  const b2 = await sw.evaluate(() => passage(false));
  ok(b2 && b2.rien, "deuxième passage : rien à envoyer (" + (b2?.pourquoi || "") + ")");

  // 3. Essai sans envoyer (testeur) : le bouton final n'est jamais cliqué
  Object.assign(db.robot_abonnements[0], { formule: "testeur", incluses: 10 });
  const n0 = journal.recu.length;
  const b3 = await sw.evaluate(() => passage(true));
  console.log("Bilan essai :", JSON.stringify(b3), JSON.stringify(db.robot_envois.filter((e) => e.candidature === "c2").map((e) => [e.statut, e.raison, e.etapes])));
  if (process.env.DEBUG) console.log(JSON.stringify((await sw.evaluate(async () => (await chrome.storage.local.get("historique")).historique)).slice(0, 3)));
  ok(b3 && b3.test_fini === 1 && journal.recu.length === n0, "essai : formulaire rempli, rien envoyé");
  const c2 = db.docs.find((d) => d.path === "candidatures/c2").data;
  ok(c2.statut === "a_envoyer" && !c2.envoi, "essai : la fiche n'est pas touchée");

  // 4. Plus d'abonnement : le serveur refuse
  Object.assign(db.robot_abonnements[0], { formule: "coach_plus_20", etat: "pause" });
  db.docs.find((d) => d.path === "candidatures/c1").data = { ...c1, statut: "a_envoyer", envoi: { statut: "valide" } };
  const b4 = await sw.evaluate(() => passage(false));
  ok(b4 && b4.rien && /pause/.test(b4.pourquoi || ""), "abonnement en pause : rien ne part (" + (b4?.pourquoi || "") + ")");

  // 5. Paiements Stripe (webhook signé)
  Object.assign(db.robot_config[0], { stripe_key: "sk_test_x", stripe_webhook_secret: "whsec_essai", stripe_prix: { coach_plus_20: "price_20", coach_plus_40: "price_40", recharge: "price_r" } });
  const evt = async (ev, secret = "whsec_essai") => { const brut = JSON.stringify(ev), t = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac("sha256", secret).update(`${t}.${brut}`).digest("hex");
    const r = await fetch("http://127.0.0.1:8000/?webhook=stripe", { method: "POST", headers: { "stripe-signature": `t=${t},v1=${sig}` }, body: brut });
    return [r.status, await r.json()]; };
  const ab = () => db.robot_abonnements.find((a) => a.owner === UID);
  ok((await evt({ id: "evt_0", type: "invoice.paid", data: { object: {} } }, "mauvais"))[0] === 400, "webhook : mauvaise signature refusée");
  const e1 = { id: "evt_1", type: "checkout.session.completed", data: { object: { metadata: { owner: UID, type: "abonnement", formule: "coach_plus_40" }, subscription: "sub_1", customer: "cus_1" } } };
  await evt(e1);
  ok(ab().formule === "coach_plus_40" && ab().etat === "actif" && ab().stripe_subscription === "sub_1" && ab().incluses === 40, "abonnement Coach+ 40 payé → actif, 40 incluses");
  ok((await evt(e1))[1].deja === true, "même événement reçu deux fois : traité une fois");
  await evt({ id: "evt_2", type: "checkout.session.completed", data: { object: { metadata: { owner: UID, type: "recharge" }, payment_status: "paid", customer: "cus_1" } } });
  ok(ab().recharges === 10, "recharge payée → +10");
  await evt({ id: "evt_3", type: "customer.subscription.updated", data: { object: { id: "sub_1", status: "active", customer: "cus_1", pause_collection: { behavior: "void" }, items: { data: [{ price: { id: "price_40" } }] }, metadata: { owner: UID } } } });
  ok(ab().etat === "pause", "pause dans Stripe → pause");
  await evt({ id: "evt_4", type: "invoice.payment_failed", data: { object: { subscription: "sub_1" } } });
  ok(ab().etat === "impaye", "paiement refusé → impayé");
  await evt({ id: "evt_5", type: "customer.subscription.deleted", data: { object: { id: "sub_1", status: "canceled", customer: "cus_1", items: { data: [{ price: { id: "price_40" } }] }, metadata: { owner: UID } } } });
  ok(ab().etat === "arrete", "abonnement supprimé → arrêté");

  // 6. Mois inclus épuisé : l'envoi prend une recharge
  Object.assign(ab(), { formule: "coach_plus_20", etat: "actif", incluses: 1, recharges: 10, periode_debut: new Date(Date.now() - 5 * 864e5).toISOString() });
  db.docs.find((d) => d.path === "candidatures/c1").data = { ...c1, statut: "a_envoyer", envoi: { statut: "valide" } };
  const b6 = await sw.evaluate(() => passage(false));
  ok(b6 && b6.envoyee === 1 && ab().recharges === 9, `au-delà du mois inclus : envoyée, recharges ${ab().recharges}`);
} catch (e) { console.log("ERREUR", e); process.exitCode = 1; }
console.log("Usage IA enregistré :", db.robot_usage.length, "appels, total", db.robot_usage.reduce((s, u) => s + u.cout_usd, 0).toFixed(4), "$");
if (journal.erreurs.length) console.log("Erreurs du faux serveur :", journal.erreurs);
if (process.exitCode) console.log("--- journal de la fonction ---\n" + dlog.slice(-3000));
await ctx.close(); deno.kill(); process.exit();
