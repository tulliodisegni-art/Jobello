// Une page publique s'affiche-t-elle dans le navigateur de l'agent ? Rien n'est rempli, cliqué ni envoyé, aucun secret.
// Lancé à la main par .github/workflows/voir-page.yml (30/12/2026 : pages Workday blanches chez Airbus, Arabelle, GE Vernova).
// ESSAI choisit la garde réseau : « nouvelle » (mandataire, par défaut), « ancienne » (requêtes refaites par Node) ou « sans »
// (jamais sur Fly, qui a un réseau interne). UNE seule ouverture par lancement : Workday limite le nombre de requêtes,
// une 2e juste après fausserait la mesure.
import { ouvrirNavigateur, suivreStatuts, siteRefuse, echecsDe, siteSansRobot, hoteInterne, renvoiSansRobot } from "../src/navigateur.mjs";
import { pageVide } from "../src/capture.mjs";
const essai = process.env.ESSAI || "nouvelle";
if (!["nouvelle", "ancienne", "sans"].includes(essai)) throw new Error("ESSAI : nouvelle, ancienne ou sans");
const url = new URL(process.env.PAGE_A_VOIR || "");
if (url.protocol !== "https:" || siteSansRobot(url.href)) throw new Error("adresse refusée");
const surFly = process.env.SUR_FLY === "1" || !!process.env.FLY_APP_NAME; // sur Fly, jamais sans protection, même si SUR_FLY est oublié
if (surFly && (await hoteInterne(url.href))) throw new Error("adresse refusée");

// Liste fixe : sur Fly, seulement les pages Workday (jamais un domaine choisi à la main, dont l'adresse pourrait viser le réseau interne)
const DOMAINES = ["myworkdayjobs.com", "myworkday.com", "myworkdaycdn.com"];
if (surFly && !DOMAINES.some((d) => url.hostname === d || url.hostname.endsWith("." + d))) throw new Error("adresse refusée : sur le serveur, seulement les offres Workday");
if (surFly && essai === "sans") throw new Error("« sans » refusé sur le serveur : jamais sans protection");

delete process.env.AGENTS_ESSAI_LOCAL; delete process.env.AGENTS_GARDE;
if (essai === "sans") process.env.AGENTS_ESSAI_LOCAL = "1";
if (essai === "ancienne") process.env.AGENTS_GARDE = "ancienne";
console.log("Garde :", essai);
const { browser, context, page, proxy } = await ouvrirNavigateur();
suivreStatuts(context);
let statut = null; // code HTTP du dernier document principal
page.on("console", (m) => m.type() === "error" && console.log("  console :", m.text().slice(0, 240)));
page.on("pageerror", (e) => console.log("  erreur de la page :", e.message.slice(0, 240)));
page.on("response", (r) => {
  if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) statut = r.status();
  if (["document", "script", "fetch", "xhr"].includes(r.request().resourceType())) console.log("  ", r.status(), r.request().resourceType(), r.url().split("?")[0].slice(0, 150));
});
await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(async (e) => { if (!(await renvoiSansRobot(page))) console.log("  ouverture :", e.message.split("\n")[0].split("?")[0].slice(0, 200)); });
for (const s of [5, 15]) {
  await page.waitForTimeout(s * 1000);
  console.log(`  après ${s} s : document=${statut} blanche=${await pageVide(page)} siteRefuse=${await siteRefuse(page)} titre=${JSON.stringify(await page.title().catch(() => ""))}`);
}
console.log("  non reçu :", JSON.stringify(echecsDe(page)));
if (proxy?.refus.length) console.log("  refusé par la garde :", JSON.stringify([...new Set(proxy.refus)]));
await browser.close();
