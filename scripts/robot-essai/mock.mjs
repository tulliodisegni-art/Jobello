// Essai local du robot Jobolino : faux Supabase (PostgREST + auth), faux Claude, faux site d'offre.
import http from "node:http";
import crypto from "node:crypto";

const PORT = 54321, BASE = `http://127.0.0.1:${PORT}`;
const sha = (t) => crypto.createHash("sha256").update(t).digest("hex");
export const JETON = "jbr_" + "a1".repeat(24);
const UID = "11111111-2222-3333-4444-555555555555";
const db = {
  robot_config: [{ id: 1, anthropic_key: "sk-ant-test", actif: true, ouvert: false, plafond_mois_usd: 50, stripe_prix: null }],
  robot_abonnements: [{ owner: UID, formule: "coach_plus_20", etat: "actif", incluses: 20, recharges: 0, periode_debut: new Date(Date.now() - 5 * 864e5).toISOString() }],
  robot_jetons: [{ owner: UID, empreinte: sha(JETON), cree: new Date().toISOString(), vu: null }],
  robot_envois: [], robot_usage: [], robot_stripe_evenements: [],
  docs: [
    { owner: UID, path: "candidatures/c1", col: "candidatures", data: { id: "c1", statut: "a_envoyer", entreprise: "Acme Méca", poste: "Ingénieur conception", envoi: { statut: "valide" }, historique: [] } },
    { owner: UID, path: "candidatures/c2", col: "candidatures", data: { id: "c2", statut: "a_envoyer", entreprise: "Bêta Indus", poste: "Ingénieur études", historique: [] } },
    { owner: UID, path: "robot/consignes", col: "robot", data: { liste: [
      { id: "c1", lien: `${BASE}/site/offre`, entreprise: "Acme Méca", poste: "Ingénieur conception", consigne: "Informations du candidat :\n- Prénom : Camille\n- Nom : Martin\n- E-mail : camille@example.org\n- Téléphone : 0600000000\n- Disponibilité : Sous 1 mois", fichiers: [{ type: "cv", nom: "CV Camille Martin.pdf", url: `${BASE}/site/cv.pdf` }, { type: "lettre", nom: "Lettre Camille Martin.pdf", url: `${BASE}/site/lettre.pdf` }], mode: "envoi" },
      { id: "c2", lien: `${BASE}/site/offre`, entreprise: "Bêta Indus", poste: "Ingénieur études", consigne: "Informations du candidat :\n- Prénom : Camille", fichiers: [{ type: "cv", nom: "CV.pdf", url: `${BASE}/site/cv.pdf` }], mode: "test" },
    ] } },
  ],
};
export const journal = { claude: [], recu: [], erreurs: [] };
let seq = 1;

function filtre(rows, q) {
  for (const [k, v] of q) {
    if (["select", "on_conflict", "order", "limit"].includes(k)) continue;
    const [op, ...rest] = v.split("."), val = decodeURIComponent(rest.join("."));
    rows = rows.filter((r) => op === "eq" ? String(r[k]) === val : op === "gte" ? String(r[k]) >= val : true);
  }
  return rows;
}
const proj = (rows, sel) => !sel || sel === "*" ? rows : rows.map((r) => Object.fromEntries(sel.split(",").map((c) => [c, r[c]])));

