/* L'agent dans ce Chrome (26/12/2026). Allumé par la personne dans la fenêtre de l'extension, éteint sinon.
   Une fois par minute : une candidature attend-elle « le navigateur » (le site a refusé notre serveur) ? Si oui, elle est
   faite dans un onglet au premier plan, fermé à la fin sauf si la personne doit finir. Chrome fermé : elle attend. */
import { SERVEUR, SITES, sessionValide, rest, direPresence } from "./commun.js";
import { jbLire, jbSignaux, jbAgir, jbBandeau, jbAnnonce, SANS_ROBOT, CADRES_IGNORES } from "./page.js";
import { faireCandidature } from "./agent.js";
import { lireAnnonces } from "./annonces.js";

const ALARME = "jobolino-agent";
// toutes les 5 minutes : l'appli du téléphone ne propose de faire la candidature que si cet ordinateur ne donne plus signe de vie
const PRESENCE_MS = 5 * 60e3;
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function regler() {
  const { agent } = await chrome.storage.local.get("agent");
  if (agent) { if (!(await chrome.alarms.get(ALARME))) chrome.alarms.create(ALARME, { periodInMinutes: 1 }); }
  else await chrome.alarms.clear(ALARME);
}
chrome.runtime.onInstalled.addListener(regler);
chrome.runtime.onStartup.addListener(regler);
// la fenêtre de l'extension peut se fermer pendant la demande d'autorisation : on finit d'allumer ici
chrome.permissions.onAdded.addListener(async () => {
  const { agentVoulu } = await chrome.storage.local.get("agentVoulu");
  if (agentVoulu && (await chrome.permissions.contains(SITES))) await chrome.storage.local.set({ agent: true, presenceLe: 0 });
});
chrome.storage.onChanged.addListener((c) => { if (c.agent) regler().then(() => c.agent.newValue && tic()); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === ALARME) tic(); });
// bouton « Arrêter » du bandeau : on ferme l'onglet de l'agent, la candidature s'arrête comme si la personne l'avait fermé
let ongletAgent = null;
chrome.runtime.onMessage.addListener((m, exp) => { if (m && m.jb === "arreter" && exp.tab && exp.tab.id === ongletAgent) chrome.tabs.remove(ongletAgent).catch(() => {}); });

async function api(route, corps) {
  const s = await sessionValide();
  if (!s) throw new Error("déconnecté");
  const r = await fetch(SERVEUR + "/chrome/" + route, { method: "POST", headers: { authorization: "Bearer " + s.access_token, "content-type": "application/json" }, body: JSON.stringify(corps) });
  if (!r.ok) throw new Error("serveur " + r.status);
  return r.json();
}

