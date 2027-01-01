/* Jobolino : compte, base en ligne (Supabase), réglages et import.
   La configuration du projet Supabase est dans config.js (adresse + clé publique). */
(function () {
  const ls = window.jobelloStore, C = window.JOBELLO_CONFIG || {};
  const css = `
  .jb-ov{position:fixed;inset:0;z-index:9999;background:#e6f2ee;display:flex;align-items:flex-start;justify-content:center;padding:calc(16px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) calc(12px + env(safe-area-inset-left));box-sizing:border-box;height:100%;height:100dvh;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;font:1rem/1.45 var(--body,-apple-system,system-ui,sans-serif);color:#0e1f2b}
  .jb-card{background:#fff;border-radius:18px;padding:24px 20px;width:100%;max-width:380px;box-sizing:border-box;margin:auto 0;flex-shrink:0;box-shadow:0 8px 24px rgba(14,58,50,.12);display:flex;flex-direction:column;gap:12px}
  .jb-card img{width:72px;height:72px;border-radius:18px;align-self:center}
  .jb-card h1{margin:0;text-align:center;font-size:1.375rem;font-weight:600}
  .jb-card p{margin:0;color:#56697a;font-size:.875rem;text-align:center}
  .jb-card label{font-size:.8125rem;font-weight:600;color:#56697a}
  .jb-card input{font:inherit;padding:12px 14px;border-radius:8px;border:1px solid #d5e5df;background:#f7fbfa;color:#0e1f2b;width:100%;box-sizing:border-box}
  .jb-card button{font:inherit;font-weight:600;min-height:48px;padding:12px 20px;border-radius:8px;border:0;background:var(--accent,#0e7a5a);color:var(--accent-ink,#fff);cursor:pointer}
  .jb-card button.ghost{background:transparent;color:var(--accent,#0e7a5a);border:1px solid #bfe3d4}
  .jb-pw{position:relative;display:block}.jb-pw input{padding-right:92px}
  .jb-card button.jb-eye{position:absolute;right:4px;top:50%;transform:translateY(-50%);min-height:40px;padding:6px 12px;background:none;color:#56697a;font-weight:500;font-size:.8125rem}
  .jb-card button.jb-link{background:none;color:var(--accent,#0e7a5a);min-height:40px;padding:6px;font-weight:500;font-size:.875rem;text-decoration:underline;text-underline-offset:3px}
  @media (prefers-color-scheme:dark){:root:not([data-theme=light]) .jb-card button.ghost,:root:not([data-theme=light]) .jb-card button.jb-link,:root:not([data-theme=light]) .jb-card .err.ok{color:#3fcf9b}}[data-theme=dark] .jb-card button.ghost,[data-theme=dark] .jb-card button.jb-link,[data-theme=dark] .jb-card .err.ok{color:#3fcf9b}@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .jb-card button.ghost{border-color:#2d5866}}[data-theme=dark] .jb-card button.ghost{border-color:#29414a}
  .jb-card button.jb-soc{display:flex;align-items:center;justify-content:center;gap:10px;background:#fff;color:#0e1f2b;border:1px solid #d5e5df}
  .jb-or{display:flex;align-items:center;gap:10px;color:#56697a;font-size:.8125rem}.jb-or::before,.jb-or::after{content:"";flex:1;height:1px;background:#d5e5df}
  @media (prefers-color-scheme:dark){:root:not([data-theme=light]) .jb-or{color:#9db4b1}:root:not([data-theme=light]) .jb-or::before,:root:not([data-theme=light]) .jb-or::after{background:#2d5866}}:root[data-theme=dark] .jb-or{color:#9db4b1}:root[data-theme=dark] .jb-or::before,:root[data-theme=dark] .jb-or::after{background:#2d5866}
  .jb-card .err{color:#c0392b;font-size:.875rem;text-align:center;min-height:1.2em}.jb-card .err.info{color:#56697a}.jb-card button.ghost.jb-danger{color:#c0392b;border-color:#f0c4bd}
  @media (prefers-color-scheme:dark){:root:not([data-theme=light]) .jb-card .err{color:#ff7b70}:root:not([data-theme=light]) .jb-card .err.info{color:#9db4b1}:root:not([data-theme=light]) .jb-card button.ghost.jb-danger{color:#ff7b70;border-color:#7a4a4a}}:root[data-theme=dark] .jb-card .err{color:#ff7b70}:root[data-theme=dark] .jb-card .err.info{color:#9db4b1}:root[data-theme=dark] .jb-card button.ghost.jb-danger{color:#ff7b70;border-color:#7a4a4a}
  .jb-ov::before{content:"";position:fixed;top:0;left:0;right:0;height:env(safe-area-inset-top,0px);background:inherit;z-index:3;pointer-events:none}
  .jb-card button:disabled{opacity:.6;cursor:default}
  .jb-card .err.ok{color:#0E7A5A}@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .jb-card .err.ok{color:#3fcf9b}}:root[data-theme=dark] .jb-card .err.ok{color:#3fcf9b}
  .jb-card .jb-pct{color:#0e7a5a}@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .jb-card button.jb-eye{color:#9db4b1}:root:not([data-theme=light]) .jb-card .jb-pct{color:#3fcf9b}}:root[data-theme=dark] .jb-card button.jb-eye{color:#9db4b1}:root[data-theme=dark] .jb-card .jb-pct{color:#3fcf9b}
  .jb-card .row{display:flex;gap:8px}.jb-card .row>*{flex:1}
  .jb-card h2{margin:6px 0 0;font-size:1rem}
  .jb-card button.jb-lien{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;padding:10px 40px 10px 14px;position:relative;min-height:52px}
  .jb-card button.jb-lien::after{content:"";position:absolute;right:16px;top:50%;width:7px;height:7px;border-right:2px solid currentColor;border-top:2px solid currentColor;transform:translateY(-50%) rotate(45deg)}
  .jb-card button.jb-lien span{font-weight:400;font-size:.8125rem;color:#56697a}
  .jb-resume{background:#f0f8f5;border-radius:10px;padding:10px 12px;font-size:.875rem;line-height:1.5;color:#0e1f2b}.jb-resume span{color:#56697a}
  .jb-card label.jb-coche{display:flex;gap:10px;align-items:flex-start;text-align:left;font-weight:500;color:inherit;font-size:.875rem;cursor:pointer}.jb-card label.jb-coche input{width:auto;margin-top:3px;flex:none}
  @media (prefers-color-scheme:dark){:root:not([data-theme=light]) .jb-card button.jb-lien span,:root:not([data-theme=light]) .jb-resume span{color:#9db4b1}:root:not([data-theme=light]) .jb-resume{background:#1d4651;color:#e6f1ef}}:root[data-theme=dark] .jb-card button.jb-lien span,:root[data-theme=dark] .jb-resume span{color:#9db4b1}:root[data-theme=dark] .jb-resume{background:#1d4651;color:#e6f1ef}
  @media (prefers-color-scheme:dark){:root:not([data-theme=light]) .jb-ov{background:#0f2a33}:root:not([data-theme=light]) .jb-card{background:#163842;color:#e6f1ef}:root:not([data-theme=light]) .jb-card input{background:#1d4552;border-color:#2d5866;color:#e6f1ef}:root:not([data-theme=light]) .jb-card p,:root:not([data-theme=light]) .jb-card label{color:#9db4b1}}:root[data-theme=dark] .jb-ov{background:#0f2a33}:root[data-theme=dark] .jb-card{background:#163842;color:#e6f1ef}:root[data-theme=dark] .jb-card input{background:#1d4552;border-color:#2d5866;color:#e6f1ef}:root[data-theme=dark] .jb-card p,:root[data-theme=dark] .jb-card label{color:#9db4b1}
  .jb-gear{position:absolute;right:5px;bottom:3px;z-index:2;width:44px;height:44px;padding:0;border-radius:50%;border:0;background:transparent;color:rgba(255,255,255,.75);display:grid;place-items:center;cursor:pointer}.jb-gear:hover{color:#fff;background:rgba(255,255,255,.15)}
`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const ov = (html) => { const d = document.createElement("div"); d.className = "jb-ov"; d.innerHTML = `<div class="jb-card">${html}</div>`; if (document.body) document.body.appendChild(d); else addEventListener("DOMContentLoaded", () => document.body.appendChild(d), { once: true }); return d; };
  const $ = (r, s) => r.querySelector(s);

  let sb = null, user = null;
  /* ---------- Partage réservé au propriétaire ----------
     Seul Tullio voit « Partager l'appli » : reconnu par son compte, ou par le code propriétaire (empreinte ci-dessous). */
  // Son compte est reconnu par l'empreinte de son e-mail : l'adresse n'est pas écrite dans le code public.
  const OWNER_MAIL_H = "a309116c72e4bae21a0a23be76453f3cb1f3f3bdcc4a7fc7517a92f8a438a85d", OWNER_H = "63fda2eab9893320e9e13b672e032351a66650386c54f3f430a19d37165aaffd";
  const ownerFlag = () => { try { return localStorage.getItem("jb_owner") === "1"; } catch (e) { return false; } };
  const mailVu = {};
  const mailOwner = (m) => {
    m = String(m || "").trim().toLowerCase(); if (!m) return false;
    if (!(m in mailVu)) {
      mailVu[m] = false;
      try { crypto.subtle.digest("SHA-256", new TextEncoder().encode(m)).then((b) => { mailVu[m] = Array.from(new Uint8Array(b)).map((c) => c.toString(16).padStart(2, "0")).join("") === OWNER_MAIL_H; try { if (mailVu[m]) localStorage.setItem("jb_owner_mail", "1"); else localStorage.removeItem("jb_owner_mail"); } catch (e) {} if (mailVu[m]) applyOwner(); }).catch(() => {}); } catch (e) { /* navigateur sans crypto */ }
    }
    return mailVu[m];
  };
  window.jobelloIsOwner = () => ownerFlag() || !!(window.Gate && window.Gate.isOwner()) || (!!user && mailOwner(user.email));
  window.jobelloOwnerCode = async (code) => {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("owner:" + String(code || "").trim()));
    const h = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    if (h !== OWNER_H) return false; try { localStorage.setItem("jb_owner", "1"); } catch (e) {} applyOwner(); return true;
  };
  function applyOwner() { const b = document.getElementById("jb-share-btn"); if (b) b.hidden = !window.jobelloIsOwner(); }
  { const q = new URLSearchParams(location.search).get("proprio"); if (q) window.jobelloOwnerCode(q).finally(() => { try { history.replaceState(null, "", location.pathname); } catch (e) {} }); }
  /* Verrou simple, dans la page : le verrou du navigateur (navigator.locks) peut rester bloqué sur iPhone quand l'appli
     est mise en veille pendant un renouvellement de session ; la session ne se lisait alors jamais et l'appli chargeait sans fin. */
  /* Chaque appel à la base abandonne au bout de 15 s (25 s pour une écriture dans la base, sans limite pour les fichiers et les fonctions, 8 s pour la session, 20 s pour son renouvellement : une connexion restée « morte » après une longue veille est vite abandonnée et refaite) (au lieu d'attendre sans fin quand le réseau du téléphone ne répond pas) */
  const fetchDelai = (u, o) => { o = o || {}; const auth = /\/auth\/v1\//.test(String(u)), lecture = !o.method || /^(GET|HEAD)$/i.test(o.method) || auth; if ((!lecture && !/\/rest\/v1\//.test(String(u))) || o.signal || typeof AbortController === "undefined") return fetch(u, o); const ac = new AbortController(), t = setTimeout(() => ac.abort(), /\/auth\/v1\/token/.test(String(u)) ? 20000 : auth ? 8000 : lecture ? 15000 : 25000); return fetch(u, { ...o, signal: ac.signal }).then((r) => {
    // panne passagère au renouvellement (500, 429, 520…) : vue comme une panne de réseau, la session est gardée et retentée
    if (/\/auth\/v1\/token\?grant_type=refresh_token/.test(String(u)) && (r.status === 429 || r.status >= 500)) throw new TypeError("Failed to fetch");
    // fenêtre Partager : la base refuse la session (401) ou son renouvellement est invalide : on le dit tout de suite
    if (window.JB_FENETRE && ((r.status === 401 && /\/rest\/v1\//.test(String(u))) || ([400, 401, 403].includes(r.status) && /\/auth\/v1\/token\?grant_type=refresh_token/.test(String(u))))) deconnecteMalgreSoi();
    return r;
  }).finally(() => clearTimeout(t)); };
  const verrous = {};
  /* Le tour suivant n'attend jamais plus de 10 s : un renouvellement resté coincé (appli mise en veille pendant un appel réseau)
     ne peut plus bloquer toutes les connexions suivantes jusqu'à ce qu'on ferme l'appli. */
  const verrou = (nom, _t, fn) => { const avant = (verrous[nom] || Promise.resolve()).catch(() => {}); const p = Promise.race([avant, new Promise((r) => setTimeout(r, 10000))]).then(() => fn()); verrous[nom] = p.catch(() => {}); return p; };
  if (C.url && C.key && window.supabase) sb = window.supabase.createClient(C.url, C.key, { auth: { persistSession: true, storageKey: "jobello.auth", lock: verrou }, global: { fetch: fetchDelai } });
  /* Si la connexion traîne plus de 12 s, on le dit et on propose de réessayer (plus de chargement sans fin) */
  const delai = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("delai")), ms))]);
  function lent(reessayer) {
    if (document.querySelector(".jb-ov.jb-lent")) return;
    const d = ov(`<img src="icons/icon-192.png" alt=""><h1>Connexion lente</h1><p>Jobolino n'arrive pas à joindre ton carnet en ligne. Vérifie ta connexion (Wi-Fi ou 4G), puis réessaie.</p>
      <button id="jb-re">Réessayer</button><button class="ghost" id="jb-relog">Me reconnecter</button>`);
    d.classList.add("jb-lent");
    $(d, "#jb-re").onclick = () => { d.remove(); reessayer(); };
    if (window.JB_FENETRE) $(d, "#jb-relog").remove(); else $(d, "#jb-relog").onclick = () => oublierCompte();
  }

  /* ---------- Copie du carnet sur le téléphone ----------
     Chaque lecture réussie est gardée ici. Quand la base ne répond pas (lundi matin après un week-end sans ouvrir l'appli,
     réseau faible, session à renouveler…), l'appli s'ouvre tout de suite avec cette copie au lieu de bloquer. */
  const copieDb = new Promise((res) => { try { const r = indexedDB.open("jobello-copie", 1); r.onupgradeneeded = () => r.result.createObjectStore("c"); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } });
  const copie = {
    async get(k) { const d = await copieDb; if (!d || !user) return undefined; return new Promise((res) => { try { const q = d.transaction("c").objectStore("c").get(user.id + "|" + k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); } catch (e) { res(undefined); } }); },
    async set(k, v) { const d = await copieDb; if (!d || !user) return; try { d.transaction("c", "readwrite").objectStore("c").put({ v }, user.id + "|" + k); } catch (e) {} },
  };
  let sessionOk = false; // la session a été confirmée par le serveur depuis l'ouverture
  /* Ce qui est affiché depuis la copie et pas encore relu au serveur (2e passe du 23/12/2026) : un enregistrement fait à partir
     d'une vieille copie renverrait la fiche entière et effacerait ce qui a changé ailleurs (entretien noté sur l'autre appareil…).
     Tant que ce n'est pas relu, on n'écrit pas : la personne voit « réessaie dans un instant » et le vrai carnet arrive. */
  const vieux = new Set(), vk = (cle) => ((user && user.id) || "") + "|" + cle; // par compte : un autre compte sur le même téléphone repart à zéro
  async function viaCopie(cle, lire) {
    if (!sessionOk) { const c = await copie.get(cle); if (c) { vieux.add(vk(cle)); return c.v; } } // pas encore confirmée : on montre la copie, le vrai carnet suit
    try { const v = await delai(lire(), 15000); copie.set(cle, v); vieux.delete(vk(cle)); essai = 0; horsLigne(false); return v; }
    catch (e) { const c = await copie.get(cle); if (c) { vieux.add(vk(cle)); horsLigne(true); return c.v; } throw e; }
  }
  async function ecritureSure(path) {
    const col = path.split("/").slice(0, -1).join("/"), kl = vk("l:" + col), kd = vk("d:" + path);
    if (!vieux.has(kl) && !vieux.has(kd)) return;                       // rien n'a été lu dans la copie pour ce chemin
    if (bandeau || (typeof navigator !== "undefined" && navigator.onLine === false)) throw new Error("hors ligne"); // message réseau habituel
    if (!sessionOk) { verifier(true); const e = new Error("Ton carnet se met à jour : réessaie dans quelques secondes."); e.copie = true; throw e; }
    // session confirmée : on relit tout de suite ce qui vient de la copie. Relu : l'écran se met à jour et la fois suivante passe.
    // Relecture impossible : message réseau habituel (jamais un blocage qui dure).
    const lus = [vieux.has(kd) && "d:" + path, vieux.has(kl) && "l:" + col].filter(Boolean), texte = async (k) => JSON.stringify((await copie.get(k))?.v ?? null);
    const avant = await Promise.all(lus.map(texte));
    try { if (vieux.has(kd)) await remote.get(path); if (vieux.has(kl)) await remote.list(col); } catch (e) { throw new Error("hors ligne"); }
    if (vieux.has(kl) || vieux.has(kd)) throw new Error("hors ligne");
    // rien n'a changé ailleurs depuis la copie affichée : l'enregistrement passe du premier coup
    if ((await Promise.all(lus.map(texte))).every((v, i) => v === avant[i])) return;
    setTimeout(() => window.jobelloRefresh && window.jobelloRefresh(), 0);
    const e = new Error("Ton carnet vient d'être mis à jour : vérifie et enregistre à nouveau."); e.copie = true; throw e;
  }

  const majListe = async (col, id, data) => { const c = await copie.get("l:" + col); if (!c || !Array.isArray(c.v)) return; const l = c.v.filter((x) => x.id !== id); if (data !== undefined) l.push({ id, data }); copie.set("l:" + col, l); };

  /* ---------- Bandeau « hors ligne » (au lieu d'un écran qui bloque) ---------- */
  let bandeau = null, sonde = null, repli = null, vuLe = 0, debutLe = 0, ditLe = "";
  function replier(petit) {
    clearTimeout(repli); if (!bandeau) return;
    if (petit) bandeau.dataset.petit = "1"; else { delete bandeau.dataset.petit; }
    const t = bandeau.querySelector("#jb-hl-t"), b = bandeau.querySelector("button");
    b.style.display = petit ? "none" : ""; t.style.display = petit ? "none" : "";
    let p = bandeau.querySelector("i"); if (!p) { p = document.createElement("i"); p.style.fontStyle = "normal"; p.textContent = "Hors ligne"; bandeau.appendChild(p); }
    p.style.display = petit ? "" : "none";
    Object.assign(bandeau.style, petit ? { left: "50%", right: "auto", transform: "translateX(-50%)", padding: "3px 12px", top: "calc(2px + env(safe-area-inset-top))", fontSize: ".75rem" } : { left: "10px", right: "10px", transform: "", padding: "10px 12px", top: "calc(8px + env(safe-area-inset-top))", fontSize: ".875rem" });
  }
  function horsLigne(on, texte) {
    if (!on) { if (bandeau) { vuLe = Date.now(); bandeau.remove(); bandeau = null; if (sessionOk) { clearTimeout(relance); relance = null; } } return; }
    if (!bandeau) {
      bandeau = document.createElement("div");
      bandeau.style.cssText = "position:fixed;left:10px;right:10px;top:calc(8px + env(safe-area-inset-top));z-index:9997;background:#1d4552;color:#e6f1ef;border-radius:12px;padding:10px 12px;display:flex;gap:10px;align-items:center;font:.875rem/1.35 -apple-system,system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.3)";
      bandeau.innerHTML = `<span style="flex:1" id="jb-hl-t"></span><button style="font:inherit;font-weight:600;border:0;border-radius:12px;background:#0E7A5A;color:#fff;padding:8px 12px">Réessayer</button>`;
      bandeau.querySelector("button").onclick = () => { bandeau.querySelector("#jb-hl-t").textContent = "Connexion…"; verifier(true); };
      // 31/12/2026 (tour 7) : déplié, il couvrait « Fermer » des fiches et du tri tant qu'on était hors ligne : il se replie en pastille
      bandeau.addEventListener("click", (e) => { if (!e.target.closest("button")) replier(!bandeau.dataset.petit); });
      (document.body || document.documentElement).appendChild(bandeau);
      // il est recréé à chaque nouvelle tentative : 4 s déplié pour toute la coupure, pas à chaque fois
      if (Date.now() - vuLe > 60e3) debutLe = Date.now();
      clearTimeout(repli); if (!texte) { const reste = debutLe + 4000 - Date.now(); if (reste <= 0) replier(true); else repli = setTimeout(() => replier(true), reste); }
    }
    if (texte && texte !== ditLe) { ditLe = texte; replier(false); repli = setTimeout(() => replier(true), 12000); } // une fois, le temps de le lire ; un appui le rouvre
    bandeau.querySelector("#jb-hl-t").textContent = texte || "Hors ligne : tu vois ta dernière copie du carnet. Elle se met à jour toute seule dès que la connexion revient.";
    if (!texte && !sonde) sonde = setTimeout(diagnostic, 4000);
    if (!relance && !enCours) relancer(); // le bandeau promet de se mettre à jour tout seul : une nouvelle tentative est toujours prévue
  }
  function relancer() { clearTimeout(relance); relance = setTimeout(() => { relance = null; verifier(); }, Math.min(60000, 5000 * Math.pow(2, essai++))); }
  /* Le réseau marche-t-il vers la base ? Un refus immédiat alors que le téléphone a du réseau = une extension Safari ou un bloqueur qui coupe l'adresse. */
  async function diagnostic() {
    sonde = null; if (!bandeau || !navigator.onLine) return;
    const t0 = Date.now(), ac = typeof AbortController !== "undefined" ? new AbortController() : null, to = ac && setTimeout(() => ac.abort(), 8000);
    try { await fetch(C.url + "/auth/v1/health", { headers: { apikey: C.key }, cache: "no-store", signal: ac && ac.signal }); }
    catch (e) {
      if (bandeau && e && e.name !== "AbortError" && Date.now() - t0 < 2000) horsLigne(true, "Ton téléphone bloque l'adresse de ton carnet. Réglages › Apps › Safari › Extensions : désactive Checkmate, Wanteeed ou tout bloqueur, puis Réessayer.");
    } finally { if (to) clearTimeout(to); }
  }

  /* ---------- Base en ligne ---------- */
  /* Sans session (révoquée sur un autre appareil, pas encore renouvelée), la base répond « vide » : ne jamais le prendre pour vrai */
  async function sessionLa() {
    const r = user && (await delai(sb.auth.getSession(), 8000).catch(() => null)); // renouvellement en panne : « hors ligne », pas des boutons muets
    if (!(r && r.data && r.data.session)) throw new Error("hors ligne");
  }
  async function avecSession(demande) { await sessionLa(); const r = await demande(); await sessionLa(); if (r.error) throw r.error; return r.data; }
  const remote = {
    list(col) { return viaCopie("l:" + col, async () => { const data = await avecSession(() => sb.from("docs").select("path,data").eq("col", col)); return data.map((r) => ({ id: r.path.slice(col.length + 1), data: r.data })); }); },
    get(path) { return viaCopie("d:" + path, async () => { const data = await avecSession(() => sb.from("docs").select("data").eq("path", path).maybeSingle()); return data ? data.data : undefined; }); },
    /* Relecture juste avant d'enregistrer : le serveur ou une erreur, jamais la copie */
    async frais(path) { await ecritureSure(path); const data = await avecSession(() => sb.from("docs").select("data").eq("path", path).maybeSingle()); return data ? data.data : undefined; },
    async put(path, v) { await ecritureSure(path); await sessionLa(); const col = path.split("/").slice(0, -1).join("/"); const { error } = await sb.from("docs").upsert({ owner: user.id, path, col, data: v, updated_at: new Date().toISOString() }); if (error) throw error; copie.set("d:" + path, v); majListe(col, path.slice(col.length + 1), v); },
    async del(path) { await ecritureSure(path); await sessionLa(); const { error } = await sb.from("docs").delete().eq("path", path); if (error) throw error; const col = path.split("/").slice(0, -1).join("/"); copie.set("d:" + path, undefined); majListe(col, path.slice(col.length + 1), undefined); },
    async putBlob(id, blob) { const { error } = await sb.storage.from("fichiers").upload(user.id + "/" + id, blob, { upsert: true, contentType: blob.type || "application/octet-stream" }); if (error) throw error; },
    async getBlob(id) { const { data, error } = await sb.storage.from("fichiers").download(user.id + "/" + id); return error ? null : data; },
  };
  /* Lien temporaire vers un fichier (pour les agents qui joignent CV et lettre sur les sites de candidature) */
  window.jobelloFileLink = async (id, blob, secs) => {
    if (!sb || !user) throw new Error("hors ligne");
    if (blob) await remote.putBlob(id, blob);
    const { data, error } = await sb.storage.from("fichiers").createSignedUrl(user.id + "/" + id, secs || 14 * 86400);
    if (error) throw error; return data.signedUrl;
  };
  /* Fonctions de la base (départ immédiat des agents : agents_status, agents_set_token, agents_reveil…) */
  window.jobelloRpc = async (fn, args) => {
    if (!sb || !user) throw new Error("Connecte-toi à Jobolino");
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) throw new Error(error.message || "Erreur"); return data;
  };

  /* Session gardée sur le téléphone (lue sans réseau) */
  const sessionGardee = () => { try { const a = JSON.parse(localStorage.getItem("jobello.auth") || "null"); return a && a.user && a.user.id ? a : null; } catch (e) { return null; } };
  const MARQUE = "compte.ouvert"; // hors des préfixes « jobello » / « jb » : retirée par nettoyerAppareil
  const DEJA = "compte.deja"; // « un compte a déjà été ouvert ici » (aucune donnée) : survit à la déconnexion, retirée à la suppression du compte
  let ouvert = false;
  let voulu = false; // déconnexion, suppression ou nettoyage déjà en route : l'évènement SIGNED_OUT qui suit est normal
  function ouvrir() {
    if (ouvert) return; ouvert = true;
    try { localStorage.setItem(MARQUE, "1"); localStorage.setItem(DEJA, "1"); } catch (e) {} // un compte est ouvert sur cet appareil
    window.__jbStep = "lecture du carnet"; window.jobelloSetBackend(remote); applyOwner();
    let abonne = false;
    const canal = sb.channel("docs"); canal.on("postgres_changes", { event: "*", schema: "public", table: "docs" }, () => { clearTimeout(start.t); start.t = setTimeout(window.jobelloRefresh, 300); })
      // canal retombé puis revenu : ce qui a changé pendant la coupure n'a pas été annoncé, on relit tout
      .subscribe((s) => { if (s !== "SUBSCRIBED") return; if (abonne) window.jobelloRefresh(); abonne = true; });
    document.addEventListener("visibilitychange", () => { if (document.hidden) return; if (!sessionOk) verifier(true); else retour(canal); });
    addEventListener("online", () => verifier(true));
    // compte supprimé depuis un autre appareil : on le demande au serveur à l'ouverture et à chaque retour
    document.addEventListener("visibilitychange", () => { if (!document.hidden) siSupprime(); });
    siSupprime();
    ready();
  }
  /* 25/12/2026 4e passe : au retour dans l'appli, pas de relecture totale si la dernière a moins de 30 s et que le temps réel
     est resté branché. Elle est seulement repoussée à la 30e seconde : une annonce perdue pendant la veille se rattrape. */
  let apres = null;
  function retour(canal) {
    clearTimeout(apres);
    const attente = 30000 - (Date.now() - (window.jobelloLuLe || 0));
    let branche = false; try { branche = !bandeau && canal.state === "joined" && sb.realtime.isConnected(); } catch (e) {}
    if (!branche || attente <= 0) return window.jobelloRefresh();
    apres = setTimeout(() => { if (!document.hidden) window.jobelloRefresh(); }, attente);
  }
  /* Confirme la session auprès du serveur, en arrière-plan ; réessaie tout seul (5 s, 10 s, 20 s… jusqu'à 1 min) tant que ça ne passe pas */
  let enCours = null, essai = 0, relance = null;
  function verifier(maintenant) {
    if (maintenant) { essai = 0; clearTimeout(relance); relance = null; }
    if (enCours) return enCours;
    enCours = (async () => {
      let res = null;
      try { res = await delai(sb.auth.getSession(), 22000); } catch (e) { res = null; }
      const s = res && res.data && res.data.session;
      if (s) { user = s.user; sessionOk = true; horsLigne(false); applyOwner(); window.jobelloRefresh(); return; }
      if (res && !sessionGardee()) { // le serveur a refusé la session (déconnecté) : on redemande le mot de passe
        // rien de l'ancien compte ne doit rester pour le suivant : on nettoie et on recharge sur l'écran de connexion
        window.__jbStep = "connexion"; deconnecteMalgreSoi(); return;
      }
      window.__jbErr = (res && res.error && res.error.message) || "session (délai dépassé)";
      horsLigne(true);
      relancer();
    })().finally(() => { enCours = null; });
    return enCours;
  }

  /* « Continuer avec Google » dans l'appli : la page de Google s'ouvre dans le navigateur du téléphone (iPhone : fenêtre de
     connexion d'Apple, ASWebAuthenticationSession, module ConnexionWeb dans AppleConnexion.swift ; Android : onglet Chrome,
     @capacitor/browser). Google renvoie ensuite vers jobolino://connexion?code=…, que l'appli lit pour ouvrir la session.
     Cette adresse doit être dans Supabase › Authentication › URL Configuration › Redirect URLs (base de l'appli). */
  const RETOUR = "jobolino://connexion";
  // Client à part, en PKCE, rien que pour « Continuer avec Google » dans l'appli : le « code » renvoyé ne sert qu'avec le
  // secret (code_verifier) gardé sur ce téléphone au moment où l'appli a lancé la connexion. Un lien piégé qui porterait
  // directement des jetons (…://connexion#access_token=…) ou le code de quelqu'un d'autre est donc refusé.
  const PK_KEY = "jobello.auth" + ".google";
  let pk = null;
  const pkce = () => pk || (pk = window.supabase.createClient(C.url, C.key, { auth: { flowType: "pkce", storageKey: PK_KEY, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } }));
  async function poserSession(u) {
    let x; try { x = new URL(u); } catch (e) { throw new Error("ERREUR"); }
    const p = new URLSearchParams((x.hash || "").replace(/^#/, "") + "&" + (x.search || "").replace(/^\?/, ""));
    if (p.get("error")) throw new Error(p.get("error_description") || p.get("error"));
    if (!p.get("code")) throw new Error("ERREUR");
    try {
      const r = await pkce().auth.exchangeCodeForSession(p.get("code"));
      if (r.error) return r;
      return await sb.auth.setSession({ access_token: r.data.session.access_token, refresh_token: r.data.session.refresh_token });
    } finally {
      // la session passe au client habituel ; la copie du client PKCE (et son secret, déjà utilisé) est effacée
      try { Object.keys(localStorage).forEach((k) => { if (k.indexOf(PK_KEY) === 0) localStorage.removeItem(k); }); } catch (e) {}
    }
  }
  async function googleNatif() {
    const P = window.Capacitor.Plugins;
    const o = await pkce().auth.signInWithOAuth({ provider: "google", options: { redirectTo: RETOUR, skipBrowserRedirect: true } });
    if (o.error) throw o.error;
    if (window.Capacitor.getPlatform() === "ios") {
      const r = await P.ConnexionWeb.ouvrir({ url: o.data.url, schema: "jobolino" });
      return poserSession(r.url);
    }
    // Android : l'onglet Chrome se ferme tout seul quand Google renvoie vers l'appli ; s'il est fermé à la main, c'est annulé.
    const url = await new Promise((ok, ko) => {
      const fini = []; let rendu = false;
      const stop = (f, v) => { if (rendu) return; rendu = true; fini.forEach((h) => { try { h.remove(); } catch (e) {} }); f(v); };
      Promise.resolve(P.App.addListener("appUrlOpen", (e) => { if (e && e.url && e.url.indexOf(RETOUR) === 0) stop(ok, e.url); })).then((h) => fini.push(h));
      Promise.resolve(P.Browser.addListener("browserFinished", () => setTimeout(() => stop(ko, new Error("ANNULE")), 1500))).then((h) => fini.push(h));
      P.Browser.open({ url: o.data.url }).catch((e) => stop(ko, e));
    });
    return poserSession(url);
  }
  // Android a pu fermer l'appli pendant la connexion : elle se rouvre alors directement sur l'adresse de retour.
  async function retourAuLancement() {
    try {
      if (!window.JB_NATIVE || !window.Capacitor.Plugins.App) return;
      const r = await window.Capacitor.Plugins.App.getLaunchUrl();
      if (!r || !r.url || r.url.indexOf(RETOUR) !== 0) return;
      if (sessionStorage.getItem("connexion.lue") === r.url) return;
      sessionStorage.setItem("connexion.lue", r.url);
      await poserSession(r.url);
    } catch (e) {}
  }
  async function start() {
    if (!sb) { ready(); return; } // pas de base en ligne configurée : tout reste sur ce téléphone
    window.__jbStep = "session";
    await retourAuLancement();
    const g = sessionGardee();
    if (g) { user = g.user; ouvrir(); verifier(); return; } // ouverture immédiate avec la copie, la session se confirme derrière
    let data;
    try { ({ data } = await delai(sb.auth.getSession(), 12000)); }
    catch (e) { window.__jbStep = "session (délai dépassé)"; lent(start); return; }
    user = data && data.session ? data.session.user : null;
    if (user) sessionOk = true;
    if (!user) {
      // la session d'avant a disparu sans déconnexion (refusée pendant que l'appli tournait) : on nettoie avant de demander la connexion
      let reste = false; try { reste = !!localStorage.getItem(MARQUE); } catch (e) {}
      if (reste) { window.__jbStep = "connexion"; deconnecteMalgreSoi(); return; }
      if (window.JB_FENETRE) { deconnecteMalgreSoi(); return; }
      window.__jbStep = "connexion"; user = await login(); sessionOk = true;
    }
    ouvrir();
  }
  /* Code reçu par e-mail (6 chiffres) : confirmer l'inscription, se connecter sans mot de passe, ou choisir un nouveau
     mot de passe, sans quitter l'appli. Le même mail garde un lien pour le site ; dans l'appli iPhone / Android, ce lien
     ouvrirait le site (sur invitation) au lieu de l'appli. */
  let codeRecovery = false; // « mot de passe oublié » par code : l'écran du code demande lui-même le nouveau mot de passe
  const isMail = (m) => /.+@.+\..+/.test(m);
  const tooSoon = (m) => /security purposes|only request this after|rate limit|too many/i.test(m || "");
  const offline = (m) => navigator.onLine === false || /network|fetch|abort|load failed/i.test(m || "");
  const HORS_LIGNE = "Pas de connexion. Vérifie ton Wi-Fi ou tes données, puis réessaie.";
  const dejaEnvoye = (m) => /security purposes|only request this after/i.test(m || ""); // Supabase : un code vient de partir à cette adresse
  const mailInvalide = (m) => /validate email|invalid (e-?mail|format)|email[^.]*is invalid|email_address_invalid/i.test(m || "");
  // Erreurs courantes de Supabase (en anglais) dites en français
  const enFrancais = (m) => /Invalid login/i.test(m) ? "E-mail ou mot de passe incorrect. Pas sûr de ton mot de passe ? Touche « Me connecter sans mot de passe » : tu recevras un code par e-mail."
    : /not confirmed/i.test(m) ? "Confirme d'abord ton adresse avec le code reçu par mail"
    : tooSoon(m) ? "Trop de demandes d'un coup. Attends une minute avant de redemander un code."
    : offline(m) ? HORS_LIGNE
    : mailInvalide(m) ? "Cette adresse e-mail n'est pas valide. Vérifie-la."
    : /already (been )?registered|already exists/i.test(m) ? "Ce compte existe déjà : connecte-toi, ou reçois un code de connexion."
    : /password should|weak password/i.test(m) ? "Ce mot de passe est trop faible : choisis-en un plus long, avec des lettres et des chiffres."
    : "Ça n'a pas marché. Réessaie dans un moment.";
  // 25/12/2026 4e passe : une adresse pour demander de l'aide (connexion et Réglages)
  const AIDE = '<p style="font-size:.875rem"><a href="mailto:contact@officinadisegni.fr?subject=Aide%20Jobolino" style="color:inherit">Besoin d\'aide ? Écris-nous : contact@officinadisegni.fr</a></p>';
  const escH = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  function login() {
    return new Promise((res) => {
      try { window.mesure && mesure("ecran_connexion"); } catch (e) {} 
      const d = ov("");
      const card = $(d, ".jb-card");
      const lien = () => (window.JB_NATIVE ? C.lien || "https://tulliodisegni-art.github.io/Jobello/" : location.origin + location.pathname);
      const meta = () => ({ app: "jobello", cgu: "2027-01-01", consentLe: new Date().toISOString() });
      const sayer = () => { const err = $(d, "#jb-err"); return (t, ok) => { err.textContent = t; err.className = "err" + (ok ? " ok" : ""); }; };
      /* Un seul appel à la fois : bouton grisé « Un instant… » pendant l'attente, rendu à la fin */
      let pris = false;
      const occupe = async (btn, fn) => {
        if (pris) return; pris = true;
        const texte = btn && (btn.dataset.lbl || btn.textContent);
        if (btn) btn.dataset.lbl = texte;
        if (btn) { btn.disabled = true; btn.textContent = "Un instant…"; }
        try { await fn(); }
        catch (e) { const s = $(d, "#jb-err"); if (s) { s.className = "err"; s.textContent = enFrancais(String((e && e.message) || "")); } }
        finally { pris = false; if (btn) { const err = $(d, "#jb-err"); btn.disabled = false; btn.textContent = err && err.textContent === HORS_LIGNE ? "Réessayer" : texte; } }
      };
      const finish = (u) => { try { localStorage.setItem("td.deja", "1"); } catch (e) {} d.remove(); res(u); };
      let lastMail = "";
      /* Premier écran (reel « onboarding premium ») : un nouveau venu voit « Créer mon compte » en gros bouton et
         « J'ai déjà un compte » en simple lien ; quelqu'un qui s'est déjà connecté sur cet appareil voit « Se connecter ». */
      let mode = (() => { try { return localStorage.getItem(DEJA) || localStorage.getItem("td.deja") || localStorage.getItem("jobello.auth") ? "in" : "up"; } catch (e) { return "in"; } })();
      function main(msg) {
        const up = mode === "up";
        const nbSoc = (() => { try { const n = localStorage.getItem("compte.soc"); return n == null ? (window.JB_NATIVE && window.Capacitor.getPlatform() === "ios" && window.Capacitor.Plugins.AppleConnexion ? 2 : 1) : +n; } catch (e) { return 1; } })(); // nombre de boutons vu la dernière fois
        card.innerHTML = `<img src="icons/icon-192.png" alt=""><h1>Jobolino</h1><p style="font-size:1rem;line-height:1.35;margin:4px 0 10px"><b>Mène ta recherche d'emploi.</b> Fais glisser les offres, Claude écrit ton CV et ta lettre.</p>
        <div class="jb-ex" aria-label="Exemple" style="text-align:left;border:1px solid rgba(14,122,90,.25);background:rgba(14,122,90,.06);border-radius:12px;padding:10px 12px;margin:0 0 12px;font-size:.875rem;line-height:1.35">
          <div style="display:flex;justify-content:space-between;gap:8px"><b>Vendeur·se en magasin</b><span class="jb-pct" style="font-weight:700;white-space:nowrap">92 %</span></div>
          <div style="opacity:.75">Groupe Lumen · Lyon · CDI</div>
          <div style="margin-top:6px">👉 Tu la gardes en la faisant glisser<br>✍️ CV adapté et lettre prêts en 30 secondes<br>📅 Relance et entretien dans ton agenda</div>
        </div>
        <div id="jb-soc" style="display:grid;gap:10px;align-content:start;min-height:${nbSoc ? nbSoc * 58 + 19 : 0}px"></div>
        ${window.JB_NATIVE ? "" : `<p style="font-size:.8125rem;opacity:.75;margin:0 0 10px">Tu utilises l'appli iPhone ou Android ? Ton compte y est séparé.</p>`}
        <label>E-mail<input id="jb-mail" type="email" autocomplete="username" inputmode="email" value="${escH(lastMail)}"></label>
        <label>Mot de passe<span class="jb-pw"><input id="jb-pass" type="password" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="${up ? "new-password" : "current-password"}"><button type="button" class="jb-eye" id="jb-eye" aria-pressed="false" aria-controls="jb-pass">Afficher</button></span></label>
        <div class="err" id="jb-err" role="alert"></div>
        ${up ? `<button id="jb-up">Créer mon compte</button><button type="button" class="jb-link" id="jb-sw">J'ai déjà un compte</button>` : `<button id="jb-in">Se connecter</button><button type="button" class="jb-link" id="jb-otp">Me connecter sans mot de passe</button><button type="button" class="jb-link" id="jb-fg">Mot de passe oublié</button><button type="button" class="jb-link" id="jb-sw">Créer un compte</button>`}<p style="font-size:.8125rem">En créant un compte, tu confirmes avoir au moins 15 ans (ou l'accord d'un parent) et tu acceptes les <a href="cgu.html" target="_blank" rel="noopener" style="color:inherit">conditions d'utilisation</a> et la <a href="confidentialite.html" target="_blank" rel="noopener" style="color:inherit">politique de confidentialité</a>.</p>${AIDE}`;
        const say = sayer();
        if (msg) say(msg);
        const go = (up) => occupe($(d, up ? "#jb-up" : "#jb-in"), () => envoyer(up));
        const envoyer = async (up) => {
          const email = $(d, "#jb-mail").value.trim(), password = $(d, "#jb-pass").value; lastMail = email; say("");
          // 8 à la création, comme partout ailleurs ; à la connexion on laisse passer les anciens mots de passe de 6
          if (!email || password.length < (up ? 8 : 6)) { say(up ? "E-mail et mot de passe (8 caractères minimum)" : email && password ? "Mot de passe trop court (6 caractères minimum)" : "E-mail et mot de passe"); return; }
          const r = up ? await sb.auth.signUp({ email, password, options: { emailRedirectTo: lien(), data: meta() } }) : await sb.auth.signInWithPassword({ email, password });
          if (r.error) {
            if (!up && /not confirmed/i.test(r.error.message)) { // compte jamais confirmé : on renvoie un code
              const s = await sb.auth.resend({ type: "signup", email, options: { emailRedirectTo: lien() } });
              if (!s.error || tooSoon(s.error.message)) return codeStep("inscription", email);
            }
            if (up && dejaEnvoye(r.error.message)) return codeStep("inscription", email); // le code vient déjà de partir
            say(enFrancais(r.error.message)); return;
          }
          // adresse déjà inscrite : Supabase ne le dit pas et n'envoie rien
          if (up && r.data.user && Array.isArray(r.data.user.identities) && !r.data.user.identities.length) { mode = "in"; main("Ce compte existe déjà : connecte-toi, ou reçois un code de connexion."); return; }
          try { window.mesure && mesure(up ? "compte_cree" : "connexion"); } catch (e) {} 
          if (!r.data.session) return codeStep("inscription", email);
          finish(r.data.user);
        };
        /* « Continuer avec Google » et « Continuer avec Apple » : un bouton n'apparaît que si le fournisseur est activé dans
           Supabase (Authentication › Providers). Site : Google. Appli iPhone : Apple puis Google. Appli Android : Google.
           Dans l'appli, Google refuse qu'on se connecte dans la page de l'appli : sa page s'ouvre dans le navigateur du
           téléphone puis revient dans l'appli (googleNatif, plus bas).
           Apple : module natif (ios/App/App/AppleConnexion.swift), sans mot de passe. Le nonce brut va à Supabase, sa version
           hachée chez Apple. Même e-mail vérifié qu'un compte existant (« Partager mon adresse e-mail ») : Supabase rattache
           Apple à ce compte. */
        const AppleCo = (() => { try { return window.JB_NATIVE && window.Capacitor.getPlatform() === "ios" && window.Capacitor.Plugins.AppleConnexion; } catch (e) { return null; } })();
        const GSVG = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>', ASVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.5 1.3-.1 1.7-.8 3.3-.8 1.5 0 1.9.8 3.3.8 1.4 0 2.2-1.2 3-2.4 1-1.4 1.3-2.7 1.4-2.8-.1 0-2.6-1-2.4-4.2zM13.9 5c.7-.8 1.2-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4z"/></svg>';
        (async () => {
          try {
            const j = await (await fetch(C.url + "/auth/v1/settings", { headers: { apikey: C.key } })).json();
            const ps = (AppleCo ? ["apple", "google"] : ["google"]).filter((p) => j && j.external && j.external[p]);
            try { localStorage.setItem("compte.soc", String(ps.length)); } catch (e) {}
            const box = $(d, "#jb-soc"); if (!box) return;
            if (!ps.length) { box.style.minHeight = "0"; return; }
            box.style.minHeight = "0";
            box.innerHTML = ps.map((p) => p === "apple" ? '<button type="button" class="jb-soc" id="jb-apple">' + ASVG + 'Continuer avec Apple</button>' : '<button type="button" class="jb-soc" id="jb-google">' + GSVG + 'Continuer avec Google</button>').join("") + '<div class="jb-or">ou avec ton e-mail</div>';
            const gb = $(d, "#jb-google");
            if (gb) gb.onclick = async () => {
              gb.disabled = true; say("Un instant…", true);
              if (!window.JB_NATIVE) {
                const r = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
                if (r.error) { gb.disabled = false; say(offline(r.error.message) ? HORS_LIGNE : "Connexion avec Google impossible pour l'instant."); }
                else setTimeout(() => (gb.disabled = false), 8000); // retour en arrière depuis la page de Google
                return;
              }
              try {
                const r = await googleNatif();
                if (r.error) throw r.error;
                if (!(r.data.user.user_metadata || {}).cgu) { try { await sb.auth.updateUser({ data: meta() }); } catch (e) {} }
                try { window.mesure && mesure("connexion"); } catch (e) {}
                finish(r.data.user);
              } catch (e) {
                gb.disabled = false;
                const m = String((e && (e.code || e.message)) || "");
                say(/ANNULE/.test(m) ? "" : offline(m) ? HORS_LIGNE : "Connexion avec Google impossible pour l'instant.");
              }
            };
            const ab = $(d, "#jb-apple");
            if (ab) ab.onclick = async () => {
              ab.disabled = true; say("Un instant…", true);
              try {
                const brut = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
                const a = await AppleCo.connecter({ nonce: brut });
                const r = await sb.auth.signInWithIdToken({ provider: "apple", token: a.identityToken, nonce: brut });
                if (r.error) throw r.error;
                const nom = [a.givenName, a.familyName].filter(Boolean).join(" "); // Apple ne le donne qu'à la toute première connexion
                if (nom && !(r.data.user.user_metadata || {}).full_name) { try { await sb.auth.updateUser({ data: Object.assign({ full_name: nom }, meta()) }); } catch (e) {} }
                try { window.mesure && mesure("connexion"); } catch (e) {}
                finish(r.data.user);
              } catch (e) {
                ab.disabled = false;
                const m = String((e && (e.code || e.message)) || "");
                say(/ANNULE/.test(m) ? "" : offline(m) ? HORS_LIGNE : "Connexion avec Apple impossible pour l'instant.");
              }
            };
          } catch (e) { const box = $(d, "#jb-soc"); if (box && !box.children.length) box.style.minHeight = "0"; }
        })();
        // Envoie un code (connexion sans mot de passe, ou mot de passe oublié) puis passe à l'écran du code
        const sendCode = (kind, btn) => occupe(btn, () => demanderCode(kind));
        const demanderCode = async (kind) => {
          const email = $(d, "#jb-mail").value.trim(); lastMail = email;
          if (!isMail(email)) { say("Entre d'abord ton adresse e-mail."); $(d, "#jb-mail").focus(); return; }
          say("Envoi du code…", true);
          const r = kind === "oubli" ? await sb.auth.resetPasswordForEmail(email, { redirectTo: C.lien || "https://tulliodisegni-art.github.io/Jobello/" }) : await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: lien(), data: meta() } });
          if (r.error && !dejaEnvoye(r.error.message)) { say(offline(r.error.message) || tooSoon(r.error.message) || mailInvalide(r.error.message) ? enFrancais(r.error.message) : "Envoi impossible, réessaie dans un moment."); return; }
          codeStep(kind, email);
        };
        if (up) $(d, "#jb-up").onclick = () => go(true);
        else { $(d, "#jb-in").onclick = () => go(false); $(d, "#jb-otp").onclick = () => sendCode("connexion", $(d, "#jb-otp")); $(d, "#jb-fg").onclick = () => sendCode("oubli", $(d, "#jb-fg")); }
        $(d, "#jb-sw").onclick = () => { lastMail = $(d, "#jb-mail").value.trim(); mode = up ? "in" : "up"; main(); };
        $(d, "#jb-pass").onkeydown = (e) => { if (e.key === "Enter") go(up); };
        $(d, "#jb-eye").onclick = () => { const p = $(d, "#jb-pass"), b = $(d, "#jb-eye"), show = p.type === "password"; p.type = show ? "text" : "password"; b.textContent = show ? "Masquer" : "Afficher"; b.setAttribute("aria-pressed", String(show)); p.focus(); };
      }
      // kind : "inscription" (confirmer l'adresse), "connexion" (sans mot de passe) ou "oubli" (nouveau mot de passe)
      function codeStep(kind, email) {
        const oubli = kind === "oubli";
        card.innerHTML = `<h1>Code reçu par e-mail</h1>
        <p>On vient d'envoyer un code à 6 chiffres à <b>${escH(email)}</b>. ${oubli ? "Tape-le, puis choisis ton nouveau mot de passe." : "Tape-le ici pour continuer."} Regarde aussi dans les indésirables.</p>
        <label>Code<input id="jb-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" autocapitalize="off"></label>
        ${oubli ? `<label>Nouveau mot de passe (8 caractères minimum)<span class="jb-pw"><input id="jb-np" type="password" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="new-password"><button type="button" class="jb-eye" id="jb-eye" aria-pressed="false" aria-controls="jb-np">Afficher</button></span></label>` : ""}
        <div class="err" id="jb-err" role="alert"></div>
        <button id="jb-ok">Valider</button><button type="button" class="jb-link" id="jb-again">Renvoyer le code</button><button type="button" class="jb-link" id="jb-back">Retour</button>${AIDE}`;
        const say = sayer(), code = $(d, "#jb-code"), np = $(d, "#jb-np"); setTimeout(() => code.focus(), 100);
        let refuse = ""; // code déjà refusé : on ne le renvoie pas
        const ok = () => occupe($(d, "#jb-ok"), valider);
        const valider = async () => {
          const token = code.value.replace(/\D/g, "");
          if (token.length < 6) { say("Entre le code à 6 chiffres reçu par e-mail."); return; }
          if (oubli && np.value.length < 8) { say("Nouveau mot de passe : 8 caractères minimum."); return; }
          const incorrect = "Code incorrect ou expiré. Vérifie-le, ou demande un nouveau code.";
          if (token === refuse) { say(incorrect); return; }
          say("Un instant…", true);
          if (oubli) codeRecovery = true;
          let r = await sb.auth.verifyOtp({ email, token, type: oubli ? "recovery" : "email" });
          if (r.error && kind === "inscription") r = await sb.auth.verifyOtp({ email, token, type: "signup" });
          if (r.error) { codeRecovery = false; const m = r.error.message; if (offline(m) || tooSoon(m)) { say(enFrancais(m)); return; } refuse = token;
            const saisi = code.value.replace(/\D/g, ""); // corrigé pendant la vérification : on vérifie le nouveau
            if (saisi !== token && saisi.length === 6) return valider();
            say(incorrect); return; }
          try { window.mesure && mesure(kind === "inscription" ? "compte_confirme" : "connexion"); } catch (e) {} 
          if (oubli) {
            const u = await sb.auth.updateUser({ password: np.value }); codeRecovery = false;
            if (u.error) { say("Tu es connecté. Ce mot de passe n'a pas été accepté : tu pourras le changer dans les Réglages."); setTimeout(() => finish(r.data.user), 2500); return; }
          }
          finish(r.data.user);
        };
        $(d, "#jb-ok").onclick = ok;
        code.onkeydown = (e) => { if (e.key === "Enter") (np ? np.focus() : ok()); };
        code.oninput = () => { const t = code.value.replace(/\D/g, ""); if (t.length === 6 && !np) ok(); };
        if (np) {
          np.onkeydown = (e) => { if (e.key === "Enter") ok(); };
          $(d, "#jb-eye").onclick = () => { const b = $(d, "#jb-eye"), show = np.type === "password"; np.type = show ? "text" : "password"; b.textContent = show ? "Masquer" : "Afficher"; b.setAttribute("aria-pressed", String(show)); np.focus(); };
        }
        $(d, "#jb-again").onclick = () => occupe($(d, "#jb-again"), async () => {
          refuse = ""; say("Envoi d'un nouveau code…", true);
          const r = kind === "oubli" ? await sb.auth.resetPasswordForEmail(email, { redirectTo: C.lien || "https://tulliodisegni-art.github.io/Jobello/" })
            : kind === "inscription" ? await sb.auth.resend({ type: "signup", email, options: { emailRedirectTo: lien() } })
            : await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: lien(), data: meta() } });
          say(!r.error ? "Nouveau code envoyé." : tooSoon(r.error.message) ? "Attends une minute avant de redemander un code." : "Envoi impossible, réessaie dans un moment.", !r.error);
        });
        $(d, "#jb-back").onclick = () => main();
      }
      let supprime = false; try { supprime = !!sessionStorage.getItem("compte.supprime"); sessionStorage.removeItem("compte.supprime"); } catch (e) {}
      main(supprime ? "Ton compte a été supprimé." : undefined);
    });
  }
  // Lien « nouveau mot de passe » reçu par e-mail : on demande le nouveau mot de passe dans l'appli.
  function nouveauMotDePasse() {
    if (document.getElementById("jb-np")) return;
    const d = ov(`<h1>Nouveau mot de passe</h1><p>Choisis un mot de passe d'au moins 8 caractères.</p>
      <label>Nouveau mot de passe<input id="jb-np" type="password" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="new-password"></label>
      <div class="err" id="jb-nerr" role="alert"></div><button id="jb-nok">Enregistrer</button><button class="ghost" id="jb-nx">Plus tard</button>`);
    const inp = $(d, "#jb-np"), err = $(d, "#jb-nerr"); setTimeout(() => inp.focus(), 100);
    $(d, "#jb-nx").onclick = () => d.remove();
    const ok = async () => {
      err.className = "err";
      if (inp.value.length < 8) { err.textContent = "8 caractères minimum."; return; }
      const b = $(d, "#jb-nok"); if (b.disabled) return; b.disabled = true;
      err.textContent = "Un instant…";
      let r; try { r = await sb.auth.updateUser({ password: inp.value }); } catch (e) { r = { error: e }; }
      if (r.error) { b.disabled = false; err.textContent = offline(r.error.message) ? HORS_LIGNE : "Impossible de changer le mot de passe. Réessaie."; return; }
      err.className = "err ok"; err.textContent = "Mot de passe changé ✓"; setTimeout(() => d.remove(), 1200);
    };
    $(d, "#jb-nok").onclick = ok; inp.onkeydown = (e) => { if (e.key === "Enter") ok(); };
  }
  if (sb) sb.auth.onAuthStateChange((ev) => { if (ev === "PASSWORD_RECOVERY" && !codeRecovery) setTimeout(nouveauMotDePasse, 300); });
  // Session retirée pendant que l'appli est ouverte (révoquée ailleurs) : on le dit, puis on nettoie et on revient à la connexion.
  // (setTimeout : supabase-js attend la fin de cet écouteur, on n'y rappelle pas la base)
  if (sb) sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT" && ouvert && !voulu) setTimeout(deconnecteMalgreSoi, 0); });
  let ready; window.jobelloReady = new Promise((r) => (ready = r));

  /* ---------- Réglages ---------- */
  window.jobelloSettings = function () {
    if (document.querySelector(".jb-ov")) return;
    const sansNotifs = !!window.JB_NATIVE && !window.JBPush; // Android : pas encore de notifications, on n'en parle pas
    const M = window.jobelloMesure;
    /* 26/12/2026 (Tullio : « tu peux pas faire grand-chose ») : les réglages mènent à tout ce qu'on règle, un bouton par chose.
       Rien n'est en double : chaque ligne ouvre l'écran qui existe déjà (fiche, agents, mails). La case « clé Anthropic » est
       retirée : Claude passe par le serveur pour tout le monde. */
    const S = typeof state !== "undefined" && state ? state : {}, P = S.profil || {}, F = P.fiche || null;
    const e = (x) => String(x == null ? "" : x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    const lig = (t, v) => v ? `<div><span>${t}</span> ${e(v)}</div>` : "";
    const resume = F ? lig("Contrats :", (F.contrats || []).join(", ") || "tous") + lig("Postes :", (P.postes || []).slice(0, 3).join(", ")) + lig("Où :", F.villeRecherche || F.ville || P.mobilite) + lig("Salaire :", P.salaire)
      : `<div>Ta fiche n'est pas encore remplie : sans elle, Jobolino te propose des offres de tout type (stages compris).</div>`;
    const lien = (id, t, s) => `<button class="ghost jb-lien" id="${id}"><b>${t}</b>${s ? `<span>${s}</span>` : ""}</button>`;
    const cp = window.jobelloCoachPlus && window.jobelloCoachPlus(), mails = !!(window.jobelloAlertesInfo && window.jobelloAlertesInfo().ouverts);
    let cal = ""; try { cal = localStorage.getItem("calendrier.choix") || ""; } catch (x) {}
    const coche = (id, on, html) => `<label class="jb-coche"><input type="checkbox" id="${id}" ${on ? "checked" : ""}> <span>${html}</span></label>`;
    const d = ov(`<h1 style="font-size:1.375rem">Réglages</h1>
      ${window.jobelloAutomatismes ? lien("jb-auto", "Mes automatismes", "Allumer ou éteindre : veille, mails, relances, réponses, envois") : ""}
      <h2>Ma recherche</h2><div class="jb-resume">${resume}</div>
      ${F ? lien("jb-f4", "Contrats, lieu, salaire, à éviter", "Décoche « Stage » pour ne plus en voir · entreprises à ne jamais contacter") + lien("jb-f2", "Postes que je vise", "Les intitulés avec lesquels Jobolino cherche")
        : lien("jb-f0", "Remplir ma fiche", "Contrats voulus, postes, lieu, salaire")}
      ${cp || mails ? `<h2>Mon agent</h2>${window.jobelloDirect ? lien("jb-ag", "Mes agents", "Ce que ton agent fait en ce moment") : ""}${mails ? lien("jb-ml", "Mes mails", e(window.jobelloMailsResume ? window.jobelloMailsResume() : "Brancher ou vérifier la lecture de tes mails")) : ""}
        ${cp ? window.jobelloCarteChrome?.(true) || "" : ""}
` : ""}
      <h2>Calendrier</h2><p style="text-align:left">Où vont tes entretiens quand tu touches « Ajouter au calendrier » : Google Agenda, ou un autre agenda (iPhone, Outlook…).</p>
      <div class="row jb-cal">${[["google", "Google Agenda"], ["autre", "Autre agenda"]].map(([v, l]) => `<button class="${cal === v ? "" : "ghost"}" data-cal-set="${v}">${l}</button>`).join("")}</div>
      ${sansNotifs ? `<h2>Notifications</h2><p style="text-align:left">Notifications : pas encore sur Android. Tes relances et entretiens restent dans « À faire » et dans l'Agenda.</p>` : `<h2>Notifications</h2>${lien("jb-notif", "Choisir mes notifications", "Envois, relances, entretiens, nouvelles offres")}
      ${coche("jb-discret", typeof S.profil?.notifDiscret === "boolean" ? S.profil.notifDiscret : ls.get("notifDiscret", false), "Mode discret : mes notifications ne nomment aucune société (« Rappel d'entretien demain à 14 h »)")}`}
      <h2>Apparence</h2><div class="row jb-theme">${[["auto","Auto"],["light","Clair"],["dark","Sombre"]].map(([v,l])=>`<button class="${ls.get("theme","auto")===v?"":"ghost"}" data-theme-set="${v}">${l}</button>`).join("")}</div>
      <h2>Langue</h2><div id="jb-lang-slot"></div>
      <h2>Claude et vie privée</h2>
      ${coche("jb-ia-ok", window.jobelloIA && window.jobelloIA.ok(), "J'accepte que Jobolino envoie à Claude (Anthropic) mon CV, ma fiche et l'annonce quand je touche un bouton Claude (ou à Gemini de Google, en secours si Claude ne répond pas), et, sans que je touche rien, le nom des entreprises de mes candidatures et offres pour trouver leur logo.")}
      ${M ? coche("jb-mes", M.ok(), "Aider à améliorer Jobolino : pages ouvertes, boutons touchés, erreurs et lenteurs sont envoyés à PostHog (serveurs en Europe), sans mon nom ni mon e-mail." + (M.refusNavigateur() ? " Ton navigateur demande à ne pas être suivi : rien n'est envoyé." : "")) : ""}
      ${window.jobelloIsOwner() ? `<h2>Partager Jobolino</h2><p style="text-align:left">Envoie le lien à un proche : il crée son compte et a son propre carnet, séparé du tien. Toi seul peux partager l'appli.</p><div class="row"><button class="ghost" id="jb-shr">Envoyer le lien</button></div>` : ""}
      <h2>Mes données</h2><p style="text-align:left">${user ? "Connecté : " + user.email + ". Tes données sont synchronisées (serveur en Europe) entre tes appareils qui utilisent " + (window.JB_NATIVE ? "l'appli Jobolino. Le site web Jobolino a un compte à part." : "le site web Jobolino. L'appli iPhone ou Android a un compte à part.") : "Tes données sont rangées sur cet appareil."} « Exporter » télécharge tes fiches et tes fichiers en un seul fichier.</p>
      <div class="row"><button class="ghost" id="jb-imp">Importer</button><button class="ghost" id="jb-exp">Exporter</button></div>
      <input id="jb-file" type="file" accept="application/json,.json" hidden>
      <div class="err" id="jb-err"></div>
      <p style="text-align:left;font-size:.875rem"><a href="confidentialite.html" target="_blank" rel="noopener" style="color:inherit">Confidentialité et utilisation de l'IA</a> · <a href="cgu.html" target="_blank" rel="noopener" style="color:inherit">Conditions d'utilisation</a></p>${AIDE}
      ${window.JB_NATIVE && user ? `<button class="ghost" id="jb-abo" style="display:none">Résilier ou gérer mon abonnement</button>` : ""}
      ${user ? `<button class="ghost" id="jb-me">Gérer mon compte (mot de passe, e-mail, changer de compte)</button><button class="ghost" id="jb-out">Se déconnecter</button><button class="ghost" id="jb-out-all">Se déconnecter de tous mes appareils</button><button class="ghost jb-danger" id="jb-del">Supprimer mon compte</button>` : ""}<button id="jb-close">Fermer</button>${window.jobelloIsOwner() || !/[?&#]proprio\b/.test(location.href) ? "" : `<button class="ghost" id="jb-own" style="font-size:.8125rem;opacity:.6;border:0">Propriétaire ?</button>`}`);
    d.querySelectorAll("[data-theme-set]").forEach((b) => (b.onclick = () => { window.jobelloTheme(b.dataset.themeSet); d.querySelectorAll("[data-theme-set]").forEach((x) => (x.className = x === b ? "" : "ghost")); }));
    // abonné Coach seulement (appli des stores) : la résiliation se fait chez Apple ou Google
    if ($(d, "#jb-abo") && window.jobolinoCoach) window.jobolinoCoach.lire(true).then((e) => { if (e && e.abonne) $(d, "#jb-abo").style.display = ""; });
    if ($(d, "#jb-abo")) $(d, "#jb-abo").onclick = () => window.open(window.Capacitor?.getPlatform?.() === "android" ? "https://play.google.com/store/account/subscriptions" : "https://apps.apple.com/account/subscriptions", "_blank");
    $(d, "#jb-close").onclick = () => d.remove();
    try { window.jobelloLangueReglage && window.jobelloLangueReglage($(d, "#jb-lang-slot")); } catch {}
    const fiche = (n) => () => { d.remove(); window.jobelloFiche && window.jobelloFiche(n); };
    if ($(d, "#jb-f4")) $(d, "#jb-f4").onclick = fiche(4);
    if ($(d, "#jb-f2")) $(d, "#jb-f2").onclick = fiche(2);
    if ($(d, "#jb-f0")) $(d, "#jb-f0").onclick = fiche(0);
    if ($(d, "#jb-ag")) $(d, "#jb-ag").onclick = () => { d.remove(); window.jobelloDirect(); };
    if ($(d, "#jb-ml")) $(d, "#jb-ml").onclick = () => { d.remove(); window.jobelloMesMails && window.jobelloMesMails(); };
    if ($(d, "#jb-auto")) $(d, "#jb-auto").onclick = () => { d.remove(); window.jobelloAutomatismes(); };
    d.querySelectorAll("[data-cal-set]").forEach((b) => (b.onclick = () => { try { localStorage.setItem("calendrier.choix", b.dataset.calSet); } catch (x) {} d.querySelectorAll("[data-cal-set]").forEach((x) => (x.className = x === b ? "" : "ghost")); }));
    if ($(d, "#jb-ia-ok")) $(d, "#jb-ia-ok").onchange = (e) => { if (window.jobelloIA) window.jobelloIA.set(e.target.checked); };
    if ($(d, "#jb-discret")) $(d, "#jb-discret").onchange = (e) => { if (window.jobelloDiscret) window.jobelloDiscret(e.target.checked); };
    if ($(d, "#jb-mes")) $(d, "#jb-mes").onchange = (e) => M.set(e.target.checked);
    if (user) $(d, "#jb-me").onclick = () => {
      if (!window.Compte) { $(d, "#jb-err").textContent = "Recharge l'appli pour ouvrir ton compte."; return; }
      d.remove();
      window.Compte.open({ sb, email: user.email, app: "Jobello", shared: !window.JB_NATIVE, link: C.lien || "https://tulliodisegni-art.github.io/Jobello/", minLen: 8, accent: "#0E7A5A",
        signOut: () => deconnecter(),
        deleteAccount: async () => {
          if (!confirm(await confSuppr())) return;
          try { await deleteAccount(); } catch (x) { alert(dirEchec(x)); }
        } });
    };
    if (user) $(d, "#jb-out").onclick = (e) => { e.currentTarget.disabled = true; deconnecter(); };
    if (user) $(d, "#jb-out-all").onclick = async (e) => {
      const b = e.currentTarget;
      if (!confirm("Te déconnecter de tous tes appareils, celui-ci compris" + (window.JB_NATIVE ? "" : " (sur Jobolino et sur les autres applis qui utilisent ce compte)") + " ? Les autres appareils seront déconnectés en moins d'une heure. Tes données restent dans ton compte.")) return;
      b.disabled = true;
      const err = $(d, "#jb-err"); err.className = "err info"; err.textContent = "Déconnexion…";
      voulu = true;
      // les notifications de tous les appareils du compte sont retirées AVANT : la base ne l'accepte que d'une personne connectée
      let echec; try {
        const r = await delai(sb.from("push_subs").delete().eq("user_id", user.id), 8000);
        echec = r?.error && !["42P01", "PGRST205"].includes(r.error.code) ? r.error : null; // pas de table : rien à retirer
        if (!echec) echec = (await delai(sb.auth.signOut({ scope: "global" }), 8000))?.error;
      } catch (x) { echec = x; }
      if (echec) { voulu = false; b.disabled = false; err.className = "err"; err.textContent = "Impossible pour l'instant : vérifie ta connexion et réessaie. Aucun appareil n'est déconnecté."; return; }
      await couperNotifs(); await nettoyerAppareil(); location.reload();
    };
    if (user) $(d, "#jb-del").onclick = async () => {
      const bouton = $(d, "#jb-del"); bouton.disabled = true;
      const question = await confSuppr(); bouton.disabled = false;
      if (!confirm(question)) return;
      const err = $(d, "#jb-err"); err.className = "err info"; err.textContent = "Suppression en cours…";
      try { await deleteAccount(); }
      catch (x) { err.className = "err"; err.textContent = dirEchec(x); }
    };
    if ($(d, "#jb-cl")) $(d, "#jb-cl").onclick = () => { d.remove(); window.jobelloConnecterClaude && window.jobelloConnecterClaude(); };
    if ($(d, "#jb-notif")) $(d, "#jb-notif").onclick = () => { d.remove(); window.jobelloNotifs && window.jobelloNotifs(); };
    if ($(d, "#jb-shr")) $(d, "#jb-shr").onclick = () => window.jobelloShare();
    if ($(d, "#jb-own") && window.Gate) $(d, "#jb-own").onclick = async () => { if (await window.Gate.ownerLogin()) { applyOwner(); d.remove(); window.jobelloSettings(); } };
    else if ($(d, "#jb-own")) $(d, "#jb-own").onclick = async () => { const c = prompt("Code propriétaire"); if (!c) return; if (await window.jobelloOwnerCode(c)) { d.remove(); window.jobelloSettings(); } else alert("Code incorrect"); };
    $(d, "#jb-imp").onclick = () => $(d, "#jb-file").click();
    $(d, "#jb-file").onchange = async (e) => {
      const f = e.target.files[0]; e.target.value = ""; if (!f) return; const err = $(d, "#jb-err");
      // 25/12/2026 : fichier vérifié, et rien d'écrasé sans le dire (une vieille sauvegarde remettait d'anciennes fiches par-dessus les récentes)
      let j = null; try { j = JSON.parse(await f.text()); } catch (x) {}
      if (!j || typeof j !== "object" || !j.docs || typeof j.docs !== "object") { err.className = "err"; err.textContent = "Ce fichier n'est pas une sauvegarde Jobolino (fichier « jobolino-mes-donnees-….json » créé par « Exporter »)."; return; }
      err.className = "err info"; err.textContent = "Lecture de la sauvegarde…";
      // ce qui existe déjà (fiches et fichiers) ; si on ne peut pas le savoir, on n'importe pas à l'aveugle
      let deja = 0, fichiersLa = new Set();
      try {
        const db = await window.claude.use("db"); for (const p of Object.keys(j.docs)) if (!AUTRES_APPLIS.test(p) && (await db.doc(p).get()).exists) deja++;
        const ids = Object.keys(j.blobs || {}).filter((id) => !AUTRES_APPLIS.test(id));
        if (ids.length && sb && user) { const rate = { liste: false, nombre: 0 }; fichiersLa = new Set(await listeFichiers(user.id, "", rate)); if (rate.liste) throw new Error("liste des fichiers illisible"); }
        deja += ids.filter((id) => fichiersLa.has(id)).length;
      } catch (x) { err.className = "err"; err.textContent = "Impossible de vérifier ce qui est déjà dans ton compte (connexion ?) : rien n'a été importé. Réessaie avec du réseau."; return; }
      let mode = "tout";
      if (deja) {
        if (confirm(`${deja} élément${deja > 1 ? "s" : ""} de cette sauvegarde existe${deja > 1 ? "nt" : ""} déjà dans ton compte.\n\nOK : les remplacer par la version de la sauvegarde (les changements faits depuis seront perdus).\nAnnuler : choisir une autre façon.`)) mode = "tout";
        else if (confirm("Ajouter seulement ce qui manque, sans toucher à ce qui existe déjà ?")) mode = "manquants";
        else { err.textContent = "Import annulé : rien n'a changé."; return; }
      }
      const prog = { n: 0, total: 0 };
      try {
        const n = await importData(j, (m) => (err.textContent = m), { mode, prog, fichiersLa });
        const manque = j.fichiersManquants;
        if (manque) { err.className = "err"; err.textContent = `Importé : ${n} élément${n > 1 ? "s" : ""}. Attention, cette sauvegarde était incomplète : ${manque.liste ? "tous tes fichiers n'y étaient pas" : manque.nombre > 1 ? manque.nombre + " fichiers n'y étaient pas" : "1 fichier n'y était pas"} (CV, lettres ou documents à remettre à la main).`; }
        else err.textContent = `C'est fait : ${n} élément${n > 1 ? "s" : ""} importé${n > 1 ? "s" : ""}.`;
        window.jobelloRefresh();
      }
      catch (x) {
        err.className = "err";
        const reseau = !navigator.onLine || /failed to fetch|networkerror|load failed/i.test(String(x && x.message || x));
        err.textContent = (reseau ? "Connexion coupée" : "Import interrompu (" + (x.message || x) + ")") + ` : ${prog.n} sur ${prog.total} importés. Relance le même fichier${reseau ? " quand le réseau revient" : ""} : ce qui est déjà importé sera simplement réécrit.`;
        window.jobelloRefresh();
      }
    };
    $(d, "#jb-exp").onclick = async () => {
      const err = $(d, "#jb-err"); err.className = "err info"; err.textContent = "Export en cours…";
      try {
        const data = await exportData((m) => (err.textContent = m));
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" })); a.download = "jobolino-mes-donnees-" + new Date().toISOString().slice(0, 10) + ".json"; a.click();
        const n = Object.keys(data.docs || {}).length, m = data.fichiersManquants;
        if (m) {
          err.className = "err";
          err.textContent = `Attention, export incomplet : ${m.liste ? "la liste de tes fichiers n'a pas pu être lue, tes fichiers (CV, lettres, documents) ne sont pas tous joints" : m.nombre > 1 ? m.nombre + " fichiers n'ont pas pu être joints" : "1 fichier n'a pas pu être joint"}. Le fichier téléchargé contient ${n > 1 ? "tes " + n + " éléments" : n + " élément"}. Réessaie avec du réseau avant de supprimer quoi que ce soit.`;
        } else { const nf = Object.keys(data.blobs || {}).length; err.textContent = `C'est prêt : ${n} élément${n > 1 ? "s" : ""} et ${nf} fichier${nf > 1 ? "s" : ""}.`; }
      } catch (x) { err.className = "err"; err.textContent = (!navigator.onLine || /failed to fetch|networkerror|load failed/i.test(String(x && x.message || x))) ? "Pas de connexion : réessaie quand le réseau revient." : "Export impossible : " + (x.message || x); }
    };
  };
  /* ---------- Suppression du compte (RGPD) ----------
     Sur le site, le compte est commun à plusieurs applis ; dans l'appli des stores, il ne sert qu'à Jobolino.
     On efface d'abord tous les fichiers de la personne (dossier « fichiers », sous-dossiers compris),
     puis delete_my_account supprime le compte et, en cascade, toutes ses lignes en base. */
  async function confSuppr() {
    // 25/12/2026 4e passe : un pass payé en cours est perdu avec le compte, on le dit avant
    let p = null;
    try { p = (await delai(sb.rpc("coachplus_etat"), 4000)).data; } catch (e) {}
    const perdu = !!(p && p.actif && p.palier === "coach_plus_pass");
    return (perdu ? "Ton pass Coach+ en cours est perdu. " : "") + "Supprimer ton compte pour de bon ? Tes candidatures, ton CV, tes lettres et tes documents en ligne sont effacés"
      + (window.JB_NATIVE ? "" : ", sur Jobolino et sur les autres applis qui utilisent ce compte")
      + ". Exporte tes données avant si tu veux les garder.";
  }
  let effaces = 0; // fichiers déjà effacés pendant cette suppression (pour ne pas dire « rien » à tort)
  async function wipeDir(bucket, prefix) {
    const st = sb.storage.from(bucket);
    for (let guard = 0; guard < 50; guard++) {
      const { data, error } = await st.list(prefix, { limit: 1000 });
      // Un fichier qui ne s'efface pas arrête tout : sinon le compte serait supprimé et le CV resterait en ligne
      if (error) throw new Error("tes fichiers n'ont pas pu être effacés (" + (error.message || "réseau") + ")");
      if (!data || !data.length) return;
      const files = data.filter((f) => f.id).map((f) => prefix + "/" + f.name);
      for (const dir of data.filter((f) => !f.id)) await wipeDir(bucket, prefix + "/" + dir.name);
      if (!files.length) return;
      const { error: rmErr } = await st.remove(files);
      if (rmErr) throw new Error("tes fichiers n'ont pas pu être effacés (" + (rmErr.message || "réseau") + ")");
      effaces += files.length;
    }
    throw new Error("trop de fichiers à effacer d'un coup, réessaie");
  }
  /* Compte créé avec « Continuer avec Apple » : avant de le supprimer, Apple demande de couper le lien (règle 5.1.1(v)).
     L'iPhone redemande un code à Apple (une touche) et la fonction « apple-revoque » le fait révoquer. Si ça échoue, la suppression continue. */
  async function appleRevoque() {
    try {
      const prov = (user && user.app_metadata && user.app_metadata.providers) || [];
      if (prov.indexOf("apple") < 0 || !(window.JB_NATIVE && window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === "ios" && window.Capacitor.Plugins && window.Capacitor.Plugins.AppleConnexion)) return;
      const a = await window.Capacitor.Plugins.AppleConnexion.connecter({});
      if (a && a.authorizationCode) await sb.functions.invoke("apple-revoque", { body: { code: a.authorizationCode } });
    } catch (e) {}
  }
  const dirEchec = (x) => (x && x.entier ? x.message : "La suppression n'a pas marché : " + ((x && x.message) || x) + ". Réessaie avec du réseau.");
  // 25/12/2026 4e passe : la base ne connaît plus ce compte (réponse perdue, ou supprimé depuis la page web)
  const dejaSupprime = (e) => !!e && (e.code === "user_not_found" || /user from sub claim|user not found/i.test(e.message || ""));
  async function compteExiste() { // "oui", "non" ou "?" (impossible de savoir)
    try { const { data, error } = await delai(sb.auth.getUser(), 10000); return dejaSupprime(error) ? "non" : !error && data && data.user ? "oui" : "?"; } catch (e) { return "?"; }
  }
  /* Seul « ce compte n'existe plus » (user_not_found) vide l'appareil : réseau coupé ou session expirée ne changent rien */
  const SUPPRIME = "compte.supprime"; // sessionStorage : le message à montrer sur l'écran de connexion
  let regarde = false;
  async function siSupprime() {
    if (regarde || voulu || !sb || !user || navigator.onLine === false) return;
    regarde = true;
    try {
      if ((await compteExiste()) === "non" && !voulu) {
        voulu = true;
        await couperNotifs();
        try { await delai(sb.auth.signOut({ scope: "local" }), 5000); } catch (e) {}
        await nettoyerAppareil();
        try { localStorage.removeItem(DEJA); localStorage.removeItem("td.deja"); sessionStorage.setItem(SUPPRIME, "1"); } catch (e) {}
        location.reload();
      }
    } finally { regarde = false; }
  }
  // Compte supprimé : plus rien sur l'appareil, et on le dit (avec ce qui reste à faire hors de Jobolino)
  async function apresSuppression(gmailCoupe, transfert) {
    voulu = true;
    await couperNotifs();
    try { await sb.auth.signOut({ scope: "local" }); } catch (e) {}
    await nettoyerAppareil();
    try { localStorage.removeItem(DEJA); localStorage.removeItem("td.deja"); } catch (e) {}
    alert("Compte supprimé. Pense à te déconnecter aussi de tes autres appareils."
      + (gmailCoupe ? "" : " Par contre, Jobolino n'a pas pu confirmer que l'accès à ton Gmail est coupé : par sécurité, retire « Jobolino » sur myaccount.google.com/permissions.")
      + (transfert ? " Si tu avais réglé un transfert de tes mails vers ton adresse Jobolino, supprime-le dans ta messagerie : sinon elle continue d'y envoyer tes mails." : ""));
    location.reload();
  }
  async function deleteAccount() {
    if (!sb || !user) throw new Error("pas connecté");
    // 2e passe du 23/12/2026 : on vérifie le réseau et la session AVANT d'effacer quoi que ce soit
    if (navigator.onLine === false) throw new Error("pas de réseau");
    const { error: ue } = await sb.auth.getUser();
    if (dejaSupprime(ue)) return apresSuppression(true, !!window.JB_NATIVE);
    if (ue) throw new Error("connexion au serveur impossible");
    effaces = 0;
    try {
      // sur le site, le compte sert aussi à Mijonote : mêmes dossiers que la page supprimer-compte.html
      for (const seau of window.JB_NATIVE ? ["fichiers"] : ["fichiers", "mj-public", "mj-envois"]) await wipeDir(seau, user.id);
      if (!window.JB_NATIVE) {
        const { data: fams, error: fe } = await sb.from("mj_membres").select("famille").eq("membre", user.id);
        if (fe) throw new Error("tes fichiers n'ont pas pu être effacés (" + (fe.message || "réseau") + ")");
        for (const f of fams || []) await wipeDir("mj-famille", f.famille + "/" + user.id);
      }
    } catch (x) {
      if (effaces) throw new Error("une partie de tes fichiers est déjà effacée, mais pas tous : ton compte n'a pas été supprimé");
      throw x;
    }
    // Accès Gmail de Coach+ (appli des stores) : révoqué chez Google avant que le compte disparaisse (après, le serveur ne saurait
    // plus à qui il est). Seulement si un Gmail est relié : sinon le serveur, injoignable, donnerait une fausse alerte.
    let gmailCoupe = true, transfert = !!window.JB_NATIVE; // transfert de mails : rappelé aussi quand on n'a pas pu le savoir
    if (window.JB_NATIVE && window.jbGmailOublier) {
      let relie = !!(window.jobelloGmailOk && window.jobelloGmailOk()), su = relie;
      try { const { data, error: ge } = await sb.rpc("coachplus_gmail"); if (!ge) { relie = !!(data && data.email); su = true; transfert = !!(data && data.adresse); } } catch (e) {}
      if (relie || !su) { const coupe = await window.jbGmailOublier(); if (relie) gmailCoupe = coupe; }
    }
    if (window.JB_NATIVE && window.jbCapturesOublier) await window.jbCapturesOublier(); // jamais bloquant
    await appleRevoque();
    voulu = true; // le « déconnecté » qui peut suivre est normal
    const { error } = await sb.rpc("delete_my_account");
    if (error) {
      // 25/12/2026 4e passe : la réponse a pu se perdre alors que le compte est bien supprimé, on vérifie avant de parler
      const reste = await compteExiste();
      if (reste !== "non") {
        voulu = false;
        const debut = effaces ? "tes fichiers sont déjà effacés, mais " : "";
        if (reste === "oui") throw new Error(debut + "ton compte n'a pas été supprimé");
        const x = new Error((effaces ? "Tes fichiers sont effacés. " : "") + "La réponse du serveur s'est perdue : je ne sais pas si ton compte est supprimé. Retouche « Supprimer mon compte » avec du réseau pour le vérifier.");
        x.entier = true; throw x;
      }
    }
    await apresSuppression(gmailCoupe, transfert);
  }
  /* Notifications de cet appareil coupées (ligne push_subs et abonnement), sans jamais bloquer si ça échoue */
  async function couperNotifs() {
    try { if (window.jbNotifsCouper) await Promise.race([window.jbNotifsCouper(), new Promise((ok) => setTimeout(ok, 4000))]); } catch (e) {}
  }
  async function deconnecter() { voulu = true; await couperNotifs(); try { await delai(sb.auth.signOut({ scope: "local" }), 5000); } catch (e) {} await nettoyerAppareil(); location.reload(); }
  // Session refusée par le serveur ou « Me reconnecter » : tout ce qui est à l'ancien compte part avant l'écran de connexion
  let oubli = null; // une seule fois, même si le démarrage et l'évènement SIGNED_OUT le demandent ensemble
  function oublierCompte() { voulu = true; return oubli || (oubli = (async () => { await couperNotifs(); await nettoyerAppareil(); location.reload(); })()); }
  // Déconnexion non voulue : rien ne disparaît sans prévenir (la personne est peut-être en train d'écrire)
  function deconnecteMalgreSoi() {
    if (voulu || document.querySelector(".jb-ov.jb-deco")) return;
    // une fenêtre modale de l'appli resterait au-dessus du message ; le clavier ne doit pas valider le bouton tout seul
    try { document.querySelectorAll("dialog[open]").forEach((x) => x.close()); document.activeElement && document.activeElement.blur(); } catch (e) {}
    // 25/12/2026 (4e passe) : fenêtre Partager : on ne se reconnecte pas ici, l'appli le fait ; le lien est gardé à la fermeture
    if (window.JB_FENETRE) { ov(`<img src="icons/icon-192.png" alt=""><h1>Ouvre Jobolino pour te reconnecter</h1><p>Ferme cette fenêtre : le lien est gardé, Jobolino te le proposera.</p>`).classList.add("jb-deco"); return; }
    const d = ov(`<img src="icons/icon-192.png" alt=""><h1>Déconnecté</h1><p>Tu as été déconnecté (session fermée sur un autre appareil ou expirée). Reconnecte-toi pour continuer.</p>
      <button id="jb-relog">Me reconnecter</button><button class="ghost" id="jb-effacer" style="font-size:.8125rem;opacity:.8">Effacer les données de cet appareil</button>`);
    d.classList.add("jb-deco");
    // compte supprimé ailleurs, téléphone prêté ou vendu : la personne décide, jamais tout seul
    $(d, "#jb-effacer").onclick = async (e) => {
      if (!window.confirm("Effacer de cet appareil ta copie du carnet et tes réglages ? Ce qui est enregistré sur ton compte n'est pas touché.")) return;
      e.target.disabled = true; voulu = true;
      await couperNotifs();
      try { await delai(sb.auth.signOut({ scope: "local" }), 5000); } catch (x) {}
      await nettoyerAppareil();
      try { localStorage.removeItem(DEJA); localStorage.removeItem("td.deja"); } catch (x) {}
      location.reload();
    };
    // reconnexion déjà faite dans un autre onglet : on recharge seulement, sans effacer la nouvelle session
    $(d, "#jb-relog").onclick = (e) => { e.target.disabled = true; if (sessionGardee()) return location.reload(); oublierCompte(); };
  }
  // À la déconnexion : rien de la session ne reste sur l'appareil (copie locale, clé IA, réglages du compte, widget, partages en attente)
  async function nettoyerAppareil() {
    try { Object.keys(localStorage).filter((k) => /^(jobello|jb|cp-)/i.test(k) && !/theme$/i.test(k)).forEach((k) => localStorage.removeItem(k)); } catch (e) {}
    try { localStorage.removeItem(MARQUE); } catch (e) {}
    // partages iPhone pas encore traités : le compte suivant ne doit pas les recevoir
    try { if (window.jbPartagesVider) await Promise.race([window.jbPartagesVider(), new Promise((ok) => setTimeout(ok, 1500))]); } catch (e) {}
    try { sessionStorage.clear(); } catch (e) {}
    try { indexedDB.deleteDatabase("jobello"); indexedDB.deleteDatabase("jobello-copie"); } catch (e) {}
    try { localStorage.removeItem("calendrier.choix"); } catch (e) {}
    try { if (window.jbPartageVider) await Promise.race([window.jbPartageVider(), new Promise((ok) => setTimeout(ok, 1500))]); } catch (e) {}
    try { if (window.jbWidgetVider) await Promise.race([window.jbWidgetVider(), new Promise((ok) => setTimeout(ok, 1500))]); } catch (e) {}
  }
  // format : { docs: { "candidatures/abc": {...}, "profil/main": {...} }, blobs: { id: { type, b64 } } }
  // mode "manquants" : ce qui existe déjà dans le compte n'est pas touché. Les données des autres applis ne sont jamais réécrites.
  async function importData(j, say, { mode = "tout", prog = { n: 0, total: 0 }, fichiersLa = new Set() } = {}) {
    const db = await window.claude.use("db"), docs = Object.entries(j.docs || {}).filter(([p]) => !AUTRES_APPLIS.test(p)), blobs = Object.entries(j.blobs || {}).filter(([id]) => !AUTRES_APPLIS.test(id));
    let n = 0; prog.total = docs.length + blobs.length;
    for (const [path, v] of docs) {
      if (!(mode === "manquants" && (await db.doc(path).get()).exists)) { await db.doc(path).set(v); n++; }
      if (++prog.n % 10 === 0) say(`Import : ${prog.n} / ${prog.total}`);
    }
    for (const [id, b] of blobs) { if (mode === "manquants" && fichiersLa.has(id)) { prog.n++; continue; } const bin = Uint8Array.from(atob(b.b64), (c) => c.charCodeAt(0)); await window.jobelloPutBlob(id, new Blob([bin], { type: b.type || "application/pdf" })); n++; prog.n++; say(`Import : ${prog.n} / ${prog.total}`); }
    return n;
  }
  /* Export complet (droit à la portabilité) : toutes les données Jobolino du compte, fichiers PDF et images compris.
     Les données des autres applis qui partagent le compte (Mijonote, Repz, Good Food…) ne sont pas incluses. */
  // même liste que supabase/synchro-tullio.sql ; « mijonote » seul (colonne col) compte aussi
  const AUTRES_APPLIS = /^(mijonote|goodfood|repz|qg|rc|rl|gf|mj|mach1|reparloc|cozyspots)(\/|$)/;
  const enB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, "")); r.onerror = rej; r.readAsDataURL(blob); });
  async function listeFichiers(prefix, rel, rate) {
    const out = [];
    for (let page = 0; page < 50; page++) {
      const { data, error } = await sb.storage.from("fichiers").list(prefix, { limit: 1000, offset: page * 1000 });
      if (error) rate.liste = true;
      if (error || !data || !data.length) break;
      for (const f of data) { if (f.id) out.push(rel + f.name); else if (!(rel === "" && AUTRES_APPLIS.test(f.name + "/"))) out.push(...(await listeFichiers(prefix + "/" + f.name, rel + f.name + "/", rate))); }
      if (data.length < 1000) break;
    }
    return out;
  }
  async function exportData(say) {
    say = say || (() => {});
    if (!sb || !user) {
      const cols = ["candidatures", "contacts", "documents", "societes", "cibles", "alertes", "profil", "mails", "demandes", "direct", "entrainement", "accueil", "reseau", "fichiers"], db = await window.claude.use("db"), out = { docs: {} };
      for (const c of cols) { const s = await db.collection(c).get(); s.docs.forEach((d) => (out.docs[c + "/" + d.id] = d.data())); }
      return out;
    }
    const out = { exporteLe: new Date().toISOString(), compte: user.email || "", docs: {}, blobs: {} };
    for (let from = 0; ; from += 500) {
      const { data, error } = await sb.from("docs").select("path,col,data").eq("owner", user.id).order("path").range(from, from + 499);
      if (error) throw error;
      (data || []).filter((r) => !AUTRES_APPLIS.test(r.col || r.path)).forEach((r) => (out.docs[r.path] = r.data));
      say(`Export : ${Object.keys(out.docs).length} éléments…`);
      if (!data || data.length < 500) break;
    }
    const rate = { liste: false, nombre: 0 }, fichiers = await listeFichiers(user.id, "", rate);
    let n = 0;
    for (const id of fichiers) {
      const { data: blob, error } = await sb.storage.from("fichiers").download(user.id + "/" + id);
      if (!error && blob) out.blobs[id] = { type: blob.type || "application/octet-stream", b64: await enB64(blob) };
      else rate.nombre++;
      say(`Export des fichiers : ${++n} / ${fichiers.length}`);
    }
    if (rate.liste || rate.nombre) out.fichiersManquants = rate;
    return out;
  }
  window.jobelloRemote = () => (user ? remote : null);
  window.jobelloSupa = () => (sb && user ? { sb, user } : null); // pour les notifications (notifs.js)
  window.jobelloShare = async () => {
    if (!window.jobelloIsOwner()) return;
    if (window.Gate) { window.Gate.invite(); return; } // une invitation à usage unique par personne
    const url = "https://tulliodisegni-art.github.io/Jobello/", data = { title: "Jobolino", text: "Jobolino, l'appli pour suivre ses candidatures. Ouvre le lien, puis Partager > Sur l'écran d'accueil pour l'installer.", url };
    try { if (navigator.share) { await navigator.share(data); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(url); } catch (e) { const t = document.createElement("textarea"); t.value = url; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove(); }
    const el = document.getElementById("toast"); if (el) { el.textContent = "Lien de Jobolino copié"; el.hidden = false; setTimeout(() => el.hidden = true, 2400); } else alert("Lien copié : " + url);
  };
  addEventListener("DOMContentLoaded", () => { const a = document.querySelector(".home-head .home-acts"); if (!a) return; const b = document.createElement("button"); b.type = "button"; b.id = "jb-share-btn"; b.hidden = !window.jobelloIsOwner(); b.className = "icon-btn"; b.setAttribute("aria-label", "Partager l'appli"); b.title = "Partager l'appli"; b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>'; b.onclick = () => window.jobelloShare(); a.prepend(b); });
  addEventListener("DOMContentLoaded", () => { const h = document.querySelector(".home-head"); const g = document.createElement("button"); g.type = "button"; g.className = "jb-gear"; g.setAttribute("aria-label", "Réglages"); g.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'; g.onclick = () => window.jobelloSettings(); (h || document.body).appendChild(g); });
  start();
})();