function rest(req, res, url, body) {
  const table = url.pathname.replace("/rest/v1/", ""), q = [...url.searchParams];
  if (table.startsWith("rpc/")) {
    const fn = table.slice(4);
    if (fn === "robot_cout_mois") return send(res, 200, db.robot_usage.reduce((s, u) => s + u.cout_usd, 0));
    return send(res, 404, { message: "rpc inconnu " + fn });
  }
  const T = db[table]; if (!T) return send(res, 404, { message: "table " + table });
  const pref = req.headers.prefer || "";
  if (req.method === "GET") return send(res, 200, proj(filtre(T, q), url.searchParams.get("select")));
  if (req.method === "POST") {
    const rows = JSON.parse(body), conflit = url.searchParams.get("on_conflict"), out = [];
    for (const r of rows) {
      if (table === "robot_envois") Object.assign(r, { id: seq++, debut: new Date().toISOString(), etapes: 0, cout_usd: 0 }, r);
      if (table === "robot_usage") r.le = new Date().toISOString();
      const cles = conflit ? conflit.split(",") : null, ex = cles && T.find((x) => cles.every((c) => x[c] === r[c]));
      if (ex) { if (!/ignore-duplicates/.test(pref)) Object.assign(ex, r); out.push(ex); } else { T.push(r); out.push(r); }
    }
    return send(res, 201, /representation/.test(pref) ? out : null);
  }
  if (req.method === "PATCH") { const p = JSON.parse(body); for (const r of filtre(T, q)) Object.assign(r, p); return send(res, 204, null); }
  if (req.method === "DELETE") { const del = new Set(filtre(T, q)); db[table] = T.filter((r) => !del.has(r)); return send(res, 204, null); }
}
function send(res, code, o) { res.writeHead(code, { "content-type": "application/json" }); res.end(o === null ? "" : JSON.stringify(o)); }

// Faux Claude : navigue comme le ferait le modèle, à partir de la page décrite
function claude(body) {
  const b = JSON.parse(body); journal.claude.push(b);
  const usage = { input_tokens: 1200, output_tokens: 250, cache_read_input_tokens: 2500, cache_creation_input_tokens: 0 };
  const rep = (texte) => ({ id: "msg_x", type: "message", role: "assistant", model: b.model, content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: texte }], stop_reason: "end_turn", usage });
  if (/opus/.test(b.model)) return rep("Votre bureau d'études conçoit des sous-ensembles mécaniques que j'aimerais faire progresser, de la conception sous SolidWorks jusqu'à la mise en plan.");
  const page = b.messages[0].content;
  const L = page.split("\n"), A = [];
  const ch = L.filter((l) => /^\[\d+:\d+\] /.test(l) && !/^\[\d+:\d+\] «/.test(l));
  const bt = L.filter((l) => /^\[\d+:\d+\] «/.test(l));
  const ref = (l) => l.match(/^\[([^\]]+)\]/)[1];
  const btn = (re) => { const x = bt.find((l) => re.test(l)); return x && ref(x); };
  if (/Merci, votre candidature/.test(page)) return rep(JSON.stringify({ etat: "envoyee", blocage: "", raison: "", actions: [] }));
  if (!ch.length) { const p = btn(/Postuler/); return rep(JSON.stringify(p ? { etat: "continuer", blocage: "", raison: "", actions: [{ type: "cliquer", ref: p, valeur: "", fichier: "", question: "" }] } : { etat: "bloque", blocage: "main", raison: "Page inconnue", actions: [] })); }
  const vide = (l) => / = ""( \(max \d+ caractères\))?$/.test(l) || / = vide/.test(l) || / = non cochée/.test(l) || /« Disponibilité ».* = "Choisir"$/.test(l);
  const V = { "Prénom": "Camille", "Nom": "Martin", "E-mail": "camille@example.org", "Téléphone": "0600000000" };
  for (const l of ch.filter(vide)) {
    const lab = (l.match(/« ([^»]*) »/) || [])[1] || "";
    const a = { type: "", ref: ref(l), valeur: "", fichier: "", question: "" };
    if (V[lab]) Object.assign(a, { type: "remplir", valeur: V[lab] });
    else if (/fichier/.test(l)) { if (/lettre/i.test(lab) && !/lettre « /.test(b.system[1].text)) continue; Object.assign(a, { type: "joindre", fichier: /lettre/i.test(lab) ? "lettre" : "cv" }); }
    else if (/Pourquoi/.test(lab)) Object.assign(a, { type: "ecrire", question: lab });
    else if (/Disponibilité/.test(lab)) Object.assign(a, { type: "choisir", valeur: "Sous 1 mois" });
    else if (/traitement de mes données/.test(lab)) a.type = "cocher";
    else continue; // newsletter : jamais
    A.push(a);
  }
  if (!A.length) { const s = btn(/Envoyer ma candidature/); A.push({ type: "cliquer", ref: s, valeur: "", fichier: "", question: "" }); }
  return rep(JSON.stringify({ etat: "continuer", blocage: "", raison: "", actions: A }));
}

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const pages = {
  "/site/app/": `<!doctype html><meta charset=utf-8><title>Jobolino (essai)</title><p>Jobolino prépare…</p>
    <script>setTimeout(() => window.postMessage({ source: "jobolino-app", type: "robot-pret", n: 1 }, location.origin), 800);</script>`,
  "/site/offre": `<!doctype html><meta charset=utf-8><title>Ingénieur conception - Acme</title><h1>Ingénieur conception H/F</h1><p>Acme Méca conçoit des réducteurs.</p><a href="/site/form" class="btn">Postuler</a> <a href="/site/autre">Voir d'autres offres</a>`,
  "/site/form": `<!doctype html><meta charset=utf-8><title>Candidature - Acme</title><h1>Votre candidature</h1>
    <form id="f"><label>Prénom <input name="prenom" required></label><label>Nom <input name="nom" required></label>
    <label for="em">E-mail</label><input id="em" name="email" type="email" required><label>Téléphone <input name="tel"></label>
    <label>Disponibilité <select name="dispo"><option>Choisir</option><option>Immédiate</option><option>Sous 1 mois</option></select></label>
    <label>CV <input type="file" name="cv" accept=".pdf" required></label><label>Lettre de motivation <input type="file" name="lettre"></label>
    <label>Pourquoi souhaitez-vous nous rejoindre ? <textarea name="motivation" maxlength="1000"></textarea></label>
    <label><input type="checkbox" name="consent" required> J'accepte le traitement de mes données pour cette candidature</label>
    <label><input type="checkbox" name="news"> Je veux recevoir la newsletter</label>
    <button type="submit">Envoyer ma candidature</button></form>
    <script>document.getElementById("f").addEventListener("submit", async (e) => { e.preventDefault(); const f = e.target;
      const o = { prenom: f.prenom.value, nom: f.nom.value, email: f.email.value, tel: f.tel.value, dispo: f.dispo.value, cv: f.cv.files[0]?.name, cvTaille: f.cv.files[0]?.size, lettre: f.lettre.files[0]?.name, motivation: f.motivation.value, consent: f.consent.checked, news: f.news.checked };
      await fetch("/site/recu", { method: "POST", body: JSON.stringify(o) }); location.href = "/site/merci"; });</script>`,
  "/site/merci": `<!doctype html><meta charset=utf-8><title>Merci</title><h1>Merci, votre candidature a bien été envoyée.</h1>`,
};

