// L'étape affichée vient de l'agent (jamais du nombre de lignes), et une page d'erreur ou blanche n'est pas photographiée.
// Faux site sur 127.0.0.1, fausse base et faux stockage : aucun réseau.
process.env.AGENTS_ESSAI_LOCAL = "1";
import http from "node:http";
import assert from "node:assert/strict";
import { ouvrirNavigateur } from "../src/navigateur.mjs";
import { OUTILS } from "../src/agent.mjs";
import { directeur } from "../src/controles.mjs";
import { creerCapture, pageVide } from "../src/capture.mjs";

const OWNER = "11111111-1111-1111-1111-111111111111";
const fiches = [], fichiers = new Map();
const sb = {
  from: () => ({ upsert: async (v) => { fiches.push(structuredClone(v.data)); return { error: null }; } }),
  storage: { from: () => ({ upload: async (c, img) => { fichiers.set(c, img); return { error: null }; }, remove: async (L) => { L.forEach((c) => fichiers.delete(c)); return { error: null }; } }) },
};
const dir = directeur(sb, OWNER, "c1", { entreprise: "Acme" });

// 1. n = l'étape, jamais le compteur de lignes, jamais en recul
{
  for (const [t, e] of [["avant"], ["J'ouvre l'offre", 1], ["J'attends"], ["Je recharge", 1], ["J'attends"], ["Je remplis", 3], ["Je reviens", 2], ["Merci, je reprends"], ["hors liste", 12], ["encore", 4]]) await dir.ligne(t, e);
  assert.deepEqual(fiches.at(-1).journal.map((j) => j.n), [0, 1, 1, 1, 1, 3, 3, 3, 7, 7]);
  for (const o of OUTILS) { assert.ok(o.input_schema.required.includes("etape"), o.name); assert.deepEqual(o.input_schema.properties.etape.enum, [1, 2, 3, 4, 5, 6, 7]); }
  console.log("✓ 1. étape réelle, monotone ; tous les outils la demandent");
}

// 2. page d'erreur, vide ou blanche : pas d'image, l'ancienne est effacée, capture.vide
{
  const PAGES = { "/ok": "<h1>Offre</h1>", "/vide": "", "/blanche": "<div style='display:none'>caché</div><p style='visibility:hidden'>caché</p><script>1</script>" };
  const srv = http.createServer((q, r) => (q.url === "/coupe" ? q.socket.destroy() : r.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<!doctype html><meta charset=utf-8>" + PAGES[q.url])));
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${srv.address().port}`, nav = await ouvrirNavigateur(), cap = creerCapture({ sb, owner: OWNER, envoiId: 7, dir });
  const prendre = async () => { await cap.prendre(nav.page); await new Promise((ok) => setTimeout(ok, 100)); return fiches.at(-1).capture; };
  const bonne = async () => { await nav.page.goto(base + "/ok"); const c = await prendre(); assert.equal(c.chemin, OWNER + "/7.jpg"); assert.equal(fichiers.size, 1); };
  const vide = async (quoi) => { const c = await prendre(); assert.equal(c?.vide, true, quoi); assert.equal(c.raison, "Le site ne s'affiche pas pour l'agent"); assert.ok(Date.parse(c.le)); assert.equal(c.chemin, undefined); assert.equal(fichiers.size, 0, quoi); };
  await vide("about:blank");
  for (const chemin of ["/vide", "/blanche"]) { await bonne(); await nav.page.goto(base + chemin); await vide(chemin); }
  await bonne();
  await nav.page.goto(base + "/coupe").catch(() => {}); await nav.page.waitForURL(/^chrome-error:/);
  await vide("page d'erreur du navigateur");
  for (const html of ["<img style='width:50px;height:50px'>", "<canvas></canvas>", "<iframe></iframe>", "<div id=h></div><script>h.attachShadow({mode:'open'}).innerHTML='<p>Formulaire</p>'</script>"]) {
    await nav.page.goto(base + "/ok"); await nav.page.setContent(html);
    assert.equal(await pageVide(nav.page), false, html);
  }
  await cap.effacer(); assert.equal(fiches.at(-1).capture, undefined);
  await nav.browser.close(); srv.close();
  console.log("✓ 2. page blanche ou d'erreur : aucune image, l'appli est prévenue");
}
