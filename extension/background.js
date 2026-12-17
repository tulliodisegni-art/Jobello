/* Jobolino : envoi automatique (extension Chrome), 17/12/2026.
   Aux heures choisies (ou sur « Lancer maintenant »), l'extension :
   1. ouvre Jobolino une minute pour que l'appli prépare les dossiers (PDF + consigne de chaque candidature) ;
   2. demande au serveur Jobolino la liste des candidatures à envoyer (abonnement et compteur vérifiés là-bas) ;
   3. pour chacune, ouvre l'offre dans une fenêtre à part, décrit la page au serveur (champs, boutons, texte),
      applique les actions reçues (remplir, choisir, cocher, joindre le CV et la lettre, cliquer), et recommence
      jusqu'à « envoyée », « prête » (mode test) ou « bloquée » (compte, connexion, CAPTCHA…).
   La clé de l'IA reste sur le serveur : l'extension ne garde qu'un jeton qui la relie au compte Jobolino. */

const DEFAUT = {
  api: "https://vvxkkqcmjrwytagbxdfg.supabase.co/functions/v1/robot",
  app: "https://tulliodisegni-art.github.io/Jobello/",
  heures: ["09:00", "18:00"],
};
const PUB = "sb_publishable_A-kJQIoJXxdXmjHF8iM40g_RP6myhMo";
const ETAPES_MAX = 40;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const reglages = async () => ({ ...DEFAUT, ...(await chrome.storage.local.get(["api", "app", "heures", "jeton", "proprio"])) });

/* ---------- Serveur Jobolino ---------- */
async function api(action, data = {}) {
  const r = await reglages();
  if (!r.jeton) throw new Error("Extension non reliée à Jobolino");
  const res = await fetch(r.api, { method: "POST", headers: { "content-type": "application/json", apikey: PUB, "x-robot": r.jeton }, body: JSON.stringify({ action, ...data }) });
  const j = await res.json().catch(() => ({}));
  if (res.status === 404) throw new Error("Le robot Jobolino n'est pas encore en service.");
  if (res.status === 401) { await chrome.storage.local.remove("jeton"); throw new Error(j.erreur || "Extension déliée"); }
  if (!res.ok || j.erreur) throw new Error(j.erreur || "Serveur Jobolino : erreur " + res.status);
  return j;
}

/* ---------- Journal visible dans la fenêtre de l'extension ---------- */
async function noter(ligne) {
  const { historique = [] } = await chrome.storage.local.get("historique");
  historique.unshift({ le: new Date().toISOString(), ...ligne });
  await chrome.storage.local.set({ historique: historique.slice(0, 40) });
}
const setEtat = (e) => chrome.storage.session.set({ etat: e });

/* ---------- Heures de passage ---------- */
async function programmer() {
  const { heures } = await reglages();
  await chrome.alarms.clearAll();
  for (const h of heures) {
    const [hh, mm] = h.split(":").map(Number), d = new Date();
    d.setHours(hh, mm, 0, 0); if (d <= new Date()) d.setDate(d.getDate() + 1);
    chrome.alarms.create("passage-" + h, { when: d.getTime(), periodInMinutes: 1440 });
  }
}
chrome.runtime.onInstalled.addListener(programmer);
chrome.runtime.onStartup.addListener(programmer);
chrome.alarms.onAlarm.addListener((a) => { if (a.name.startsWith("passage-")) passage(false).catch(() => {}); });