/* ---------- l'onglet de travail ---------- */
function onglet() {
  let id = null, cadres = new Map(); // préfixe des références → cadre
  const ferme = () => Object.assign(new Error("onglet fermé"), { ferme: true });
  const info = async () => { try { return await chrome.tabs.get(id); } catch { throw ferme(); } };
  const charger = async () => { for (let i = 0; i < 60; i++) { if ((await info()).status === "complete") return; await dormir(500); } };
  const dans = async (frameIds, func, args = []) => (await chrome.scripting.executeScript({ target: { tabId: id, ...(frameIds ? { frameIds } : { allFrames: true }) }, func, args }));
  return {
    async ouvrir(url) {
      if (!/^https:\/\//i.test(url)) throw new Error("adresse refusée");
      // au premier plan : la personne voit l'agent remplir les pages (27/12, demande de Tullio)
      const t = await chrome.tabs.create({ url, active: true });
      id = ongletAgent = t.id;
      await chrome.windows.update(t.windowId, { focused: true }).catch(() => {});
      await charger(); await dormir(2500);
    },
    async lire() {
      const t = await info(), url = t.url || t.pendingUrl || "", page = { url, titre: t.title || "", cadres: [] };
      const signaux = { captcha: false, champsSensibles: { motDePasse: false, carte: false, code: false } };
      cadres = new Map();
      let interdit = false; try { interdit = SANS_ROBOT.test(new URL(url).hostname); } catch {}
      if (interdit || !/^https:/i.test(url)) return { page, signaux }; // le serveur arrête là
      await dans([0], jbBandeau, ["marche"]).catch(() => {});
      const F = (await dans(null, () => location.href)).sort((a, b) => a.frameId - b.frameId);
      let i = 0;
      for (const f of F) {
        if (!f.result || f.result === "about:blank" || CADRES_IGNORES.test(f.result)) continue;
        try {
          const s = (await dans([f.frameId], jbSignaux))[0].result;
          signaux.captcha ||= s.captcha; for (const k in s.champsSensibles) signaux.champsSensibles[k] ||= s.champsSensibles[k];
          const prefixe = f.frameId === 0 ? "e" : `c${++i}-`;
          const r = (await dans([f.frameId], jbLire, [prefixe]))[0].result;
          cadres.set(prefixe, f.frameId);
          if (f.frameId === 0 || r.elements.length || r.titres.length || r.texte.length > 20) page.cadres.push({ url: f.result, ...r });
        } catch {}
      }
      return { page, signaux };
    },
    async adresse() { const t = await info(); return t.pendingUrl || t.url || ""; },
    async agir(a, fichiers) {
      if (a.nom === "attendre") { await dormir(Math.min(8000, Math.max(1000, (+a.entree.secondes || 3) * 1000))); return "attendu"; }
      await info();
      const prefixe = (String(a.entree.ref).match(/^(e|c\d+-)/) || [])[1];
      if (!cadres.has(prefixe)) throw new Error("élément introuvable : relis la page");
      const res = (await dans([cadres.get(prefixe)], jbAgir, [a.nom, a.entree, fichiers[a.entree.fichier] || null, SANS_ROBOT.source]))[0].result;
      if (a.nom === "cliquer") { await dormir(1000); await charger(); await dormir(1500); }
      return res;
    },
    attendre: dormir,
    // garder = bloquée : l'onglet reste ouvert sur la page où la personne doit finir (se connecter, répondre)
    async fermer(garder = false, raison = "") {
      if (id !== null) {
        if (garder) await dans([0], jbBandeau, ["bloque", raison]).catch(() => {});
        else await chrome.tabs.remove(id).catch(() => {});
      }
      id = ongletAgent = null;
    },
  };
}

/* 30/12/2026 (Tullio) : certains sites (Workday…) ne montrent l'annonce qu'à un vrai navigateur. Onglet en arrière-plan,
   fermé dès que le texte est lu ; rien n'est cliqué ni rempli. Page de vérification ou vide : on n'insiste pas. */
async function lireAnnonce(url) {
  const t = await chrome.tabs.create({ url, active: false });
  try {
    for (let i = 0; i < 20; i++) {
      await dormir(1000);
      const o = await chrome.tabs.get(t.id);
      if (o.status !== "complete") continue;
      if (!/^https:/i.test(o.url || "") || SANS_ROBOT.test(new URL(o.url).hostname)) return null;
      const r = (await chrome.scripting.executeScript({ target: { tabId: t.id }, func: jbAnnonce }))[0].result;
      if (r) return r;
    }
    return null;
  } finally { await chrome.tabs.remove(t.id).catch(() => {}); }
}

let occupe = false;
async function tic() {
  if (occupe) return;
  occupe = true;
  // le travail en arrière-plan s'endort après 30 secondes de silence : un appel à Chrome le garde éveillé
  let eveil = null;
  try {
    const { agent, presenceLe } = await chrome.storage.local.get(["agent", "presenceLe"]);
    if (!agent || !(await chrome.permissions.contains(SITES))) return;
    const s = await sessionValide();
    if (!s) return;
    if (Date.now() - (presenceLe || 0) > PRESENCE_MS) { await direPresence(s, true); await chrome.storage.local.set({ presenceLe: Date.now() }); }
    // on regarde d'abord la base : le serveur n'est réveillé que s'il y a quelque chose à faire
    const L = await rest(s, "docs?select=path&col=eq.candidatures&data->>statut=eq.a_envoyer&data->envoi->>action=eq.navigateur&data->envoi->>statut=in.(bloquee,en_cours)&limit=1");
    if (!L || !L.length) return await lireAnnonces({ rest: (c, o) => rest(s, c, o), moi: s.user.id, lirePage: lireAnnonce, interdit: SANS_ROBOT });
    // pendant une candidature, on continue de dire « je suis là » : sinon le téléphone proposerait de la faire à sa place
    eveil = setInterval(() => {
      chrome.runtime.getPlatformInfo(() => {});
      chrome.storage.local.get("presenceLe").then(({ presenceLe: p }) => {
        if (Date.now() - (p || 0) > PRESENCE_MS) return direPresence(s, true).then(() => chrome.storage.local.set({ presenceLe: Date.now() }));
      }).catch(() => {});
    }, 20e3);
    await faireCandidature(api, onglet());
  } catch (e) { console.warn("Jobolino :", e.message); }
  finally { if (eveil) clearInterval(eveil); occupe = false; }
}
