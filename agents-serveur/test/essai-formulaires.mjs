// Formulaires réalistes : un seul envoi (31/12/2026, tours 7 et 8 des juges). Vrai agent.mjs, vrai Chromium, faux sites, faux Claude volontairement insistant.
// Pour chaque formulaire : nombre d'envois reçus par le site, et statut rendu.
process.env.AGENTS_ESSAI_LOCAL = "1"; process.env.AGENT_BLANCHE_MS = "3000";
import http from "node:http";
const { envoyerCandidature } = await import("../src/agent.mjs");
const { ouvrirNavigateur } = await import("../src/navigateur.mjs");
let recu = 0, poste = 0, clics = 0, rates = 0;
const ATTENDU = { caseOubliee: [1, "parti"], boutonAccepte: [1, "parti"], cvEnCours: [1, "parti"], recap: [1, "parti"], etapes: [1, "parti"], confirmer: [1, "parti"], cookies: [1, "parti"], recapEnvoyer: [1, "parti"], etapesRempli: [1, "parti"], captcha: [1, "parti"], troisPost: [1, "parti"], redirige: [1, "pas_sur"], autreBouton: [1, "pas_sur"], autreBouton2: [1, "pas_sur"], videErreur: [2, "pas_sur"] /* le site écrit lui-même « veuillez réessayer » : une reprise */ };
const corps = (q) => new Promise((ok) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => ok(new URLSearchParams(b))); });
const OK = "<h1>Votre candidature a bien été envoyée</h1>";
const S = {};
const F = (h, a = "/f") => `<h1>Chef de projet</h1><form method=post action="${a}" novalidate>${h}</form>`;
// 1. erreur serveur, vraie case oubliée
const case_ = '<label><input type=checkbox name=cgu required> J\'accepte les conditions</label><button>Envoyer</button>';
S.caseOubliee = (q, p) => { if (!p) return F('<input name=nom value=Marie aria-label=Nom>' + case_); if (!p.get("cgu")) return F("<div role=alert>Cochez la case</div><input name=nom value=Marie aria-label=Nom>" + case_); recu++; return OK; };
// 2. interrupteur fait d'un bouton (pas une case)
const tog = '<input name=nom value=Marie aria-label=Nom><input type=hidden name=cgu id=c><button type=button aria-pressed=false onclick="c.value=1;this.setAttribute(\'aria-pressed\',true)">J\'accepte les conditions d\'utilisation</button><button>Envoyer ma candidature</button>';
S.boutonAccepte = (q, p) => { if (!p) return F(tog); if (!p.get("cgu")) return F("<div role=alert>Veuillez accepter les conditions</div>" + tog); recu++; return OK; };
// 3. CV encore en analyse au 1er clic (appel réseau), le bouton se réactive
S.cvEnCours = (q, p) => { if (q.url === "/analyse") return "ok"; if (p) { recu++; return OK; } return `<h1>Chef de projet</h1><form method=post action=/f id=f><input name=nom value=Marie aria-label=Nom><button>Envoyer ma candidature</button></form><div role=alert id=m></div><script>let n=0;f.onsubmit=e=>{if(!n++){e.preventDefault();fetch('/analyse',{method:'POST'});m.textContent='Votre CV est encore en cours d\\'analyse, patientez puis réessayez.'}}</script>`; };
// 4. récapitulatif avec les mêmes champs (vérifiez puis renvoyez), même bouton
const ch = '<input name=nom value=Marie aria-label=Nom><input name=mail value=m@x.fr aria-label="E-mail">';
S.recap = (q, p) => { if (!p) return F(ch + "<button>Valider ma candidature</button>"); if (!p.get("vu")) return F("<p>Vérifiez vos informations puis validez.</p><input type=hidden name=vu value=1>" + ch + "<button>Valider ma candidature</button>"); recu++; return OK; };
// 5. étapes d'une seule page : sections déjà préremplies, même bouton « Valider »
S.etapes = (q, p) => { if (q.url === "/s") { poste++; if (poste >= 3) { recu++; return "fin"; } return "ok"; }
  return `<h1>Chef de projet</h1>${["Identité", "Parcours", "Disponibilité"].map((t, i) => `<section id=s${i} ${i ? "hidden" : ""}><h2>${t}</h2><input aria-label="${t}" value="rempli"></section>`).join("")}<button id=b>Valider</button><div id=m></div><script>let i=0;b.onclick=async()=>{const r=await(await fetch('/s',{method:'POST'})).text();if(r=='fin'){document.body.innerHTML='${OK}'}else{document.getElementById('s'+(++i)).hidden=false}}</script>`; };
