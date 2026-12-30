// La vraie page montrée dans « Mes agents » : une image à chaque étape, jamais avec un champ mot de passe, code ou carte,
// effacée à la fin. Faux site sur 127.0.0.1, faux Claude, fausse base et faux stockage : aucun réseau, aucun envoi réel.
process.env.AGENTS_ESSAI_LOCAL = "1";
import http from "node:http";
import assert from "node:assert/strict";
import { ouvrirNavigateur, lirePage, agir } from "../src/navigateur.mjs";
import { envoyerCandidature } from "../src/agent.mjs";
import { directeur } from "../src/controles.mjs";
import { creerCapture, ecranSensible, purger, oublier, cadre, SEAU, LARGEUR, TAILLE_MAX } from "../src/capture.mjs";

const OWNER = "11111111-1111-1111-1111-111111111111", CHEMIN = OWNER + "/7.jpg";
function faux() {
  const fichiers = new Map(), envois = [], fiches = [];
  const sb = {
    from: () => ({ upsert: async (v) => { fiches.push(structuredClone(v.data)); return { error: null }; } }),
    storage: { from: (seau) => { assert.equal(seau, SEAU); return {
      upload: async (chemin, img, o) => { assert.equal(o.upsert, true); assert.equal(o.contentType, "image/jpeg"); fichiers.set(chemin, img); envois.push(img); return { error: null }; },
      remove: async (L) => { L.forEach((c) => fichiers.delete(c)); return { error: null }; },
    }; } },
  };
  return { sb, fichiers, envois, fiches };
}
const largeur = (j) => { for (let i = 2; i < j.length; i += 2 + j.readUInt16BE(i + 2)) if (j[i + 1] >= 0xc0 && j[i + 1] <= 0xc2) return j.readUInt16BE(i + 7); };

