/* Jobolino hors claude.ai : remplace window.claude par des équivalents
   - db : base de données (sur ce téléphone, ou en ligne si configurée)
   - sample : Claude par le serveur de Jobolino (fonction « ia » de Supabase), sans clé sur le téléphone ;
     une clé Anthropic enregistrée dans ⚙︎ ne sert plus qu'en secours
   - assets : fichiers (PDF de CV, lettres) rangés sur ce téléphone
   - downloads : téléchargement direct */
(function () {
  const LS = "jobello.";
  const ls = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch {} },
  };
  window.jobelloStore = ls;
  // apparence choisie (auto, clair, sombre)
  const applyTheme = (t) => { const r = document.documentElement; if (t === "light" || t === "dark") r.dataset.theme = t; else delete r.dataset.theme; const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = (t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)) ? "#0f2a33" : "#f4f8f7"; };
  window.jobelloTheme = (t) => { if (t !== undefined) ls.set("theme", t); applyTheme(ls.get("theme", "auto")); };
  applyTheme(ls.get("theme", "auto")); addEventListener("DOMContentLoaded", () => applyTheme(ls.get("theme", "auto")));

  /* ---------- Base locale (IndexedDB) au format attendu par l'appli ---------- */
  const idb = new Promise((res, rej) => {
    const r = indexedDB.open("jobello", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("docs"); r.result.createObjectStore("blobs"); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const tx = async (store, mode, fn) => { const d = await idb; return new Promise((res, rej) => { const t = d.transaction(store, mode); const s = t.objectStore(store); const out = fn(s); t.oncomplete = () => res(out && "result" in out ? out.result : out); t.onerror = () => rej(t.error); }); };
  const allDocs = async () => { const d = await idb; return new Promise((res) => { const out = {}; const t = d.transaction("docs"); const c = t.objectStore("docs").openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } else res(out); }; }); };
  const local = {
    async list(col) { const all = await allDocs(); const pre = col + "/"; return Object.entries(all).filter(([k]) => k.startsWith(pre) && !k.slice(pre.length).includes("/")).map(([k, v]) => ({ id: k.slice(pre.length), data: v })); },
    async get(path) { return tx("docs", "readonly", (s) => s.get(path)); },
    async put(path, v) { await tx("docs", "readwrite", (s) => s.put(v, path)); },
    async del(path) { await tx("docs", "readwrite", (s) => s.delete(path)); },
  };
  let backend = local;
  window.jobelloSetBackend = (b) => { backend = b; listeners.forEach((s) => s.forEach((f) => f(false))); };

  const listeners = new Map(); // clé -> Set(fn)
  const emit = (key) => (listeners.get(key) || new Set()).forEach((f) => f(false));
  const listen = (key, fn) => { if (!listeners.has(key)) listeners.set(key, new Set()); listeners.get(key).add(fn); return () => listeners.get(key).delete(fn); };
  /* 25/12/2026 4e passe : une relecture générale (retour dans l'appli, temps réel) ne redessine que si les données ont changé.
     L'empreinte contient l'heure (les « aujourd'hui », « en retard » avancent) et un compteur d'écritures ratées
     (l'écran avait pu changer avant le refus : on le remet d'après la base). */
  const refreshAll = () => { window.jobelloLuLe = Date.now(); listeners.forEach((s) => s.forEach((f) => f(true))); };
  window.jobelloRefresh = refreshAll;
  let epoque = 0;
  addEventListener("online", () => epoque++);
  const stable = (v) => JSON.stringify(v ?? null, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
  const empreinte = (v) => epoque + "|" + new Date().toString().slice(0, 18) + "|" + stable(v);
  const ecrit = async (fn) => { try { await fn(); } catch (e) { epoque++; throw e; } };
  /* 25/12/2026 (4e passe) : relectures d'une collection regroupées (200 ms) et une seule à la fois : avant, chaque fiche
     enregistrée faisait relire toute la liste (56 écritures = 16 Mo). */
  const regroupe = (lire) => {
    let prevu = null, enCours = false, encore = false;
    const lancer = () => { prevu = null; if (enCours) { encore = true; return; } enCours = true; lire().catch((e) => console.warn(e)).then(() => { enCours = false; if (encore) { encore = false; plusTard(); } }); };
    const plusTard = () => { if (!prevu) prevu = setTimeout(lancer, 200); };
    return { lancer, plusTard };
  };
  const colOf = (path) => path.split("/").slice(0, -1).join("/");
  const touched = (path) => { emit("doc:" + path); emit("col:" + colOf(path)); };
  const snapDoc = (id, v) => ({ id, exists: v != null, data: () => (v == null ? undefined : structuredClone(v)) });
  const newId = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-6);

  const docRef = (path) => ({
    id: path.split("/").pop(), path,
    async get() { return snapDoc(this.id, await backend.get(path)); },
    // relu au serveur, jamais la copie du téléphone (lève une erreur si la lecture n'est pas sûre)
    async frais() { return snapDoc(this.id, await (backend.frais || backend.get)(path)); },
    async set(v, o) { const cur = o && o.merge ? (await backend.get(path)) || {} : {}; await ecrit(() => backend.put(path, { ...cur, ...structuredClone(v) })); touched(path); },
    // 25/12/2026 (4e passe) : un document supprimé (autre appareil) n'est pas recréé en fantôme par une retouche
    async update(v) { const cur = await backend.get(path); if (cur == null) return; await ecrit(() => backend.put(path, { ...cur, ...structuredClone(v) })); touched(path); },
    async delete() { await ecrit(() => backend.del(path)); touched(path); },
    onSnapshot(fn, err) {
      let vu;
      const run = (siChange) => backend.get(path).then((v) => { const s = empreinte(v); if (siChange && s === vu) return; if (fn(snapDoc(this.id, v)) !== false) vu = s; }, (e) => err && err(e));
      run(false); return listen("doc:" + path, run);
    },
    collection(c) { return colRef(path + "/" + c); },
  });
  const colRef = (col, q = {}) => ({
    path: col,
    doc(id) { return docRef(col + "/" + (id || newId())); },
    async add(v) { const r = docRef(col + "/" + newId()); await r.set(v); return r; },
    where(f, op, val) { return colRef(col, { ...q, w: [...(q.w || []), [f, op, val]] }); },
    orderBy(f, dir) { return colRef(col, { ...q, o: [f, dir] }); },
    limit(n) { return colRef(col, { ...q, l: n }); },
    async _docs() {
      let d = await backend.list(col);
      for (const [f, op, val] of q.w || []) d = d.filter(({ data }) => { const x = data?.[f]; return op === "==" ? x === val : op === "!=" ? x !== val : op === "<" ? x < val : op === "<=" ? x <= val : op === ">" ? x > val : op === ">=" ? x >= val : op === "in" ? val.includes(x) : op === "array-contains" ? (x || []).includes(val) : true; });
      if (q.o) { const [f, dir] = q.o; d.sort((a, b) => (a.data?.[f] > b.data?.[f] ? 1 : -1) * (dir === "desc" ? -1 : 1)); }
      if (q.l) d = d.slice(0, q.l);
      return d.map(({ id, data }) => snapDoc(id, data));
    },
    async get() { const docs = await this._docs(); return { docs, empty: !docs.length, size: docs.length, forEach: (f) => docs.forEach(f) }; },
    onSnapshot(fn, err) {
      let vu, forcer = true; // forcer : une écriture d'ici est toujours redessinée
      const r = regroupe(() => { const f = forcer; forcer = false; return this._docs().then((docs) => {
        const s = empreinte(docs.map((d) => [d.id, d.data()]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
        if (!f && s === vu) return;
        fn({ docs, empty: !docs.length, size: docs.length, forEach: (g) => docs.forEach(g) }); vu = s;
      }, (e) => { if (f) forcer = true; err && err(e); }); });
      r.lancer(); return listen("col:" + col, (siChange) => { if (!siChange) forcer = true; r.plusTard(); });
    },
  });
  const db = { collection: (c) => colRef(c), doc: (p) => docRef(p) };

  /* ---------- Fichiers ---------- */
  const blobUrls = {};
  const assets = {
    async upload(blob) { const id = newId(); await putBlob(id, blob); const url = URL.createObjectURL(blob); blobUrls[id] = url; return { id, url, sizeBytes: blob.size, contentType: blob.type }; },
    async list() { return { assets: [], usage: {} }; },
    async delete(id) { await tx("blobs", "readwrite", (s) => s.delete(id)); },
  };
  const remoteB = () => window.jobelloRemote && window.jobelloRemote();
  async function putBlob(id, blob) { await tx("blobs", "readwrite", (s) => s.put(blob, id)); const r = remoteB(); if (r) await r.putBlob(id, blob); }
  async function getBlob(id) { let b = await tx("blobs", "readonly", (s) => s.get(id)); if (!b) { const r = remoteB(); if (r) { b = await r.getBlob(id); if (b) await tx("blobs", "readwrite", (s) => s.put(b, id)); } } if (!b && id.startsWith("doc-")) b = await docBlob(id); return b || null; }
  // petit fichier rangé dans la base par Claude (ex. la photo du CV) : document fichiers/<id> = { type, b64 }
  async function docBlob(id) { try { const v = await backend.get("fichiers/" + id); if (!v || !v.b64) return null; const bin = atob(v.b64), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); return new Blob([u], { type: v.type || "image/jpeg" }); } catch { return null; } }
  window.jobelloPutBlob = putBlob;
  // les liens "/_blob/<id>" de l'appli pointent vers les fichiers de ce téléphone
  window.jobelloBlob = async (id) => { if (blobUrls[id]) return blobUrls[id]; const b = await getBlob(id); if (!b) return null; return (blobUrls[id] = URL.createObjectURL(b)); };
  const origFetch = window.fetch.bind(window);
  window.fetch = async (u, o) => { const s = typeof u === "string" ? u : u?.url || ""; const m = s.match(/\/_blob\/([\w-]+)/); if (m) { const b = await getBlob(m[1]); return b ? new Response(b, { headers: { "content-type": b.type || "application/pdf" } }) : new Response("", { status: 404 }); } return origFetch(u, o); };

  /* ---------- Accord avant le premier envoi à Claude (App Store 5.1.2(i), RGPD) ----------
     Rien ne part vers Claude (Anthropic) sans un « J'accepte » : la question est posée une fois, au premier bouton Claude.
     Révocable dans Réglages › Claude et vie privée. Après un « Pas maintenant », on ne redemande pas avant 30 s (pas de boucle de questions). */
  const iaYes = () => ls.get("iaOk", false) === true;
  const iaSet = (v) => { ls.set("iaOk", !!v); try { dispatchEvent(new Event("jobello-ia")); } catch (e) {} };
  let iaEnCours = null, iaNonJusqua = 0;
  // 26/12/2026 : un bouton touché par la personne repose la question tout de suite (le délai ne vaut que pour les demandes automatiques)
  document.addEventListener("click", (e) => { if (e.isTrusted && e.target.closest?.("button,.btn") && !e.target.closest("#jb-ia")) iaNonJusqua = 0; }, true);
  function iaDemander() {
    if (iaYes()) return Promise.resolve(true);
    if (Date.now() < iaNonJusqua) return Promise.resolve(false);
    if (iaEnCours) return iaEnCours;
    iaEnCours = new Promise((res) => {
      if (!document.getElementById("jb-ia-st")) {
        const st = document.createElement("style"); st.id = "jb-ia-st";
        st.textContent = `#jb-ia{position:fixed;inset:0;z-index:10001;background:rgba(14,31,43,.45);display:flex;align-items:flex-end;justify-content:center}
#jb-ia .b{background:var(--surface,#fff);color:var(--fg,#0e1f2b);width:100%;max-width:520px;border-radius:18px 18px 0 0;padding:22px 18px calc(18px + env(safe-area-inset-bottom));box-shadow:0 -8px 30px rgba(14,31,43,.18);font:1rem/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif}
@media(min-width:640px){#jb-ia{align-items:center}#jb-ia .b{border-radius:18px}}
#jb-ia h3{margin:0 0 8px;font-size:1.125rem}#jb-ia p{margin:6px 0;color:var(--muted,#56697a);font-size:.875rem}#jb-ia ul{margin:8px 0;padding-left:20px;font-size:.875rem}
#jb-ia a{color:var(--accent,#0e7a5a)}#jb-ia .r{display:flex;gap:10px;margin-top:14px}#jb-ia button{flex:1;font:inherit;font-weight:600;min-height:48px;border-radius:12px;cursor:pointer;border:1px solid var(--line,#d5e5df);background:var(--surface,#fff);color:var(--fg,#0e1f2b)}
#jb-ia button.ok{background:var(--accent,#0e7a5a);border-color:var(--accent,#0e7a5a);color:var(--accent-ink,#fff)}`;
        document.head.appendChild(st);
      }
      const d = document.createElement("div"); d.id = "jb-ia"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "jb-ia-t");
      d.innerHTML = `<div class="b"><h3 id="jb-ia-t">Utiliser Claude pour t'aider ?</h3>
        <p>Pour écrire tes lettres, adapter ton CV ou préparer tes entretiens, Jobolino envoie à <b>Claude</b> (Anthropic, États-Unis) ce dont il a besoin, ou à Gemini (Google) en secours si Claude ne répond pas :</p>
        <ul><li>ton CV et ta fiche (nom, coordonnées, parcours, diplômes, permis, pauses éventuelles) ;</li><li>l'offre visée, et tes notes ou contacts qui la concernent ;</li><li>les mails que tu colles et les captures d'écran que tu fais lire ;</li><li>le nom des entreprises de tes candidatures et offres, envoyé sans que tu touches rien, pour trouver leur logo.</li></ul>
        <p>Rien ne part sans ton accord. Tu peux le retirer à tout moment dans Réglages › Claude et vie privée. <a href="confidentialite.html" target="_blank" rel="noopener">En savoir plus</a></p>
        <div class="r"><button type="button" class="no">Pas maintenant</button><button type="button" class="ok">J'accepte</button></div></div>`;
      const fin = (v) => { d.remove(); removeEventListener("keydown", esc); iaEnCours = null; if (v) iaSet(true); else iaNonJusqua = Date.now() + 30000; res(v); };
      const esc = (e) => { if (e.key === "Escape") fin(false); };
      d.querySelector(".no").onclick = () => fin(false); d.querySelector(".ok").onclick = () => fin(true);
      d.addEventListener("click", (e) => { if (e.target === d) fin(false); });
      addEventListener("keydown", esc);
      (document.body || document.documentElement).appendChild(d); setTimeout(() => d.querySelector(".ok").focus(), 50);
    });
    return iaEnCours;
  }
  async function iaAccord() { if (!(await iaDemander())) throw { code: "ai_refused", message: "Rien n'a été envoyé à Claude. Tu peux l'autoriser dans Réglages › Claude et vie privée." }; }
  window.jobelloIA = { ok: iaYes, set: iaSet, demander: iaDemander };

  /* ---------- Claude par le serveur (16/12/2026) ----------
     La fonction « ia » du projet Supabase garde la clé côté serveur : Claude Haiku pour les textes courants,
     Claude Opus pour les textes soignés (modelTier « complex » : lettre, CV, dossier, entretien), Gemini en secours.
     Plus besoin de clé Anthropic sur le téléphone, ni de passer par le compte Claude de chacun. */
  const CFG = window.JOBELLO_CONFIG || {};
  const iaServeur = () => !!(CFG.url && CFG.key);
  // Vrai quand les boutons Claude répondent tout de suite dans l'appli (serveur, ou clé Anthropic en secours)
  window.jobelloIADirecte = () => iaServeur() || !!ls.get("aiKey", "");
  const enDataURL = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(""); r.readAsDataURL(blob); });
  async function viaServeur(input, opts) {
    const prompt = typeof input === "string" ? input
      : input.map((m) => (m.role === "assistant" ? "(Ta réponse précédente)\n" : "") + (typeof m.content === "string" ? m.content : (m.content || []).filter((c) => c && c.type === "text").map((c) => c.text).join("\n"))).join("\n\n");
    const images = opts.images && opts.images.length ? (await Promise.all(opts.images.slice(0, 6).map(enDataURL))).filter(Boolean) : [];
    const tier = opts.modelTier || "";
    const body = { prompt, ...(images.length ? { images } : {}), ...(tier === "complex" ? { qualite: true } : tier === "quick" ? { rapide: true } : {}) };
    // 25/12/2026 : la session du compte part avec la demande. La fonction « ia » la vérifie auprès de la base du compte
    // (Jobolino pour l'appli des stores) et compte la demande dans le plafond du jour de Jobolino, à part de Mijonote
    // et des demandes sans compte : un inconnu ne peut plus bloquer Claude pour les comptes Jobolino.
    let auth = {};
    try { const s = window.jobelloSupa && window.jobelloSupa(); const t = s && (await s.sb.auth.getSession()).data?.session?.access_token; if (t) auth = { authorization: "Bearer " + t }; } catch (e) {}
    let res;
    try { res = await origFetch((CFG.ia || CFG.url) + "/functions/v1/ia", { method: "POST", signal: opts.signal, headers: { "content-type": "application/json", apikey: CFG.iaKey || CFG.key, ...auth }, body: JSON.stringify(body) }); }
    catch (e) { if (opts.signal && opts.signal.aborted) throw { code: "cancelled", message: "Annulé" }; throw { code: "error", message: "Pas de réseau : Claude n'a pas pu répondre." }; }
    const j = await res.json().catch(() => ({}));
    if (!res.ok || typeof j.text !== "string") throw { code: res.status === 429 ? "rate_limited" : "error", message: res.status === 429 ? "Tu as beaucoup demandé à Claude aujourd'hui : réessaie demain." : "Claude ne répond pas pour le moment. Réessaie dans un instant." };
    if (opts.onText) { try { opts.onText({ text: j.text, delta: j.text }); } catch (e) {} }
    return { text: j.text, truncated: !!j.truncated };
  }

  /* ---------- Claude avec une clé Anthropic de ce téléphone (secours seulement) ---------- */
  const MODEL = "claude-opus-5-5";
  const toB64 = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.readAsDataURL(blob); });
  async function call(input, opts = {}) {
    await iaAccord();
    // Coach payant (coach.js, éteint tant que la base dit coach_payant = false) : les textes soignés sont pour Coach
    if (opts.modelTier === "complex" && window.jobolinoCoach && !window.jobolinoCoach.exiger("Les CV et lettres adaptés, les dossiers et la préparation d'entretien font partie de Coach.")) throw { code: "coach", message: "Cette partie fait partie de Coach." };
    const key = ls.get("aiKey", "");
    if (iaServeur()) {
      try { return await viaServeur(input, opts); }
      catch (e) { if (!key || (e && e.code === "cancelled")) throw e; /* le serveur n'a pas répondu : la clé de ce téléphone prend le relais */ }
    }
    if (!key && window.jobelloParRelais && window.jobelloParRelais()) return window.jobelloRelais(input, opts);
    if (!key) { throw { code: "not_granted", message: "Demande-le à Claude dans ton projet Jobello" }; }
    let messages = typeof input === "string" ? [{ role: "user", content: input }] : input.map((m) => ({ role: m.role, content: m.content }));
    if (opts.images && opts.images.length) {
      const last = messages[messages.length - 1];
      const imgs = await Promise.all(opts.images.map(async (b) => ({ type: "image", source: { type: "base64", media_type: b.type || "image/png", data: await toB64(b) } })));
      last.content = [...imgs, { type: "text", text: typeof last.content === "string" ? last.content : "" }];
    }
    const body = { model: MODEL, max_tokens: 16000, messages, stream: !!opts.onText };
    const res = await origFetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: opts.signal, headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, body: JSON.stringify(body) });
    if (!res.ok) { const t = await res.text(); const code = res.status === 401 ? "not_granted" : res.status === 429 ? "rate_limited" : "error"; throw { code, message: res.status === 401 ? "Clé Anthropic refusée" : /credit/i.test(t) ? "Plus de crédit sur le compte Anthropic" : "Claude ne répond pas (" + res.status + ")" }; }
    if (!opts.onText) { const j = await res.json(); return { text: (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join(""), truncated: j.stop_reason === "max_tokens" }; }
    const rd = res.body.getReader(), dec = new TextDecoder(); let buf = "", text = "", stop = "";
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line.startsWith("data:")) continue; try { const e = JSON.parse(line.slice(5)); if (e.type === "content_block_delta" && e.delta?.type === "text_delta") { text += e.delta.text; opts.onText({ text, delta: e.delta.text }); } if (e.type === "message_delta") stop = e.delta?.stop_reason || ""; } catch {} } }
    return { text, truncated: stop === "max_tokens" };
  }
  const sample = (input, opts) => call(input, opts);
  sample.json = async (input, opts = {}) => { const { text } = await call(input, opts); const m = text.match(/```(?:json)?\s*([\s\S]*?)```/); const s = (m ? m[1] : text).trim(); const a = s.search(/[\[{]/); const t = s.slice(a); try { return JSON.parse(t); } catch { const end = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]")); return JSON.parse(t.slice(0, end + 1)); } };
  sample.limits = async () => ({ images: { maxCount: iaServeur() ? 6 : 10, mediaTypes: ["image/png", "image/jpeg", "image/gif", "image/webp"] } });

  const downloads = { async save({ filename, data }) { const b = data instanceof Blob ? data : new Blob([data]); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); return { ok: true }; } };

  const caps = { db, assets, sample, downloads };
  window.claude = { use: async (n) => { await (window.jobelloReady || Promise.resolve()); return caps[n] || null; } };
  // un lien "/_blob/<id>" ouvert au toucher : on ouvre le fichier rangé
  document.addEventListener("click", async (e) => { const a = e.target.closest && e.target.closest('a[href^="/_blob/"]'); if (!a) return; e.preventDefault(); const w = window.open("", "_blank"); const u = await window.jobelloBlob(a.getAttribute("href").slice(7)); if (u) { if (w) w.location = u; else location.href = u; } else { w && w.close(); alert("Fichier introuvable"); } }, true);
  // les images "/_blob/<id>" (photo du CV) : on charge le fichier rangé
  const fixImgs = (root) => (root.querySelectorAll ? root.querySelectorAll('img[src^="/_blob/"]') : []).forEach(async (im) => { const id = im.getAttribute("src").slice(7); im.removeAttribute("src"); const u = await window.jobelloBlob(id); if (u) im.src = u; });
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && (n.matches?.('img[src^="/_blob/"]') ? fixImgs(n.parentNode || n) : fixImgs(n))))).observe(document.documentElement, { childList: true, subtree: true });
  window.jobelloLocal = local;
})();
