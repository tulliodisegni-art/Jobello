// Clic d'envoi quand la candidature passe par Chrome ou le téléphone (tour 14, 31/12/2026) : vraies routes /chrome, vrai page.js et
// agent.js, faux Claude, faux site. Joué deux fois : page lue avec ses lignes (extension 1.4.1), puis tout sur une ligne (extension
// d'avant, encore installée chez les gens). Le site ne doit recevoir la candidature qu'une fois. Aucun envoi réel.
process.env.AGENTS_ESSAI_LOCAL = "1"; process.env.AGENT_BLANCHE_MS = "5000";
import http from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { ouvrirNavigateur, lirePage } from "../src/navigateur.mjs";
import { envoyerCandidature, SYSTEME, SYSTEME_CHROME, OUTILS, boutonInscription } from "../src/agent.mjs";
import { routesChrome, attenteNavigateur, noterRefus, dejaRefuse, idsExtension, domaine, EXTENSION_IDS } from "../src/chrome.mjs";
import { jbLire, jbSignaux, jbAgir, SANS_ROBOT } from "../../extension-chrome/page.js";
import { faireCandidature } from "../../extension-chrome/agent.js";

const U = { input_tokens: 1000, output_tokens: 100 };
const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, ...input } });
const rep = (...c) => ({ content: c, usage: U, stop_reason: "tool_use" });
const ligne = (t, re) => t.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).find((e) => re.test(e.label || e.texte || ""));
const fauxClaude = (repondre) => ({ beta: { messages: { create: async (req) => repondre(req.messages[0].content.at(-1).text, req) } } });

const MOI = "11111111-1111-1111-1111-111111111111", AUTRE = "22222222-2222-2222-2222-222222222222";
function base(lien) {
  const docs = [
    { owner: MOI, path: "profil/main", col: "profil", data: { nom: "Marie Durand", accordIA: { ok: true } } },
    { owner: MOI, path: "candidatures/c1", col: "candidatures", data: { statut: "a_envoyer", entreprise: "Acme", poste: "Chef de projet", lien, envoi: { statut: "bloquee", action: "navigateur", agent: "coachplus", consigne: "Prénom : Marie", fichiers: [{ type: "cv", url: "x" }] } } },
  ];
  const finis = [], envois = [];
  const champ = (r, k) => k.split(/->>?/).reduce((o, x) => o?.[x], r);
  const from = () => {
    const f = []; let maj = null;
    const b = {
      select: () => b, eq: (k, v) => { f.push((r) => champ(r, k) === v); return b; },
      maybeSingle: async () => {
        const r = docs.find((d) => f.every((x) => x(d)));
        // lireEnvoi : champs extraits de la fiche
        return { data: r ? { data: structuredClone(r.data), statut: r.data.envoi?.statut, debut: r.data.envoi?.debut, decision: r.data.decision, fiche: r.data.statut } : null, error: null };
      },
      upsert: async (v) => { const i = docs.findIndex((d) => d.owner === v.owner && d.path === v.path); if (i < 0) docs.push(v); else docs[i] = v; return { error: null }; },
      update: (v) => { maj = v; return b; },
      then: (ok, ko) => { const L = docs.filter((d) => f.every((x) => x(d))); if (maj) L.forEach((d) => Object.assign(d, structuredClone(maj))); return Promise.resolve({ data: structuredClone(L), error: null }).then(ok, ko); },
    };
    return b;
  };
  // coachplus.prendre_chrome : comme le SQL, au plus une à la fois, seulement « bloquee » + « navigateur »
  const cp = { rpc: async (nom, a) => {
    if (nom === "prendre_chrome") {
      const d = docs.find((x) => x.owner === a.p_owner && x.col === "candidatures" && x.data.envoi.statut === "bloquee" && x.data.envoi.action === "navigateur");
      if (!d) return { data: null, error: null };
      Object.assign(d.data.envoi, { statut: "en_cours", par: "chrome", debut: new Date().toISOString() });
      envois.push(d.path);
      return { data: { envoi_id: envois.length, owner: d.owner, path: d.path, data: structuredClone(d.data) }, error: null };
    }
    if (nom === "finir") { finis.push(a); const d = docs.find((x) => x.path === envois[a.p_envoi_id - 1]); const { envoi, ...reste } = a.p_patch; Object.assign(d.data, reste); Object.assign(d.data.envoi, envoi || {}); return { error: null }; }
    throw new Error(nom);
  } };
  const sb = { from, auth: { getUser: async (j) => (j === "moi" || j === "autre" ? { data: { user: { id: j === "moi" ? MOI : AUTRE } } } : { data: null, error: new Error("non") }) } };
  return { sb, cp, docs, finis, envois, fiche: () => docs.find((d) => d.path === "candidatures/c1").data };
}