const PAGES = {
  "/offre": `<h1>Chef de projet</h1><a href="/form">Postuler</a>`,
  "/form": `<h1>Candidature</h1><form action="/merci"><label for=p>Prénom *</label><input id=p name=first><label>Code postal <input name=codepostal></label><button>Envoyer ma candidature</button></form>`,
  "/merci": `<h1>Merci, votre candidature a bien été reçue</h1>`,
  "/mdp": `<h1>Connexion</h1><input type=email><input type=password>`,
  "/offre-mdp": `<h1>Chef de projet</h1><a href="/mdp">Postuler</a>`,
};
const srv = http.createServer((q, r) => r.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<!doctype html><meta charset=utf-8>" + (PAGES[q.url.split("?")[0]] || "")));
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${srv.address().port}`;

const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, ...input } });
const ligne = (t, re) => t.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).find((e) => re.test(e.label || e.texte || ""));
const claude = (repondre) => ({ beta: { messages: { create: async (req) => ({ content: repondre(req.messages[0].content.at(-1).text), usage: { input_tokens: 10, output_tokens: 10 }, stop_reason: "tool_use" }) } } });

async function candidature(lien, client) {
  const F = faux(), dir = directeur(F.sb, OWNER, "c1", { entreprise: "Acme", poste: "Chef de projet" });
  const cap = creerCapture({ sb: F.sb, owner: OWNER, envoiId: 7, dir });
  const nav = await ouvrirNavigateur(), vues = [];
  let r;
  try {
    r = await envoyerCandidature({ consigne: "Prénom : Marie", lien, fichiers: {}, capture: async (page) => { await cap.prendre(page); await new Promise((ok) => setTimeout(ok, 30)); vues.push({ url: page.url(), image: F.fichiers.get(CHEMIN) || null, capture: F.fiches.at(-1).capture || null, vue: page.viewportSize() }); } }, nav, dir.ligne, client);
  } finally { await nav.browser.close(); await cap.effacer(); await dir.fin(); }
  return { ...F, r, vues };
}

// 1. une image à chaque étape, effacée à la fin
{
  const S = await candidature(base + "/offre", claude((t) => {
    if (/bien été reçue/.test(t)) return [tu("terminer", { resultat: "envoyee", action: "aucune", raison: "ok" })];
    const p = ligne(t, /^Prénom/);
    if (p) return [tu("remplir", { ref: p.ref, texte: "Marie" }), tu("cliquer", { ref: ligne(t, /Envoyer/).ref })];
    return [tu("cliquer", { ref: ligne(t, /^Postuler$/).ref })];
  }));
  assert.equal(S.r.resultat, "envoyee");
  assert.ok(S.vues.length >= S.r.etapes + 3, "à chaque étape et après chaque action : " + S.vues.length);
  for (const v of S.vues) {
    assert.ok(v.image && v.image[0] === 0xff && v.image[1] === 0xd8, "image JPEG présente à " + v.url);
    assert.ok(v.image.length < TAILLE_MAX); assert.equal(largeur(v.image), LARGEUR);
    assert.equal(v.capture.chemin, CHEMIN); assert.ok(Date.parse(v.capture.le));
    assert.equal(v.vue.width, 1280, "la fenêtre de l'agent ne change pas");
  }
  assert.ok(S.envois.length >= 3, "nouvelle image quand la page change");
  assert.equal(S.fichiers.size, 0, "effacée à la fin");
  assert.equal(S.fiches.at(-1).capture, undefined); assert.ok(S.fiches.at(-1).fin);
  console.log(`✓ 1. ${S.vues.length} captures (${S.envois.length} images écrites), effacée à la fin`);
}

// 2. connexion : aucune image dès qu'un champ mot de passe est visible, et la précédente est retirée
{
  const S = await candidature(base + "/offre-mdp", claude((t) => (/type":"password/.test(t)
    ? [tu("terminer", { resultat: "bloquee", action: "connexion", raison: "Connexion." })]
    : [tu("cliquer", { ref: ligne(t, /^Postuler$/).ref })])));
  assert.equal(S.r.action, "connexion");
  const avant = S.envois.length;
  const M = await candidature(base + "/mdp", claude(() => [tu("terminer", { resultat: "bloquee", action: "connexion", raison: "Connexion." })]));
  assert.ok(avant > 0, "l'annonce a été photographiée"); assert.ok(S.vues.filter((v) => v.url.endsWith("/mdp")).every((v) => !v.image && !v.capture), "la précédente est retirée sur la page de connexion");
  assert.equal(M.envois.length, 0, "jamais de photo d'un mot de passe");
  assert.ok(M.vues.every((v) => !v.image && !v.capture));
  console.log("✓ 2. champ mot de passe visible : aucune capture");
}

// 2 bis. l'image suit l'agent : cadrée sur le champ qu'il vient de remplir, étiquettes comprises, lisible sur un téléphone
{
  const nav = await ouvrirNavigateur(), p = nav.page;
  await p.goto(base + "/merci"); await p.setContent(`<meta charset=utf-8><form style="width:760px;margin:0 auto">${["Prénom", "Nom", "Ville", "Message"].map((n, i) => `<p style="height:${i ? 420 : 60}px"><label style="display:inline-block;width:200px" for=c${i}>${n}</label><input id=c${i} style="width:300px"></p>`).join("")}</form>`);
  const v = { clientWidth: 1280, clientHeight: p.viewportSize().height }, ref = async (n) => (await lirePage(p)).cadres[0].elements.find((e) => e.label === n || (e.label || "").startsWith(n)).ref;
  assert.equal(await cadre(p, v), null, "rien touché : cadrage du haut de la page");
  for (const n of ["Prénom", "Message"]) {
    await agir(p, { nom: "remplir", entree: { ref: await ref(n), texte: "x" } }, {});
    const c = await cadre(p, v), b = await p.getByLabel(n).boundingBox(), l = await p.locator("label", { hasText: n }).boundingBox();
    assert.ok(c.x <= l.x && c.x + c.width >= b.x + b.width, "étiquette et champ dans l'image"); assert.ok(c.width >= 420 && c.width <= 820); assert.ok(Math.abs(c.y - (b.y + b.height / 2)) < 2, "centrée sur " + n);
  }
  await nav.browser.close();
  console.log("✓ 2 bis. l'image suit le dernier champ rempli");
}

// 3. les autres champs sensibles (visibles ou avec le curseur), cadres et shadow DOM compris ; « code postal » passe
{
  const F = faux(), dir = directeur(F.sb, OWNER, "c1", {}), cap = creerCapture({ sb: F.sb, owner: OWNER, envoiId: 7, dir });
  const nav = await ouvrirNavigateur();
  await nav.page.goto(base + "/form");
  await cap.prendre(nav.page);
  assert.equal(await ecranSensible(nav.page), false, "« code postal » n'est pas un code secret");
  for (const html of [
    `<input autocomplete=one-time-code>`, `<input name=otp_1 maxlength=1>`, `<input name=cvv>`, `<input autocomplete=cc-number>`,
    `<label>Code de vérification <input></label>`, `<input type=text autocomplete=current-password>`,
    `<input type=password style="opacity:0;width:0;height:0;border:0;padding:0" autofocus>`, `<iframe srcdoc="<input type=password>"></iframe>`,
    `<div id=h></div><script>h.attachShadow({mode:"open"}).innerHTML="<input type=password>"</script>`,
  ]) {
    await nav.page.setContent(html); await nav.page.waitForTimeout(150);
    assert.equal(await ecranSensible(nav.page), true, html);
  }
  await nav.page.setContent(`<input type=password style="display:none"><p>Bonjour</p>`);
  assert.equal(await ecranSensible(nav.page), false, "champ caché sans curseur");
  await cap.prendre(nav.page);
  await nav.page.setContent(`<input type=password>`);
  await cap.prendre(nav.page); await cap.effacer();
  assert.equal(F.fichiers.size, 0); assert.equal(F.envois.length, 2);
  await nav.browser.close();
  console.log("✓ 3. code, carte, mot de passe caché avec curseur, cadre, shadow DOM : pas de capture");
}

// 4. filet des 24 h : seuls les chemins <owner>/<envoi>.jpg sont effacés
{
  const F = faux(); F.fichiers.set(CHEMIN, 1); F.fichiers.set("autre", 1);
  assert.equal(await purger(F.sb, [CHEMIN, "autre", "../x.jpg", 3]), 1);
  assert.deepEqual([...F.fichiers.keys()], ["autre"]);
  assert.equal(await purger(F.sb, null), 0);
  // compte supprimé : seulement les images de cette personne
  const A = "00000000-0000-4000-8000-00000000000a", S = new Set([A + "/1.jpg", A + "/2.jpg", "autre/3.jpg"]);
  const stock = { storage: { from: () => ({ list: async (p) => ({ data: [...S].filter((x) => x.startsWith(p + "/")).map((x) => ({ id: x, name: x.split("/")[1] })), error: null }), remove: async (L) => { L.forEach((x) => S.delete(x)); return { error: null }; } }) } };
  assert.equal(await oublier(stock, A), 2); assert.deepEqual([...S], ["autre/3.jpg"]); assert.equal(await oublier(stock, "../autre"), 0);
  console.log("✓ 4. purge : chemins de captures seulement");
}
srv.close();
