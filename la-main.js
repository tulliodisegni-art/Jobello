/* « Prendre la main » (30/12/2026, Tullio : « ça remplit sous la fenêtre, pas sur la fiche », « il y a trop d'options »).
   UNE seule fenêtre : la vraie page de l'agent, gardée ouverte sur le serveur (agents-serveur/src/main.mjs), nette, à la
   taille de l'écran. Un vrai champ est posé sur chaque champ du site : on écrit dedans, avec le clavier du téléphone.
   Deux choix, proposés ensemble : « Je débloque, l'agent termine » ou « Je finis tout moi-même ».
   Ce qui est tapé (mot de passe compris) va droit dans la page du site : rien n'est gardé ici, ni journal, ni mémoire. */
(function () {
  const E = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const SERVEUR = window.JB_SERVEUR || "https://jobolino-agents.fly.dev";
  const dire = (t) => { try { toast(t); } catch {} };
  const jeton = async () => { try { const { data } = await window.jobelloSupa().sb.auth.getSession(); return data?.session?.access_token || ""; } catch { return ""; } };
  const dort = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const heure = (iso) => { try { return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h "); } catch { return ""; } };
  const hote = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const NOM = { cv: "CV", lettre: "Lettre" }, MIEN = { cv: "mon CV", lettre: "ma lettre" };

  const st = document.createElement("style");
  st.textContent = `
  .cp-ov.lm-ov{padding:0;overflow:hidden;bottom:auto;height:100%}
  .lm-ov *{box-sizing:border-box}
  .lm-haut{flex:none;display:flex;align-items:center;gap:8px;padding:calc(6px + env(safe-area-inset-top,0px)) 10px 6px;background:var(--surface);border-bottom:1px solid var(--line)}
  .lm-ov .lm-haut button{flex:none;min-height:44px;min-width:44px;padding:0 14px;border-radius:999px;border:0;background:var(--surface-2);color:var(--fg);font:700 .9375rem system-ui}
  .lm-haut .t{flex:1;min-width:0;text-align:center;line-height:1.25}.lm-haut b,.lm-haut small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lm-haut small{color:var(--muted);font-size:.8125rem}
  .lm-quoi{flex:none;padding:8px 14px;background:var(--accent-soft,#dff3ea);color:var(--fg);font-size:.9375rem;line-height:1.35;display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center}
  .lm-quoi:empty{display:none}.lm-quoi span{flex:1 1 160px}
  .lm-ov .lm-puce{flex:none;min-height:44px;padding:0 14px;border-radius:999px;border:0;background:var(--accent);color:var(--accent-ink,#fff);font:700 .875rem system-ui}
  .lm-quoi .ok{flex:none;font-weight:700;font-size:.875rem;color:var(--accent)}
  .lm-scene{flex:1 1 0;min-height:0;position:relative;overflow:hidden;background:var(--surface-2)}
  .lm-plan{position:absolute;top:0;left:50%;touch-action:none;user-select:none;-webkit-user-select:none;transform-origin:0 0;background:#fff;box-shadow:0 0 0 1px var(--line);cursor:pointer}
  .lm-plan img{display:block;width:100%;height:100%;pointer-events:none;-webkit-touch-callout:none}
  .lm-ov .lm-c{position:absolute;margin:0;min-width:0;min-height:0;max-width:none;border:0;border-radius:6px;background:transparent;color:transparent;caret-color:transparent;opacity:1;box-shadow:none;outline:0;appearance:none;-webkit-appearance:none;font-family:system-ui,-apple-system,sans-serif;line-height:1.3;resize:none;touch-action:none}
  .lm-ov .lm-c::placeholder{color:transparent}
  .lm-ov input.lm-c:-webkit-autofill:not(:focus):not(.sale){-webkit-text-fill-color:transparent;transition:background-color 9999s}
  .lm-ov .lm-c:focus,.lm-ov .lm-c.sale{background:#fff;color:#0e1f2b;caret-color:#0e7a5a;-webkit-text-fill-color:#0e1f2b;touch-action:auto;user-select:text;-webkit-user-select:text}
  .lm-ov .lm-c:focus{box-shadow:0 0 0 3px #2bb38a;z-index:3}.lm-ov .lm-c:focus::placeholder{color:#7a8a96;-webkit-text-fill-color:#7a8a96}
  .lm-ov select.lm-c:focus:not(.sale){background:transparent;color:transparent;-webkit-text-fill-color:transparent}.lm-ov select.lm-c option{color:#0e1f2b}
  .lm-ov .lm-c.avec-oeil{padding-right:76px!important}
  .lm-ov .lm-oeil{position:absolute;z-index:4;transform:translate(-100%,-50%);min-height:44px;min-width:72px;padding:0 12px;border:0;background:transparent;color:#0e7a5a;font:700 .9375rem system-ui;touch-action:manipulation}
  .lm-ov button.lm-c{cursor:pointer;box-shadow:0 0 0 2px #2bb38a inset}
  .lm-doigt{position:absolute;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;border:3px solid #2bb38a;pointer-events:none;z-index:5;animation:cpt .5s ease-out forwards}
  .lm-fil{position:absolute;top:0;left:0;right:0;height:3px;z-index:6;overflow:hidden;opacity:0;transition:opacity .2s}.lm-fil.on{opacity:1}
  .lm-fil::after{content:"";position:absolute;inset:0;width:35%;background:var(--accent);border-radius:3px;animation:lmf 1s linear infinite}
  .lm-bas{flex:none;padding:8px 12px calc(8px + env(safe-area-inset-bottom,0px));background:var(--surface);border-top:1px solid var(--line);display:flex;flex-direction:column;align-items:center;gap:2px}
  .lm-ov .lm-go{width:100%;max-width:520px;min-height:52px;padding:10px 16px;border:0;border-radius:16px;background:var(--accent);color:var(--accent-ink,#fff);font:800 1.0625rem system-ui}
  .lm-ov .lm-2{width:100%;max-width:520px;min-height:44px;padding:8px 14px;border:0;border-radius:14px;background:transparent;color:var(--accent);font:700 .9375rem system-ui}
  .lm-ov .lm-2.b{background:var(--surface-2);color:var(--fg);min-height:52px}.lm-ov .lm-2.r{color:var(--muted);font-weight:600}
  .lm-ov.clavier .lm-bas,.lm-ov.clavier .lm-quoi{display:none}
  .lm-page{flex:1;overflow-y:auto;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:12px;padding:20px 16px calc(20px + env(safe-area-inset-bottom,0px));text-align:center}
  .lm-page h2,.lm-feuille h2{margin:0;font-size:1.25rem;line-height:1.3}.lm-page p,.lm-feuille p{margin:0;max-width:480px;color:var(--muted);line-height:1.45}
  .lm-ov .lm-choix{width:100%;max-width:520px;min-height:92px;text-align:left;padding:16px 18px;border-radius:22px;border:2px solid var(--line);background:var(--surface);color:var(--fg);display:block;font:inherit;white-space:normal}
  .lm-ov .lm-choix.un{border-color:var(--accent)}.lm-choix b{display:block;font-size:1.0625rem;margin-bottom:4px}.lm-choix span{display:block;color:var(--muted);line-height:1.4;font-size:.9375rem;font-weight:400}
  .lm-rond{width:44px;height:44px;border-radius:50%;border:4px solid var(--line);border-top-color:var(--accent);animation:lmr .9s linear infinite}
  .lm-voile{position:absolute;inset:0;z-index:20;background:rgba(14,60,72,.38);display:flex;align-items:flex-end;justify-content:center}
  .lm-feuille{width:100%;max-width:560px;max-height:100%;overflow-y:auto;background:var(--surface);border-radius:26px 26px 0 0;padding:20px 16px calc(14px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;animation:cpin .2s ease-out}
  @media (min-width:700px){.lm-voile{align-items:center}.lm-feuille{border-radius:26px;padding-bottom:18px}}
  @keyframes lmf{from{left:-35%}to{left:100%}}@keyframes lmr{to{transform:rotate(1turn)}}
  @media (prefers-reduced-motion:reduce){.lm-rond,.lm-fil::after{animation-duration:3s}}`;
  document.head.appendChild(st);

  // ce que le site attend, en une phrase
  const QUOI = {
    connexion: "Connecte-toi, ou crée ton compte si tu n'en as pas.", compte: "Connecte-toi si tu as déjà un compte, sinon crée-le.",
    valider: "Tout est prérempli. Appuie sur le bouton du site pour créer ton compte, ou connecte-toi si tu en as déjà un.",
    captcha: "Coche « Je ne suis pas un robot ».", question: "Réponds à la question du site.", case: "Coche la case du site, si tu es d'accord.",
  };
  let ouverte = null; // { cid, id } de la fenêtre affichée
  window.jobelloMainAffichee = () => ouverte;

  /** o : { cid, entreprise, poste, main (déjà ouverte), surTelephone() (facultatif : ouvrir le site hors de cette fenêtre) } */
  window.jobelloFenetreMain = function (o) {
    if (ouverte) return;
    let main = o.main || null, mode = "", v = null, fini = false, relance = false, cherche = 0, tactile = false;
    ouverte = { cid: o.cid, id: main?.id || "" };
    const ov = document.createElement("div"); ov.className = "cp-ov lm-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Prendre la main");
    ov.innerHTML = `<div class="lm-haut"><button type="button" data-ec="fermer" data-lm="fermer">Fermer</button><div class="t"><b>${E(o.entreprise || "Ta candidature")}</b><small>${E(o.poste || "")}</small></div><button type="button" data-lm="retour" aria-label="Page précédente du site" style="visibility:hidden;font-size:1.625rem;line-height:1">‹</button></div><div class="lm-corps" style="display:contents"></div>`;
    const corps = ov.querySelector(".lm-corps"), sous = ov.querySelector(".lm-haut small"), dos = ov.querySelector("[data-lm=retour]");
    document.body.appendChild(ov); const derriere = [...document.body.children].filter((x) => x !== ov && !x.inert && !/^(SCRIPT|STYLE)$/.test(x.tagName) && !x.matches("#toast,.toast,[role=status],[aria-live]")); derriere.forEach((x) => (x.inert = true)); try { lockScroll(); } catch {}
    const avantFocus = document.activeElement;
    const coupe = new AbortController();
    const quitter = (msg) => { if (fini) return; fini = true; cherche++; coupe.abort(); mesure?.disconnect(); clearInterval(rebours); vv?.removeEventListener("resize", cadrer); vv?.removeEventListener("scroll", cadrer); removeEventListener("resize", tourner); document.removeEventListener("keydown", clavierOrdi, true); ov.remove(); derriere.forEach((x) => (x.inert = false)); ouverte = null; try { unlockScroll(); } catch {} try { avantFocus?.focus({ preventScroll: true }); } catch {} if (msg) dire(msg); try { window.jobelloMainFermee?.(); render(); } catch {} };

    /* ---------- écrans simples : choix, attente, échec ---------- */
    const ecran = (h) => { corps.innerHTML = `<div class="lm-page">${h}</div>`; dos.style.visibility = "hidden"; };
    const ICI = window.JB_NATIVE ? "" : " Fais-le ici, même si tu es déjà connecté dans ton navigateur : ton agent a le sien.";
    const motif = () => { const a = QUOI[main?.action] ? main.action : o.action; return (QUOI[a] || "") + (["connexion", "compte", "inscription", "valider"].includes(a) ? ICI : ""); };
    /* 30/12/2026 (passe) : deux appuis rapides ne valident pas le bouton qui vient d'apparaître sous le doigt
       (« J'ai envoyé » puis « Oui, elle est envoyée » : la candidature passait « envoyée » sans être partie). */
    let neuf = 0;
    const apparu = () => { neuf = Date.now() + 600; };
    // agent arrêté par la personne : il ne terminera pas, on ne le promet plus
    const arrete = () => !!window.jobelloAgentArrete?.();
    function choix() {
      const q = motif();
      if (arrete()) return ecran(`<h2>Ton agent est arrêté</h2><p>${main ? "La page du site est encore ouverte : tu peux finir toi-même." : "Il ne terminera pas cette candidature tant que tu ne le relances pas, dans « Mes agents »."}</p>${main ? `<button type="button" class="lm-choix un" data-lm="tout"><b>Je finis tout moi-même</b><span>Tu remplis et tu envoies sur le site. Ton CV et ta lettre sont prêts à être joints.</span></button>` : o.surTelephone ? `<button type="button" class="lm-go" data-lm="telephone">Je finis tout moi-même</button>` : ""}`);
      ecran(`<h2>Comment veux-tu faire ?</h2>${q ? `<p>Le site attend une étape de ta part. ${E(q)}</p>` : `<p>Tu vas voir la page du site, là où en est ton agent.</p>`}
        <button type="button" class="lm-choix un" data-lm="debloquer"><b>Je débloque, l'agent termine</b><span>Tu fais juste l'étape qui coince. Il reprend au même endroit, remplit la suite et envoie.</span></button>
        <button type="button" class="lm-choix" data-lm="tout"><b>Je finis tout moi-même</b><span>Tu remplis et tu envoies sur le site. Ton CV et ta lettre sont prêts à être joints.</span></button>`);
    }
    function attente(prepare) {
      ecran(`<div class="lm-rond" role="status" aria-label="Chargement"></div><h2>${prepare ? "Ton agent prépare la page" : "J'ouvre la page du site"}</h2><p data-t>${prepare ? "Il joint ton CV et ta lettre et remplit ce qu'il peut, puis te passe la main." : o.lent ? "Compte une à deux minutes : ton agent démarre, puis te passe la main." : "Ton agent démarre et te passe la main : compte environ 30 secondes."}</p><p data-j></p>`);
    }
    // le site refuse notre serveur : réessayer ne servirait à rien, on propose tout de suite ce qui marche
    function refuse() {
      cherche++;
      ecran(`<h2>Ce site bloque ton agent</h2><p>Il refuse notre serveur, mais pas toi : finis ta candidature directement sur le site. Rien n'est parti.</p>${o.surTelephone ? `<button type="button" class="lm-go" data-lm="telephone">Je finis tout moi-même</button>` : ""}`);
    }
    function echec(titre, texte) {
      cherche++;
      ecran(`<h2>${E(titre)}</h2><p>${E(texte)}</p><button type="button" class="lm-go" data-lm="reessayer">Réessayer</button>${o.surTelephone ? `<button type="button" class="lm-2 b" data-lm="telephone">${window.JB_NATIVE ? "Ouvrir le site sur mon téléphone" : "Ouvrir le site dans un onglet"}</button>` : ""}`);
    }

    async function appel(chemin, corpsJson, base) {
      // serveur muet : on abandonne au bout d'une minute, et la boucle réessaie (AbortSignal.any manque avant iOS 17.4)
      const un = new AbortController(), stop = () => un.abort(), minute = setTimeout(stop, 60e3);
      if (coupe.signal.aborted) stop(); else coupe.signal.addEventListener("abort", stop);
      try {
        const r = await fetch((base || adresse()) + chemin, { method: corpsJson ? "POST" : "GET", body: corpsJson ? JSON.stringify(corpsJson) : undefined, cache: "no-store", signal: un.signal, headers: { authorization: "Bearer " + (await jeton()), ...(corpsJson ? { "content-type": "application/json" } : {}) } });
        const j = await r.json().catch(() => ({}));
        if (r.status === 410) throw Object.assign(new Error("fin"), { fin: true });
        if (r.status === 403) throw Object.assign(new Error("refus"), { refus: true });
        if (!r.ok) throw new Error("http " + r.status);
        return j;
      } catch (e) {
        throw e.name === "AbortError" && !coupe.signal.aborted ? Object.assign(new Error("muet"), { muet: true }) : e;
      } finally { clearTimeout(minute); coupe.signal.removeEventListener("abort", stop); }
    }
    const adresse = () => String(main.serveur || SERVEUR).replace(/\/$/, "") + "/main/" + main.id;
    const surete = (m) => /^https:\/\//.test(m.serveur || SERVEUR) || /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(m.serveur || SERVEUR);

    /* L'agent travaille encore, ou s'est arrêté : on demande la page, il la donne à sa prochaine étape. */
    async function obtenir() {
      const tour = ++cherche, debut = Date.now(); let rates = 0; relance = false;
      const retard = o.lent ? 120e3 : 0; // site : la relance passe d'abord par la recopie entre les deux bases (une minute)
      const prepare = !!o.prepare && mode === "debloquer"; // compte à créer : l'agent joint les PDF et préremplit d'abord
      attente(prepare);
      while (!fini && tour === cherche) {
        let r = null;
        try { r = await appel("/demander", { cand: o.cid, ...(prepare ? { voir: true } : {}) }, SERVEUR + "/main"); rates = 0; }
        catch (e) { if (fini || tour !== cherche) return; if (e.refus) return echec("Accès refusé", "Reconnecte-toi à Jobolino, puis réessaie."); if ((rates += e.muet ? 13 : 1) > 25) return echec("Ton agent ne répond pas", "Vérifie ta connexion, puis réessaie."); }
        if (fini || tour !== cherche) return;
        if (r?.main) { main = { ...r.main, serveur: SERVEUR }; ouverte.id = main.id; return page(); }
        const env = (typeof state !== "undefined" && state?.cands?.find((c) => c.id === o.cid)?.envoi) || {};
        if (r && !r.enCours && !relance) { relance = Date.now(); if (!(await window.jobelloRouvrirPage?.(o.cid, !prepare))) return tour === cherche && !fini && echec("La page ne peut pas s'ouvrir", "Ton agent ne peut pas reprendre cette candidature pour l'instant. Regarde sa fiche."); }
        else if (relance && r && !r.enCours && env.statut === "bloquee" && Date.parse(env.fin) > debut && (env.action === "navigateur" || /refuse notre serveur/i.test(env.raison || ""))) return refuse();
        else if (relance && r && !r.enCours && Date.now() - relance > 8e3 && env.statut === "bloquee") return echec("Ton agent n'a pas pu ouvrir la page", (env.raison || "Le site ne répond pas").replace(/[.\s]+$/, "") + ".");
        if (env.statut === "envoyee") return quitter(env.demo ? "Démonstration : rien n'a été envoyé." : "Ton agent a tout terminé : candidature envoyée ✓");
        const t = corps.querySelector("[data-t]"), et = corps.querySelector("[data-j]"), s = Date.now() - debut;
        if (et) et.textContent = (r?.enCours && o.etape?.()) || "";
        if (t && s > (prepare ? 150e3 : 60e3) + retard) t.textContent = "C'est plus long que prévu. Tu peux attendre ici, ou fermer : rien n'est perdu.";
        if (s > (prepare ? 420e3 : 170e3) + retard) return echec("Toujours pas de page", "Ton agent est occupé ailleurs. Réessaie dans un moment.");
        await dort(1500);
      }
    }

    /* ---------- la page du site ---------- */
    let scene, plan, img, quoi, bas, fil, k = 1, envoyee = null, enVol = 0, partage = false, passeVue = false, rebours = null;
    const champs = new Map(); // r -> { el, c, sale, timer }
    const vv = window.visualViewport;
    const ecrit = () => { const a = document.activeElement; return a?.classList?.contains("lm-c") && a.tagName !== "BUTTON" ? a : null; };

    function page() {
      if (!surete(main)) return quitter("Cette page ne peut pas s'ouvrir.");
      corps.innerHTML = `<div class="lm-quoi"></div><div class="lm-scene"><div class="lm-fil on"></div><div class="lm-page" data-charge><div class="lm-rond" role="status" aria-label="Chargement"></div></div><div class="lm-plan" hidden><img alt="La page du site" draggable="false"></div></div><div class="lm-bas"></div>`;
      scene = corps.querySelector(".lm-scene"); plan = corps.querySelector(".lm-plan"); img = plan.querySelector("img"); quoi = corps.querySelector(".lm-quoi"); bas = corps.querySelector(".lm-bas"); fil = corps.querySelector(".lm-fil");
      champs.clear(); v = null; envoyee = null; passeVue = false; dos.style.visibility = "";
      habiller(); brancherDoigt(); mesure?.disconnect(); mesure?.observe(scene);
      taille(); suivre(main.id);
    }

    // la page du site prend la place exacte de la scène (jamais quand le clavier est ouvert : elle bougerait sous les doigts)
    function taille() {
      if (!scene || ecrit()) return;
      const l = Math.round(Math.min(1280, scene.clientWidth)), h = Math.round(scene.clientHeight); if (l < 200 || h < 200) return;
      if (envoyee && envoyee.l === l && Math.abs(envoyee.h - h) < 2) return;
      envoyee = { l, h };
      geste({ type: "taille", largeur: l, hauteur: h, dpr: Math.min(3, Math.max(1.5, devicePixelRatio || 2)) });
    }
    let tT = null;
    const tourner = () => { clearTimeout(tT); tT = setTimeout(() => { cadrer(); taille(); }, 350); };
    addEventListener("resize", tourner);
    const mesure = window.ResizeObserver ? new ResizeObserver(tourner) : null; // bandeau de consigne plus haut, écran tourné…
    // clavier du téléphone : la fenêtre suit la partie visible, et le champ où l'on écrit reste sous les yeux
    let monte = 0;
    function cadrer() {
      if (fini) return;
      const a = ecrit(), petit = !!a && tactile;
      ov.classList.toggle("clavier", petit);
      if (vv && vv.scale < 1.05) { ov.style.height = petit ? vv.height + "px" : ""; ov.style.top = petit ? vv.offsetTop + "px" : ""; }
      if (!scene) return;
      monte = 0;
      if (petit) { const H = scene.clientHeight, y = a.offsetTop, b = y + a.offsetHeight; if (b > H - 16) monte = Math.min(b - H + Math.min(90, H / 4), y - 8); }
      placer();
    }
    vv?.addEventListener("resize", cadrer); vv?.addEventListener("scroll", cadrer);
    const placer = () => { if (plan) plan.style.transform = `translate(calc(-50% + ${doigt.dx}px), ${doigt.dy - Math.max(0, monte)}px)`; };

    /* Les gestes partent un par un, dans l'ordre. */
    let file = Promise.resolve();
    const geste = (a, siErreur) => { enVol++; if (a.type !== "taille") gestes++; fil?.classList.add("on"); return (file = file.then(async () => {
      if (fini || !main) return null;
      const id = main.id;
      try {
        const j = await appel("/geste", a);
        if (fini || main?.id !== id) return null;
        if (j.message) dire(j.message);
        if (j.jusqua) main.jusqua = j.jusqua;
        if (j.image) await montrer(j, a.type === "defiler" ? a : null);
        return j;
      } catch (e) { if (fini || e.name === "AbortError") return null; if (e.fin) refermee(id); else { dire(e.muet ? "Pas de réponse : regarde la page avant de recommencer." : "Pas de connexion : ça n'est pas parti."); siErreur?.(); } return null; }
    }).finally(() => { if (!--enVol) fil?.classList.remove("on"); })); };

    const refermee = (id) => { if (fini || main?.id !== id) return; main = null; clearInterval(rebours); ov.querySelector(".lm-voile")?.remove(); cherche++; ov.classList.remove("clavier"); ov.style.height = ov.style.top = ""; echec("La page s'est refermée", "Le temps est écoulé, ou ton agent a repris. Ton agent peut la rouvrir."); };

    // la page change toute seule (chargement, message d'erreur…) : le serveur répond dès qu'il y a du nouveau
    async function suivre(id) {
      let rates = 0;
      while (!fini && main?.id === id) {
        if (document.hidden || partage || doigt.actif) { await dort(250); continue; }
        try { const j = await appel("/vue?depuis=" + (v?.version || 0)); rates = 0; if (!fini && main?.id === id && j.image && !doigt.actif && !doigt.enVol) await montrer(j); else if (!j.pareil) await dort(300); }
        catch (e) { if (fini) return; if (e.fin) return refermee(id); if ((rates += e.muet ? 3 : 1) >= 6 && !v) return echec("La page ne s'affiche pas", "Vérifie ta connexion, puis réessaie."); await dort(Math.min(4000, 600 * rates)); }
      }
    }

    let rendu = Promise.resolve();
    const montrer = (j, defile) => (rendu = rendu.then(async () => {
      if (fini || v && j.version < v.version) return;
      const i = new Image(); i.src = j.image; try { await i.decode(); } catch { return; }
      if (fini || !plan) return;
      const nouvelle = !v || v.url !== j.url;
      v = j; if (j.jusqua && main) main.jusqua = j.jusqua;
      img.src = i.src; plan.hidden = false; scene.querySelector("[data-charge]")?.remove();
      k = Math.min(scene.clientWidth / j.largeur, 1);
      plan.style.width = j.largeur * k + "px"; plan.style.height = j.hauteur * k + "px";
      if (defile) { doigt.dx += defile.dx || 0; doigt.dy += defile.dy || 0; if (!doigt.actif && !doigt.enVol) doigt.dx = doigt.dy = 0; }
      else if (!doigt.actif) doigt.dx = doigt.dy = 0;
      poser(j.champs || []); placer();
      sous.textContent = hote(j.url) || o.poste || "";
      if (nouvelle) passeVue = false;
      habiller();
      if (j.choix && !partage) fichiers(null);
      if (j.passe && !confirme() && mode === "debloquer" && !passeVue && !ecrit()) { passeVue = true; passee(); }
    }).catch(() => {}));

    /* ---------- un vrai champ sur chaque champ du site ---------- */
    const TYPES = { email: "email", tel: "tel", url: "url", password: "password", date: "date", month: "month", time: "time", week: "week", "datetime-local": "datetime-local", file: "" };
    // voir ce qu'on tape (30/12/2026, mot de passe refusé sans savoir pourquoi) : sur cet écran seulement, recaché en quittant le champ
    function oeil(el) {
      const b = document.createElement("button"); b.type = "button"; b.className = "lm-oeil"; b.tabIndex = -1;
      const dire2 = () => { const vu = el.type === "text"; b.textContent = vu ? "Cacher" : "Voir"; b.setAttribute("aria-label", vu ? "Cacher le mot de passe" : "Voir le mot de passe"); };
      const poserOeil = () => { b.style.left = el.offsetLeft + el.offsetWidth + "px"; b.style.top = el.offsetTop + el.offsetHeight / 2 + "px"; };
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); });
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", (e) => { e.stopPropagation(); const n = el.value.length; el.type = el.type === "text" ? "password" : "text"; dire2(); try { el.focus({ preventScroll: true }); el.setSelectionRange(n, n); } catch {} });
      el.addEventListener("focus", () => { if (b.isConnected) return; dire2(); poserOeil(); plan.appendChild(b); el.classList.add("avec-oeil"); });
      el.addEventListener("blur", () => { b.remove(); el.type = "password"; el.classList.remove("avec-oeil"); });
    }
    function creer(c) {
      const el = document.createElement(c.t === "file" ? "button" : c.t === "liste" ? "select" : c.t === "long" ? "textarea" : "input");
      el.className = "lm-c"; const f = { el, c, sale: false, timer: null };
      if (c.t === "file") { el.type = "button"; el.addEventListener("click", () => { if (!doigt.glisse) fichiers(c.r, f.c.nom); }); return f; }
      if (el.tagName === "INPUT") el.type = TYPES[c.t] || "text";
      if (c.t === "number") el.inputMode = "decimal"; else if (c.im) el.inputMode = c.im;
      // identifiant : ni majuscule ajoutée, ni espace laissé par la suggestion de l'iPhone (le site répondait « mot de passe incorrect »)
      const ident = c.t === "email" || /^(username|email)/.test(c.ac) || (c.t === "text" && /e-?mail|courriel|identifiant|login|utilisateur|user ?name/i.test(c.nom));
      el.autocapitalize = !ident && (c.t === "text" || c.t === "long") ? "sentences" : "off"; el.spellcheck = false; el.setAttribute("autocorrect", "off");
      el.autocomplete = /^(username|email|current-password|new-password|one-time-code|name|given-name|family-name|tel|street-address|postal-code)/.test(c.ac) ? c.ac : c.t === "password" ? "current-password" : ident ? "username" : "off";
      if (c.t !== "liste") el.enterKeyHint = c.t === "long" ? "enter" : "go";
      const unique = c.max === 1; // code à cases
      if (c.max > 1) el.maxLength = c.max;
      const envoyer = () => { clearTimeout(f.timer); f.timer = null; if (!f.sale || f.parti === el.value) return; const t = f.parti = el.value; geste({ type: "ecrire", r: f.c.r, texte: ident ? t.trim() : t }, () => { f.parti = null; }).then((j) => { if (j && !j.message && el.value === t && !f.timer) { f.sale = false; f.parti = null; if (document.activeElement !== el) el.classList.remove("sale"); } }); };
      f.envoyer = c.t === "liste" ? () => {} : envoyer;
      el.addEventListener("pointerdown", (e) => { tactile = e.pointerType !== "mouse"; });
      el.addEventListener("focus", () => {
        if (c.t !== "liste") setTimeout(cadrer, 180); // après le toucher : rien ne bouge sous le doigt
        // le site voit aussi le toucher (calendrier, liste de suggestions…)
        if (!unique && c.t !== "liste" && v) geste({ type: "toucher", x: (f.c.x + Math.min(f.c.w / 2, 60)) / v.largeur, y: (f.c.y + f.c.h / 2) / v.hauteur });
      });
      el.addEventListener("blur", () => { envoyer2(); setTimeout(() => { if (!ecrit()) { cadrer(); tourner(); } }, 60); });
      if (c.t === "password") oeil(el);
      const envoyer2 = () => { f.envoyer(); if (!f.sale) el.classList.remove("sale"); };
      if (c.t === "liste") el.addEventListener("change", () => { f.sale = true; el.classList.add("sale"); geste({ type: "choisir", r: f.c.r, index: el.selectedIndex }).then(() => { f.sale = false; el.classList.remove("sale"); }); el.blur(); });
      else if (unique) {
        el.addEventListener("input", () => { const t = el.value; if (!t) return; el.value = t.slice(-1); el.classList.add("sale"); geste({ type: "frappe", r: f.c.r, texte: t }).then(() => el.classList.remove("sale")); const L = [...champs.values()].filter((x) => x.c.max === 1); L[L.indexOf(f) + 1]?.el.focus({ preventScroll: true }); });
        el.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !el.value) { const L = [...champs.values()].filter((x) => x.c.max === 1); geste({ type: "touche", touche: "Backspace" }); L[L.indexOf(f) - 1]?.el.focus({ preventScroll: true }); } });
      } else {
        el.addEventListener("input", () => { f.sale = true; f.parti = null; el.classList.add("sale"); clearTimeout(f.timer); f.timer = setTimeout(envoyer, 350); });
        el.addEventListener("keydown", (e) => { if (e.key === "Enter" && c.t !== "long" && !e.isComposing) { e.preventDefault(); envoyer(); el.blur(); geste({ type: "touche", touche: "Enter" }); } });
      }
      return f;
    }
    function poser(L) {
      const vus = new Set();
      for (const c of L) {
        vus.add(c.r);
        let f = champs.get(c.r);
        if (f && f.c.t !== c.t && !(f.c.t === "password" && c.t === "text" || f.c.t === "text" && c.t === "password")) { f.el.remove(); f = null; }
        if (!f) { f = creer(c); champs.set(c.r, f); plan.appendChild(f.el); }
        const el = f.el, actif = document.activeElement === el; f.c = c;
        const oeil = c.pd > 24 && c.t !== "file" && c.t !== "liste" ? c.pd : 0; // bouton « afficher le mot de passe », loupe… dans le champ
        el.style.left = c.x * k + "px"; el.style.top = c.y * k + "px"; el.style.width = (c.w - oeil) * k + "px"; el.style.height = c.h * k + "px";
        el.setAttribute("aria-label", c.nom || (c.t === "file" ? "Fichier à joindre" : "Champ du site"));
        if (c.t === "file") { el.style.boxShadow = c.fichiers?.length ? "none" : ""; continue; }
        el.style.fontSize = Math.max(16, (c.taille || 16) * k) + "px"; el.style.padding = `${c.t === "long" ? c.ph0 || 6 : 0}px 4px 0 ${Math.min(c.w / 3, Math.max(6, c.pg || 0)) * k}px`; if (c.t !== "long") el.style.paddingTop = "0";
        if (c.t === "liste") { const h = (c.options || []).map(([t, d]) => `<option${d ? " disabled" : ""}>${E(t)}</option>`).join(""); if (f.h !== h) { el.innerHTML = f.h = h; } if (!f.sale) el.selectedIndex = c.v; continue; }
        el.placeholder = c.t === "password" && c.plein && !el.value ? "Déjà rempli" : c.ph || "";
        // le site corrige ou vide un champ : on suit, sauf pendant qu'on écrit dedans
        if (!f.sale && !actif && !f.timer) { if (c.t === "password") { if (!c.plein) el.value = ""; } else if (el.value !== c.v) el.value = c.v ?? ""; }
      }
      for (const [r, f] of champs) if (!vus.has(r)) { if (document.activeElement === f.el && (f.sale || doigt.enVol)) continue; clearTimeout(f.timer); f.el.remove(); champs.delete(r); }
    }
    const toutEnvoyer = async () => { const a = ecrit(); a?.blur(); champs.forEach((f) => f.envoyer?.()); await file; };

    /* ---------- le doigt : toucher, et faire défiler comme un vrai site ---------- */
    const doigt = { actif: false, glisse: false, enVol: false, dx: 0, dy: 0, rx: 0, ry: 0, x: 0.5, y: 0.5 };
    async function pousser() {
      if (doigt.enVol) return; doigt.enVol = true;
      while (!fini && main && (Math.abs(doigt.rx) >= 1 || Math.abs(doigt.ry) >= 1)) {
        const dx = doigt.rx, dy = doigt.ry; doigt.rx = doigt.ry = 0;
        const r = await geste({ type: "defiler", x: doigt.x, y: doigt.y, dx: Math.round(dx / k), dy: Math.round(dy / k), rapide: true }); if (!r) break;
      }
      doigt.enVol = false; if (!doigt.actif) { doigt.dx = doigt.dy = doigt.rx = doigt.ry = 0; placer(); }
    }
    const glisser = (dx, dy) => { const H = scene.clientHeight * 0.9; doigt.dx = Math.max(-H, Math.min(H, doigt.dx + dx)); doigt.dy = Math.max(-H, Math.min(H, doigt.dy + dy)); doigt.rx -= dx; doigt.ry -= dy; placer(); pousser(); };
    function brancherDoigt() {
      let p = null, ax = "", vit = 0, t0 = 0, surChamp = false;
      const versPlan = (e) => { const r = plan.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
      plan.addEventListener("pointerdown", (e) => { tactile = e.pointerType !== "mouse"; surChamp = !!e.target.closest(".lm-c"); doigt.glisse = false; if (e.pointerType === "mouse" || !e.isPrimary || e.target === document.activeElement) return; p = { x: e.clientX, y: e.clientY }; ax = ""; vit = 0; t0 = e.timeStamp; const q = versPlan(e); doigt.x = q.x; doigt.y = q.y; doigt.inertie = 0; });
      const bouge = (e) => {
        if (!p || !e.isPrimary) return;
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        if (!ax) { if (Math.hypot(dx, dy) < 9) return; ax = Math.abs(dx) > Math.abs(dy) ? "x" : "y"; doigt.actif = doigt.glisse = true; ecrit()?.blur(); try { plan.setPointerCapture(e.pointerId); } catch {} }
        const dt = Math.max(1, e.timeStamp - t0); t0 = e.timeStamp; p = { x: e.clientX, y: e.clientY };
        const d = ax === "x" ? dx : dy; vit = vit * 0.6 + (d / dt) * 0.4; glisser(ax === "x" ? dx : 0, ax === "y" ? dy : 0);
      };
      const lache = () => {
        if (!p) return; p = null; if (!doigt.actif) return;
        const tour = doigt.inertie = Math.random(); let w = Math.abs(vit) > 0.15 ? vit * 16 : 0;
        const roule = () => { if (fini || doigt.inertie !== tour || Math.abs(w) < 0.6) { if (doigt.inertie === tour || fini) { doigt.actif = false; if (!doigt.enVol) { doigt.dx = doigt.dy = 0; placer(); } } return; } glisser(ax === "x" ? w : 0, ax === "y" ? w : 0); w *= 0.94; requestAnimationFrame(roule); };
        roule(); setTimeout(() => { doigt.glisse = false; }, 80);
      };
      plan.addEventListener("pointermove", bouge); plan.addEventListener("pointerup", lache); plan.addEventListener("pointercancel", lache);
      plan.addEventListener("click", (e) => {
        if (doigt.glisse || surChamp || e.target.closest(".lm-c")) return;
        const q = versPlan(e), d = document.createElement("i"); d.className = "lm-doigt"; d.style.left = q.x * 100 + "%"; d.style.top = q.y * 100 + "%"; plan.appendChild(d); setTimeout(() => d.remove(), 600);
        champs.forEach((f) => f.envoyer?.()); ecrit()?.blur();
        geste({ type: "toucher", x: q.x, y: q.y });
      });
      let wT = null;
      plan.addEventListener("wheel", (e) => { e.preventDefault(); const q = versPlan(e); doigt.x = q.x; doigt.y = q.y; doigt.actif = true; const u = e.deltaMode === 1 ? 30 : 1; glisser(-e.deltaX * u, -e.deltaY * u); clearTimeout(wT); wT = setTimeout(() => { doigt.actif = false; }, 160); }, { passive: false });
    }

    /* ---------- consignes et boutons ---------- */
    const confirme = () => !!(v && window.jobelloPageConfirmation?.(v.url));
    let quoiH = "", basH = "", puces = [], pucesPour = "", gestes = 0;
    function habiller() {
      if (!quoi) return;
      if (mode !== "tout" && arrete()) mode = "tout";
      const L = v?.joints || [], vides = [...champs.values()].filter((f) => f.c.t === "file" && !f.c.fichiers?.length).map((f) => f.c), prets = (v?.prets || []).filter((x) => !L.includes(x));
      const pour = (x) => vides.find((c) => (x === "cv" ? /\bcv\b|curriculum|r[ée]sum[ée]/i : /lettre|motivation|cover/i).test(c.nom)) || (vides.length === 1 && !/lettre|motivation|cover/i.test(vides[0].nom) === (x === "cv") ? vides[0] : null);
      const txt = confirme() ? "Le site confirme : ta candidature est partie." : mode === "tout" ? "Touche un champ pour écrire, puis envoie sur le site." : motif() || "Fais ce qui manque, puis rends la main à ton agent.";
      const joints = confirme() || !L.length ? "" : L.length > 1 ? "CV et lettre joints ✓" : NOM[L[0]] + (L[0] === "cv" ? " joint ✓" : " jointe ✓"), vues = confirme() ? [] : prets.map((x) => [x, pour(x)]).filter(([, c]) => c);
      // la puce agrandit le bandeau et peut pousser le champ hors de l'image : elle reste jusqu'au prochain geste, sinon la page saute sans fin
      const clef = (v?.url || "") + "|" + gestes, garde = confirme() || pucesPour !== clef ? [] : puces.filter(([x]) => prets.includes(x) && !vues.some(([y]) => y === x));
      puces = [...vues, ...garde]; pucesPour = clef;
      const q = `<span${puces.length ? ' style="flex-basis:100%"' : ""}>${E(txt)}</span>${joints ? `<b class="ok">${joints}</b>` : ""}${puces.map(([x, c]) => `<button type="button" class="lm-puce" data-lm="joindre" data-f="${x}" data-r="${E(c.r)}">Joindre ${MIEN[x]}</button>`).join("")}`;
      if (q !== quoiH || !quoi.innerHTML) quoi.innerHTML = quoiH = q;
      const parti = confirme() || mode === "tout";
      const b = `<button type="button" class="lm-go" data-lm="${parti ? "envoyee" : "fini"}">${parti ? "J'ai envoyé ma candidature" : "C'est fait, l'agent reprend"}</button>` + (confirme() || arrete() ? "" : `<button type="button" class="lm-2" data-lm="${parti ? "vers-agent" : "vers-tout"}">${parti ? "Laisser l'agent terminer" : "Je finis tout moi-même"}</button>`);
      if (b !== basH || !bas.innerHTML) { const avant = bas.querySelector(".lm-go")?.dataset.lm; bas.innerHTML = basH = b; if (avant !== bas.querySelector(".lm-go").dataset.lm) apparu(); }
    }
    function feuille(h) {
      ov.querySelector(".lm-voile")?.remove(); ecrit()?.blur();
      const f = document.createElement("div"); f.className = "lm-voile"; f.innerHTML = `<div class="lm-feuille" role="dialog" aria-modal="true">${h}</div>`;
      f.addEventListener("click", (e) => { if (e.target === f) f.querySelector('[data-lm="rester"],[data-lm="sans-fichier"],[data-lm="attends"]')?.click(); });
      ov.appendChild(f); apparu(); f.querySelector("button")?.focus({ preventScroll: true });
    }
    const replier = () => ov.querySelector(".lm-voile")?.remove();
    function fichiers(r, nom) {
      partage = true; const P = v?.prets || [];
      feuille(`<h2>Quel fichier joindre ?</h2>${nom ? `<p>Le site demande : ${E(nom)}</p>` : ""}${P.map((x) => `<button type="button" class="lm-2 b" data-lm="joindre" data-f="${x}" data-r="${E(r || "")}">${x === "cv" ? "Mon CV" : "Ma lettre de motivation"} (PDF)</button>`).join("") || `<p>Ton agent n'a pas de PDF prêt pour cette candidature.</p>`}<button type="button" class="lm-2 r" data-lm="sans-fichier">Annuler</button>`);
    }
    // l'étape est passée : l'agent reprend tout seul, sauf si la personne veut continuer
    function passee() {
      let n = 6; feuille(`<h2>C'est passé ✓</h2><p>Ton agent reprend dans <b data-n>${n}</b> secondes.</p><button type="button" class="lm-go" data-lm="fini">Il peut reprendre</button><button type="button" class="lm-2" data-lm="attends">Attends, je n'ai pas fini</button>`);
      clearInterval(rebours); rebours = setInterval(() => { if (document.hidden) return; const e = ov.querySelector("[data-n]"); if (!e) return clearInterval(rebours); if (--n <= 0) { clearInterval(rebours); return rendre(); } e.textContent = n; }, 1000);
    }
    let rend = false;
    async function rendre(type = "fini") {
      if (rend) return; rend = true; clearInterval(rebours); replier();
      await toutEnvoyer();
      const j = await geste({ type }); rend = false;
      if (!j) return;
      quitter(type === "envoyee" ? "Bravo, c'est noté : candidature envoyée par toi." : type === "abandon" ? "Ton agent s'arrête là. Elle reste dans « À toi de jouer »." : arrete() ? "C'est noté. Ton agent est arrêté : il ne continuera pas tout seul." : "Merci ! Ton agent reprend et termine la candidature.");
    }
    function fermer() {
      if (ov.querySelector(".lm-voile")) { const x = ov.querySelector('[data-lm="rester"],[data-lm="sans-fichier"],[data-lm="attends"]'); return x ? x.click() : replier(); }
      if (main && v && corps.contains(scene)) return feuille(`<h2>Tu fermes la fenêtre ?</h2><p>Ce que tu as rempli est gardé sur la page.</p>
        ${confirme() ? `<button type="button" class="lm-go" data-lm="envoyee-ok">J'ai envoyé ma candidature</button>` : arrete() ? "" : `<button type="button" class="lm-go" data-lm="fini">L'agent termine</button>`}<button type="button" class="lm-2 b" data-lm="plus-tard">Je reviens dans quelques minutes</button>
        <button type="button" class="lm-2 r" data-lm="abandon">${arrete() ? "Laisser cette candidature" : "Arrêter l'agent sur cette candidature"}</button><button type="button" class="lm-2" data-lm="rester">Rester ici</button>`);
      if (corps.querySelector(".lm-rond")) return feuille(`<h2>Tu fermes la fenêtre ?</h2><p>La page n'est pas encore ouverte.</p>
        <button type="button" class="lm-go" data-lm="laisser">L'agent continue sans moi</button><button type="button" class="lm-2 b" data-lm="pause">Mettre cette candidature en pause</button><button type="button" class="lm-2" data-lm="rester">Attendre encore</button>`);
      quitter();
    }
    const annulerDemande = () => appel("/demander", { cand: o.cid, annuler: true }, SERVEUR + "/main").catch(() => {});

    ov.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-lm]"); if (!b || b.disabled) return; e.preventDefault();
      const a = b.dataset.lm;
      if (Date.now() < neuf && b.closest(".lm-voile,.lm-bas")) return;
      if (a === "fermer") return fermer();
      if (a === "retour") { await toutEnvoyer(); return geste({ type: "retour" }); }
      if (a === "debloquer" || a === "tout") { mode = a; return main ? page() : obtenir(); }
      if (a === "reessayer") { main = null; return obtenir(); }
      if (a === "telephone") { annulerDemande(); const f = o.surTelephone; f(); return quitter(); }
      if (a === "vers-tout") { mode = "tout"; return habiller(); }
      if (a === "vers-agent") { mode = "debloquer"; passeVue = true; return habiller(); }
      if (a === "envoyee") { if (confirme()) return rendre("envoyee"); return feuille(`<h2>Le site a bien confirmé l'envoi ?</h2><p>D'habitude, il affiche « Merci » ou « Candidature reçue ».</p><button type="button" class="lm-go" data-lm="envoyee-ok">Oui, elle est envoyée</button><button type="button" class="lm-2" data-lm="rester">Pas encore</button>`); }
      if (a === "envoyee-ok") return rendre("envoyee");
      if (a === "fini") return rendre("fini");
      if (a === "abandon") return rendre("abandon");
      if (a === "attends") { clearInterval(rebours); return replier(); }
      if (a === "rester") return replier();
      if (a === "plus-tard") { await toutEnvoyer(); return quitter("La page reste ouverte quelques minutes. Si tu ne reviens pas, ton agent s'arrête là et rien n'est perdu."); }
      if (a === "laisser") { annulerDemande(); return quitter("Ton agent continue tout seul."); }
      if (a === "pause") { b.disabled = true; annulerDemande(); cherche++; await window.jobelloPauseSite?.(o.cid, false); return quitter(); }
      if (a === "sans-fichier") { replier(); partage = false; if (v?.choix) geste({ type: "sansfichier" }); return; }
      if (a === "joindre") { replier(); await toutEnvoyer(); const j = await geste({ type: "joindre", fichier: b.dataset.f, ...(b.dataset.r ? { r: b.dataset.r } : {}) }); partage = false; if (j && !j.message) dire(b.dataset.f === "cv" ? "Ton CV est joint ✓" : "Ta lettre est jointe ✓"); }
    });
    const clavierOrdi = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fermer(); } };
    document.addEventListener("keydown", clavierOrdi, true);
    choix(); setTimeout(() => ov.querySelector(".lm-choix")?.focus({ preventScroll: true }), 50);
  };
})();