/* ---------- Ce que voit l'extension sur une page (s'exécute dans chaque cadre de l'onglet) ---------- */
function jbVoir() {
  const net = (s) => String(s || "").replace(/\s+/g, " ").trim();
  document.querySelectorAll("[data-jbr]").forEach((e) => e.removeAttribute("data-jbr"));
  let n = 0;
  const ref = (el) => { const i = String(n++); el.setAttribute("data-jbr", i); return i; };
  const visible = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05; };
  const proche = (el) => { let p = el.parentElement; for (let i = 0; i < 4 && p; i++, p = p.parentElement) { const t = net(p.innerText); if (t && t.length < 220) return t; } return ""; };
  const libelle = (el) => {
    // texte du libellé sans le contenu du champ lui-même (une liste dans son libellé ajouterait toutes ses options)
    const L = el.labels && el.labels.length ? net([...el.labels].map((l) => { const c = l.cloneNode(true); c.querySelectorAll("select, textarea, input, option, button").forEach((x) => x.remove()); return c.textContent; }).join(" ")) : "";
    const al = net(el.getAttribute("aria-label"));
    const lb = el.getAttribute("aria-labelledby") ? net(el.getAttribute("aria-labelledby").split(/\s+/).map((id) => document.getElementById(id)?.innerText || "").join(" ")) : "";
    const leg = el.type === "radio" || el.type === "checkbox" ? net(el.closest("fieldset")?.querySelector("legend")?.innerText) : "";
    return net([leg, L || al || lb || proche(el)].filter(Boolean).join(" : ")) || net(el.placeholder || el.name || el.id);
  };
  const champs = [], boutons = [];
  const SAUTE = /^(hidden|submit|button|image|reset|search)$/i;
  for (const el of document.querySelectorAll("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role=combobox], [role=textbox]")) {
    const t = (el.type || "").toLowerCase();
    if (el.tagName === "INPUT" && SAUTE.test(t)) continue;
    if (el.disabled) continue;
    const fichier = t === "file";
    if (!fichier && !visible(el) && !(t === "checkbox" || t === "radio")) continue;
    if ((t === "checkbox" || t === "radio") && !visible(el) && !(el.labels && [...el.labels].some(visible)) && !visible(el.parentElement || el)) continue;
    const c = { ref: ref(el), type: fichier ? "fichier" : t === "checkbox" ? "case" : t === "radio" ? "radio" : el.tagName === "SELECT" ? "liste" : el.tagName === "TEXTAREA" ? "zone de texte" : el.isContentEditable ? "zone de texte" : el.getAttribute("role") === "combobox" ? "liste à saisir" : t || "texte",
      label: libelle(el), nom: el.name || "", requis: !!(el.required || el.getAttribute("aria-required") === "true") };
    if (el.tagName === "SELECT") { c.options = [...el.options].map((o) => net(o.text)).filter(Boolean).slice(0, 60); c.valeur = net(el.selectedOptions[0]?.text); }
    else if (t === "checkbox" || t === "radio") { c.coche = !!el.checked; if (t === "radio") c.valeur = net(el.value); }
    else if (fichier) { c.valeur = el.files && el.files.length ? [...el.files].map((f) => f.name).join(", ") : ""; c.accepte = el.accept || ""; }
    else c.valeur = el.isContentEditable ? net(el.innerText) : String(el.value || "");
    if (el.maxLength > 0 && el.maxLength < 100000) c.max = el.maxLength;
    champs.push(c);
  }
  const vus = new Set();
  const clics = document.querySelectorAll("button, input[type=submit], input[type=button], a[href], [role=button], [role=option], [role=menuitem], [role=tab], [role=link], label[for]");
  const MOTS = /postul|apply|candidat|continu|suivant|next|envoy|submit|soumet|valid|confirm|accept|refus|cookie|commencer|start|upload|import|télécharg|ajout|add|charger|join|cv|resume|lettre|cover|oui|non|yes|no\b|guest|invité|sans compte|fermer|close/i;
  const caseCachee = (el) => { if (el.tagName !== "LABEL") return true; const t = document.getElementById(el.htmlFor); return !!(t && /^(checkbox|radio)$/i.test(t.type || "") && !visible(t)); };
  const liste = [...clics].filter((el) => visible(el) && !el.disabled && caseCachee(el)).map((el) => ({ el, t: net(el.innerText || el.value || el.getAttribute("aria-label") || el.title) })).filter((x) => x.t && x.t.length < 120);
  const prio = liste.filter((x) => x.el.tagName !== "A" || MOTS.test(x.t)), autres = liste.filter((x) => !prio.includes(x));
  for (const x of [...prio, ...autres].slice(0, 70)) { if (vus.has(x.el)) continue; vus.add(x.el); boutons.push({ ref: ref(x.el), texte: x.t }); }
  const captcha = !!document.querySelector("iframe[src*='recaptcha'], iframe[src*='hcaptcha'], iframe[src*='turnstile'], .g-recaptcha, .h-captcha, .cf-turnstile, [id*='captcha' i]");
  return { url: location.href, titre: document.title, texte: net(document.body ? document.body.innerText : "").slice(0, 4000), champs, boutons, captcha, haut: window === window.top };
}

