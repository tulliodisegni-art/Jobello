/* Jobello : « J'ai trouvé un job » et le réglage « Ma recherche » (demande de Tullio du 13/12/2026).
   Quand on a retrouvé un emploi, on choisit ce que devient la recherche :
   - active : on cherche à fond (comme avant) ;
   - pause  : tout s'arrête jusqu'à une date (période d'essai…), rien n'est supprimé ; la date passée, Jobello demande si on reprend ;
   - douce  : une veille de fond, une fois par semaine, seulement les très belles offres, rien ne part tout seul ;
   - oeil   : « garder un œil de loin » : veille ciblée et plus poussée sur l'évolution voulue (postes d'après, sociétés, salaire), un point par semaine ou par mois ;
   - arret  : plus de veille, d'agents ni de relances ; les données restent.
   Données : profil/main.recherche = { mode, depuis, jusqua (pause), nouveauPoste: {entreprise, poste, debut, candId},
     cible: {postes:[], societes:[], salaireMin, notes, frequence: "semaine"|"mois"}, enCours: "garder"|"pause"|"clore", maj }.
   Sur les candidatures mises de côté : finRecherche = { le, decision, statut } pour pouvoir tout remettre comme avant.
   Les tâches planifiées (veille, agents, relances, envois auto, dossiers de compétences) et la recherche auto des invités lisent ce réglage.
   Chargé après les autres modules ; utilise state, esc, toast, saveProfil, saveCand, openSheet, closeSheet, render, todayISO, addDays, fmt, $ d'index.html. */
