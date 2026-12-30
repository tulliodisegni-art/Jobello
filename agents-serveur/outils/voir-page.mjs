// Une page publique s'affiche-t-elle dans le navigateur de l'agent ? Rien n'est rempli, cliqué ni envoyé, aucun secret.
// Lancé à la main par .github/workflows/voir-page.yml (30/12/2026 : pages Workday blanches chez Airbus, Arabelle, GE Vernova).
// Deux ouvertures : sans la garde réseau du serveur (navigateur.mjs), puis avec, pour savoir laquelle des deux bloque.
// Sur le serveur Fly (SUR_FLY=1), qui a un réseau interne, « sans la garde » devient « garde légère » : Chromium fait toujours
// ses requêtes lui-même, mais seulement vers Workday et le défi Cloudflare.
import { chromium } from "playwright";
import { ouvrirNavigateur, suivreStatuts, siteRefuse, echecsDe, siteSansRobot, hoteInterne } from "../src/navigateur.mjs";
import { pageVide } from "../src/capture.mjs";
const url = new URL(process.env.PAGE_A_VOIR || "");
if (url.protocol !== "https:" || siteSansRobot(url.href)) throw new Error("adresse refusée");
const surFly = process.env.SUR_FLY === "1" || !!process.env.FLY_APP_NAME; // sur Fly, jamais sans protection, même si SUR_FLY est oublié
if (surFly && (await hoteInterne(url.href))) throw new Error("adresse refusée");

// Liste fixe : sur Fly, seulement les pages Workday (jamais un domaine choisi à la main, dont l'adresse pourrait viser le réseau interne)
const DOMAINES = ["myworkdayjobs.com", "myworkday.com", "myworkdaycdn.com"];
const DEFI = "challenges.cloudflare.com";
const permis = (h) => h === DEFI || DOMAINES.some((d) => h === d || h.endsWith("." + d));
if (surFly && (url.hostname === DEFI || !permis(url.hostname))) throw new Error("adresse refusée : sur le serveur, seulement les offres Workday");

async function ouvrirGardeLegere() {
  // Une redirection suivie par Chromium ne repasse PAS par context.route : la même liste est donc aussi imposée à sa
  // résolution de noms (tout le reste, adresses IP comprises, est « introuvable »).
  const regles = ["MAP * ~NOTFOUND", ...DOMAINES.flatMap((d) => ["EXCLUDE " + d, "EXCLUDE *." + d]), "EXCLUDE " + DEFI].join(", ");
  // mêmes options que ouvrirNavigateur (navigateur.mjs)
  const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage", "--host-resolver-rules=" + regles] });
  const context = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris", viewport: { width: 1280, height: 900 }, acceptDownloads: false, permissions: [], serviceWorkers: "block" });
  context.setDefaultTimeout(15000);
  const refuses = new Set();
  await context.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.protocol === "https:" && permis(u.hostname) && !(await hoteInterne(u.href))) return route.continue();
    refuses.add(u.protocol + "//" + u.host);
    return route.abort("blockedbyclient");
  });
  await context.routeWebSocket(/.*/, (ws) => ws.close({ code: 1008, reason: "bloqué" }));
  const page = await context.newPage();
  return { browser, context, page, refuses };
}

for (const garde of [false, true]) {
  if (garde || surFly) delete process.env.AGENTS_ESSAI_LOCAL; else process.env.AGENTS_ESSAI_LOCAL = "1";
  console.log(garde ? "AVEC la garde du serveur" : surFly ? `GARDE LÉGÈRE (à la place de « sans la garde ») : https vers ${DOMAINES.join(", ")} et ${DEFI} seulement` : "SANS la garde du serveur");
  const { browser, context, page, refuses } = !garde && surFly ? await ouvrirGardeLegere() : await ouvrirNavigateur();
  suivreStatuts(context);
  let statut = null; // code HTTP du dernier document principal
  page.on("console", (m) => m.type() === "error" && console.log("  console :", m.text().slice(0, 240)));
  page.on("pageerror", (e) => console.log("  erreur de la page :", e.message.slice(0, 240)));
  page.on("response", (r) => {
    if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) statut = r.status();
    if (["document", "script", "fetch", "xhr"].includes(r.request().resourceType())) console.log("  ", r.status(), r.request().resourceType(), r.url().split("?")[0].slice(0, 150));
  });
  await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 30000 }).catch((e) => console.log("  ouverture :", e.message.slice(0, 200)));
  for (const s of [5, 15]) {
    await page.waitForTimeout(s * 1000);
    console.log(`  après ${s} s : document=${statut} blanche=${await pageVide(page)} siteRefuse=${await siteRefuse(page)} titre=${JSON.stringify(await page.title().catch(() => ""))}`);
  }
  console.log("  non reçu :", JSON.stringify(echecsDe(page)));
  if (refuses) console.log("  refusé par la garde légère :", JSON.stringify([...refuses]));
  await browser.close();
}