/* ---------- Agir sur un élément (dans le bon cadre) ---------- */
function jbAgir(i, type, valeur, fichier) {
  const el = document.querySelector(`[data-jbr="${i}"]`);
  if (!el) return "élément introuvable";
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  try { el.scrollIntoView({ block: "center" }); } catch (e) {}
  const ecrire = (v) => {
    if (el.isContentEditable) { el.focus(); document.execCommand("selectAll", false); document.execCommand("insertText", false, v); return; }
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const set = Object.getOwnPropertyDescriptor(proto, "value").set;
    el.focus(); set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); el.dispatchEvent(new Event("blur", { bubbles: true }));
  };
  if (type === "remplir") { ecrire(valeur); return "rempli"; }
  if (type === "choisir") {
    if (el.tagName === "SELECT") {
      const o = [...el.options].find((o) => norm(o.text) === norm(valeur)) || [...el.options].find((o) => norm(o.text).includes(norm(valeur)) || norm(valeur).includes(norm(o.text)) && norm(o.text).length > 2);
      if (!o) return "option absente : " + valeur;
      ecrire(o.value); return "choisi : " + o.text.trim();
    }
    ecrire(valeur); return "écrit dans la liste : " + valeur;
  }
  if (type === "cocher" || type === "decocher") {
    const veut = type === "cocher";
    if (!!el.checked !== veut) { (el.labels && el.labels[0] && !el.getBoundingClientRect().width ? el.labels[0] : el).click(); }
    return !!el.checked === veut ? (veut ? "coché" : "décoché") : "la case n'a pas changé";
  }
  if (type === "joindre") {
    if (!(el.tagName === "INPUT" && el.type === "file")) return "ce n'est pas un champ de fichier";
    if (!fichier) return "fichier indisponible";
    const bin = atob(fichier.b64), u8 = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
    const f = new File([u8], fichier.nom, { type: "application/pdf" });
    const dt = new DataTransfer(); dt.items.add(f); el.files = dt.files;
    el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
    return "joint : " + fichier.nom;
  }
  if (type === "cliquer") { el.click(); return "cliqué"; }
  return "action inconnue";
}

/* ---------- Outils onglet ---------- */
async function chargement(tabId, max = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < max) { const t = await chrome.tabs.get(tabId).catch(() => null); if (!t) return false; if (t.status === "complete") return true; await dormir(400); }
  return true;
}
async function voir(tabId) {
  const res = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: jbVoir }).catch(() => []);
  const page = { url: "", titre: "", texte: "", champs: [], boutons: [], captcha: false, cadres: res.length };
  for (const r of res) {
    const p = r.result; if (!p) continue;
    const pre = (x) => ({ ...x, ref: r.frameId + ":" + x.ref });
    if (p.haut || r.frameId === 0) { page.url = p.url; page.titre = p.titre; page.texte = p.texte + (page.texte ? "\n" + page.texte : ""); }
    else if (p.champs.length || p.boutons.length) page.texte += "\n[Cadre] " + p.texte.slice(0, 1200);
    page.champs.push(...p.champs.map(pre)); page.boutons.push(...p.boutons.map(pre));
    page.captcha = page.captcha || p.captcha;
  }
  return page;
}
async function agir(tabId, a, fichiers) {
  const [f, i] = String(a.ref || "").split(":");
  if (a.type === "attendre") { await dormir(2500); return "attente"; }
  if (!i) return "référence manquante";
  const fichier = a.type === "joindre" ? fichiers[a.fichier === "lettre" ? "lettre" : "cv"] || null : null;
  const r = await chrome.scripting.executeScript({ target: { tabId, frameIds: [Number(f)] }, func: jbAgir, args: [i, a.type, a.valeur || "", fichier] }).catch((e) => [{ result: "erreur : " + e.message }]);
  return (r[0] && r[0].result) || "sans réponse";
}
async function pdf(url, nom) {
  const r = await fetch(url); if (!r.ok) throw new Error("PDF introuvable");
  const b = new Uint8Array(await r.arrayBuffer());
  let s = ""; for (let k = 0; k < b.length; k += 0x8000) s += String.fromCharCode(...b.subarray(k, k + 0x8000));
  return { nom: nom || "document.pdf", b64: btoa(s) };
}

/* ---------- Une fenêtre à part pour travailler sans gêner ---------- */
let fenetre = null;
async function ouvrir(url) {
  if (fenetre) { const w = await chrome.windows.get(fenetre).catch(() => null); if (!w) fenetre = null; }
  if (!fenetre) { const w = await chrome.windows.create({ url, focused: false, width: 1280, height: 900 }); fenetre = w.id; return w.tabs[0].id; }
  const t = await chrome.tabs.create({ windowId: fenetre, url, active: true }); return t.id;
}

