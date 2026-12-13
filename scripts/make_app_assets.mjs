// Fabrique les images sources de l'appli iPhone / Android de Jobolino (la mallette qui sourit, redessinée en vecteur
// pour rester nette en 1024 × 1024) :
// - assets/icon-only.png : icône carrée pleine, sans transparence (exigé par Apple ; l'iPhone arrondit lui-même les coins) ;
// - assets/icon-foreground.png + icon-background.png : les 2 calques de l'icône « adaptative » d'Android ;
// - assets/splash.png et splash-dark.png : écran de lancement (fond clair, ou nuit en mode sombre).
// Puis « npm run icones » les décline dans toutes les tailles (dossiers ios/ et android/).
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "assets");
mkdirSync(out, { recursive: true });

const GREEN = "#0e7a5a", LIME = "#b8f28a";
const fond = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#0b2e6b"/><stop offset=".5" stop-color="#105179"/><stop offset="1" stop-color="#0e795b"/></linearGradient></defs>
  <rect width="512" height="512" fill="url(#g)"/><circle cx="402" cy="92" r="118" fill="#fff" fill-opacity=".12"/>`;
const mallette = `<rect x="200" y="120" width="112" height="90" rx="18" fill="none" stroke="#fff" stroke-width="20"/>
  <rect x="117" y="166" width="278" height="212" rx="40" fill="#fff"/>
  <path d="M269.5 175V188Q269.5 201 256 201Q242.5 201 242.5 189" fill="none" stroke="${GREEN}" stroke-width="10" stroke-linecap="round"/>
  <circle cx="205.5" cy="235" r="14.5" fill="${GREEN}"/><circle cx="305.5" cy="235" r="14.5" fill="${GREEN}"/>
  <path d="M196 279Q255.5 335 315 279" fill="none" stroke="${GREEN}" stroke-width="21" stroke-linecap="round"/>
  <path d="M399.5 151Q404.5 181 434.5 186Q404.5 191 399.5 221Q394.5 191 364.5 186Q394.5 181 399.5 151Z" fill="${LIME}"/>`;
const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}</svg>`);
const png = (body, size = 1024) => sharp(svg(body), { density: 600 }).resize(size, size).png();

await png(fond + mallette).flatten({ background: "#105179" }).toFile(join(out, "icon-only.png"));
// Android : les 2 calques de l'icône adaptative (@capacitor/assets les place dans la zone visible ; tout le dessin
// tient dans le cercle des téléphones aux icônes rondes)
await png(mallette).toFile(join(out, "icon-foreground.png"));
await png(fond).toFile(join(out, "icon-background.png"));

// écran de lancement : l'icône arrondie au centre
const logo = await png(`<clipPath id="c"><rect width="512" height="512" rx="114"/></clipPath><g clip-path="url(#c)">${fond}${mallette}</g>`, 640).toBuffer();
for (const [name, bg] of [["splash.png", "#f4f8f7"], ["splash-dark.png", "#0e191e"]]) {
  await sharp({ create: { width: 2732, height: 2732, channels: 3, background: bg } })
    .composite([{ input: logo, gravity: "center" }]).png().toFile(join(out, name));
}
console.log("assets/ prêt");
