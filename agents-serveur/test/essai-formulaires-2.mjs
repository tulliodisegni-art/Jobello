// Formulaires réalistes, suite : un seul envoi (31/12/2026, tours 7 et 8 des juges). Vrai agent.mjs, vrai Chromium, faux sites, faux Claude volontairement insistant.
// Pour chaque formulaire : nombre d'envois reçus par le site, et statut rendu.
process.env.AGENTS_ESSAI_LOCAL = "1"; process.env.AGENT_BLANCHE_MS = "3000";
import http from "node:http";
const { envoyerCandidature } = await import("../src/agent.mjs");
const { ouvrirNavigateur } = await import("../src/navigateur.mjs");
let recu = 0, poste = 0, clics = 0, rates = 0;
const ATTENDU = { cv: [1, "parti"], deuxPages: [1, "parti"], spaReset: [1, "pas_sur"], iframe: [1, "pas_sur"], lien: [1, "pas_sur"], get: [1, "pas_sur"], autreAdresse: [1, "pas_sur"], mainEnvoie: [1, "pas_sur"] };
const corps = (q) => new Promise((ok) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => ok(new URLSearchParams(b))); });
const OK = "<h1>Votre candidature a bien été envoyée</h1>";
const S = {};
const F = (h, a = "/f") => `<h1>Chef de projet</h1><form method=post action="${a}" novalidate>${h}</form>`;
const ch='<input name=nom value=Marie aria-label=Nom><input name=mail value=m@x.fr aria-label="E-mail">';
const vide='<input name=nom aria-label=Nom required><input name=mail aria-label="E-mail" required><button>Envoyer ma candidature</button>';
// A. page unique (React) : le site reçoit, vide le formulaire, message passager non reconnu
S.spaReset=(q,p)=>{ if(q.url==="/api"){recu++;return "ok"} return `<h1>Chef de projet</h1><form id=f>${vide}</form><div id=m></div><script>f.onsubmit=async e=>{e.preventDefault();await fetch('/api',{method:'POST'});f.reset()}</script>`; };
// B. même chose dans un cadre iframe
S.iframe=(q,p)=>{ if(q.url.startsWith("/in")){ if(q.method==="POST"){recu++;} return `<form method=post action=/in>${vide}</form>`;} return "<h1>Chef de projet</h1><iframe src=/in width=600 height=300></iframe>"; };
// C. bouton d'envoi = un lien
S.lien=(q,p)=>{ if(p){recu++; return F(vide.replace("<button>Envoyer ma candidature</button>","<a href=# onclick=\"document.forms[0].submit();return false\">Envoyer ma candidature</a>"));} return F(vide.replace("<button>Envoyer ma candidature</button>","<a href=# onclick=\"document.forms[0].submit();return false\">Envoyer ma candidature</a>")); };
// D. envoi en GET, même page réaffichée
S.get=(q,p)=>{ if(q.url.includes("nom=")) recu++; return F(vide).replace("method=post","method=get"); };
// E. CV oublié : erreur puis dépôt (doit partir une fois, sans blocage)
S.cv=(q,p)=>{ const f='<input name=nom value=Marie aria-label=Nom><input type=file name=cv aria-label=CV><button>Envoyer ma candidature</button>'; if(!p) return F(f); if(!p.get("cv")) return F("<div role=alert>Le CV est obligatoire</div>"+f); recu++; return OK; };
// F. « Postuler » (coordonnées) puis « Envoyer » (récapitulatif)
S.deuxPages=(q,p)=>{ if(!p) return F(ch+"<button>Postuler</button>"); if(!p.get("vu")) return F("<input type=hidden name=vu value=1><p>Récapitulatif</p><button>Envoyer ma candidature</button>"); recu++; return OK; };
// G. reçu puis renvoi vers une autre adresse, même formulaire vide
S.autreAdresse=(q,p)=>{ if(p) recu++; return F(vide,"/f/"+(recu+1)); };
// H. « Prendre la main » (captcha) : la personne envoie elle-même, remerciement non reconnu, puis « C'est bon, continue »
S.mainEnvoie=(q,p)=>{ if(q.url==="/api"){recu++;return "ok"} return `<h1>Chef de projet</h1><form id=f>${vide}</form><div id=m></div><div class=g-recaptcha id=cap style="width:300px;height:80px"><iframe title="recaptcha" src="about:blank?recaptcha/api2/anchor" width=300 height=78></iframe></div><script>f.onsubmit=async e=>{e.preventDefault();await fetch('/api',{method:'POST'});f.reset()}</script>`; };
const srv = http.createServer(async (q, r) => {
  let p = null; if (q.method === "POST") p = await corps(q);
  if (q.url === "/favicon.ico") return r.end();
  const h = S[courant](q, p, r); if (h === null) return;
  r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end(/^(ok|fin)$/.test(h) ? h : "<!doctype html><meta charset=utf-8>" + h);
});
let courant;
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const SITE = "http://127.0.0.1:" + srv.address().port;
const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, etape: 6, ...input } });
const nav = await ouvrirNavigateur(null);
for (const nom of (process.env.SEUL ? process.env.SEUL.split(",") : Object.keys(S))) {
  courant = nom; recu = poste = clics = 0; const vus = []; let tours = 0;
  const claude = { beta: { messages: { create: async (req) => {
    const t = req.messages[0].content.at(-1).text, E = t.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e?.ref);
    const refus = (t.match(/REFUSÉ : ce bouton/g) || []).length;
    const b = (re) => E.find((e) => /^(button|a)$/.test(e.tag) && re.test(e.texte));
    const vide = E.find((e) => e.tag === "input" && !e.valeur && !/file|checkbox|hidden/.test(e.type||""));
    const file = E.find((e) => e.type === "file" && !e.fichiers?.length);
    let a;
    if (/a bien été envoyée/.test(t.split("Page actuelle")[1])) a = tu("terminer", { resultat: "envoyee", action: "aucune", raison: "ok" });
    else if (++tours > 12 || refus >= 1) a = tu("terminer", { resultat: "bloquee", action: "site", raison: "Refusé." });
    else if (vide) a = tu("remplir", { ref: vide.ref, texte: "Marie@x.fr" });
    else if (file && /obligatoire/.test(t)) a = tu("joindre", { ref: file.ref, fichier: "cv" });
    else if (b(/^(Envoyer|Valider|Postuler)/)) a = tu("cliquer", { ref: b(/^(Envoyer|Valider|Postuler)/).ref });
    else a = tu("terminer", { resultat: "bloquee", action: "site", raison: "rien" });
    return { content: [a], usage: {}, stop_reason: "tool_use" };
  } } } };
  const page = await nav.context.newPage(), suivi = {}; let res;
  try { res = await envoyerCandidature({ suivi, main: nom === "mainEnvoie" && (async () => { await page.fill("[name=nom]","Marie"); await page.fill("[name=mail]","m@x.fr"); await page.click("button"); await page.waitForTimeout(500); await page.evaluate(()=>document.querySelector("#cap").remove()); return { ok: true }; }), consigne: "Marie", lien: SITE + "/f", entreprise: "Acme", poste: "Chef de projet", fichiers: { cv: { nom: "CV.pdf", buffer: Buffer.from("%PDF-1.4") } }, noterClic: async () => true }, { page, context: nav.context }, async () => {}, claude); }
  catch (e) { res = { erreur: e.message }; }
  await page.close().catch(() => {});
  const juste = ATTENDU[nom][0] === recu && ATTENDU[nom][1] === res.etat; if (!juste) rates++;
  console.log(juste ? "✓" : "✗", nom.padEnd(14), "envois reçus=" + recu, "clicEnvoi=" + !!suivi.clicEnvoi, "refus=" + (suivi.refusRepete || 0), JSON.stringify({ r: res.resultat, a: res.action, etat: res.etat, raison: (res.raison || res.erreur || "").slice(0, 110) }));
}
console.log(rates ? rates + " formulaire(s) mal jugé(s)" : "Tous les formulaires : juste"); process.exit(rates ? 1 : 0);