/* ---------- Préparer : Jobolino fabrique les PDF et les consignes ---------- */
let attentePrep = null;
async function preparer(test) {
  const { app } = await reglages();
  const tab = await ouvrir(app + "?robot=" + (test ? "test" : "preparer"));
  await new Promise((ok) => { attentePrep = ok; setTimeout(ok, 60000); });
  attentePrep = null;
  await dormir(1500);
  chrome.tabs.remove(tab).catch(() => {});
}

/* ---------- Mode test : reconnaître le bouton qui enverrait la candidature ---------- */
const FINAL = /envoy|soumet|submit|send|transmet|confirm|valider ma|valider la|terminer|finish|complete|finaliser/i;
const POSTULER = /postul|apply|candidat/i;
function envoiFinal(page, ref) {
  const b = page.boutons.find((x) => x.ref === ref); if (!b) return false;
  if (FINAL.test(b.texte)) return true;
  const rempli = page.champs.filter((c) => !["fichier", "radio", "case", "liste"].includes(c.type) && String(c.valeur || "").trim()).length + page.champs.filter((c) => c.coche).length;
  return POSTULER.test(b.texte) && (rempli >= 2 || page.champs.some((c) => c.type === "fichier" && c.valeur));
}

/* ---------- Une candidature ---------- */
let stop = false;
async function postuler(c, test) {
  const d = await api("demarrer", { candidature: c.id, test });
  const fichiers = {};
  for (const f of d.fichiers || c.fichiers || []) { try { fichiers[f.type === "lettre" ? "lettre" : "cv"] = await pdf(f.url, f.nom); } catch (e) {} }
  if (!fichiers.cv) { await api("fin", { envoi: d.envoi, statut: "bloquee", blocage: "main", raison: "Le CV en PDF n'est pas prêt : ouvre Jobolino une fois." }); return "bloquee"; }
  let tabId = await ouvrir(d.url || c.url);
  const nouveaux = [];
  const surNouveau = (t) => { if (t.openerTabId === tabId) nouveaux.push(t.id); };
  chrome.tabs.onCreated.addListener(surNouveau);
  const journal = []; let derniere = "", pareil = 0, fini = null;
  try {
    for (let n = 1; n <= ETAPES_MAX && !stop; n++) {
      await chargement(tabId); await dormir(1800);
      if (nouveaux.length) { tabId = nouveaux.pop(); nouveaux.length = 0; await chargement(tabId); await dormir(1500); journal.push("Un nouvel onglet s'est ouvert : la suite se fait dedans."); }
      const page = await voir(tabId);
      const empreinte = page.url + "|" + page.champs.map((x) => x.label + "=" + (x.valeur || x.coche)).join("|") + "|" + page.boutons.length;
      pareil = empreinte === derniere ? pareil + 1 : 0; derniere = empreinte;
      if (pareil >= 3) { fini = { statut: "bloquee", blocage: "main", raison: "La page ne change plus : il reste à finir à la main.", page: page.url }; break; }
      await setEtat({ en: c.entreprise, poste: c.poste, etape: n, test });
      const r = await api("etape", { envoi: d.envoi, page, journal });
      if (r.etat === "envoyee") { fini = { statut: "envoyee", page: page.url }; break; }
      if (r.etat === "pret") { fini = { statut: "test_fini", raison: "Formulaire rempli, envoi final non cliqué (test).", page: page.url }; break; }
      if (r.etat === "bloque") { fini = { statut: "bloquee", blocage: r.blocage, raison: r.raison, page: page.url }; break; }
      const nom = (ref) => { const x = page.champs.find((y) => y.ref === ref) || page.boutons.find((y) => y.ref === ref); return x ? (x.label || x.texte || "").slice(0, 60) : ref; };
      let pret = false;
      for (const a of r.actions || []) {
        // Mode test : garde-fou en plus de la consigne, le bouton d'envoi final n'est jamais cliqué
        if (test && a.type === "cliquer" && envoiFinal(page, a.ref)) { pret = true; journal.push(`Étape ${n} : bouton « ${nom(a.ref)} » non cliqué (test).`); break; }
        const res = await agir(tabId, a, fichiers);
        journal.push(`Étape ${n} : ${a.type} « ${nom(a.ref)} »${a.type === "remplir" || a.type === "choisir" ? " = " + String(a.valeur).slice(0, 60) : a.type === "joindre" ? " (" + a.fichier + ")" : ""} → ${res}`);
        await dormir(a.type === "cliquer" ? 2500 : 350);
        if (a.type === "cliquer") break;
      }
      if (pret) { fini = { statut: "test_fini", raison: "Formulaire rempli, envoi final non cliqué (test).", page: page.url }; break; }
    }
    if (!fini) fini = { statut: "bloquee", blocage: "main", raison: stop ? "Arrêté depuis l'extension." : "Le formulaire est trop long pour le robot : il reste à finir à la main.", page: (await chrome.tabs.get(tabId).catch(() => ({}))).url || "" };
  } catch (e) {
    fini = { statut: "bloquee", blocage: "main", raison: "Erreur du robot : " + e.message, page: "" };
  } finally { chrome.tabs.onCreated.removeListener(surNouveau); }
  await api("fin", { envoi: d.envoi, ...fini }).catch(() => {});
  if (fini.statut === "envoyee") setTimeout(() => chrome.tabs.remove(tabId).catch(() => {}), 4000); // les pages bloquées restent ouvertes, à finir
  return fini.statut;
}

