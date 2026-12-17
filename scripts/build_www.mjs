// Prépare le dossier www/ que Capacitor met dans l'appli iPhone / Android, à partir des fichiers du site.
// Différences avec le site :
// - native.js chargé en premier (fichiers, liens, bouton retour d'Android) ;
// - pas d'écran d'invitation (gate.js) : l'appli des stores est ouverte à tous, avec un compte ;
// - pas de service worker ni de manifeste (une appli installée n'en a pas besoin).
// Usage : node scripts/build_www.mjs   (puis « npx cap sync »)
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "www");
rmSync(out, { recursive: true, force: true });
// tout ce qui n'est pas l'appli web reste dehors
const skip = new Set([
  ".git", ".github", ".gitignore", ".pub", "node_modules", "www", "ios", "android", "assets", "scripts", "supabase", "claude-ia", "extension", "jobolino-robot.zip",
  "package.json", "package-lock.json", "capacitor.config.json", "build.py",
  "sw.js", "gate.js", "manifest.webmanifest",
  "appli", "appli-natifs.json", // mise à jour express : paquet publié avec le site (scripts/paquet_appli.mjs)
]);
mkdirSync(out);
for (const name of readdirSync(root)) {
  if (skip.has(name) || name.startsWith(".") || /\.(md|sql|py)$/i.test(name)) continue;
  cpSync(join(root, name), join(out, name), { recursive: true, filter: (src) => !/\.(md|sql|py)$/i.test(src) && !/(^|[\\/])\.[^\\/]+$/.test(src.slice(root.length)) });
}

const page = join(out, "index.html");
let html = readFileSync(page, "utf8");
const cut = (re, what) => { if (!re.test(html)) throw new Error(`index.html : ${what} introuvable`); html = html.replace(re, ""); };
cut(/<script src="gate\.js"><\/script>/, "l'écran d'invitation (gate.js)");
cut(/<link rel="manifest" href="manifest\.webmanifest">\n?/, "le manifeste");
cut(/<script>if \("serviceWorker" in navigator\) navigator\.serviceWorker\.register\("sw\.js"\)[^<]*<\/script>\n?/, "l'installation du service worker");
const first = html.indexOf("<script");
if (first < 0 || first > html.indexOf("</head>")) throw new Error("index.html : aucun script dans <head>");
html = html.slice(0, first) + '<script src="native.js"></script>\n' + html.slice(first);
writeFileSync(page, html);

// Numéro du code de l'appli : empreinte de tous les fichiers de www/. Le même code donne le même numéro,
// dans l'appli envoyée aux stores comme dans le paquet de la mise à jour express (scripts/paquet_appli.mjs).
function empreinte(dir) {
  const h = createHash("sha256");
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const p = join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      h.update(relative(dir, p).split(sep).join("/") + "\0");
      h.update(readFileSync(p));
      h.update("\0");
    }
  };
  walk(dir);
  return h.digest("hex").slice(0, 12);
}
const version = empreinte(out);
html = html.replace('<script src="native.js"></script>', `<script>window.APPLI_VERSION="${version}";</script><script src="native.js"></script>`);
writeFileSync(page, html);

// chaque script et feuille de style appelé par la page doit être dans l'appli
const missing = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^":#?]+\.(?:js|css))"/g)].map((m) => m[1]).filter((f) => !existsSync(join(out, f)));
if (missing.length) throw new Error("fichiers manquants dans www/ : " + missing.join(", "));
console.log(`www/ prêt (code ${version})`);
