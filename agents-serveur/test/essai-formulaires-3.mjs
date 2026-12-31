// Clic d'envoi, 3e série (tour 12, 31/12/2026) : le site vide son formulaire après un envoi réussi, ou refuse avec ses propres mots.
// L'agent (faux Claude insistant) re-remplit et reclique : le site ne doit recevoir la candidature qu'une fois, jamais zéro.
process.env.AGENTS_ESSAI_LOCAL = "1"; process.env.AGENT_BLANCHE_MS = "3000";
import http from "node:http";
const { envoyerCandidature } = await import("../src/agent.mjs");
const { ouvrirNavigateur } = await import("../src/navigateur.mjs");
let recu = 0;
const corps = (q) => new Promise((ok) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => ok(new URLSearchParams(b))); });
const OK = "<h1>Votre candidature a bien été envoyée</h1>";
const S = {};
const F = (h) => `<h1>Chef de projet</h1><form method=post action=/f novalidate>${h}</form>`;
const BTN = "<button>Envoyer ma candidature</button>";
const champs = '<label>Nom <input name=nom required></label><label>E-mail <input name=mail type=email required></label>';
// SPA : le site reçoit (POST /api), vide le formulaire ; msg = ce qu'il affiche ensuite
const spa = (h, apres = "", extra = "") => (q) => { if (q.url === "/api") { recu++; return "ok"; } return `<h1>Chef de projet</h1><form id=f novalidate>${h}${BTN}</form><div id=m></div>${extra}<script>f.onsubmit=async e=>{e.preventDefault();await fetch('/api',{method:'POST',body:'x'});f.reset();${apres}}</script>`; };
S.temoin = spa(champs);
// 1. formulaire maison : pied de page « alerte emploi » avec un e-mail obligatoire
S.alertePied = spa(champs, "", '<footer><form onsubmit="return false"><label>Recevoir les offres par e-mail <input type=email name=alerte required></label><button>M\'abonner</button></form></footer>');
// 2. compteur de caractères dans le libellé du message (remis à zéro après l'envoi)
S.compteur = spa(champs + '<label>Message <span id=c>0</span>/1000 <textarea name=msg required oninput="c.textContent=this.value.length"></textarea></label>', "c.textContent=0");
// 3. succès affiché avec une phrase non « merci » qui demande de vérifier ses e-mails
S.verifMail = spa(champs, "m.textContent='Candidature prise en compte. Vérifiez votre boîte mail.'");
// 4. après le succès, un champ facultatif « Comment nous avez-vous connu ? » apparaît sous le formulaire vidé
S.champApres = spa(champs, "m.innerHTML='<label>Comment nous avez-vous connu ? <input name=source></label>'");
// Refus à tort : validation côté serveur (Rails / Teamtailor), rien n'est enregistré au 1er envoi
const rails = (msg, bon, ajout) => (q, p) => { if (!p) return F(champs + ajout + BTN); if (bon(p)) { recu++; return OK; } return F(`<div role=alert>${msg}</div>` + champs.replace("name=nom", `name=nom value="${p.get("nom") || ""}"`).replace("name=mail", `name=mail value="${p.get("mail") || ""}"`) + ajout + BTN); };
const rgpd = '<label><input type=checkbox name=rgpd> J\'autorise le traitement de mes données</label>';
S.railsAccepte = rails("Consentement doit être accepté(e)", (p) => p.get("rgpd"), rgpd);
S.railsRempli = rails("Téléphone doit être rempli(e)", (p) => p.get("tel"), '<label>Téléphone <input name=tel></label>');
S.tropLong = rails("Message est trop long (pas plus de 5 caractères)", (p) => (p.get("msg") || "").length <= 5, '<label>Message <textarea name=msg></textarea></label>');
S.blank = rails("Phone can't be blank", (p) => p.get("tel"), '<label>Phone <input name=tel></label>');
const srv = http.createServer(async (q, r) => {
  let p = null; if (q.method === "POST") p = await corps(q);
  if (q.url === "/favicon.ico") return r.end();
  const h = S[courant](q, p, r);
  r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end(h === "ok" ? h : "<!doctype html><meta charset=utf-8>" + h);
});
// tour 13 : succès affiché 3 s pendant que l'agent réfléchit, puis tout est vidé et chaque champ est dit obligatoire ; légende « * Champ obligatoire »
S.resetErreurs = spa(champs.replaceAll(" required", ""), "m.textContent='Candidature envoyée, merci !';setTimeout(()=>{m.textContent='Ce champ est obligatoire'},3000)");
S.muetErreurs = spa(champs.replaceAll(" required", ""), "m.innerHTML='<p>Ce champ est obligatoire</p><p>Ce champ est obligatoire</p>'");
S.railsLegende = (q, p) => { if (p?.get("tel")) { recu++; return OK; } return F(`<p>* Champ obligatoire</p><label>Nom * <input name=nom value="${p?.get("nom") || ""}"></label><label>Téléphone * <input name=tel></label>${p ? "<div>Champ obligatoire</div>" : ""}` + BTN); };
let courant, faux = 0;
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const SITE = "http://127.0.0.1:" + srv.address().port;
const tu = (name, input) => ({ type: "tool_use", id: "t" + Math.random(), name, input: { journal: name, etape: 6, ...input } });
const nav = await ouvrirNavigateur(null);
for (const nom of (process.env.SEUL ? process.env.SEUL.split(",") : Object.keys(S))) {
  courant = nom; recu = 0; let tours = 0;
  const claude = { beta: { messages: { create: async (req) => {
    const t = req.messages[0].content.at(-1).text, E = t.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e?.ref);
    const page = t.split("Page actuelle")[1];
    const vide = E.find((e) => /input|textarea/.test(e.tag) && !e.valeur && !/file|checkbox|hidden/.test(e.type || "") && !/abonn|offres par|connu/i.test(e.label || "") && !/alerte|source/.test(e.nom || "") && (!/Phone|Téléphone/.test(e.label || "") || /role|rempli|blank/.test(page) || page.split("Champ obligatoire").length > 2) );
    const nc = E.find((e) => e.type === "checkbox" && !e.coche);
    const long = E.find((e) => e.tag === "textarea" && (e.valeur || "").length > 5);
    let a;
    if (/a bien été envoyée|la candidature est envoyée/.test(t)) a = tu("terminer", { resultat: "envoyee", action: "aucune", raison: "ok" });
    else if (++tours > 12 || /REFUSÉ : ce bouton/.test(t)) a = tu("terminer", { resultat: "bloquee", action: "site", raison: "Refusé." });
    else if (vide) a = tu("remplir", { ref: vide.ref, texte: /mail/i.test(vide.label || "") ? "marie@x.fr" : "Bonjour Marie" });
    else if (nc && /doit être accepté/.test(page)) a = tu("cocher", { ref: nc.ref, coche: true });
    else if (long && /trop long/.test(page)) a = tu("remplir", { ref: long.ref, texte: "Salut" });
    else a = tu("cliquer", { ref: E.find((e) => e.tag === "button" && /^Envoyer/.test(e.texte)).ref });
    return { content: [a], usage: {}, stop_reason: "tool_use" };
  } } } };
  const page = await nav.context.newPage(), suivi = {}; let res;
  try { res = await envoyerCandidature({ suivi, consigne: "Marie", lien: SITE + "/f", entreprise: "Acme", poste: "Chef de projet", fichiers: {}, noterClic: async () => true }, { page, context: nav.context }, async () => {}, claude); }
  catch (e) { res = { erreur: e.message }; }
  await page.close().catch(() => {});
  const attendu = /^(rails|tropLong|blank|resetErreurs)/.test(nom) ? "parti" : "pas_sur", ok = recu === 1 && res.etat === attendu; if (!ok) faux++;
  console.log((ok ? "✓ " : "✗ ") + nom.padEnd(14), "envois reçus=" + recu, res.etat, (res.raison || res.erreur || "").slice(0, 90));
}
await nav.browser.close(); srv.close(); srv.closeAllConnections();
console.log(faux ? faux + " faux" : "Tous les formulaires : juste");
process.exit(faux ? 1 : 0);