/* ---------- Un passage complet ---------- */
let enCours = false;
async function passage(test) {
  if (enCours) return { erreur: "Déjà en cours" };
  const { jeton } = await reglages(); if (!jeton) return { erreur: "Relie d'abord l'extension à Jobolino" };
  const permis = await chrome.permissions.contains({ origins: ["https://*/*"] });
  if (!permis) { await noter({ quoi: "Autorisation manquante : ouvre l'extension et touche « Autoriser »" }); return { erreur: "Autorisation manquante" }; }
  enCours = true; stop = false;
  const garde = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000); // garde l'extension éveillée pendant le passage
  const bilan = { envoyee: 0, bloquee: 0, test_fini: 0 };
  try {
    // Rien à faire (abonnement en pause, mois épuisé, compte de Tullio…) : on n'ouvre même pas Jobolino
    if (!test) { const e = await api("etat_robot"); if (!e.peut || e.proprio) { const pourquoi = e.proprio ? "Chez toi, tes agents Claude envoient déjà : le robot sert seulement aux essais." : e.pourquoi; await noter({ quoi: pourquoi || "Envois en pause" }); return { rien: true, pourquoi }; } }
    await setEtat({ en: "Préparation des dossiers" });
    await preparer(test);
    const { liste = [], pourquoi } = await api("liste", { test });
    if (!liste.length) { await noter({ quoi: pourquoi || "Rien à envoyer" }); return { rien: true, pourquoi }; }
    for (const c of liste) {
      if (stop) break;
      const s = await postuler(c, test).catch((e) => { noter({ quoi: "Erreur : " + e.message }); return "bloquee"; });
      bilan[s] = (bilan[s] || 0) + 1;
      await noter({ quoi: `${c.entreprise} · ${c.poste}`, statut: s });
    }
    return bilan;
  } finally { enCours = false; clearInterval(garde); await setEtat(null); }
}

/* ---------- Messages : fenêtre de l'extension et page Jobolino ---------- */
chrome.runtime.onMessage.addListener((m, sender, repondre) => {
  (async () => {
    if (m.type === "jeton") { await chrome.storage.local.set({ jeton: m.jeton, proprio: !!m.proprio, relieLe: new Date().toISOString() }); await programmer(); return { ok: true }; }
    if (m.type === "delier") { await api("delier").catch(() => {}); await chrome.storage.local.remove(["jeton", "proprio"]); return { ok: true }; }
    if (m.type === "prepare-fini") { if (attentePrep) attentePrep(); return { ok: true }; }
    if (m.type === "etat-local") { const r = await reglages(); return { relie: !!r.jeton, version: chrome.runtime.getManifest().version }; }
    if (m.type === "lancer") { passage(!!m.test); return { ok: true }; }
    if (m.type === "arreter") { stop = true; return { ok: true }; }
    if (m.type === "heures") { await chrome.storage.local.set({ heures: m.heures }); await programmer(); return { ok: true }; }
    if (m.type === "etat-serveur") { try { return await api("etat_robot"); } catch (e) { return { erreur: e.message }; } }
    return {};
  })().then(repondre, (e) => repondre({ erreur: e.message }));
  return true;
});
