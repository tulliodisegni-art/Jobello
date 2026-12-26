// npm test : lance chaque essai à part, coupé du réseau. Une requête vers un hôte réel fait ÉCHOUER l'essai :
// - Node (et les processus qu'il lance) : garde-reseau.mjs ;
// - Chromium de Playwright : il passe par le faux mandataire ci-dessous, qui refuse et note tout.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const TOUS = ["local", "gmail", "reponses", "transfert", "dossier", "accord", "arret-t4", "horaire", "mails-tous", "veille", "site-employeur", "catalogue-auto", "plateformes", "tour-11", "tour-12", "exclusion", "voiture-notes", "cv", "avis", "chrome", "captures", "automatismes", "deja-postule", "texte-offre", "etapes"];
const ici = path.dirname(fileURLToPath(import.meta.url));
<<<<<<< HEAD
=======
const TOUS = ["local", "gmail", "reponses", "transfert", "dossier", "accord", "arret-t4", "horaire", "mails-tous", "veille", "site-employeur", "catalogue-auto", "plateformes", "tour-11", "tour-12", "exclusion", "voiture-notes", "cv", "avis", "chrome", "captures", "automatismes", "deja-postule", "envoi-a-la-main"];
>>>>>>> a04c4c2 (Envoi fini à la main : page de confirmation reconnue, agent jamais relancé dessus)
const essais = process.argv.length > 2 ? process.argv.slice(2) : TOUS.map((n) => path.join(ici, `essai-${n}.mjs`));
const journal = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "garde-")), "sorties.log");
const noter = (s) => fs.appendFileSync(journal, s + "\n");

const piege = http.createServer((q, r) => { noter(q.method + " " + q.url); r.writeHead(403).end(); });
piege.on("connect", (q, s) => { noter("CONNECT " + q.url); s.on("error", () => {}); s.end("HTTP/1.1 403 Forbidden\r\n\r\n"); });
await new Promise((ok) => piege.listen(0, "127.0.0.1", ok));
const mandataire = "http://127.0.0.1:" + piege.address().port;

const env = { ...process.env, GARDE_RESEAU_LOG: journal };
for (const k of ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "ANTHROPIC_API_KEY"]) delete env[k]; // jamais les vrais secrets dans un essai
for (const k of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"]) env[k] = env[k.toLowerCase()] = mandataire;
env.NO_PROXY = env.no_proxy = "localhost,127.0.0.1,::1";
env.NODE_OPTIONS = `${env.NODE_OPTIONS || ""} --import ${pathToFileURL(path.join(ici, "garde-reseau.mjs")).href}`.trim();

let code = 0;
for (const essai of essais) {
  code = await new Promise((ok) => spawn(process.execPath, [essai], { env, stdio: "inherit" }).on("exit", (c) => ok(c ?? 1)));
  const sorties = fs.existsSync(journal) ? fs.readFileSync(journal, "utf8").trim() : "";
  if (sorties) { console.error(`✗ ${path.basename(essai)} : requête vers un hôte réel :\n${sorties}`); code = 1; }
  if (code) break;
}
piege.close(); piege.closeAllConnections?.();
fs.rmSync(path.dirname(journal), { recursive: true, force: true });
process.exit(code);
