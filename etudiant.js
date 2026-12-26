/* Jobolino : alternants et stagiaires (17/12/2026).
   - fiche.objectif = "emploi" | "alternance" | "stage" (question au début de « Ton métier » dans la fiche d'accueil), fiche.ecole, fiche.diplome.
   - profil/main.periodes = [{ id, type: "alternance"|"stage", debut: "AAAA-MM", duree: mois, rythme, convention }] : les périodes que l'étudiant cherche.
   - profil/main.periodesTexte = la phrase écrite dans les CV et lettres (« une alternance de 24 mois à partir de septembre 2027… »).
     Quand les dates changent, l'ancienne phrase est remplacée par la nouvelle dans tous les CV et lettres, et la ligne « Recherche… » des CV est refaite.
   - profil/main.disponibilite = « Disponible pour … » : lu par les textes de Claude (lettres, messages, formulaires) et par les tâches.
   Le compte du propriétaire n'est jamais concerné : pour lui, objectif() vaut toujours « emploi ».
   Se charge après accueil.js et utilise les outils de l'appli (state, esc, toast, saveProfil, render, dePoste). */
(function () {
  const css = `
  .pe-list{display:grid;gap:10px;margin-top:10px}
  .pe-it{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--surface-2)}
  .pe-it .pe-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px}
  .pe-it .pe-row label{font-size:.8125rem;color:var(--muted);display:block;margin-bottom:2px}
  .pe-it .pe-top{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px}
  .pe-it .pe-top b{font-size:.875rem}
  .pe-it .pe-txt{font-size:.8125rem;color:var(--muted);margin:8px 0 0}
  .pe-opt{display:flex;gap:8px;align-items:flex-start;font-size:.875rem;margin-top:8px;cursor:pointer}.pe-opt input{margin-top:3px;width:auto;flex:none;min-height:0}
  .pe-obj{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .pe-obj button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:10px 6px;border-radius:12px;line-height:1.25;text-align:center}
  .pe-obj button b{display:block;font-size:1rem}.pe-obj button span{font-size:.75rem;color:var(--muted)}
  .pe-obj button[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const RYTHMES = ["3 semaines en entreprise, 1 semaine à l'école", "2 semaines en entreprise, 2 semaines à l'école", "1 semaine en entreprise, 1 semaine à l'école",
    "3 jours en entreprise, 2 jours à l'école", "4 jours en entreprise, 1 jour à l'école", "1 mois en entreprise, 1 mois à l'école"];
  const DUREES = { stage: [1, 2, 3, 4, 5, 6], alternance: [6, 12, 18, 24, 36] };
  const owner = () => { try { return !!(window.jobelloIsOwner && window.jobelloIsOwner()); } catch { return false; } };
  const nid = () => Math.random().toString(36).slice(2, 9);
  const moisTxt = (ym) => { const [y, m] = String(ym || "").split("-").map(Number); return y && m ? `${MOIS[m - 1]} ${y}` : ""; };
  const finYM = (p) => { const [y, m] = String(p.debut || "").split("-").map(Number), d = Number(p.duree) || 0; if (!y || !m || !d) return ""; const t = y * 12 + (m - 1) + d - 1; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
  const de = (t) => (/^[aeiouyéèêàâ]/i.test(t) ? "d'" : "de ") + t; // « d'octobre », « de mars »
  const ceMois = () => new Date().toISOString().slice(0, 7);

  /* Ce que cherche la personne : jamais autre chose qu'« emploi » pour le propriétaire */
  function objectif(fiche) {
    if (owner()) return "emploi";
    const f = fiche || state.profil?.fiche || {};
    if (f.objectif) return f.objectif;
    const c = f.contrats || [];
    return c.length && c.every((x) => x === "Alternance" || x === "Stage") ? (c.includes("Alternance") ? "alternance" : "stage") : "emploi";
  }
  const etudiant = (fiche) => objectif(fiche) !== "emploi";
  // 25/12/2026 4e passe : aucune durée choisie à la place de la personne (« À préciser »)
  const vide = (type) => ({ id: nid(), type: type === "stage" ? "stage" : "alternance", debut: "", duree: 0, rythme: "", convention: type === "stage" });

  /* « une alternance de 24 mois à partir de septembre 2027, au rythme de 3 semaines en entreprise et 1 semaine à l'école » */
  function phraseUne(p) {
    const d = Number(p.duree) || 0, deb = moisTxt(p.debut), fin = moisTxt(finYM(p));
    if (p.type === "stage") {
      let s = `un stage${d ? ` de ${d} mois` : ""}`;
      if (deb && fin && d > 1) s += deb.split(" ")[1] === fin.split(" ")[1] ? `, ${de(deb.split(" ")[0])} à ${fin}` : `, ${de(deb)} à ${fin}`;
      else if (deb) s += ` à partir ${de(deb)}`;
      if (p.convention) s += ", avec une convention de stage de mon école";
      return s;
    }
    let s = `une alternance${d ? ` de ${d} mois` : ""}${deb ? ` à partir ${de(deb)}` : ""}`;
    if (p.rythme) s += `, au rythme de ${String(p.rythme).trim().replace(/,\s*/, " et ")}`;
    return s;
  }
  const utiles = (list) => (list || []).filter((p) => p && (p.debut || p.duree || p.rythme) && (!p.debut || !finYM(p) || finYM(p) >= ceMois()));
  function phrase(list) {
    const L = utiles(list === undefined ? state.profil?.periodes : list).slice(0, 2).map(phraseUne);
    return L.length > 1 ? `${L[0]}, puis ${L[1]}` : L[0] || "";
  }
  /* Ligne courte sous le titre du CV : « Recherche une alternance de 24 mois · dès septembre 2027 · 3 semaines en entreprise / 1 semaine à l'école » */
  function ligneCV(list) {
    const p = utiles(list === undefined ? state.profil?.periodes : list)[0];
    const obj = objectif(), type = p?.type || (obj === "stage" ? "stage" : "alternance");
    const d = Number(p?.duree) || 0, quoi = type === "stage" ? `un stage${d ? ` de ${d} mois` : ""}` : `une alternance${d ? ` de ${d} mois` : ""}`;
    return [`Recherche ${quoi}`, p?.debut && `dès ${moisTxt(p.debut)}`, type === "alternance" && p?.rythme && String(p.rythme).replace(/,\s*/, " / ")].filter(Boolean).join(" · ");
  }
  const dispo = (list) => { const s = phrase(list); return s ? "Disponible pour " + s : ""; };

  /* Consigne ajoutée aux textes de Claude (lettres, messages) */
  function regle() {
    if (!etudiant()) return "";
    const f = state.profil?.fiche || {}, obj = objectif(), ph = phrase();
    return `- Le candidat est étudiant et cherche ${obj === "stage" ? "un stage" : "une alternance"}${f.diplome ? (f.diplomeObtenu ? ", déjà titulaire d'un " + f.diplome + " (diplôme obtenu, pas en préparation)" : ", dans le cadre de son " + f.diplome) : ""}${f.ecole ? " (" + f.ecole + ")" : ""}. Écris avec le ton simple d'un étudiant, sans lui prêter de qualité qu'il n'a pas écrite, jamais celui d'un professionnel expérimenté : appuie-toi sur sa formation, ses projets d'école, ses stages et ses jobs. Jamais de préavis ni de prétentions salariales.${ph ? ` Dis la période recherchée en recopiant exactement, mot pour mot, ce passage : « ${ph} ».` : ""}`;
  }

  /* ---------- Mise à jour des CV et lettres quand les périodes changent ---------- */
  function remplacer(txt, a, b) {
    if (!a || !txt) return txt;
    let out = String(txt).split(a).join(b);
    const A = a.charAt(0).toUpperCase() + a.slice(1), B = b.charAt(0).toUpperCase() + b.slice(1);
    return out.split(A).join(B);
  }
  async function majDocs(ancien, nouveau) {
    if (!state.db || !etudiant()) return 0;
    const now = new Date().toISOString();
    let n = 0;
    for (const d of state.docs || []) {
      if (!d || !d.id || !(d.type === "cv" || d.type === "lettre") || !d.contenu) continue;
      let c = String(d.contenu);
      if (ancien && nouveau && ancien !== nouveau) c = remplacer(c, ancien, nouveau);
      // ligne « Recherche… » des CV refaits par Jobolino (jamais le CV d'origine envoyé en PDF)
      if (d.type === "cv" && (!d.assetId || d.pdfGenere || d.adapte)) {
        const L = c.replace(/\r/g, "").split("\n");
        if (/^recherche/i.test(L[2] || "")) L[2] = ligneCV();
        c = L.join("\n");
      }
      if (c === d.contenu) continue;
      const patch = { contenu: c, pdfAJour: d.assetId ? false : true, updatedAt: now };
      try { await state.db.collection("documents").doc(d.id).update(patch); Object.assign(d, patch); n++; } catch {}
    }
    return n;
  }
  /* Enregistre les périodes (et la phrase qui va dans les CV et lettres), puis met les documents à jour */
  async function enregistrer(list, extra) {
    const p = state.profil || {}, ancien = p.periodesTexte || "";
    const propre = (list || []).filter((x) => x && (x.debut || x.duree || x.rythme)).map((x) => ({ id: x.id || nid(), type: x.type === "stage" ? "stage" : "alternance", debut: x.debut || "", duree: Number(x.duree) || 0, rythme: x.type === "stage" ? "" : String(x.rythme || "").trim(), convention: x.type === "stage" && !!x.convention }));
    const nouveau = phrase(propre);
    const patch = { ...(extra || {}), periodes: propre, periodesTexte: nouveau };
    if (nouveau) patch.disponibilite = dispo(propre);
    if (!(await saveProfil(patch, "C'est enregistré"))) return false;
    const n = await majDocs(ancien, nouveau);
    if (n) toast(`${n} CV et lettre${n > 1 ? "s" : ""} mis à jour avec tes nouvelles dates`);
    return true;
  }

  /* ---------- Éditeur des périodes (dans la fiche et dans « CV & lettres ») ---------- */
  const scopes = {}; // une liste par endroit (fiche, panneau) : { list, redraw }
  const opts = (xs, v, lab) => xs.map((x) => `<option value="${esc(x)}"${String(v) === String(x) ? " selected" : ""}>${esc(lab ? lab(x) : x)}</option>`).join("");
  function html(list, redraw, type, scope = "fiche") {
    scopes[scope] = { list, redraw };
    if (!list.length) list.push(vide(type));
    return `<div data-pe-scope="${scope}"><div class="pe-list">${list.map((p, i) => `<div class="pe-it" data-pe-i="${i}">
      <div class="pe-top"><b>${list.length > 1 ? "Période " + (i + 1) : "Ce que tu cherches"}</b><span>
        <select data-pe="type" aria-label="Type de période" style="width:auto;min-height:0;padding:4px 8px">${opts(["alternance", "stage"], p.type, (x) => (x === "stage" ? "Stage" : "Alternance"))}</select>
        ${list.length > 1 ? `<button type="button" class="small ghost" data-pe-del="${i}" aria-label="Retirer cette période">×</button>` : ""}</span></div>
      <div class="pe-row">
        <div><label for="pe-deb-${i}">Début</label><input type="month" id="pe-deb-${i}" data-pe="debut" value="${esc(p.debut)}" min="2020-01"></div>
        <div><label for="pe-dur-${i}">Durée</label><select id="pe-dur-${i}" data-pe="duree">${opts(["", ...new Set([...DUREES[p.type === "stage" ? "stage" : "alternance"], Number(p.duree) || ""])].filter((x, k) => k === 0 || x).sort((a, b) => (a || 0) - (b || 0)), p.duree, (x) => (x ? `${x} mois` : "À préciser"))}</select></div>
        ${p.type === "stage" ? "" : `<div style="grid-column:1/-1"><label for="pe-ry-${i}">Rythme école / entreprise</label><input id="pe-ry-${i}" data-pe="rythme" list="pe-rythmes" value="${esc(p.rythme)}" placeholder="ex. 3 semaines en entreprise, 1 semaine à l'école"></div>`}
      </div>
      ${p.type === "stage" ? `<label class="pe-opt"><input type="checkbox" data-pe="convention"${p.convention ? " checked" : ""}> Mon école fournit la convention de stage</label>` : ""}
      ${phraseUne(p) && (p.debut || p.duree) ? `<p class="pe-txt">Dans tes CV et lettres : « ${esc(phraseUne(p))} »</p>` : ""}
    </div>`).join("")}</div>
    <datalist id="pe-rythmes">${RYTHMES.map((r) => `<option value="${esc(r)}">`).join("")}</datalist>
    <div class="row" style="margin-top:8px"><button type="button" class="small" data-pe-add>+ Ajouter une période</button></div></div>`;
  }
  const scopeOf = (el) => scopes[el.closest("[data-pe-scope]")?.dataset.peScope] || null;
  const champ = (el, cur) => { const it = el.closest("[data-pe-i]"); return it ? cur.list[+it.dataset.peI] : null; };
  document.addEventListener("change", (e) => {
    const el = e.target.closest("[data-pe]"); if (!el) return;
    const cur = scopeOf(el); if (!cur) return;
    const p = champ(el, cur); if (!p) return;
    const k = el.dataset.pe;
    if (k === "convention") p.convention = el.checked;
    else if (k === "duree") p.duree = Number(el.value) || 0;
    else p[k] = el.value;
    if (k === "type") { p.duree = 0; p.convention = el.value === "stage"; if (el.value === "stage") p.rythme = ""; return cur.redraw(); }
    // le reste : on change seulement la phrase d'aperçu (redessiner pendant un « blur » ferait perdre le clic suivant)
    const it = el.closest("[data-pe-i]"); let t = it.querySelector(".pe-txt");
    if (!t) { t = document.createElement("p"); t.className = "pe-txt"; it.appendChild(t); }
    t.textContent = `Dans tes CV et lettres : « ${phraseUne(p)} »`;
  });
  document.addEventListener("click", (e) => {
    const cur = scopeOf(e.target); if (!cur) return;
    if (e.target.closest("[data-pe-add]")) { const last = cur.list[cur.list.length - 1]; cur.list.push(vide(last?.type || objectif())); return cur.redraw(); }
    const del = e.target.closest("[data-pe-del]"); if (del) { cur.list.splice(+del.dataset.peDel, 1); return cur.redraw(); }
  });

  /* Choix « Un emploi / Une alternance / Un stage » au début de la fiche */
  const OBJ = [["emploi", "Un emploi", "CDI, CDD…"], ["alternance", "Une alternance", "apprentissage, pro"], ["stage", "Un stage", "stage d'études"]];
  const choixHTML = (v) => `<div class="field"><span class="lbl">Tu cherches…</span><div class="pe-obj" role="group" aria-label="Ce que tu cherches">${OBJ.map(([k, t, s]) => `<button type="button" data-fi-obj="${k}" aria-pressed="${v === k}"><b>${t}</b><span>${s}</span></button>`).join("")}</div></div>`;

  /* ---------- Panneau « Mes périodes » en haut de CV & lettres ---------- */
  let brouillon = null;
  function panneau(force) {
    const anchor = document.getElementById("fi-panel") || document.getElementById("photo-panel"); if (!anchor) return;
    let el = document.getElementById("pe-panel");
    const voir = !owner() && (etudiant() || (state.profil?.periodes || []).length);
    if (!voir) { if (el) el.remove(); return; }
    if (!el) { anchor.insertAdjacentHTML("afterend", `<div class="panel" id="pe-panel"></div>`); el = document.getElementById("pe-panel"); }
    if (!force && el.contains(document.activeElement)) return; // ne pas effacer une saisie en cours
    if (!brouillon) brouillon = JSON.parse(JSON.stringify(state.profil?.periodes || []));
    const ph = phrase();
    el.innerHTML = `<h2 style="margin:0">${objectif() === "stage" ? "Le stage que je cherche" : objectif() === "alternance" ? "L'alternance que je cherche" : "Le stage ou l'alternance que je cherche"}</h2>
      <p class="muted" style="margin:2px 0 0;font-size:.875rem">${ph ? `En ce moment, tes CV et lettres disent : « ${esc(ph)} ».` : "Quand peux-tu commencer, pour combien de temps, à quel rythme ? Tes CV et tes lettres le diront tout seuls. (Tes stages et alternances déjà faits vont dans « Stages et alternances déjà faits ».)"}</p>
      ${html(brouillon, () => panneau(true), objectif(), "panneau")}
      <div class="row" style="margin-top:10px"><button type="button" class="small primary" data-pe-save>Enregistrer et mettre à jour mes CV et lettres</button></div>`;
  }
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-pe-save]"); if (!b) return;
    b.disabled = true; b.textContent = "Mise à jour…";
    const ok = await enregistrer(brouillon);
    brouillon = null; b.disabled = false;
    if (ok) { try { render(); } catch { panneau(); } }
    else b.textContent = "Enregistrer et mettre à jour mes CV et lettres";
  });

  window.jobelloPeriodes = { objectif, etudiant, phrase, phraseUne, ligneCV, dispo, regle, html, choixHTML, vide, enregistrer, majDocs };
  const _render = render;
  render = function () { _render.apply(this, arguments); try { panneau(); } catch {} };
  try { panneau(); } catch {}
})();
