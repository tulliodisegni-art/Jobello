// Une page publique s'affiche-t-elle dans le navigateur de l'agent ? Rien n'est rempli, cliqué ni envoyé, aucun secret.
// Lancé à la main par .github/workflows/voir-page.yml (30/12/2026 : pages Workday blanches chez Airbus, Arabelle, GE Vernova).
// Deux ouvertures : navigateur seul, puis avec la garde réseau du serveur (navigateur.mjs), pour savoir laquelle des deux bloque.
import { ouvrirNavigateur, suivreStatuts, siteRefuse, echecsDe, siteSansRobot } from "../src/navigateur.mjs";
import { pageVide } from "../src/capture.mjs";
const url = new URL(process.env.PAGE_A_VOIR || "");
if (url.protocol !== "https:" || siteSansRobot(url.href)) throw new Error("adresse refusée");
for (const garde of [false, true]) {
  if (garde) delete process.env.AGENTS_ESSAI_LOCAL; else process.env.AGENTS_ESSAI_LOCAL = "1";
  const { browser, context, page } = await ouvrirNavigateur();
  suivreStatuts(context);
  page.on("console", (m) => m.type() === "error" && console.log("  console :", m.text().slice(0, 240)));
  page.on("pageerror", (e) => console.log("  erreur de la page :", e.message.slice(0, 240)));
  page.on("response", (r) => ["document", "script", "fetch", "xhr"].includes(r.request().resourceType()) && console.log("  ", r.status(), r.request().resourceType(), r.url().split("?")[0].slice(0, 150)));
  console.log(garde ? "AVEC la garde du serveur" : "SANS la garde du serveur");
  await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 30000 }).catch((e) => console.log("  ouverture :", e.message.slice(0, 200)));
  for (const s of [5, 15]) {
    await page.waitForTimeout(s * 1000);
    console.log(`  après ${s} s : blanche=${await pageVide(page)} refus=${await siteRefuse(page)} titre=${JSON.stringify(await page.title().catch(() => ""))}`);
  }
  console.log("  non reçu :", JSON.stringify(echecsDe(page)));
  await browser.close();
}