(function () {
  const css = `
  .rj-ban{display:flex;gap:12px;align-items:center;border-radius:18px;padding:12px 14px;margin:0 0 12px;background:linear-gradient(135deg,var(--hero),color-mix(in srgb,var(--hero) 55%,var(--accent)));color:var(--hero-fg)}
  .rj-ban .rj-ic{font-size:1.6rem;line-height:1;flex:none}
  .rj-ban .rj-tx{flex:1;min-width:0}.rj-ban b{display:block;font-size:1rem}.rj-ban span{font-size:.875rem;color:var(--hero-muted)}
  .rj-ban button{flex:none;background:var(--hero-fg);color:var(--hero);border:0;font-weight:700}
  .rj-ban.soft{background:var(--accent-soft);color:var(--fg)}.rj-ban.soft span{color:var(--muted)}.rj-ban.soft button{background:var(--accent);color:var(--accent-ink)}
  .rj-step{border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:10px 0;background:var(--surface)}
  .rj-step h3{margin:0 0 6px;font-size:1rem;display:flex;gap:8px;align-items:center}
  .rj-step h3 i{font-style:normal;background:var(--accent);color:var(--accent-ink);border-radius:999px;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;font-size:.8125rem;flex:none}
  .rj-opts{display:grid;gap:8px}
  .rj-opt{display:flex;gap:10px;align-items:flex-start;border:1.5px solid var(--line);border-radius:12px;padding:10px 12px;cursor:pointer;background:var(--surface)}
  .rj-opt input{margin-top:4px;width:auto;min-height:0;flex:none;accent-color:var(--accent)}
  .rj-opt b{display:block;font-size:1rem}.rj-opt span{font-size:.8125rem;color:var(--muted)}
  .rj-opt:has(input:checked){border-color:var(--accent);background:var(--accent-soft)}
  .rj-more{margin-top:8px}
  .rj-note{font-size:.8125rem;color:var(--muted);margin:6px 0 0}
  .rj-panel .rj-etat{display:flex;gap:10px;align-items:center}.rj-panel .rj-etat .rj-ic{font-size:1.4rem}
  .rj-stop{display:flex;gap:10px;align-items:center;justify-content:space-between;border:1px dashed var(--line);border-radius:12px;padding:10px 14px;margin:12px 0 4px;background:var(--surface)}
  .rj-stop span{font-size:.875rem;color:var(--muted)}.rj-stop b{color:var(--fg)}
  .rj-ban:has(.rj-btns){flex-wrap:wrap}.rj-ban .rj-btns{display:flex;gap:8px;flex:1 1 100%;padding-left:calc(1.6rem + 12px)}
  .rj-ban .rj-alt{background:transparent!important;color:var(--hero-fg)!important;border:1px solid var(--hero-muted)!important}
  .rj-recap{margin:8px 0 0;padding:0;list-style:none;display:grid;gap:6px}.rj-recap li{display:flex;gap:8px;font-size:.875rem}.rj-recap li i{font-style:normal;flex:none}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  const MODES = {
    active: { ic: "🔎", t: "Je cherche activement", s: "Veille chaque jour, agents, relances : tout tourne comme avant." },
    pause: { ic: "⏸️", t: "Mettre en pause", s: "Tout s'arrête jusqu'à une date (fin de période d'essai par exemple). Rien n'est supprimé." },
    douce: { ic: "🌙", t: "Une veille douce en fond", s: "Une fois par semaine, seulement les très belles offres. Rien ne part tout seul, pas de relance." },
    oeil: { ic: "🔭", t: "Garder un œil sur mon évolution", s: "Une veille ciblée et plus poussée sur le poste d'après : intitulés, sociétés, salaire. Un point par semaine ou par mois." },
    arret: { ic: "⏹️", t: "Tout arrêter", s: "Plus aucune candidature, plus de veilles, d'agents ni de relances. Tes données restent là, tu reprends quand tu veux." },
  };
  // un état se dit comme un état : « Tout arrêter » se lisait comme un bouton
  const etatTxt = (m) => ({ arret: "Tout est arrêté", pause: "Recherche en pause" })[m] || MODES[m].t;
  const R = () => state.profil?.recherche || {};
  const today = () => todayISO();
  /* Mode qui s'applique vraiment : une pause dont la date est passée devient une veille douce, en attendant que l'utilisateur dise s'il reprend */
  function mode() { const r = R(), m = MODES[r.mode] ? r.mode : "active"; return m === "pause" && r.jusqua && r.jusqua < today() ? "douce" : m; }
  const pauseFinie = () => { const r = R(); return r.mode === "pause" && r.jusqua && r.jusqua < today(); };
  const calme = () => mode() !== "active";
  window.jobelloRecherche = { mode, calme, R };

  const dayFr = (d) => d ? fmt(d, { day: "numeric", month: "long", year: "numeric" }) : "";
  function resume() {
    const r = R(), m = mode();
    if (pauseFinie()) return `Ta pause est finie depuis le ${dayFr(r.jusqua)} : en attendant ta réponse, Jobolino fait une veille douce.`;
    if (m === "pause") return r.jusqua ? `En pause jusqu'au ${dayFr(r.jusqua)}. Aucune candidature ni relance ne part.` : "En pause. Aucune candidature ni relance ne part.";
    if (m === "douce") return "Veille douce : un point par semaine, seulement les très belles offres.";
    if (m === "oeil") { const c = r.cible || {}; const q = [(c.postes || []).slice(0, 2).join(", "), (c.societes || []).slice(0, 2).join(", ")].filter(Boolean).join(" · "); return `Un œil sur ton évolution${q ? " : " + q : ""}, un point par ${c.frequence === "mois" ? "mois" : "semaine"}.`; }
    if (m === "arret") return "Recherche arrêtée. Plus rien ne tourne tout seul.";
    return MODES.active.s;
  }
  /* ---------- Abonnement (17/12/2026, Tullio) : quand on a trouvé un job, proposer de mettre en pause ou d'arrêter l'abonnement,
     et le relancer le jour où on reprend sa recherche. profil/main.abonnement = { formule: gratuit|coach|coach_plus, etat: actif|pause|arrete,
     depuis, avant (formule avant l'arrêt), historique: [{le, etat, formule}] }. Le paiement n'est pas encore branché (bêta gratuite) :
     le choix est gardé et sera appliqué par le paiement quand il ouvrira. */
  const FORMULES = { gratuit: ["Gratuit", ""], coach: ["Coach", "14,90 €/mois"], coach_plus: ["Coach+", "49,99 € pour 30 jours"] };
  const A = () => state.profil?.abonnement || {};
  const formule = () => FORMULES[A().formule] ? A().formule : "gratuit";
  const nomFormule = (f) => FORMULES[f][0] + (FORMULES[f][1] ? " · " + FORMULES[f][1] : "");
  const aboDefaut = (m) => m === "pause" ? "pause" : m === "arret" ? "arreter" : "garder";
  function aboPatch(choix) {
    const a = A(), f = formule(), le = today(), hist = [...(a.historique || [])].slice(-9);
    if (f === "gratuit" && a.etat !== "arrete" && a.etat !== "pause") return null;
    if (choix === "pause" && a.etat !== "pause") return { ...a, formule: f, etat: "pause", depuis: le, historique: [...hist, { le, etat: "pause", formule: f }] };
    if (choix === "arreter" && a.etat !== "arrete") return { ...a, formule: "gratuit", avant: f, etat: "arrete", depuis: le, historique: [...hist, { le, etat: "arrete", formule: f }] };
    return null;
  }
  /* ---------- Veille : la recherche en pause ou arrêtée coupe aussi la veille (profil.veille.active), la reprise la relance avec rattrapage ---------- */
  function veillePatch(m) {
    const v = { ...(state.profil?.veille || {}) }, now = new Date().toISOString(), hist = [...(v.historique || [])].slice(-9);
    if (m === "pause" || m === "arret") return v.active === false ? null : { ...v, active: false, arreteLe: now, parRecherche: true, historique: hist };
    if (v.active !== false) return null;
    if (m === "active") {
      const arret = (v.arreteLe || now).slice(0, 10), min15 = addDays(today(), -15), depuis = arret < min15 ? arret : min15;
      return { ...v, active: true, parRecherche: false, reprisLe: now, rattrapage: { depuis, demandeLe: now, fait: null }, historique: [...hist, { arret: v.arreteLe || null, reprise: now }].slice(-10) };
    }
    /* veille douce / œil : la veille repart, sans rattrapage (seulement les très belles offres ou la cible) */
    return { ...v, active: true, parRecherche: false, reprisLe: now, historique: [...hist, { arret: v.arreteLe || null, reprise: now }].slice(-10) };
  }
  const posteTxt = () => { const n = R().nouveauPoste || {}; return [n.poste, n.entreprise].filter(Boolean).join(" chez "); };

  /* ---------- La feuille « J'ai trouvé un job » / « Ma recherche » ---------- */
  let brouillon = null;
  function ouvrir(depart) {
    const r = R();
    brouillon = { mode: depart || (r.mode && r.mode !== "active" ? r.mode : "pause"), jusqua: r.jusqua || addDays(today(), 120), np: { ...(r.nouveauPoste || {}) },
      cible: { postes: [], societes: [], salaireMin: "", notes: "", frequence: "semaine", ...(r.cible || {}) }, enCours: r.enCours || "garder" };
    const offre = state.cands.filter((c) => c.statut === "offre" || c.statut === "entretien").sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    if (!brouillon.np.entreprise && offre[0] && offre[0].statut === "offre") brouillon.np = { entreprise: offre[0].entreprise || "", poste: offre[0].poste || "", candId: offre[0].id };
    dessiner(offre);
  }
  function enCoursListe() { return state.cands.filter((c) => !["refus", "abandon"].includes(c.statut) && c.decision !== "stop" && c.id !== brouillon?.np?.candId); }
  function dessiner(offre) {
    const b = brouillon, n = enCoursListe().length;
    const choixSoc = (offre || []).length ? `<div class="field"><label for="rj-cand">C'est une de tes candidatures ?</label><select id="rj-cand"><option value="">Non, autre chose</option>${offre.map((c) => `<option value="${esc(c.id)}"${c.id === b.np.candId ? " selected" : ""}>${esc([c.entreprise, c.poste].filter(Boolean).join(" · "))}</option>`).join("")}</select></div>` : "";
    const opt = (k) => `<label class="rj-opt"><input type="radio" name="rj-mode" value="${k}"${b.mode === k ? " checked" : ""}><div><b>${MODES[k].ic} ${MODES[k].t}</b><span>${MODES[k].s}</span></div></label>`;
    const c = b.cible;
    openSheet(`<div class="sheet-head"><div><span class="label">Ma recherche</span><h2>${R().mode && R().mode !== "active" ? "Changer ma recherche" : "J'ai trouvé un job 🎉"}</h2></div><button type="button" class="ghost" data-act="close">Fermer</button></div>
      <p class="muted" style="margin:0">Bravo ! Dis-moi où tu vas, puis ce que Jobolino doit faire de ta recherche. Tu peux tout changer plus tard dans CV &amp; lettres, « Ma recherche ».</p>
      <section class="rj-step"><h3><i>1</i>Ton nouveau poste</h3>
        ${choixSoc}
        <div class="grid2"><div class="field"><label for="rj-ent">Société</label><input id="rj-ent" value="${esc(b.np.entreprise || "")}" placeholder="ex. Safran"></div>
        <div class="field"><label for="rj-poste">Poste</label><input id="rj-poste" value="${esc(b.np.poste || "")}" placeholder="ex. Ingénieur conception mécanique"></div>
        <div class="field"><label for="rj-debut">Je commence le</label><input id="rj-debut" type="date" value="${esc(b.np.debut || "")}"></div></div>
        <p class="rj-note">Facultatif. Ça sert à fêter ça dans tes chiffres et à caler la fin de la pause.</p></section>
      <section class="rj-step"><h3><i>2</i>Et ta recherche ?</h3><div class="rj-opts">${["pause", "douce", "oeil", "arret", "active"].map(opt).join("")}</div>
        <div class="rj-more" id="rj-pause"${b.mode === "pause" ? "" : " hidden"}><div class="field"><label for="rj-jusqua">Pause jusqu'au</label><input id="rj-jusqua" type="date" value="${esc(b.jusqua)}"></div>
          <div class="row" style="gap:6px">${[["Fin d'essai (4 mois)", 120], ["6 mois", 182], ["1 an", 365]].map(([l, j]) => `<button type="button" class="small" data-rj-jours="${j}">${l}</button>`).join("")}</div>
          <p class="rj-note">À cette date, Jobolino te demandera si tu reprends. D'ici là : aucune offre, aucun agent, aucune relance.</p></div>
        <div class="rj-more" id="rj-oeil"${b.mode === "oeil" ? "" : " hidden"}>
          <div class="field"><label for="rj-postes">Les postes d'après (un par ligne)</label><textarea id="rj-postes" rows="3" placeholder="ex. Responsable bureau d'études&#10;Chef de projet mécanique&#10;Ingénieur mécanique senior">${esc((c.postes || []).join("\n"))}</textarea></div>
          <div class="field"><label for="rj-socs">Sociétés qui te font rêver (une par ligne)</label><textarea id="rj-socs" rows="2" placeholder="ex. Safran&#10;Dassault Aviation">${esc((c.societes || []).join("\n"))}</textarea></div>
          <div class="grid2"><div class="field"><label for="rj-sal">Salaire minimum pour bouger</label><input id="rj-sal" value="${esc(c.salaireMin || "")}" placeholder="ex. 55 k€ brut / an"></div>
          <div class="field"><label for="rj-freq">Un point</label><select id="rj-freq"><option value="semaine"${c.frequence !== "mois" ? " selected" : ""}>Chaque semaine</option><option value="mois"${c.frequence === "mois" ? " selected" : ""}>Chaque mois</option></select></div></div>
          <div class="field"><label for="rj-notes">Ce qui te ferait vraiment bouger</label><input id="rj-notes" value="${esc(c.notes || "")}" placeholder="ex. plus de responsabilités, management, moins de trajet"></div>
          <p class="rj-note">Claude cherche plus loin (sites carrières des sociétés, offres plus pointues) mais seulement ce qui colle à ces critères. Rien n'est envoyé sans toi.</p></div></section>
      ${n ? `<section class="rj-step" id="rj-encours"${b.mode === "active" ? " hidden" : ""}><h3><i>3</i>${n > 1 ? `Tes ${n} candidatures en cours` : "Ta candidature en cours"}</h3><div class="rj-opts">
        ${[["garder", "Les laisser vivre", "Les réponses continuent d'arriver et tu décides au cas par cas."], ["pause", "Les mettre en pause", "Plus de relances ni d'envois. Tu les retrouves telles quelles si tu reprends."], ["clore", "Les clore", "Elles passent en « Abandonnée ». Rien n'est supprimé, tout revient si tu reprends."]]
          .map(([k, t, s]) => `<label class="rj-opt"><input type="radio" name="rj-enc" value="${k}"${b.enCours === k ? " checked" : ""}><div><b>${t}</b><span>${s}</span></div></label>`).join("")}</div></section>` : ""}
      ${etapeAbo(n ? 4 : 3)}
      <div class="sheet-foot"><div class="row"><button type="button" class="primary" data-rj="ok">Enregistrer</button><button type="button" class="ghost" data-act="close">Annuler</button></div></div>`, "recherche");
  }
  function etapeAbo(num) {
    const b = brouillon, f = formule(), a = A();
    const corps = f === "gratuit" && a.etat !== "pause"
      ? `<p class="rj-note" style="margin:0">Tu es en formule Gratuite : rien à payer, rien à arrêter.</p>`
      : `<div class="rj-opts">${[["pause", "⏸️ Mettre mon abonnement en pause", "Plus rien n'est prélevé. Il repart tout seul le jour où tu reprends ta recherche."],
          ["arreter", "⏹️ Arrêter mon abonnement", "Tu repasses en Gratuit à la fin du mois déjà payé. Tes données restent, tu te réabonnes en un geste quand tu veux."],
          ["garder", "Le garder", "Utile si tu gardes une veille douce ou un œil sur ton évolution."]]
          .map(([k, t, s]) => `<label class="rj-opt"><input type="radio" name="rj-abo" value="${k}"${(b.abo || aboDefaut(b.mode)) === k ? " checked" : ""}><div><b>${t}</b><span>${s}</span></div></label>`).join("")}</div>
        <p class="rj-note">Aujourd'hui, Jobolino ne demande aucun paiement : ton choix est gardé et s'appliquera tout seul si des abonnements payants ouvrent.</p>`;
    return `<section class="rj-step" id="rj-abo"${b.mode === "active" ? " hidden" : ""}><h3><i>${num}</i>Ton abonnement <span class="muted" style="font-weight:400;font-size:.875rem">${esc(nomFormule(f === "gratuit" && a.avant ? a.avant : f))}</span></h3>${corps}</section>`;
  }
  const lignes = (id) => (document.getElementById(id)?.value || "").split("\n").map((x) => x.trim()).filter(Boolean);

  async function appliquerCands(choix, garderId) {
    const le = today();
    for (const c of enCoursListe()) {
      if (c.id === garderId) continue;
      if (choix === "pause" && c.decision !== "pause") { c.finRecherche = { le, decision: c.decision || "continuer", statut: c.statut }; c.decision = "pause"; }
      else if (choix === "clore") { c.finRecherche = { le, decision: c.decision || "continuer", statut: c.statut }; c.decision = "stop"; c.statut = "abandon"; }
      else continue;
      // 26/12/2026 : envoi arrêté par la recherche (pas par la personne) : la reprise le propose de nouveau
      const arrete = !!(c.envoi?.statut === "pause" && c.envoi.parArret);
      if (window.jobelloSuspendreEnvoi?.(c) || arrete) c.finRecherche.aReprendre = true; // 25/12/2026 4e passe : sa candidature confiée ne part plus
      c.historique = [...(c.historique || []), { date: le, texte: choix === "pause" ? "Mise en pause : j'ai trouvé un job" : "Close : j'ai trouvé un job" }];
      await saveCand(c);
    }
  }
  // la candidature telle qu'elle sera après « C'est reparti »
  function remise(x) {
    const f = x.finRecherche; if (!f) return x;
    const c = { ...x, decision: f.decision || "continuer", statut: f.statut || x.statut }; delete c.finRecherche;
    if (f.aReprendre && c.envoi?.statut === "pause") c.envoi = { ...c.envoi, parArret: true };
    return c;
  }
  async function remettreCands() {
    let n = 0;
    for (const c of state.cands.filter((x) => x.finRecherche)) {
      const r = remise(c); delete c.finRecherche;
      c.decision = r.decision; c.statut = r.statut; if (r.envoi) c.envoi = r.envoi;
      c.historique = [...(c.historique || []), { date: today(), texte: "Reprise de la recherche : candidature remise comme avant" }];
      await saveCand(c); n++;
    }
    return n;
  }

  // 25/12/2026 4e passe (tour 8) : arrêt ou pause : les offres gardées pas encore confiées ne partiront pas seules à la reprise
  const retenirGardees = async () => { try { await window.jobelloRetenirGardees?.(); } catch {} };
  const stoppe = () => ["pause", "arret"].includes(R().mode);

  async function enregistrer() {
    const b = brouillon; if (!b) return;
    const m = document.querySelector('input[name="rj-mode"]:checked')?.value || "pause";
    const np = { entreprise: document.getElementById("rj-ent").value.trim(), poste: document.getElementById("rj-poste").value.trim(), debut: document.getElementById("rj-debut").value || "", candId: document.getElementById("rj-cand")?.value || "" };
    const enCours = document.querySelector('input[name="rj-enc"]:checked')?.value || "garder";
    const r = { ...R(), mode: m, depuis: R().mode === m && R().depuis ? R().depuis : today(), maj: new Date().toISOString(), enCours: m === "active" ? "garder" : enCours };
    if (m !== "active") r.nouveauPoste = np;
    if (m === "pause") { r.jusqua = document.getElementById("rj-jusqua").value || addDays(today(), 120); } else delete r.jusqua;
    if (m === "oeil") r.cible = { postes: lignes("rj-postes"), societes: lignes("rj-socs"), salaireMin: document.getElementById("rj-sal").value.trim(), notes: document.getElementById("rj-notes").value.trim(), frequence: document.getElementById("rj-freq").value };
    if (m === "oeil" && !r.cible.postes.length && !r.cible.societes.length) return toast("Donne au moins un poste ou une société à surveiller");
    const patch = { recherche: r }, vp = veillePatch(m); if (vp) patch.veille = vp;
    if (m === "active") { const ap = aboReprise(false); if (ap) patch.abonnement = ap; }
    else { const ap = aboPatch(document.querySelector('input[name="rj-abo"]:checked')?.value || "garder"); if (ap) patch.abonnement = ap; }
    if (m === "active" && stoppe()) await retenirGardees(); // arrêt posé ailleurs : noté avant de repartir
    const ok = await saveProfil(patch, m === "active" ? "C'est reparti : Jobolino cherche à fond" : `${MODES[m].t} : c'est noté`);
    if (!ok) return;
    if (m === "pause" || m === "arret") await retenirGardees();
    if (m === "douce" || m === "oeil") await window.jobelloOublierMain?.(); // 25/12/2026 4e passe : la veille retient aussi ces envois
    if (np.candId && m !== "active") { const c = state.cands.find((x) => x.id === np.candId); if (c && !c.accepte) { c.statut = "offre"; c.accepte = today(); c.decision = "continuer"; c.historique = [...(c.historique || []), { date: today(), texte: "Offre acceptée : j'ai trouvé mon job 🎉" }]; await saveCand(c); } }
    if (m === "active") { const n = await remettreCands(); if (n) toast(`${n} candidature${n > 1 ? "s" : ""} remise${n > 1 ? "s" : ""} comme avant`); }
    else {
      // 25/12/2026 4e passe : « Tout arrêter » met aussi en pause les envois en file, comme « Arrêter mon agent »
      if (m === "arret") await window.jobelloAnnulerEnvois?.("tu as arrêté ta recherche");
      await appliquerCands(r.enCours, np.candId);
    }
    closeSheet(); try { render(); } catch {}
  }

  /* Reprise de l'abonnement : une pause repart toute seule (c'était convenu), un arrêt ne se réabonne qu'avec la case cochée */
  function aboReprise(reabonner) {
    const a = A(), le = today(), hist = [...(a.historique || [])].slice(-9);
    if (a.etat === "pause") return { ...a, etat: "actif", depuis: le, historique: [...hist, { le, etat: "actif", formule: formule() }] };
    if (a.etat === "arrete" && reabonner && a.avant) return { ...a, formule: a.avant, etat: "actif", depuis: le, historique: [...hist, { le, etat: "actif", formule: a.avant }] };
    return null;
  }
  function feuilleReprise() {
    const a = A(), v = state.profil?.veille || {}, nC = state.cands.filter((x) => x.finRecherche).length;
    const arret = (v.arreteLe || "").slice(0, 10), min15 = addDays(today(), -15), depuis = v.active === false ? (arret && arret < min15 ? arret : min15) : "";
    const li = (i, t) => `<li><i>${i}</i><span>${t}</span></li>`;
    openSheet(`<div class="sheet-head"><div><span class="label">Ma recherche</span><h2>Je recherche à nouveau</h2></div><button type="button" class="ghost" data-act="close">Fermer</button></div>
      <p class="muted" style="margin:0">Un geste et tout repart comme avant :</p>
      <ul class="rj-recap">
        ${li("🔎", depuis ? `<b>La veille</b> reprend et ${depuis === min15 ? "revérifie les 15 derniers jours" : `rattrape les offres manquées depuis le ${esc(dayFr(depuis))}`}.` : "<b>La veille</b> cherche à nouveau chaque jour.")}
        ${li("⚡", "<b>Les agents</b> peuvent de nouveau préparer et envoyer tes candidatures.")}
        ${(() => { const n = state.cands.filter((c) => window.jobelloReprenable?.(remise(c))).length; return n ? li("⏸", `<b>${n} envoi${n > 1 ? "s restent" : " reste"} en pause</b> : ${n > 1 ? "touche « Tout reprendre » dans « Mes agents », ou reprends-les un par un depuis leur fiche." : "touche « Reprendre » dans « Mes agents » pour le faire partir."}`) : ""; })()}
        ${li("📨", "<b>Les relances</b> repartent sur tes candidatures en cours.")}
        ${nC ? li("📂", `<b>${nC} candidature${nC > 1 ? "s" : ""}</b> mise${nC > 1 ? "s" : ""} de côté ${nC > 1 ? "reviennent" : "revient"} comme avant.`) : ""}
        ${a.etat === "pause" ? li("💳", `<b>Ton abonnement ${esc(nomFormule(formule()))}</b> repart (il était en pause).`) : ""}
      </ul>
      ${a.etat === "arrete" && a.avant ? `<label class="rj-opt" style="margin-top:10px"><input type="checkbox" id="rj-reabo"><div><b>💳 Me réabonner à ${esc(nomFormule(a.avant))}</b><span>Tu avais arrêté ton abonnement. Sans cette case, tu restes en Gratuit.</span></div></label>` : ""}
      <div class="sheet-foot"><div class="row"><button type="button" class="primary" data-rj="go">▶ C'est reparti</button><button type="button" class="ghost" data-act="close">Pas maintenant</button></div></div>`, "recherche");
    window.jbVerrouiller?.(); // double appui sur « Relancer mon agent » : la feuille reste ouverte
  }
  async function reprendre() {
    const patch = { recherche: { ...R(), mode: "active", depuis: today(), maj: new Date().toISOString(), enCours: "garder", jusqua: undefined } };
    const vp = veillePatch("active"); if (vp) patch.veille = vp;
    const ap = aboReprise(!!document.getElementById("rj-reabo")?.checked); if (ap) patch.abonnement = ap;
    if (stoppe()) await retenirGardees();
    const ok = await saveProfil(patch, "C'est reparti : Jobolino cherche à fond");
    if (!ok) return; const n = await remettreCands(); if (n) toast(`${n} candidature${n > 1 ? "s" : ""} remise${n > 1 ? "s" : ""} comme avant`);
    try { closeSheet(); } catch {} try { render(); } catch {}
  }

  // 25/12/2026 4e passe : « Arrêter mon agent » (carte Coach+) = le même « Tout arrêter », en un geste
  async function arreter() {
    const patch = { recherche: { ...R(), mode: "arret", depuis: today(), maj: new Date().toISOString(), enCours: "garder", jusqua: undefined } };
    const vp = veillePatch("arret"); if (vp) patch.veille = vp;
    const ok = await saveProfil(patch, "Ton agent est arrêté : aucune candidature ne part");
    if (ok) { await retenirGardees(); try { render(); } catch {} }
    return ok;
  }
  Object.assign(window.jobelloRecherche, { arreter, reprendre: feuilleReprise });

  /* « Tu as accepté l'offre ? » seulement après la date limite de réponse, ou 7 jours après l'offre quand il n'y en a pas */
  function offreATrancher(c) {
    if (c.statut !== "offre" || c.accepte) return false;
    if (c.offre?.limite) return c.offre.limite < today();
    const recue = c.offre?.date || (c.mails || []).filter((m) => m.type === "offre").map((m) => m.date).pop() || c.dateReponse || "";
    return !recue || addDays(recue, 7) <= today();
  }

  /* ---------- Accueil : bandeau ---------- */
  function bandeau() {
    const home = document.getElementById("v-accueil"); if (!home || !state.loaded) return;
    let el = document.getElementById("rj-ban");
    if (!el) { el = document.createElement("div"); el.id = "rj-ban"; home.querySelector(".home-head")?.insertAdjacentElement("afterend", el); }
    const m = mode(), r = R();
    // quand il y a de quoi « trouver » (un entretien ou une offre), ou pour un abonné qui veut pouvoir l'arrêter
    lienStop(home, m === "active" && !pauseFinie() && !(state.cands || []).some(offreATrancher) /* le bandeau du haut a déjà ce bouton */ && ((state.cands || []).some((c) => ["entretien", "offre"].includes(c.statut) || c.dateEntretien) || (formule() !== "gratuit" && A().etat !== "pause" && A().etat !== "arrete")) && !window.jobelloArretGroupe?.());
    const vt = document.getElementById("veille-top"); if (vt && (m === "pause" || m === "arret")) vt.hidden = true; // le bandeau « Ma recherche » dit déjà tout
    if (m === "active" && !pauseFinie()) {
      const offre = state.cands.find(offreATrancher);
      el.innerHTML = offre ? `<div class="rj-ban soft"><span class="rj-ic">🎉</span><div class="rj-tx"><b>Tu as accepté l'offre ${offre.entreprise ? (/^[aeiouyàâéèêëîïôûh]/i.test(offre.entreprise) ? "d'" : "de ") + esc(offre.entreprise) : "de cette société"} ?</b><span>Mets ta recherche en pause, en veille douce ou garde un œil sur la suite.</span></div><button type="button" class="small" data-rj="ouvrir">J'ai trouvé</button></div>` : "";
      return;
    }
    const titre = pauseFinie() ? "Ta pause est finie" : r.nouveauPoste?.entreprise ? `Bravo pour ${esc(r.nouveauPoste.entreprise)} !` : etatTxt(m);
    el.innerHTML = `<div class="rj-ban"><span class="rj-ic">${pauseFinie() ? "⏰" : MODES[m].ic}</span><div class="rj-tx"><b>${titre}</b><span>${esc(resume())}</span></div><div class="rj-btns"><button type="button" class="small" data-rj="reprendre">▶ ${window.jobelloCoachPlus?.() && ["pause", "arret"].includes(r.mode) ? "Relancer mon agent" : "Je recherche à nouveau"}</button><button type="button" class="small rj-alt" data-rj="ouvrir">${pauseFinie() ? "Prolonger" : "Changer"}</button></div></div>`;
  }
  /* Un bouton toujours visible sur l'accueil pour dire qu'on a trouvé (17/12/2026) */
  function lienStop(home, voir) {
    let el = document.getElementById("rj-stop");
    if (!voir) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "rj-stop"; el.className = "rj-stop"; const ref = document.getElementById("home-foot"); ref ? ref.insertAdjacentElement("beforebegin", el) : home.appendChild(el); }
    el.innerHTML = `<span><b>J'ai trouvé un poste 🎉</b><br>Arrêter de postuler et les veilles. Tu reprends quand tu veux.</span><button type="button" class="small" data-rj="ouvrir">J'ai trouvé</button>`;
  }
  /* ---------- CV & lettres : panneau « Ma recherche » ---------- */
  function panneau() {
    const v = document.getElementById("v-documents"); if (!v || !state.loaded) return;
    let el = document.getElementById("rj-panel");
    if (!el) { el = document.createElement("details"); el.className = "fold rj-panel"; el.id = "rj-panel"; const p = document.getElementById("profile-card")?.closest("details"); (p || v.firstElementChild).insertAdjacentElement("beforebegin", el); }
    const ouvert = el.open, m = mode();
    el.innerHTML = `<summary><span class="fold-t">Ma recherche</span><span class="fold-s">${esc(etatTxt(m))}</span></summary><div class="fold-b">
      <div class="rj-etat"><span class="rj-ic">${MODES[m].ic}</span><div><b>${esc(etatTxt(m))}</b><p class="muted" style="margin:2px 0 0;font-size:.875rem">${esc(resume())}${posteTxt() && m !== "active" ? ` Nouveau poste : ${esc(posteTxt())}.` : ""}</p></div></div>
      <div class="row" style="margin-top:10px">${m === "active" ? `<button type="button" class="primary small" data-rj="ouvrir">J'ai trouvé un job</button>` : `<button type="button" class="small" data-rj="ouvrir">Changer</button><button type="button" class="primary small" data-rj="reprendre">Reprendre à fond</button>`}</div></div>`;
    el.open = ouvert;
  }

  /* ---------- Ce que l'appli propose selon le mode ---------- */
  const normTxt = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const _openOffers = window.openOffers;
  if (typeof _openOffers === "function") {
    window.openOffers = openOffers = function () {
      const list = _openOffers.apply(this, arguments), m = mode();
      if (m === "pause" || m === "arret") return [];
      if (m === "douce") return list.filter((o) => (o.score ?? 0) >= 75).slice(0, 5);
      if (m === "oeil") {
        const c = R().cible || {}, mots = [...(c.postes || []), ...(c.societes || [])].map(normTxt).filter(Boolean);
        if (!mots.length) return list.slice(0, 5);
        return list.filter((o) => o.evolution || mots.some((k) => normTxt(o.titre + " " + o.entreprise).includes(k) || k.split(/\s+/).filter((w) => w.length > 3).every((w) => normTxt(o.titre + " " + o.entreprise).includes(w)))).slice(0, 8);
      }
      return list;
    };
  }
  const _homeTasks = window.homeTasks;
  if (typeof _homeTasks === "function") {
    window.homeTasks = homeTasks = function () {
      const T = _homeTasks.apply(this, arguments), m = mode();
      if (m === "active") return T;
      const coupe = m === "pause" || m === "arret" ? ["send", "agent", "li", "net", "rel", "sn"] : ["send", "agent", "li", "net"];
      return T.filter((x) => !coupe.includes(x.k) && !(x.k === "offre" && x.c?.accepte));
    };
  }
  const _render = render;
  render = function () { _render.apply(this, arguments); try { bandeau(); panneau(); } catch {} };

  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-rj],[data-rj-jours]"); if (!b) return;
    e.preventDefault();
    if (b.dataset.rjJours) { const i = document.getElementById("rj-jusqua"), d = document.getElementById("rj-debut")?.value; if (i) i.value = addDays(d && d > today() ? d : today(), +b.dataset.rjJours); return; }
    if (b.dataset.rj === "ouvrir") return ouvrir();
    if (b.dataset.rj === "ok") return enregistrer();
    if (b.dataset.rj === "reprendre") return feuilleReprise();
    if (b.dataset.rj === "go") return reprendre();
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.name === "rj-mode") { ["pause", "oeil"].forEach((k) => { const el = document.getElementById("rj-" + k); if (el) el.hidden = t.value !== k; }); const ec = document.getElementById("rj-encours"); if (ec) ec.hidden = t.value === "active";
      const ab = document.getElementById("rj-abo"); if (ab) { ab.hidden = t.value === "active"; if (brouillon && !brouillon.aboTouche) { const r0 = ab.querySelector(`input[name="rj-abo"][value="${aboDefaut(t.value)}"]`); if (r0) r0.checked = true; } } }
    if (t.name === "rj-abo" && brouillon) brouillon.aboTouche = true;
    if (t.id === "rj-cand") { const c = state.cands.find((x) => x.id === t.value); if (c) { document.getElementById("rj-ent").value = c.entreprise || ""; document.getElementById("rj-poste").value = c.poste || ""; } }
  });
  window.jobelloTrouveJob = ouvrir;
  addEventListener("hashchange", () => { if (location.hash === "#trouve") { ouvrir(); history.replaceState(null, "", "#accueil"); } });
  const essai = setInterval(() => { if (typeof state !== "undefined" && state.loaded) { clearInterval(essai); try { bandeau(); panneau(); } catch {} } }, 800);
})();
