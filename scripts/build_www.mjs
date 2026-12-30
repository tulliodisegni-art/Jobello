// Prépare le dossier www/ que Capacitor met dans l'appli iPhone / Android, à partir des fichiers du site.
// Différences avec le site :
// - native.js chargé en premier (fichiers, liens, bouton retour d'Android) ;
// - pas d'écran d'invitation (gate.js) : l'appli des stores est ouverte à tous, avec un compte ;
// - pas de service worker ni de manifeste (une appli installée n'en a pas besoin).
// Usage : node scripts/build_www.mjs   (puis « npx cap sync »)
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "www");
rmSync(out, { recursive: true, force: true });
// tout ce qui n'est pas l'appli web reste dehors
const skip = new Set([
  ".git", ".github", ".gitignore", ".pub", "node_modules", "www", "ios", "android", "assets", "scripts", "supabase", "claude-ia", "agents-serveur",
  "package.json", "package-lock.json", "capacitor.config.json", "build.py",
  "mon-claude.html", "mon-claude.js", "mon-claude-regles.js", // page ouverte sur l'ordinateur, pas dans l'appli
  "sw.js", "gate.js", "manifest.webmanifest",
  "stores", // fiches et captures de l'App Store (outil GitHub), pas dans l'appli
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
// native.js passe après le repli pour iOS 15.0-15.3 (id="jb-repli"), qui doit rester le tout premier script
const repli = html.indexOf('<script id="jb-repli">');
if (repli < 0 || repli !== html.indexOf("<script")) throw new Error("index.html : le repli jb-repli doit être le premier script");
const first = html.indexOf("<script", repli + 1);
if (first < 0 || first > html.indexOf("</head>")) throw new Error("index.html : aucun script dans <head>");
html = html.slice(0, first) + '<script src="native.js"></script>\n' + html.slice(first);
// iPhone : pas de zoom automatique quand on touche un champ (texte < 16 px). Sinon l'appli restait zoomée,
// car Capacitor bloque le pincement : on ne pouvait plus dézoomer (signalé le 18/12/2026).
const VIEWPORT = '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">';
const sansZoom = (h) => { const re = /<meta name="?viewport"? content="[^"]*">/; if (!re.test(h)) throw new Error("index.html : balise viewport introuvable"); return h.replace(re, VIEWPORT); };
html = sansZoom(html);
writeFileSync(page, html);

// chaque script et feuille de style appelé par la page doit être dans l'appli
const missing = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^":#?]+\.(?:js|css))"/g)].map((m) => m[1]).filter((f) => !existsSync(join(out, f)));
if (missing.length) throw new Error("fichiers manquants dans www/ : " + missing.join(", "));
console.log("www/ prêt");
