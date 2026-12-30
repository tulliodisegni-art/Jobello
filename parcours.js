/* Stages et alternances (17/12/2026)
   L'utilisateur remplit ses périodes de stage et d'alternance (poste, entreprise, ville, dates, missions).
   À l'enregistrement :
   - elles rejoignent le Kit d'inscription (profil/main.kit.experiences, contrat « Stage » ou « Alternance ») ;
   - elles sont ajoutées (ou mises à jour, ou retirées) dans tous les CV qui ne sont pas déjà partis :
     les CV modèles et ceux des candidatures encore « à envoyer ». Un CV déjà envoyé n'est jamais touché ;
   - les nouvelles lettres en tiennent compte (Claude les écrit à partir du CV) ; pour les lettres pas encore envoyées,
     un bouton demande à Claude de glisser la période en une phrase quand elle sert le poste, sans rien changer d'autre.
   Format dans le texte du CV (celui que lit docBlocks) :
     Intitulé · Sept. 2023 – Févr. 2024 · 6 mois
     Entreprise, Ville — Stage
     une mission par ligne
   Ce fichier se charge après accueil.js et utilise les outils de l'appli (state, esc, toast, saveProfil, makePdfFor, cvEnglish…). */
(function () {
  const css = `.pc-list{display:flex;flex-direction:column;gap:8px;margin-top:10px}
  .pc-it{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--surface)}
  .pc-it b{display:block}.pc-it .muted{font-size:.8125rem}.pc-it>div{flex:1;min-width:0}
  .pc-tag{font-size:.75rem;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--accent);color:var(--accent-ink);flex:none;margin-top:2px}
  .pc-f .grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}@media(max-width:520px){.pc-f .grid2{grid-template-columns:1fr}}
  .pc-f label.chk{display:flex;gap:8px;align-items:center;font-size:.875rem}.pc-f label.chk input{width:auto;margin:0}`;
  document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);

  const MOIS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
  const MONTHS = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];
  const TYPES = { Stage: "Internship", Alternance: "Apprenticeship" };
  const ls = window.jobelloStore || { get: (k, d) => d, set() {} };
  const ia = () => !!(window.jobelloIADirecte ? window.jobelloIADirecte() : ls.get("aiKey", ""));

  const liste = () => ((state.profil?.kit || {}).experiences || []).filter((x) => x && (x.contrat === "Stage" || x.contrat === "Alternance"));
  const mois = (ym, en) => { const m = /^(\d{4})-(\d{2})/.exec(ym || ""); return m ? `${(en ? MONTHS : MOIS)[+m[2] - 1]} ${m[1]}` : ""; };
  const duree = (a, b, en) => {
    const A = /^(\d{4})-(\d{2})/.exec(a || ""); if (!A) return "";
    const B = /^(\d{4})-(\d{2})/.exec(b || "") || /^(\d{4})-(\d{2})/.exec(todayISO());
    const n = (+B[1] - +A[1]) * 12 + (+B[2] - +A[2]) + 1; if (n < 1) return "";
    if (!b) return jobelloDurees.ecrireDuree(n, en); // poste en cours : même écriture que le recalcul automatique (index.html)
    if (n < 24) return en ? `${n} month${n > 1 ? "s" : ""}` : `${n} mois`;
    const y = Math.round(n / 12); return en ? `${y} years` : `${y} ans`;
  };
  const datesTxt = (x, en) => { const d = mois(x.debut, en), f = x.fin ? mois(x.fin, en) : (en ? "present" : "aujourd'hui"), du = duree(x.debut, x.fin, en);
    return [d ? `${d} – ${f}` : f, du].filter(Boolean).join(" · "); };
  const missions = (x) => String(x.desc || "").split("\n").map((l) => l.trim().replace(/^(?:[-•–*]\s*)/, "")).filter(Boolean);

  /* Le bloc tel qu'il est écrit dans le CV */
  function bloc(x, en) {
    const role = `${x.poste} · ${datesTxt(x, en)}`;
    const org = `${[x.societe, x.ville].filter(Boolean).join(", ")} — ${en ? TYPES[x.contrat] || x.contrat : x.contrat}`;
    return [role, org, ...missions(x)];
  }
  const estTitre = (l) => l.length <= 48 && /[A-ZÀ-Ý]{3}/.test(l) && l === l.toUpperCase();
  const estRole = (l) => / · | - | – /.test(l) && /(19|20)\d{2}|aujourd|present/i.test(l) && l.length < 110;
  const anneeDe = (l) => /aujourd|present|today/i.test(l) ? 9999 : Math.max(...(l.match(/(?:19|20)\d{2}/g) || ["0"]).map(Number));

  /* Retire l'ancien bloc (repéré par sa ligne d'intitulé), puis range le nouveau à sa place dans l'ordre des dates */
  function retirer(lines, role) {
    if (!role) return lines;
    // la durée d'un poste en cours a pu être recalculée depuis : on compare sans elle
    const i = lines.findIndex((l) => jobelloDurees.sansDuree(l) === jobelloDurees.sansDuree(role)); if (i < 0) return lines;
    let j = i + 1; while (j < lines.length && lines[j].trim() && !estTitre(lines[j].trim())) j++;
    if (j < lines.length && !lines[j].trim()) j++; else if (i > 0 && !lines[i - 1].trim()) return [...lines.slice(0, i - 1), ...lines.slice(j)];
    return [...lines.slice(0, i), ...lines.slice(j)];
  }
  function inserer(lines, b, en, annee) {
    let h = lines.findIndex((l) => estTitre(l.trim()) && /EXP[ÉE]RIENCE|PARCOURS|EXPERIENCE/.test(l.trim()));
    if (h < 0) {
      const titre = en ? "PROFESSIONAL EXPERIENCE" : "EXPÉRIENCE PROFESSIONNELLE";
      const f = lines.findIndex((l, k) => k > 0 && estTitre(l.trim()) && /FORMATION|EDUCATION|COMP[ÉE]TENCE|SKILLS|LANGUE|LANGUAGE/.test(l.trim()));
      const at = f < 0 ? lines.length : f;
      const avant = lines.slice(0, at); while (avant.length && !avant[avant.length - 1].trim()) avant.pop();
      return [...avant, "", titre, ...b, "", ...lines.slice(at)];
    }
    let fin = h + 1; while (fin < lines.length && !estTitre(lines[fin].trim())) fin++;
    let at = -1;
    for (let k = h + 1; k < fin; k++) { const l = lines[k].trim(); if (estRole(l) && anneeDe(l) < annee) { at = k; break; } }
    if (at >= 0) return [...lines.slice(0, at), ...b, "", ...lines.slice(at)];
    let e = fin; while (e > h + 1 && !lines[e - 1].trim()) e--;
    return [...lines.slice(0, e), ...(e > h + 1 ? [""] : []), ...b, ...(fin < lines.length ? [""] : []), ...lines.slice(fin)];
  }
  function majTexte(texte, ancien, nouveau, en) {
    let lines = String(texte || "").replace(/\r/g, "").split("\n");
    for (const r of [ancien?.cvRole, ancien?.cvRoleEn].filter(Boolean)) lines = retirer(lines, r);
    if (nouveau) { const b = bloc(nouveau, en); lines = inserer(lines, b, en, nouveau.fin ? +nouveau.fin.slice(0, 4) : 9999); }
    return lines.join("\n").replace(/\n{3,}/g, "\n\n");
  }

  /* Les CV qu'on a le droit de toucher : pas ceux d'une candidature déjà envoyée */
  const candsDe = (d) => state.cands.filter((c) => c.cv === d.id || c.cvAdapte === d.id);
  const cvsAMettreAJour = () => state.docs.filter((d) => d.type === "cv" && String(d.contenu || "").trim() && candsDe(d).every((c) => c.statut === "a_envoyer"));
  const lettresEnAttente = () => state.docs.filter((d) => d.type === "lettre" && String(d.contenu || "").trim()).map((d) => [d, state.cands.filter((c) => c.lettre === d.id)]).filter(([, cs]) => cs.length && cs.every((c) => c.statut === "a_envoyer"));

  async function enregistrerDoc(d, contenu) {
    const { id, ...prev } = d;
    const data = { ...prev, contenu, dureesLe: todayISO(), updatedAt: new Date().toISOString() };
    try { const f = await makePdfFor(data); if (data.assetId && !data.pdfGenere && !data.original) data.original = { assetId: data.assetId, fichier: data.fichier || "" }; Object.assign(data, f, { pdfGenere: true, pdfAJour: true, pdfDate: data.updatedAt }); }
    catch { if (data.assetId) data.pdfAJour = false; }
    await state.db.collection("documents").doc(id).set(data);
    Object.assign(d, data);
  }
  async function majCVs(ancien, nouveau) {
    let n = 0;
    for (const d of cvsAMettreAJour()) {
      const en = cvEnglish(d), avant = d.contenu, apres = majTexte(avant, ancien, nouveau, en);
      if (apres === avant) continue;
      try { await enregistrerDoc(d, apres); n++; } catch {}
    }
    return n;
  }

  async function sauver(i, x) {
    if (!state.db) return toast("Connecte-toi à Jobolino pour enregistrer");
    const k = { ...(state.profil?.kit || {}) }, all = [...(k.experiences || [])];
    const ancien = i != null ? all[i] : null;
    if (x) { x.cvRole = bloc(x, false)[0]; x.cvRoleEn = bloc(x, true)[0]; x.dates = datesTxt(x, false); x.maj = new Date().toISOString(); }
    if (ancien && x) all[i] = { ...ancien, ...x }; else if (ancien && !x) all.splice(i, 1); else if (x) all.push(x);
    k.experiences = all;
    if (!(await saveProfil({ kit: k }, x ? "Enregistré" : "Retiré"))) return;
    toast("Mise à jour de tes CV…");
    const n = await majCVs(ancien, x);
    try { render(); } catch {}
    const L = lettresEnAttente();
    resultat(x, n, L);
  }

  /* Lettres pas encore envoyées : Claude glisse la période en une phrase si elle sert le poste */
  async function majLettres(x) {
    const L = lettresEnAttente(); let n = 0;
    for (const [d, cs] of L) {
      const c = cs[0];
      try {
        const { text } = await state.sample(`Voici une lettre de motivation déjà prête pour le poste « ${c.poste || ""} » chez ${c.entreprise || "cette société"}, et une expérience que le candidat vient d'ajouter à son parcours.
Expérience : ${x.contrat} de ${x.poste} chez ${x.societe}${x.ville ? " (" + x.ville + ")" : ""}, ${datesTxt(x, false)}. Missions : ${missions(x).join(" ; ") || "non précisées"}.
Si cette expérience renforce vraiment la candidature pour ce poste, intègre-la en une seule phrase sobre, à l'endroit le plus naturel du paragraphe sur le parcours. Sinon, renvoie la lettre exactement identique.
Ne change rien d'autre : même formule d'appel, mêmes paragraphes, même ton, même formule de politesse, même signature. N'invente aucun fait. Pas de tiret ni de liste. Garde la langue de la lettre.
Réponds uniquement avec le texte complet de la lettre.

LETTRE :
${texteDurees(d)}`);
        const t = String(text || "").trim();
        if (t && t.length > d.contenu.length * 0.7 && t !== d.contenu.trim()) { await enregistrerDoc(d, t); n++; }
      } catch {}
    }
    try { render(); } catch {}
    return n;
  }

  /* ---------- Écrans ---------- */
  let ov = null;
  const fermer = () => { if (!ov) return; ov.remove(); ov = null; unlockScroll(); };
  function ouvrirOv(html) { if (!ov) { ov = document.createElement("div"); ov.className = "overlay fi-ov"; document.body.appendChild(ov); lockScroll(); ov.addEventListener("click", clic); } ov.innerHTML = html; }
  function formulaire(i) {
    const all = (state.profil?.kit || {}).experiences || [], x = i != null ? all[i] || {} : { contrat: "Stage" };
    const v = (k) => esc(x[k] || "");
    ouvrirOv(`<div class="sheet fi pc-f" role="dialog" aria-modal="true" aria-label="Stage ou alternance">
      <div class="sheet-head"><div style="min-width:0;flex:1"><span class="label">Mon parcours</span><h2>${i != null ? "Modifier" : "Ajouter"} un stage ou une alternance</h2></div><button type="button" class="ghost" data-pc="fermer">Fermer</button></div>
      <p class="fi-lead">Je l'ajoute tout seul à tes CV pas encore envoyés, à sa place dans l'ordre des dates.</p>
      <div class="grid2"><div class="field"><label for="pc-contrat">Type</label><select id="pc-contrat"><option${x.contrat === "Stage" ? " selected" : ""}>Stage</option><option${x.contrat === "Alternance" ? " selected" : ""}>Alternance</option></select></div>
        <div class="field"><label for="pc-poste">Intitulé du poste</label><input id="pc-poste" value="${v("poste")}" placeholder="ex. Assistant ingénieur bureau d'études"></div>
        <div class="field"><label for="pc-societe">Entreprise</label><input id="pc-societe" value="${v("societe")}" placeholder="ex. Valeo"></div>
        <div class="field"><label for="pc-ville">Ville</label><input id="pc-ville" value="${v("ville")}" placeholder="ex. Créteil"></div>
        <div class="field"><label for="pc-debut">Début</label><input id="pc-debut" type="month" placeholder="AAAA-MM" value="${v("debut")}"></div>
        <div class="field"><label for="pc-fin">Fin</label><input id="pc-fin" type="month" placeholder="AAAA-MM" value="${v("fin")}"${x.debut && !x.fin ? " disabled" : ""}></div></div>
      <label class="chk"><input type="checkbox" id="pc-encours"${x.debut && !x.fin ? " checked" : ""}> J'y suis encore</label>
      <div class="field"><label for="pc-desc">Ce que tu as fait (une mission par ligne)</label><textarea id="pc-desc" rows="5" placeholder="ex. Conception de pièces sous SolidWorks&#10;Mise en plan et cotation&#10;Suivi des essais">${v("desc")}</textarea></div>
      <p class="fi-note">Écris seulement ce que tu as vraiment fait : c'est recopié tel quel dans tes CV.</p>
      <div class="sheet-foot"><div class="row">${i != null ? `<button type="button" class="ghost danger" data-pc="suppr" data-i="${i}">Retirer</button>` : ""}<button type="button" class="primary" data-pc="ok"${i != null ? ` data-i="${i}"` : ""}>Enregistrer et mettre mes CV à jour</button></div></div></div>`);
    const enc = ov.querySelector("#pc-encours"), fin = ov.querySelector("#pc-fin");
    enc.addEventListener("change", () => { fin.disabled = enc.checked; if (enc.checked) fin.value = ""; });
  }
  function resultat(x, n, L) {
    const nl = L.length;
    ouvrirOv(`<div class="sheet fi" role="dialog" aria-modal="true" aria-label="CV mis à jour">
      <div class="sheet-head"><div style="min-width:0;flex:1"><span class="label">Mon parcours</span><h2>${x ? "C'est enregistré ✓" : "C'est retiré ✓"}</h2></div><button type="button" class="ghost" data-pc="fermer">Fermer</button></div>
      <p class="fi-lead">${n ? `${n} CV mis à jour, PDF compris.` : "Aucun CV à mettre à jour pour l'instant."} Les CV des candidatures déjà envoyées ne changent pas.${x ? " Les prochaines lettres en tiendront compte." : ""}</p>
      ${x && nl ? (ia() ? `<p class="fi-note">${nl} lettre${nl > 1 ? "s" : ""} pas encore envoyée${nl > 1 ? "s" : ""}. Claude peut y glisser ce ${x.contrat === "Alternance" ? "parcours en alternance" : "stage"} en une phrase, seulement là où il sert le poste.</p>
        <div class="row"><button type="button" class="primary" data-pc="lettres">Mettre aussi mes lettres à jour</button></div>` : `<p class="fi-note">${nl} lettre${nl > 1 ? "s" : ""} pas encore envoyée${nl > 1 ? "s" : ""} : refais-la avec « Refaire la lettre » sur la fiche de l'offre pour qu'elle en parle.</p>`) : ""}
      </div>`);
    ov._x = x;
  }
  async function clic(e) {
    const b = e.target.closest("[data-pc]"); if (!b) return;
    const a = b.dataset.pc, i = b.dataset.i != null ? +b.dataset.i : null;
    if (a === "fermer") return fermer();
    if (a === "suppr") { if (!confirm("Retirer cette période de ta liste et de tes CV pas encore envoyés ?")) return; b.disabled = true; return sauver(i, null); }
    if (a === "ok") {
      const g = (id) => (ov.querySelector("#pc-" + id)?.value || "").trim();
      const x = { contrat: g("contrat") || "Stage", poste: g("poste"), societe: g("societe"), ville: g("ville"), debut: g("debut"), fin: ov.querySelector("#pc-encours").checked ? "" : g("fin"), desc: g("desc") };
      if (!x.poste || !x.societe) return toast("Indique au moins l'intitulé et l'entreprise");
      if (!/^\d{4}-\d{2}$/.test(x.debut)) return toast("Indique le mois de début (ex. 2023-09)");
      if (x.fin && !/^\d{4}-\d{2}$/.test(x.fin)) return toast("Indique le mois de fin (ex. 2024-02)");
      if (x.fin && x.fin < x.debut) return toast("La fin est avant le début");
      b.disabled = true; b.textContent = "Mise à jour…";
      return sauver(i, x);
    }
    if (a === "lettres") { b.disabled = true; b.textContent = "Claude relit tes lettres…"; const n = await majLettres(ov._x); fermer(); return toast(n ? `${n} lettre${n > 1 ? "s" : ""} mise${n > 1 ? "s" : ""} à jour` : "Tes lettres restent telles quelles : ce stage n'y apportait rien de plus"); }
  }

  /* ---------- Panneau dans « CV & lettres » ---------- */
  function panneau() {
    const anchor = document.getElementById("photo-panel"); if (!anchor) return;
    let el = document.getElementById("pc-panel");
    if (!el) { anchor.insertAdjacentHTML("beforebegin", `<div class="panel" id="pc-panel"></div>`); el = document.getElementById("pc-panel"); }
    const all = (state.profil?.kit || {}).experiences || [];
    const L = all.map((x, i) => [x, i]).filter(([x]) => x && (x.contrat === "Stage" || x.contrat === "Alternance"));
    // 26/12/2026 : pas de « stages » proposés à 61 ans : seulement aux étudiants, aux débutants, ou si on en a déjà noté
    const jeune = window.jobelloPeriodes?.etudiant?.() || /^Débutant/.test(state.profil?.fiche?.experience || "");
    if (!jeune && !L.length) return el.remove();
    el.innerHTML = `<h2 style="margin:0">Stages et alternances déjà faits</h2>
      <p class="muted" style="margin:2px 0 0;font-size:.875rem">Ajoute les stages et alternances que tu as déjà faits : ils s'ajoutent tout seuls à tes CV pas encore envoyés, et tes prochaines lettres en parlent.</p>
      ${L.length ? `<div class="pc-list">${L.map(([x, i]) => `<div class="pc-it"><span class="pc-tag">${esc(x.contrat)}</span><div><b>${esc(x.poste || "")}</b><span class="muted">${esc([[x.societe, x.ville].filter(Boolean).join(", "), datesTxt(x, false)].filter(Boolean).join(" · "))}</span></div><button type="button" class="small ghost" data-pc-edit="${i}">Modifier</button></div>`).join("")}</div>` : ""}
      <div class="row" style="margin-top:10px"><button type="button" class="small${L.length ? "" : " primary"}" data-pc-add>Ajouter un stage ou une alternance</button></div>`;
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-pc-add]")) return formulaire(null);
    const m = e.target.closest("[data-pc-edit]"); if (m) return formulaire(+m.dataset.pcEdit);
  });
  const _render = render;
  render = function () { _render.apply(this, arguments); try { panneau(); } catch {} };
  window.jobelloParcours = { ouvrir: formulaire, majTexte, liste };
  try { panneau(); } catch {}
})();