const pdf = Buffer.from("%PDF-1.4\n% faux CV\n");
// l'offre vérifiée d'abord (bonne-offre.mjs), puis ce que répond le faux Claude ; { brut: true } : sans cette vérification
const OFFRE_OK = { meme_offre: "incertain", titre: "", lieu: "", contrat: "", experience_min: 0, ouverte: "oui", difference: "" };
const verifie = (claude) => ({ beta: { messages: { create: async (req) => { const r = await claude.beta.messages.create(req); return r?.content ? { ...r, content: [{ type: "tool_use", id: "v" + Math.random(), name: "verifier_offre", input: OFFRE_OK }, ...r.content] } : r; } } } });
async function serveur(lien, claude, { brut } = {}) {
  if (!brut) claude = verifie(claude);
  const B = base(lien);
  const c = routesChrome({ sb: B.sb, cp: B.cp, client: claude, telecharger: async () => ({ nom: "CV Marie.pdf", buffer: pdf }) });
  const srv = http.createServer((q, r) => c.route(q, r).catch((e) => { console.error(e); r.writeHead(500).end(); }));
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${srv.address().port}/chrome/`;
  const appel = async (route, corps, jeton = "moi", entetes = {}) => {
    const r = await fetch(url + route, { method: "POST", headers: { authorization: "Bearer " + jeton, "content-type": "application/json", ...entetes }, body: JSON.stringify(corps) });
    return { statut: r.status, cors: r.headers.get("access-control-allow-origin"), ...(await r.json().catch(() => ({}))) };
  };
  return { ...B, appel, url: url.replace(/\/chrome\/$/, ""), fermer: () => srv.close() };
}

const br = await chromium.launch(); const context = await br.newContext();
let onglet, cadres, html = "", recu = [], uneLigne = false, faux = 0;
await context.route("https://jobs.acme.fr/**", (r) => { if (r.request().method() === "POST") { recu.push(r.request().postData()); return r.fulfill({ status: 200, body: "ok" }); } return r.fulfill({ contentType: "text/html; charset=utf-8", body: html }); });
  const nav = {
    async ouvrir(url) { onglet = await context.newPage(); await onglet.goto(url); },
    async lire() {
      await onglet.waitForLoadState("load"); await onglet.waitForTimeout(300);
      cadres = new Map(); const p = { url: onglet.url(), titre: await onglet.title(), cadres: [] };
      const signaux = { captcha: false, champsSensibles: {} };
      let i = 0;
      for (const f of onglet.frames()) {
        const prefixe = f === onglet.mainFrame() ? "e" : `c${++i}-`;
        const s = await f.evaluate(jbSignaux); signaux.captcha ||= s.captcha; for (const k in s.champsSensibles) signaux.champsSensibles[k] ||= s.champsSensibles[k];
        const lu = await f.evaluate(jbLire, prefixe); if (uneLigne) lu.texte = lu.texte.replace(/\s+/g, " "); p.cadres.push({ url: f.url(), ...lu }); cadres.set(prefixe, f);
      }
      return { page: p, signaux };
    },
    async adresse() { return onglet.url(); },
    async agir(a, fichiers) {
      if (a.nom === "attendre") return "attendu";
      const f = cadres.get(a.entree.ref.match(/^(e|c\d+-)/)[1]);
      // jbAgir est injectée seule, comme par chrome.scripting
      const r = await f.evaluate(`(${jbAgir.toString()})(${[a.nom, a.entree, fichiers[a.entree.fichier] || null, SANS_ROBOT.source].map((x) => JSON.stringify(x)).join(",")})`);
      if (a.nom === "cliquer") await onglet.waitForTimeout(800);
      return r;
    },
    attendre: (ms) => new Promise((ok) => setTimeout(ok, 50)),
    async fermer() { await onglet.close(); },
  };
const form = (extra, js) => `<meta charset=utf-8><h1>Chef de projet</h1>${extra}
<form id=f><label>Prénom * <input id=p></label><label>E-mail * <input id=m type=email></label><label>Téléphone * <input id=t type=tel></label>
<label>Message <textarea id=msg></textarea></label><button type=button id=b>Envoyer ma candidature</button></form><p id=r></p><div id=apres></div><script>${js}</script>`;
async function jouer(nom, h, claude) {
  html = h; recu = []; const vus = [];
  const S = await serveur("https://jobs.acme.fr/offre", fauxClaude((t) => { vus.push(t); return claude(t); }));
  const fin = await faireCandidature(async (route, corps) => S.appel(route, corps), nav);
  const etat = S.fiche().envoi.etat, ok = recu.length === 1 && etat === (/^B/.test(nom) ? "parti" : "pas_sur"); if (!ok) faux++;
  console.log((ok ? "✓ " : "✗ ") + nom, "| reçus", recu.length, etat, vus.length + " appels");
  S.fermer();
}
const stop = () => rep(tu("terminer", { resultat: "bloquee", action: "site", raison: "je ne peux pas" }));
const rempl = (t, tel) => [tu("remplir", { ref: ligne(t, /^Prénom/).ref, texte: "Marie" }), tu("remplir", { ref: ligne(t, /^E-mail/).ref, texte: "marie@example.com" }), ...(tel ? [tu("remplir", { ref: ligne(t, /^Téléphone/).ref, texte: "0600000000" })] : [])];
const clic = (t, re = /Envoyer ma candidature/) => tu("cliquer", { ref: ligne(t, re).ref });
const videPar = (t) => !ligne(t, /^Prénom/).valeur;
for (uneLigne of [false, true]) {
console.log(uneLigne ? "Page lue sur une ligne (ancienne extension)" : "Page lue avec ses lignes");
for (const [legende, titre] of [["<p>* Champs obligatoires</p>", "A. succès muet, formulaire vidé, légende « * Champs obligatoires »"], ["", "A0. témoin sans légende"]])
await jouer(titre, form(legende, `b.onclick=()=>{fetch("/envoi",{method:"POST",body:p.value+m.value+t.value});f.reset();apres.innerText="Offres similaires : Chef de produit, Lyon"}`),
  (t) => ligne(t, /^Prénom/) && videPar(t) ? rep(...rempl(t, true), clic(t)) : stop());
for (const [mention, titre] of [["<p>Seules les candidatures complètes seront prises en compte.</p>", "B. champ oublié puis corrigé, mention « prises en compte »"], ["", "B0. témoin sans la mention"]]) {
  let n = 0;
  await jouer(titre, form(mention, `b.onclick=()=>{if(!t.value){r.innerText="Veuillez renseigner votre téléphone.";return}fetch("/envoi",{method:"POST",body:t.value});f.outerHTML="<h2>Merci pour votre candidature</h2>";r.innerText=""}`),
    (x) => { if (/Merci pour votre candidature/.test(x)) return rep(tu("terminer", { resultat: "envoyee", action: "aucune", raison: "ok" })); n++; if (n === 1) return rep(...rempl(x, false), clic(x)); const tel = ligne(x, /^Téléphone/); if (tel.valeur) return rep(clic(x)); if (n < 6) return rep(tu("remplir", { ref: ligne(x, /^Téléphone/).ref, texte: "0600000000" }), clic(x)); return stop(); });
}
await jouer("C. brouillon enregistré, envoi définitif jamais fait", form("", `b.textContent="Valider";b.onclick=()=>{f.outerHTML='<p>Votre candidature a bien été enregistrée en brouillon.</p><p>Dernière étape : relisez puis envoyez-la.</p><button id=fin>Envoyer définitivement</button>';document.getElementById("fin").onclick=()=>fetch("/envoi",{method:"POST",body:"final"})}`),
  (t) => ligne(t, /^Prénom/) ? rep(...rempl(t, true), clic(t, /^Valider$/)) : ligne(t, /Envoyer définitivement/) ? rep(clic(t, /Envoyer définitivement/)) : stop());
// tour 15 : offre longue, la réponse du site est au-delà de l'extrait (l'ancienne extension ne la voit pas)
if (!uneLigne) {
  const LONG = Array.from({ length: 30 }, (_, i) => `<p>Mission ${i + 1} : vous pilotez les projets de l'équipe, animez les réunions de suivi et rendez compte à la direction des opérations.</p>`).join("");
  await jouer("B2. offre longue, numéro refusé en bas de page, puis corrigé, succès dans un simple texte", form(LONG, `b.onclick=()=>{if(!t.value){r.innerText="Le numéro n'est pas reconnu.";return}fetch("/envoi",{method:"POST",body:t.value});f.outerHTML="<div>Votre candidature a bien été envoyée.</div>";r.innerText=""}`),
    (x) => { if (/a bien été envoyée/.test(x)) return rep(tu("terminer", { resultat: "envoyee", action: "aucune", raison: "ok" })); const tel = ligne(x, /^Téléphone/); if (!ligne(x, /^Prénom/).valeur) return rep(...rempl(x, false), clic(x)); return /pas reconnu/.test(x) && !tel.valeur ? rep(tu("remplir", { ref: tel.ref, texte: "0600000000" }), clic(x)) : stop(); });
}
}
await br.close(); console.log(faux ? faux + " faux" : "Tous les envois par Chrome : juste"); process.exit(faux ? 1 : 0);