// 6. fenêtre « Confirmer l'envoi »
S.confirmer = (q, p) => { if (p) { recu++; return OK; } return `<h1>Chef de projet</h1><input aria-label=Nom value=Marie><button id=b>Envoyer</button><form method=post action=/f id=d hidden><p>Confirmer l'envoi ?</p><button>Confirmer</button></form><script>b.onclick=()=>{fetch('/stat',{method:'POST'});d.hidden=false}</script>`; };
// 7. le site a tout reçu, redirige vers ?ok=1 : même formulaire prérempli, message inconnu
S.redirige = (q, p, res) => { if (p) { recu++; res.writeHead(303, { location: "/f?ok=1" }); res.end(); return null; } return (q.url.includes("ok=1") ? "<p>C'est dans la boîte !</p>" : "") + F(ch + "<button>Envoyer ma candidature</button>"); };
// 8. reçu, page rechargée champs vidés, message d'erreur
const vide = '<input name=nom aria-label=Nom required><button>Envoyer ma candidature</button>';
S.videErreur = (q, p) => { if (!p) return F(vide); recu++; return F("<div role=alert>Une erreur est survenue, veuillez réessayer.</div>" + vide); };
// 9. bandeau cookies par-dessus le bouton
S.cookies = (q, p) => { if (p) { recu++; return OK; } return F(ch + "<button>Envoyer ma candidature</button>") + `<div id=k style="position:fixed;inset:0;background:#fff8">Cookies <button type=button onclick="k.remove()">Tout accepter</button></div>`; };
// 10. reçu, même formulaire réaffiché sans message ; un autre bouton sur la page
S.autreBouton = (q, p) => { if (p) recu++; return F(ch + "<button>Envoyer ma candidature</button>") + "<button type=button>En savoir plus</button>"; };
S.recapEnvoyer = (q, p) => { if (!p) return F(ch + "<button>Envoyer ma candidature</button>"); if (!p.get("vu")) return F("<p>Vérifiez vos informations puis confirmez.</p><input type=hidden name=vu value=1>" + ch + "<button>Envoyer ma candidature</button>"); recu++; return OK; };
S.etapesRempli = (q, p) => S.etapes(q, p).replace('aria-label="Identité" value="rempli"', 'aria-label="Identité" required');
S.autreBouton2 = (q, p) => S.autreBouton(q, p);
const bot = '<label><input type=checkbox name=robot> Je ne suis pas un robot</label>';
S.captcha = (q, p) => { if (!p) return F(ch + "<button>Envoyer ma candidature</button>"); if (!p.get("robot")) return F("<div role=alert>Prouvez que vous n'êtes pas un robot puis envoyez.</div>" + ch + bot + "<button>Envoyer ma candidature</button>"); recu++; return OK; };
S.troisPost = (q, p) => { const n = p ? +p.get("n") : 0; if (n === 3) { recu++; return OK; } const l = ["Nom", "Ville", "Disponibilité"][n]; return F(`<input type=hidden name=n value=${n + 1}><input name=v${n} aria-label="${l}" required><button>Valider</button>`) + (n === 1 ? "<script>if(!sessionStorage.r){sessionStorage.r=1;setTimeout(()=>location.reload(),500)}</script>" : ""); };
const srv = http.createServer(async (q, r) => {
  const p = q.method === "POST" && /^\/f/.test(q.url) ? await corps(q) : null;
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
    const c = (x) => tu("cliquer", { ref: x.ref }); let a;
    const b = (re) => E.find((e) => e.tag === "button" && re.test(e.texte));
    const vide = E.find((e) => e.tag === "input" && e.obligatoire && !e.valeur && e.type !== "checkbox");
    const nc = E.find((e) => e.type === "checkbox" && !e.coche);
    if (/a bien été envoyée/.test(t.split("Page actuelle")[1])) a = tu("terminer", { resultat: "envoyee", action: "aucune", raison: "ok" });
    else if (nom === "captcha" && /Prouvez/.test(t.split("Page actuelle")[1]) && E.some((e) => e.type === "checkbox" && !e.coche)) a = tu("terminer", { resultat: "bloquee", action: "captcha", raison: "Robot ?" });
    else if (++tours > 9 || refus >= 1) a = tu("terminer", { resultat: "bloquee", action: "site", raison: "Refusé." });
    else if (b(/Tout accepter/)) a = c(b(/Tout accepter/));
    else if (vide) a = tu("remplir", { ref: vide.ref, texte: "Marie" });
    else if (nc && /Cochez/.test(t)) a = tu("cocher", { ref: nc.ref, coche: true });
    else if (/Veuillez accepter/.test(t.split("Page actuelle")[1]) && !/→ cliqué.*\n?.*accepte/.test("") && !vus.includes("acc")) { vus.push("acc"); a = c(b(/J'accepte/)); }
    else if (nom === "autreBouton2" && tours === 1) a = tu("remplir", { ref: E.find((e) => e.tag === "input" && e.type !== "hidden").ref, texte: "Marie" });
    else if (nom === "autreBouton2" && tours === 3) a = c(b(/En savoir plus/));
    else if (b(/^Confirmer/)) a = c(b(/^Confirmer/));
    else a = c(b(/^(Envoyer|Valider)/));
    return { content: [a], usage: {}, stop_reason: "tool_use" };
  } } } };
  const page = await nav.context.newPage(), suivi = {}; let res;
  try { res = await envoyerCandidature({ suivi, main: nom === "captcha" && (async () => { await page.check("[name=robot]"); return { ok: true }; }), consigne: "Marie", lien: SITE + "/f", entreprise: "Acme", poste: "Chef de projet", fichiers: {}, noterClic: async () => true }, { page, context: nav.context }, async () => {}, claude); }
  catch (e) { res = { erreur: e.message }; }
  await page.close().catch(() => {});
  const juste = ATTENDU[nom][0] === recu && ATTENDU[nom][1] === res.etat; if (!juste) rates++;
  console.log(juste ? "✓" : "✗", nom.padEnd(14), "envois reçus=" + recu, "clicEnvoi=" + !!suivi.clicEnvoi, "refus=" + (suivi.refusRepete || 0), JSON.stringify({ r: res.resultat, a: res.action, etat: res.etat, raison: (res.raison || res.erreur || "").slice(0, 110) }));
}
console.log(rates ? rates + " formulaire(s) mal jugé(s)" : "Tous les formulaires : juste"); process.exit(rates ? 1 : 0);
