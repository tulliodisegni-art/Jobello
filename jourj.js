/* Jobolino : bloc « Le jour J » dans l'onglet Prépa (#entrainement) et rappel sur la fiche (Préparer l'entretien).
   Contenu dans jourj-data.js (conseils de Myriam Fernandes, reformulés). Rien à installer, pas d'IA.
   - L'antisèche (7 règles d'or) visible en haut de l'onglet, sous l'entretien blanc.
   - 6. Questions pièges : la méthode en étapes colorées, un exemple à adapter, « ma version », « Je la maîtrise ».
   - 7. Le jour J de A à Z : avant, appel et visio, voix et corps, posture, questions à poser (étoiles), conclure et relancer, salaire, erreurs.
   - 8. Quiz « Que fais-tu ? » : une situation, trois réactions, la bonne en vert et pourquoi.
   Progression dans docs path entrainement/jourj : { ok: { id: true }, mine: { id: "texte" }, fav: [ids], quiz: { faits, justes, vus: { id: 1|0 } } } */
(function () {
  const J = window.JB_JOURJ; if (!J) return;
  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (s, r = document) => r.querySelector(s);
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const LAB = { g: "À dire", b: "Il vérifie", y: "Piège", r: "À éviter" };
  const COL = { g: "cg", b: "cb", y: "cy", r: "cr" };
  const vid = (v) => (v && v.length ? `<a class="jj-src" href="https://www.instagram.com/reel/${h(v[0])}/" target="_blank" rel="noopener" title="La vidéo d'origine">▶ vidéo</a>` : "");
  const POSER = (J.themes.find((t) => t.id === "poser") || { items: [] }).items;

  let P = { ok: {}, mine: {}, fav: [], quiz: { faits: 0, justes: 0, vus: {} } };
  const ui = { quiz: null, rep: null, edit: null, open: null };
  let db = null, saveT = 0;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(async () => { if (!db) return; try { await db.doc("entrainement/jourj").set({ ...P, updatedAt: new Date().toISOString() }); } catch { window.toast && toast("Enregistrement refusé, réessaie."); } }, 500); };

  /* ---------- Style ---------- */
  const st = document.createElement("style");
  st.textContent = `
  .jj-card{border-radius:18px;border:1px solid var(--line);background:var(--surface);padding:14px;display:flex;flex-direction:column;gap:10px}
  .jj-card h2{margin:0;font-family:var(--display);font-size:1.125rem}.jj-card>p{margin:0;color:var(--muted);font-size:.875rem}
  .jj-regles{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px;counter-reset:jj}
  .jj-regles>li{counter-increment:jj;border-radius:12px;background:var(--accent-soft)}
  .jj-regles>li>details>summary{list-style:none;cursor:pointer;padding:8px 10px 8px 38px;position:relative;font-weight:700;line-height:1.4}
  .jj-regles>li>details>summary::-webkit-details-marker{display:none}
  .jj-regles>li>details>summary::before{content:counter(jj);position:absolute;left:10px;top:8px;width:20px;height:20px;border-radius:999px;background:var(--accent);color:#fff;font-size:.75rem;display:grid;place-items:center}
  .jj-regles>li p{margin:0;padding:0 10px 9px 38px;font-size:.875rem;line-height:1.5;color:var(--muted)}
  .jj-src{font-size:.75rem;color:var(--muted);text-decoration:none;white-space:nowrap;font-weight:600}.jj-src:hover{color:var(--accent)}
  .jj-foot{font-size:.75rem;color:var(--muted);margin:0}.jj-foot a{color:var(--accent)}
  .en-c.cr{border-color:#d64545;background:rgba(214,69,69,.1)}.en-c.cr b{color:#b3261e}
  .jj-steps{display:flex;flex-direction:column;gap:5px}
  .jj-th{display:flex;flex-direction:column;gap:6px}
  .jj-th>details{border:1px solid var(--line);border-radius:12px}
  .jj-th>details>summary{list-style:none;cursor:pointer;padding:10px 12px;font-weight:700;display:flex;gap:8px;align-items:center}
  .jj-th>details>summary::-webkit-details-marker{display:none}
  .jj-th>details>summary small{margin-left:auto;color:var(--muted);font-weight:500}
  .jj-th>details[open]>summary{color:var(--accent)}
  .jj-items{list-style:none;margin:0;padding:0 12px 12px;display:flex;flex-direction:column;gap:8px}
  .jj-items li{display:flex;flex-direction:column;gap:2px;line-height:1.45}
  .jj-items li b{font-weight:700}.jj-items li span{font-size:.875rem;color:var(--muted)}
  .jj-items.rouge li b{color:#b3261e}
  @media (prefers-color-scheme:dark){:root:not([data-theme=light]) .en-c.cr b,:root:not([data-theme=light]) .jj-items.rouge li b{color:#ff8a80}}[data-theme=dark] .en-c.cr b,[data-theme=dark] .jj-items.rouge li b{color:#ff8a80}
  .jj-items li .l{display:flex;gap:8px;align-items:flex-start}.jj-items li .l b{flex:1}
  .jj-star{background:transparent;border:0;padding:0 2px;font-size:1.125rem;line-height:1;min-height:0;cursor:pointer;color:var(--muted)}
  .jj-star[aria-pressed="true"]{color:#d9a400}
  .jj-quiz .sit{font-size:1rem;font-weight:700;line-height:1.4;margin:0}
  .jj-quiz .en-choices{grid-template-columns:1fr}
  .jj-quiz .en-choices button{text-align:left;justify-content:flex-start;white-space:normal;line-height:1.4;min-height:44px}
  .jj-fiche{border-radius:12px;background:var(--accent-soft);padding:2px 0}
  .jj-fiche>summary{list-style:none;cursor:pointer;padding:9px 12px;font-weight:700;color:var(--accent)}.jj-fiche>summary::-webkit-details-marker{display:none}
  .jj-fiche ol{margin:0;padding:0 12px 6px 32px;display:flex;flex-direction:column;gap:4px;font-size:.875rem;line-height:1.45}
  .jj-fiche .row{padding:4px 12px 10px}
  .jj-fiche .lbl2{display:block;padding:6px 12px 2px;font-size:.75rem;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
  .jj-fiche ul{margin:0;padding:0 12px 6px 32px;font-size:.875rem;line-height:1.45}`;
  document.head.appendChild(st);

  /* ---------- Rendu ---------- */
  function reglesHTML() {
    return `<ol class="jj-regles">${J.regles.map((r) => `<li><details><summary>${h(r.t)}</summary><p>${h(r.d)} ${vid(r.v)}</p></details></li>`).join("")}</ol>`;
  }
  function carteHTML() {
    return `<div class="jj-card" id="jj"><h2>🎤 Le jour J : les 7 règles d'or</h2><p>À relire une minute avant d'entrer. Touche une règle pour le détail.</p>${reglesHTML()}
      <div class="en-row"><button type="button" class="small primary" data-jj-goto="jj-f-quiz">🎲 Quiz : que fais-tu ?</button><button type="button" class="small" data-jj-goto="jj-f-pieges">🎯 Questions pièges</button><button type="button" class="small" data-jj-goto="jj-f-az">📋 Le jour J de A à Z</button></div>
      <p class="jj-foot">D'après les vidéos de ${h(J.source.nom)}, coach carrière et recrutement (<a href="${h(J.source.url)}" target="_blank" rel="noopener">${h(J.source.compte)}</a>), reformulées.</p></div>`;
  }
  const legende = `<div class="en-leg"><span><i style="background:#17a06b"></i>à dire</span><span><i style="background:#3b7dd8"></i>ce qu'il vérifie</span><span><i style="background:#d9a400"></i>piège</span><span><i style="background:#d64545"></i>à éviter</span></div>`;

  function piegesHTML() {
    return `${legende}<div class="qa-list">${J.pieges.map((x) => {
      const ok = !!P.ok[x.id], mine = P.mine[x.id] || "";
      return `<details class="qa${ok ? " ok" : ""}" data-jj-p="${x.id}"${ui.open === x.id ? " open" : ""}><summary><span>${h(x.q)}</span>${ok ? '<span class="qa-ok">✓</span>' : ""}</summary><div class="qa-b">
        <p class="en-e">${h(x.e)}</p>
        <div class="jj-steps">${x.etapes.map(([k, t]) => `<p class="en-c ${COL[k]}"><b>${LAB[k]}</b>${h(t)}</p>`).join("")}</div>
        ${x.plus ? `<p class="en-tip">${h(x.plus)}</p>` : ""}
        ${x.ex ? `<details class="en-more"><summary>Exemple à adapter</summary><p>${h(x.ex)}</p></details>` : ""}
        ${ui.edit === x.id ? `<label style="display:flex;flex-direction:column;gap:4px;font-size:.8125rem;font-weight:700">Ma version<textarea id="jj-ed" rows="5" placeholder="Écris ta réponse avec tes faits, puis dis-la à voix haute.">${h(mine)}</textarea></label><div class="en-row"><button type="button" class="small primary" data-jj-save="${x.id}">Enregistrer</button><button type="button" class="small ghost" data-jj-cancel>Annuler</button></div>`
          : mine ? `<div class="en-sec"><b>Ma version</b><p>${h(mine)}</p></div>` : ""}
        <div class="en-row"><button type="button" class="small${ok ? "" : " primary"}" data-jj-ok="${x.id}">${ok ? "À revoir" : "Je la maîtrise"}</button>${ui.edit === x.id ? "" : `<button type="button" class="small ghost" data-jj-edit="${x.id}">${mine ? "Modifier ma version" : "Écrire ma version"}</button>`}<span class="sp"></span>${vid(x.v)}</div>
      </div></details>`;
    }).join("")}</div>`;
  }

  function itemsHTML(t) {
    let items = t.items;
    if (t.id === "poser") items = [...items.filter((x) => P.fav.includes(x.id)), ...items.filter((x) => !P.fav.includes(x.id))];
    return `<ul class="jj-items${t.rouge ? " rouge" : ""}">${t.note ? `<li><span>${h(t.note)}</span></li>` : ""}${items.map((x) => `<li><div class="l">${t.id === "poser" ? `<button type="button" class="jj-star" data-jj-fav="${x.id}" aria-pressed="${P.fav.includes(x.id)}" aria-label="Garder cette question">${P.fav.includes(x.id) ? "★" : "☆"}</button>` : ""}<b>${h(x.t)}</b>${vid(x.v)}</div>${x.d ? `<span>${h(x.d)}</span>` : ""}</li>`).join("")}</ul>`;
  }
  function azHTML() {
    return `<div class="jj-th">${J.themes.map((t) => `<details data-jj-th="${t.id}"${ui.th === t.id ? " open" : ""}><summary>${t.ic} ${h(t.nom)}<small>${t.id === "poser" && P.fav.length ? P.fav.length + " ★" : t.items.length}</small></summary>${itemsHTML(t)}</details>`).join("")}</div>`;
  }

  function nextQuiz() {
    const pas = J.quiz.filter((q) => !(q.id in (P.quiz.vus || {})) || P.quiz.vus[q.id] === 0);
    const pool = pas.length ? pas : J.quiz;
    const cur = ui.quiz && ui.quiz.q.id;
    const l = pool.length > 1 ? pool.filter((q) => q.id !== cur) : pool;
    const q = l[Math.floor(Math.random() * l.length)];
    ui.quiz = { q, ordre: shuffle(q.ch.map((_, i) => i)) }; ui.rep = null;
  }
  function quizHTML() {
    if (!ui.quiz) nextQuiz();
    const { q, ordre } = ui.quiz, rep = ui.rep, vus = P.quiz.vus || {};
    const sus = J.quiz.filter((x) => vus[x.id] === 1).length;
    return `<div class="jj-quiz" style="display:flex;flex-direction:column;gap:10px">
      <div class="en-meta"><span>${sus} / ${J.quiz.length} situations réussies</span>${P.quiz.faits ? `<span>· ${P.quiz.justes} bonnes réponses sur ${P.quiz.faits}</span>` : ""}</div>
      <div class="en-bar"><i style="width:${Math.round((100 * sus) / J.quiz.length)}%"></i></div>
      <p class="sit">${h(q.s)}</p>
      <div class="en-choices">${ordre.map((i) => { const [t, bon] = q.ch[i]; const cls = rep == null ? "" : bon ? "bon" : i === rep ? "faux" : ""; return `<button type="button" class="${cls}" data-jj-rep="${i}"${rep == null ? "" : " disabled"}>${h(t)}</button>`; }).join("")}</div>
      ${rep == null ? "" : `<p class="en-c ${q.ch[rep][1] ? "cg" : "cr"}"><b>${q.ch[rep][1] ? "Bien vu" : "Pas tout à fait"}</b>${h(q.why)}</p><div class="en-row"><button type="button" class="small primary" data-jj-next>Situation suivante</button><span class="sp"></span>${vid(q.v)}</div>`}
    </div>`;
  }

  const FOLDS = [["pieges", "Questions pièges : la méthode", piegesHTML], ["az", "Le jour J de A à Z", azHTML], ["quiz", "Quiz : que fais-tu ?", quizHTML]];
  function sums() {
    const s = { pieges: `${J.pieges.filter((x) => P.ok[x.id]).length} / ${J.pieges.length}`, az: P.fav.length ? `${P.fav.length} question${P.fav.length > 1 ? "s" : ""} ★` : "", quiz: `${J.quiz.filter((x) => (P.quiz.vus || {})[x.id] === 1).length} / ${J.quiz.length}` };
    FOLDS.forEach(([k]) => { const e = document.getElementById("jj-s-" + k); if (e) e.textContent = s[k]; });
  }
  function render(k) {
    FOLDS.forEach(([id, , fn]) => { if (k && k !== id) return; const b = document.getElementById("jj-" + id); if (b) b.innerHTML = fn(); });
    sums();
  }

  /* ---------- Branchement dans l'onglet Prépa ---------- */
  function brancher() {
    const sec = document.getElementById("v-entrainement"), hero = document.getElementById("en-hero");
    if (!sec || !hero) return setTimeout(brancher, 120);
    if (document.getElementById("jj")) return;
    hero.insertAdjacentHTML("afterend", carteHTML());
    const n0 = sec.querySelectorAll("details.fold").length;
    const html = FOLDS.map(([k, t], i) => `<details class="fold" id="jj-f-${k}"><summary><span class="fold-t">${n0 + i + 1}. ${t}</span><span class="fold-s" id="jj-s-${k}"></span></summary><div class="fold-b" id="jj-${k}"></div></details>`).join("");
    const link = sec.querySelector(".en-link");
    link ? link.insertAdjacentHTML("beforebegin", html) : sec.insertAdjacentHTML("beforeend", html);
    render();
    charger();
  }

  /* ---------- Événements ---------- */
  function ouvrir(id) {
    const f = document.getElementById(id); if (!f) return;
    if (f.tagName === "DETAILS") f.open = true;
    setTimeout(() => f.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
  }
  document.addEventListener("click", (ev) => {
    const t = ev.target.closest("[data-jj-goto],[data-jj-ok],[data-jj-edit],[data-jj-save],[data-jj-cancel],[data-jj-fav],[data-jj-rep],[data-jj-next],[data-jj-open]"); if (!t) return;
    const d = t.dataset;
    if (d.jjOpen != null) { // depuis la fiche : aller au bloc Jour J de l'onglet Prépa
      if (typeof closeSheet === "function") closeSheet();
      if (location.hash !== "#entrainement") location.hash = "#entrainement"; else if (typeof showTab === "function") showTab("entrainement");
      return setTimeout(() => ouvrir(d.jjOpen || "jj"), 250);
    }
    if (d.jjGoto) return ouvrir(d.jjGoto);
    if (d.jjOk) { P.ok[d.jjOk] ? delete P.ok[d.jjOk] : (P.ok[d.jjOk] = true); ui.open = d.jjOk; save(); return render("pieges"); }
    if (d.jjEdit) { ui.edit = d.jjEdit; ui.open = d.jjEdit; render("pieges"); const ta = $("#jj-ed"); ta && ta.focus(); return; }
    if ("jjCancel" in d) { ui.edit = null; return render("pieges"); }
    if (d.jjSave) { const v = ($("#jj-ed") || {}).value || ""; v.trim() ? (P.mine[d.jjSave] = v.trim()) : delete P.mine[d.jjSave]; ui.edit = null; ui.open = d.jjSave; save(); window.toast && toast("Ta version est enregistrée"); return render("pieges"); }
    if (d.jjFav) { const s = new Set(P.fav); s.has(d.jjFav) ? s.delete(d.jjFav) : s.add(d.jjFav); P.fav = [...s]; ui.th = "poser"; save(); return render("az"); }
    if (d.jjRep != null) {
      if (ui.rep != null) return;
      ui.rep = +d.jjRep; const bon = !!ui.quiz.q.ch[ui.rep][1];
      P.quiz = { faits: (P.quiz.faits || 0) + 1, justes: (P.quiz.justes || 0) + (bon ? 1 : 0), vus: { ...(P.quiz.vus || {}), [ui.quiz.q.id]: bon ? 1 : 0 } };
      save(); return render("quiz");
    }
    if ("jjNext" in d) { nextQuiz(); return render("quiz"); }
  });
  document.addEventListener("toggle", (ev) => { const th = ev.target.closest && ev.target.closest("[data-jj-th]"); if (th && th.open) ui.th = th.dataset.jjTh; const p = ev.target.closest && ev.target.closest("[data-jj-p]"); if (p && p.open) ui.open = p.dataset.jjP; }, true);

  async function charger() {
    if (!window.claude) return;
    db = await window.claude.use("db"); if (!db) return;
    db.doc("entrainement/jourj").onSnapshot((snap) => {
      if (!snap.exists) return; const v = snap.data(); delete v.updatedAt;
      P = { ok: {}, mine: {}, fav: [], ...v, quiz: { faits: 0, justes: 0, vus: {}, ...(v.quiz || {}) } };
      if (!ui.edit && ui.rep == null) render(); else sums();
    }, () => {});
  }

  /* ---------- Rappel sur la fiche (Préparer l'entretien) ---------- */
  function ficheHTML() {
    const favs = POSER.filter((x) => P.fav.includes(x.id));
    return `<details class="jj-fiche"><summary>🎤 Le jour J : les 7 règles d'or</summary><ol>${J.regles.map((r) => `<li>${h(r.t)}</li>`).join("")}</ol>
      ${favs.length ? `<span class="lbl2">Tes questions gardées ★</span><ul>${favs.map((x) => `<li>${h(x.t)}</li>`).join("")}</ul>` : ""}
      <div class="row en-row"><button type="button" class="small" data-jj-open="jj-f-pieges">🎯 Questions pièges</button><button type="button" class="small" data-jj-open="jj-f-quiz">🎲 Quiz</button></div></details>`;
  }

  window.jobelloJourJ = { ficheHTML, render };
  brancher();
})();