export function demarrer() {
  return new Promise((ok) => http.createServer((req, res) => {
    let body = ""; req.on("data", (d) => (body += d)); req.on("end", () => {
      const url = new URL(req.url, BASE);
      try {
        if (url.pathname.startsWith("/rest/v1/")) return rest(req, res, url, body);
        if (url.pathname === "/auth/v1/user") return send(res, 401, { msg: "pas de session" });
        if (url.pathname === "/v1/messages") {
          if (req.headers["anthropic-version"] !== "2026-10-21") journal.erreurs.push("anthropic-version manquante");
          return send(res, 200, claude(body));
        }
        if (url.pathname.startsWith("/v1/subscriptions/")) {
          const now = Math.floor(Date.now() / 1000);
          return send(res, 200, { id: url.pathname.split("/").pop(), status: "active", customer: "cus_1", cancel_at_period_end: false, pause_collection: null,
            items: { data: [{ id: "si_1", price: { id: "price_40" } }] }, metadata: { owner: UID, formule: "coach_plus_40" }, current_period_start: now - 60, current_period_end: now + 30 * 86400 });
        }
        if (url.pathname === "/site/recu") { journal.recu.push(JSON.parse(body)); return send(res, 200, { ok: true }); }
        if (/\/site\/(cv|lettre)\.pdf$/.test(url.pathname)) { res.writeHead(200, { "content-type": "application/pdf" }); return res.end(PDF); }
        const p = pages[url.pathname]; if (p) { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(p); }
        res.writeHead(404); res.end("introuvable");
      } catch (e) { journal.erreurs.push(String(e)); send(res, 500, { message: String(e) }); }
    });
  }).listen(PORT, "127.0.0.1", ok));
}
export { db, UID };
