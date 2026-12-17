/* Jobolino : le robot d'envoi Coach+ (17/12/2026, choix de Tullio : « Coach+ = robot Jobolino payant »).
   Chez Tullio, ses agents Claude envoient ses candidatures. Chez un abonné, c'est le robot Jobolino :
   - une extension Chrome sur SON ordinateur (dossier extension/) ouvre l'offre, décrit la page au serveur et applique
     ce qu'il répond (remplir, cocher, joindre le CV et la lettre, cliquer), aux heures choisies ;
   - le serveur (fonction Supabase « robot ») garde la clé de l'IA, compte les envois du mois et suit le paiement Stripe ;
     les réponses libres sont écrites par le même modèle que les lettres (même qualité que chez Tullio).
   Ce fichier côté appli :
   - ?robot=lier : relie l'extension au compte (jeton robot_lier, passé à l'extension par lien.js) ;
   - ?robot=preparer | ?robot=test : écrit docs « robot/consignes » (dossier + liens PDF de chaque candidature à envoyer),
     puis prévient l'extension. Chez Tullio : seulement le test (jamais deux envois pour une offre) ;
   - ?robot=merci | annule : retour du paiement ;
   - écran « Robot Jobolino » : palier, recharge, pause/arrêt, installation de l'extension, derniers envois ;
     pour Tullio en plus : clés (collées par lui, jamais relues), Stripe, plafond, testeurs, coûts du mois.
   Rien ne s'affiche tant que la base n'a pas robot_etat (supabase/robot.sql) et que le robot n'est pas ouvert
   (Tullio et ses testeurs le voient avant tout le monde). Chargé après envoi-chrome.js. */
(function () {
  const FN = "https://vvxkkqcmjrwytagbxdfg.supabase.co/functions/v1/robot";
  const SITE = (window.GATE_CFG && GATE_CFG.link) || "https://tulliodisegni-art.github.io/Jobello/";
  const ZIP = SITE + "jobolino-robot.zip";
  const PALIERS = [
    { id: "coach_plus_20", nom: "Coach+ 20", prix: "29,90 €", n: 20, dit: "20 candidatures envoyées pour toi chaque mois" },
    { id: "coach_plus_40", nom: "Coach+ 40", prix: "49,90 €", n: 40, dit: "40 candidatures envoyées pour toi chaque mois" },
  ];
  const NOMS = { coach_plus_20: "Coach+ 20", coach_plus_40: "Coach+ 40", testeur: "Testeur" };
  const STATUTS = { envoyee: "envoyée ✓", bloquee: "à finir à la main", en_cours: "en cours", test: "essai en cours", test_fini: "essai : rempli, pas envoyé" };
  const owner = () => { try { return !!(window.jobelloIsOwner && window.jobelloIsOwner()); } catch { return false; } };
  const ready = () => !!(typeof state !== "undefined" && state && state.loaded && state.db);
  const supa = () => (window.jobelloSupa ? window.jobelloSupa() : null);
  const MODE = new URLSearchParams(location.search).get("robot") || "";
  const dire = (m) => window.postMessage({ source: "jobolino-app", ...m }, location.origin);
  const jour = (iso) => (iso ? new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
  const dateFr = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : "");
  const eur = (usd) => (Number(usd || 0) * 0.93).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });
  let etat = null, ext = null, ov = null, adm = null, occupe = false, attenteLien = null;

  const css = `.rb h3{margin:16px 0 6px;font-size:1rem}.rb ol,.rb ul{line-height:1.5;padding-left:20px;margin:0 0 8px}
  .rb .rb-pal{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
  .rb .rb-pal>div{border:1px solid var(--line);border-radius:14px;padding:12px;background:var(--surface);display:flex;flex-direction:column;gap:4px}
  .rb .rb-pal b{font-size:1.02rem}.rb .rb-pal .amt{font-size:1.2rem;font-weight:700}.rb .rb-pal small{color:var(--muted)}
  .rb .rb-box{border:1px solid var(--line);border-radius:14px;padding:12px;background:var(--surface);margin:6px 0}
  .rb .rb-ok{color:var(--accent);font-weight:600}.rb .rb-ko{color:var(--warn-fg,#b3412e);font-weight:600}
  .rb .rb-l{display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--line);font-size:.88rem}.rb .rb-l:first-child{border-top:0}
  .rb .rb-l span:last-child{color:var(--muted);text-align:right}
  .rb .rb-f{display:flex;gap:6px;margin:6px 0}.rb .rb-f input{flex:1;min-width:0}.rb .rb-f button{flex:none}
  .rb .rb-k{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:6px}.rb .rb-k div{border:1px solid var(--line);border-radius:12px;padding:8px;text-align:center}
  .rb .rb-k b{display:block;font-size:1.1rem}.rb .rb-k small{color:var(--muted);font-size:.76rem}
  .rb label.rb-c{display:flex!important;flex-direction:row!important;justify-content:flex-start;gap:8px;align-items:center;font-size:.9rem;font-weight:400;margin:6px 0}.rb label.rb-c input{width:auto!important;flex:none;margin:0}
  .rb-prep{position:fixed;inset:0;z-index:80;background:var(--bg);display:grid;place-items:center;text-align:center;padding:20px}
  .rb-prep b{display:block;font-size:1.15rem;margin-bottom:6px}`;
  document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);

  /* ---------- Serveur ---------- */
  async function charger() {
    if (!window.jobelloRpc || !supa()) return null;
    try { etat = await window.jobelloRpc("robot_etat"); } catch { etat = null; } // base sans robot (SQL pas appliqué) : rien ne s'affiche
    return etat;
  }
  async function fn(action, data) {
    const s = supa(); if (!s) throw new Error("Connecte-toi à Jobolino");
    const { data: d } = await s.sb.auth.getSession();
    const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (d?.session?.access_token || "") }, body: JSON.stringify({ action, ...(data || {}) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.erreur) throw new Error(j.erreur || "Le serveur Jobolino ne répond pas");
    return j;
  }
  const payant = () => !!(etat && etat.gerer && /^coach_plus_/.test(etat.formule) && ["actif", "pause", "impaye"].includes(etat.etat));

  /* ---------- L'extension (lien.js) ---------- */
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.origin !== location.origin || !e.data || e.data.source !== "jobolino-robot") return;
    const d = e.data;
    if (d.type === "robot-present") { ext = { relie: !!d.relie, version: d.version || "" }; draw(); }
    if (d.type === "robot-lie" && attenteLien) attenteLien(!!d.ok);
    if (d.type === "robot-delie") { ext = { ...(ext || {}), relie: false }; draw(); }
  });
  setTimeout(() => dire({ type: "robot-qui" }), 1200);

  async function lier() {
    if (!ext) { toast("Ouvre Jobolino dans Chrome, sur l'ordinateur où l'extension est installée"); return false; }
    let jeton;
    try { jeton = await window.jobelloRpc("robot_lier"); } catch (e) { toast(e.message || "Pas relié : réessaie"); return false; }
    const ok = await new Promise((r) => { attenteLien = r; dire({ type: "robot-jeton", jeton, proprio: owner() }); setTimeout(() => r(false), 6000); });
    attenteLien = null;
    toast(ok ? "Extension reliée ✓ : choisis tes heures dans l'extension" : "L'extension n'a pas répondu : recharge la page et réessaie");
    await charger(); draw(); return ok;
  }
  async function delier() {
    try { await window.jobelloRpc("robot_delier"); } catch {}
    dire({ type: "robot-delier" }); toast("Extension déliée : plus aucun envoi automatique");
    await charger(); draw();
  }

  /* ---------- Le dossier d'une candidature, tel que le robot le lit ---------- */
  const docOf = (id) => (id ? state.docs.find((d) => d.id === id) : null);
  const lienDe = (c) => (c.lien && !/to\.indeed\.com/i.test(c.lien) ? c.lien : isIndeed(c.lien) ? indeedFind(c) : c.lien || "");
  function dossier(c) {
    const p = state.profil || {}, k = p.kit || {}, E = window.jobelloPeriodes, etu = !!(E && E.etudiant && E.etudiant());
    const cv = docOf(c.cvAdapte) || docOf(c.cv), lt = docOf(c.lettre);
    const msg = c.messageCandidature || candMessage(c);
    const [prenom, ...nom] = String(p.nom || "").trim().split(/\s+/);
    const en = c.langue === "en" || (c.langueDocs === "en" && c.langue !== "fr");
    const contrat = etu ? (E.objectif() === "stage" ? "Stage" : "Alternance") : "CDI";
    const L = [];
    L.push(`Offre : ${c.poste || "le poste"} chez ${c.entreprise || "cette société"}${c.ville ? " (" + c.ville + ")" : ""}.`);
    if (isIndeed(c.lien) && /to\.indeed\.com|emplois\?/.test(lienDe(c))) L.push(`Le lien est une recherche Indeed : ouvre l'annonce de ${c.groupe || c.entreprise || "cette société"} qui correspond à ce poste, puis postule.`);
    L.push(en ? "Langue : la candidature est EN ANGLAIS. Remplis les champs et réponds aux questions en anglais. CV et lettre en anglais." : "Langue : la candidature est en français. Si le site est en anglais, réponds aux questions en anglais (traduis les informations, sans rien inventer).");
    L.push(`\nInformations du candidat :\n- Prénom : ${prenom || ""}\n- Nom : ${nom.join(" ")}\n- E-mail : ${p.email || ""}\n- Téléphone : ${p.telephone || ""}${p.adresse ? "\n- Adresse : " + p.adresse : ""}${p.codePostal ? "\n- Code postal : " + p.codePostal : ""}${p.ville ? "\n- Ville : " + p.ville : ""}\n- Pays : France${liUrl() ? "\n- LinkedIn : " + liUrl() : ""}${p.titre ? "\n- Titre / poste actuel : " + p.titre : ""}\n- Disponibilité : ${dispo()}${etu && E.phrase ? "\n- Période recherchée : " + (E.phrase() || "") : ""}\n- Prétentions salariales : ${k.pretentions || p.salaire || "non précisées (si un champ obligatoire les demande, fais écrire une réponse prudente)"}\n- Contrat recherché : ${contrat}${p.mobilite ? "\n- Mobilité : " + p.mobilite : ""}`);
    L.push(`\nMessage de candidature (à coller tel quel dans un champ « message ») :\n"""\n${msg}\n"""`);
    if (lt?.contenu) L.push(`\nLettre de motivation en texte (si le site la demande en texte et non en fichier) :\n"""\n${lt.contenu}\n"""`);
    if (cv?.contenu) L.push(`\nCV du candidat (pour répondre aux questions sur son parcours, ses diplômes, ses années d'expérience) :\n"""\n${String(cv.contenu).slice(0, 9000)}\n"""`);
    return L.join("\n");
  }
  async function pdfDe(d) {
    const garde = d.assetId && d.pdfAJour !== false && !(d.type !== "cv" && d.pdfGenere) && /\.pdf$/i.test(d.fichier || ".pdf");
    let blob = garde ? await fetch("/_blob/" + d.assetId).then((r) => (r.ok ? r.blob() : null)).catch(() => null) : null;
    if (!blob && (d.contenu || "").trim()) blob = await buildPdf(d);
    return blob;
  }
  // Les PDF à joindre : ceux déjà préparés pour la candidature (liens de 14 jours), sinon fabriqués ici
  async function fichiers(c, test) {
    const e = c.envoi || {}, F = (e.fichiers || []).filter((f) => f.url);
    if (F.length && e.fichiersLe && Date.now() - Date.parse(e.fichiersLe) < 10 * 864e5) return F;
    const dCv = c.cvAdapte ? docOf(c.cvAdapte) : docOf(c.cv), dL = c.lettre ? docOf(c.lettre) : null;
    if (!dCv || (c.lettre && !dL)) return []; // jamais l'ancien CV à la place du CV adapté
    const out = [];
    for (const [type, d] of [["cv", dCv], ["lettre", dL]]) {
      if (!d) continue;
      try { const blob = await pdfDe(d); if (blob) out.push({ type, nom: docFileName(d), url: await window.jobelloFileLink(`${test ? "robot-test" : "envois"}/${c.id}-${type}.pdf`, blob) }); } catch {}
    }
    if (!test && out.length) { c.envoi = { ...e, fichiers: out, fichiersLe: new Date().toISOString() }; await saveCand(c); }
    return out;
  }
  const aEnvoyer = () => state.cands.filter((c) => c.statut === "a_envoyer" && c.lien && c.envoi && (c.envoi.statut === "valide" || (c.envoi.statut === "en_cours" && c.envoi.agent === "robot Jobolino")));
  const aTester = () => state.cands.filter((c) => c.statut === "a_envoyer" && c.lien && !/linkedin\.com/i.test(c.lien) && !archivedCand(c)).slice(-10).reverse();

  /* ---------- ?robot=preparer / test : l'extension attend ce signal ---------- */
  async function preparer(test) {
    const ecran = document.createElement("div"); ecran.className = "rb-prep";
    ecran.innerHTML = `<div><b>🤖 Le robot Jobolino prépare tes dossiers</b><span class="muted">CV, lettre et informations de chaque candidature. Cette page se ferme toute seule.</span></div>`;
    document.body.appendChild(ecran);
    for (let i = 0; i < 100 && !ready(); i++) await new Promise((r) => setTimeout(r, 500));
    let n = 0;
    try {
      if (!ready() || !supa()) throw new Error("pas connecté");
      if (!etat) await charger();
      const L = test ? ((owner() || etat?.formule === "testeur") ? aTester() : []) : owner() ? [] : aEnvoyer();
      const liste = [];
      for (const c of L) {
        const F = await fichiers(c, test);
        if (!F.length) continue;
        liste.push({ id: c.id, lien: lienDe(c), entreprise: c.entreprise || "", poste: c.poste || "", consigne: dossier(c), fichiers: F, mode: test ? "test" : "envoi", reprise: (!test && c.envoi?.reprise) || "" });
      }
      await state.db.doc("robot/consignes").set({ liste, le: new Date().toISOString() });
      n = liste.length;
      ecran.querySelector("span").textContent = n ? `${n} dossier${n > 1 ? "s" : ""} prêt${n > 1 ? "s" : ""}. Le robot commence.` : "Rien à envoyer pour l'instant.";
    } catch (e) { ecran.querySelector("span").textContent = "Connecte-toi à Jobolino dans ce Chrome pour que le robot puisse travailler."; }
    dire({ type: "robot-pret", n });
  }

  /* ---------- Écran « Robot Jobolino » ---------- */
  function abonnementHTML() {
    if (!etat) return "";
    if (etat.proprio) return `<p class="fi-note">Chez toi, ce sont tes agents Claude qui envoient : le robot sert seulement aux essais (« Tester sans envoyer » dans l'extension), il ne compte rien et n'envoie rien.</p>`;
    if (!etat.actif) return `<p class="fi-note">Le robot Jobolino ouvre bientôt. Tu seras prévenu.</p>`;
    if (etat.formule === "testeur") return `<div class="rb-box"><b>Testeur</b> · ${etat.reste} envoi${etat.reste > 1 ? "s" : ""} restant${etat.reste > 1 ? "s" : ""} ce mois-ci, offerts. Merci de tester !</div>`;
    if (/^coach_plus_/.test(etat.formule) && etat.etat !== "inactif" && etat.etat !== "arrete") {
      const st = etat.etat === "pause" ? `<span class="rb-ko">En pause</span> : plus rien n'est prélevé ni envoyé.` : etat.etat === "impaye" ? `<span class="rb-ko">Paiement refusé</span> : mets ta carte à jour pour que les envois reprennent.` : `<span class="rb-ok">Actif</span> · ${etat.reste} envoi${etat.reste > 1 ? "s" : ""} restant${etat.reste > 1 ? "s" : ""} (${etat.utilisees} utilisé${etat.utilisees > 1 ? "s" : ""})${etat.periode_fin ? ` · ${etat.fin_prevue ? "s'arrête" : "se renouvelle"} le ${dateFr(etat.periode_fin)}` : ""}`;
      const autre = PALIERS.find((p) => p.id !== etat.formule);
      return `<div class="rb-box"><b>${NOMS[etat.formule]}</b><p style="margin:4px 0 0">${st}</p>${etat.recharges ? `<p class="fi-note">Dont ${etat.recharges} en recharge (elles restent tant que l'abonnement est actif).</p>` : ""}</div>
        <div class="row" style="gap:6px;flex-wrap:wrap">${etat.etat === "actif" ? `<button type="button" class="small primary" data-rb="recharge">+10 candidatures · 14,90 €</button>` : ""}${autre ? `<button type="button" class="small" data-rb="palier" data-p="${autre.id}">Passer à ${autre.nom} (${autre.prix}/mois)</button>` : ""}
        ${etat.etat === "pause" ? `<button type="button" class="small" data-rb="gerer" data-q="reprendre">Reprendre</button>` : `<button type="button" class="small ghost" data-rb="gerer" data-q="pause">Mettre en pause</button>`}
        ${etat.fin_prevue ? `<button type="button" class="small" data-rb="gerer" data-q="reprendre">Ne pas arrêter</button>` : `<button type="button" class="small ghost" data-rb="gerer" data-q="arreter">Arrêter à la fin du mois</button>`}
        <button type="button" class="small ghost" data-rb="gerer" data-q="portail">Factures et carte</button></div>`;
    }
    return `<div class="rb-pal">${PALIERS.map((p) => `<div><b>${p.nom}</b><span class="amt">${p.prix} <small>/ mois</small></span><small>${p.dit}. Sans engagement.</small>
        <button type="button" class="small${p.id === "coach_plus_20" ? " primary" : ""}" data-rb="palier" data-p="${p.id}"${etat.paiement ? "" : " disabled"}>Choisir</button></div>`).join("")}</div>
      <p class="fi-note">${etat.paiement ? "Besoin de plus dans le mois ? Une recharge de 10 candidatures coûte 14,90 €. Paiement sécurisé par Stripe." : "Le paiement ouvre très bientôt."}</p>`;
  }
  function extensionHTML() {
    const relie = etat?.relie, present = !!ext;
    return `<h3>Sur ton ordinateur</h3>
      <div class="rb-box">${relie ? `<span class="rb-ok">Extension reliée ✓</span>${etat.vu ? ` · dernier passage ${jour(etat.vu)}` : ""}` : present ? `<span class="rb-ko">Extension installée, pas encore reliée</span>` : `<span class="muted">Extension pas encore installée sur ce navigateur</span>`}</div>
      ${relie ? `<details><summary class="fi-note">Installer sur un autre ordinateur</summary>` : ""}<ol>
        <li>Dans Chrome, sur ton ordinateur : <a href="${ZIP}" download>télécharge l'extension Jobolino</a> et dézippe-la. Ouvre <b>chrome://extensions</b>, active le « Mode développeur » en haut à droite, puis « Charger l'extension non empaquetée » et choisis le dossier. (Bientôt directement sur le Chrome Web Store.)</li>
        <li>Ouvre Jobolino dans ce Chrome et touche <b>Relier</b>.</li>
        <li>Clique sur l'icône Jobolino en haut de Chrome : touche « Autoriser », puis choisis tes heures de passage. Garde Chrome ouvert à ces heures-là.</li>
      </ol>${relie ? "</details>" : ""}
      <div class="row" style="gap:6px">${present ? `<button type="button" class="small${relie ? "" : " primary"}" data-rb="lier">${relie ? "Relier à nouveau" : "Relier"}</button>` : ""}${relie ? `<button type="button" class="small ghost" data-rb="delier">Délier</button>` : ""}</div>`;
  }
  function derniersHTML() {
    const L = etat?.derniers || []; if (!L.length) return "";
    const nom = (id) => { const c = state.cands.find((x) => x.id === id); return c ? `${c.entreprise || ""} · ${c.poste || ""}` : "Candidature"; };
    return `<h3>Derniers passages</h3><div class="rb-box">${L.map((x) => `<div class="rb-l"><span>${esc(nom(x.candidature))}${x.raison && x.statut === "bloquee" ? `<br><small class="muted">${esc(x.raison)}</small>` : ""}</span><span>${esc(STATUTS[x.statut] || x.statut)}<br><small>${esc(jour(x.debut))}</small></span></div>`).join("")}</div>`;
  }
  function adminHTML() {
    if (!etat?.proprio) return "";
    if (!adm) return `<h3>Réglages du robot (toi seul)</h3><p class="fi-note">Chargement…</p>`;
    const c = adm.config || {}, m = adm.mois || {}, ab = adm.abonnes || [];
    const ok = (b, t) => `<span class="${b ? "rb-ok" : "rb-ko"}">${b ? "✓" : "✗"} ${t}</span>`;
    return `<h3>Réglages du robot (toi seul)</h3>
      <div class="rb-box">${ok(c.anthropic, "clé Claude")} · ${ok(c.stripe, "clé Stripe" + (c.stripe ? (c.test ? " (mode test)" : " (réelle)") : ""))} · ${ok(c.webhook, "prix et suivi des paiements")}</div>
      <label class="fi-note" for="rb-ka">Clé API Anthropic (console.anthropic.com, avec un plafond de dépense). Elle est gardée sur le serveur et ne se réaffiche jamais.</label>
      <div class="rb-f"><input id="rb-ka" type="password" autocomplete="off" placeholder="${c.anthropic ? "déjà enregistrée : colle une nouvelle pour la changer" : "sk-ant-…"}"><button type="button" class="small" data-rb="cle" data-k="anthropic">Enregistrer</button></div>
      <label class="fi-note" for="rb-ks">Clé secrète Stripe (dashboard.stripe.com, Développeurs › Clés API). Commence par une clé de test.</label>
      <div class="rb-f"><input id="rb-ks" type="password" autocomplete="off" placeholder="${c.stripe ? "déjà enregistrée : colle une nouvelle pour la changer" : "sk_test_… ou sk_live_…"}"><button type="button" class="small" data-rb="cle" data-k="stripe">Enregistrer</button></div>
      <div class="row" style="gap:6px;flex-wrap:wrap"><button type="button" class="small" data-rb="stripe"${c.stripe ? "" : " disabled"}>${c.webhook ? "Réinstaller" : "Installer"} les prix et le suivi Stripe</button></div>
      <label class="rb-c"><input type="checkbox" data-rb-set="actif"${c.actif ? " checked" : ""}> Robot en marche</label>
      <label class="rb-c"><input type="checkbox" data-rb-set="ouvert"${c.ouvert ? " checked" : ""}> Ouvert à tous les utilisateurs (sinon : toi et tes testeurs)</label>
      <div class="rb-f"><span class="fi-note" style="align-self:center">Plafond de dépense IA du mois (en $)</span><input id="rb-pl" type="number" min="1" step="1" value="${esc(String(c.plafond ?? 50))}" style="max-width:90px"><button type="button" class="small" data-rb="plafond">OK</button></div>
      <h3>Ce mois-ci</h3>
      <div class="rb-k"><div><b>${eur(m.cout_usd)}</b><small>dépense IA</small></div><div><b>${m.envoyees || 0}</b><small>envoyées</small></div><div><b>${m.bloquees || 0}</b><small>à finir à la main</small></div><div><b>${m.tests || 0}</b><small>essais</small></div><div><b>${m.cout_moyen_usd != null ? eur(m.cout_moyen_usd) : "–"}</b><small>par candidature</small></div></div>
      <h3>Abonnés et testeurs</h3>
      <div class="rb-box">${ab.length ? ab.map((x) => `<div class="rb-l"><span>${esc(x.email || "")}<br><small class="muted">${esc(NOMS[x.formule] || x.formule)} · ${esc(x.etat || "")}</small></span><span>${x.utilisees || 0} envoi${x.utilisees > 1 ? "s" : ""} · ${eur(x.cout_usd)}${x.formule === "testeur" ? `<br><button type="button" class="small ghost" data-rb="testeur-retirer" data-e="${esc(x.email || "")}">Retirer</button>` : ""}</span></div>`).join("") : `<span class="muted">Personne pour l'instant.</span>`}</div>
      <div class="rb-f"><input id="rb-te" type="email" placeholder="e-mail d'un testeur (10 envois offerts par mois)"><button type="button" class="small" data-rb="testeur">Ajouter</button></div>
      ${(adm.derniers || []).length ? `<h3>Derniers envois (tous)</h3><div class="rb-box">${adm.derniers.map((x) => `<div class="rb-l"><span>${esc(x.site || "")}${x.raison ? `<br><small class="muted">${esc(x.raison)}</small>` : ""}</span><span>${esc(STATUTS[x.statut] || x.statut)} · ${eur(x.cout_usd)}<br><small>${esc(jour(x.debut))}</small></span></div>`).join("")}</div>` : ""}`;
  }
  function draw() {
    panneau();
    if (!ov) return;
    ov.innerHTML = `<div class="sheet fi rb" role="dialog" aria-modal="true" aria-label="Robot Jobolino">
      <div class="sheet-head"><div style="min-width:0;flex:1"><span class="label">Coach+</span><h2>🤖 Robot Jobolino</h2></div><button type="button" class="ghost" data-rb="fermer">Fermer</button></div>
      <p class="fi-lead">Tu swipes à droite, Claude de Jobolino écrit ton CV adapté et ta lettre. Puis le robot Jobolino envoie la candidature depuis ton Chrome, aux heures que tu choisis : il remplit chaque champ, joint tes PDF et répond aux questions avec le même soin que tes lettres. S'il bloque (compte à créer, connexion, code reçu), il laisse la page ouverte et te le dit.</p>
      ${etat ? abonnementHTML() + extensionHTML() + derniersHTML() + adminHTML() : `<p class="fi-note">Chargement…</p>`}</div>`;
  }
  async function ouvrir() {
    if (!ov) { ov = document.createElement("div"); ov.className = "overlay fi-ov"; document.body.appendChild(ov); lockScroll(); ov.addEventListener("click", clic); }
    draw(); dire({ type: "robot-qui" });
    await charger(); draw();
    if (etat?.proprio) { try { adm = await window.jobelloRpc("robot_admin"); } catch { adm = null; } draw(); }
  }
  const fermer = () => { if (!ov) return; ov.remove(); ov = null; unlockScroll(); };
  window.jobelloRobot = { ouvrir, payant, suivre };

  async function clic(e) {
    const b = e.target.closest("[data-rb]"); if (!b || occupe) return;
    const a = b.dataset.rb;
    if (a === "fermer") return fermer();
    occupe = true; b.disabled = true;
    try {
      if (a === "lier") await lier();
      if (a === "delier" && confirm("Délier l'extension ? Les envois automatiques s'arrêtent.")) await delier();
      if (a === "palier" || a === "recharge") {
        const r = await fn("paiement", { quoi: a === "recharge" ? "recharge" : b.dataset.p });
        if (r.url) { location.href = r.url; return; }
        if (r.change) toast("C'est changé : le nouveau palier compte dès maintenant (au prorata)");
      }
      if (a === "gerer") {
        const q = b.dataset.q;
        if (q === "arreter" && !confirm("Arrêter Coach+ à la fin du mois déjà payé ? Tu gardes tes envois jusque-là.")) return;
        const r = await fn("gerer", { quoi: q });
        if (r.url) { location.href = r.url; return; }
        toast(q === "pause" ? "En pause : plus rien n'est prélevé ni envoyé" : q === "arreter" ? "C'est noté : Coach+ s'arrête à la fin du mois" : "C'est reparti ✓");
      }
      if (a === "cle") {
        const id = b.dataset.k === "anthropic" ? "rb-ka" : "rb-ks", v = (document.getElementById(id)?.value || "").trim();
        if (!v) return toast("Colle d'abord la clé");
        if (b.dataset.k === "anthropic" && !/^sk-ant-/.test(v)) return toast("Ce n'est pas une clé Anthropic (elle commence par sk-ant-)");
        if (b.dataset.k === "stripe" && !/^(sk|rk)_(test|live)_/.test(v)) return toast("Ce n'est pas une clé secrète Stripe (sk_test_… ou sk_live_…)");
        await window.jobelloRpc("robot_set_config", { p: { [b.dataset.k === "anthropic" ? "anthropic_key" : "stripe_key"]: v } });
        toast("Clé enregistrée sur le serveur ✓");
      }
      if (a === "stripe") { await fn("installer_stripe"); toast("Stripe est prêt : prix et suivi des paiements installés ✓"); }
      if (a === "plafond") { const v = Number(document.getElementById("rb-pl")?.value || 0); if (!(v > 0)) return toast("Un montant en dollars, par exemple 50"); await window.jobelloRpc("robot_set_config", { p: { plafond_mois_usd: v } }); toast("Plafond enregistré ✓"); }
      if (a === "testeur" || a === "testeur-retirer") {
        const m = a === "testeur" ? (document.getElementById("rb-te")?.value || "").trim() : b.dataset.e;
        if (!/^\S+@\S+\.\S+$/.test(m)) return toast("Une adresse e-mail, s'il te plaît");
        await window.jobelloRpc("robot_testeur", { p_email: m, p_oui: a === "testeur" });
        toast(a === "testeur" ? "Testeur ajouté : il voit le robot dans Jobolino" : "Testeur retiré");
      }
      await charger(); if (etat?.proprio) { try { adm = await window.jobelloRpc("robot_admin"); } catch {} }
      draw();
    } catch (err) { toast(err.message || "Ça n'a pas marché, réessaie"); }
    finally { occupe = false; if (b.isConnected) b.disabled = false; }
  }
  document.addEventListener("change", async (e) => {
    const s = e.target.closest && e.target.closest("[data-rb-set]"); if (!s) return;
    try { await window.jobelloRpc("robot_set_config", { p: { [s.dataset.rbSet]: s.checked } }); toast(s.dataset.rbSet === "actif" ? (s.checked ? "Robot en marche" : "Robot arrêté pour tout le monde") : s.checked ? "Robot ouvert à tous" : "Robot réservé à toi et tes testeurs"); await charger(); adm = await window.jobelloRpc("robot_admin").catch(() => adm); draw(); }
    catch (err) { s.checked = !s.checked; toast(err.message || "Pas enregistré"); }
  });
  document.addEventListener("click", (e) => { if (e.target.closest("[data-rb-open]")) ouvrir(); });

  /* « J'ai trouvé un poste » : la pause ou l'arrêt de l'abonnement suit aussi le paiement Coach+ */
  async function suivre(etatProfil) {
    if (!payant()) return;
    const q = etatProfil === "pause" ? (etat.etat === "pause" ? "" : "pause") : etatProfil === "arrete" ? (etat.fin_prevue ? "" : "arreter") : etatProfil === "actif" ? (etat.etat === "pause" || etat.fin_prevue ? "reprendre" : "") : "";
    if (!q) return;
    try { await fn("gerer", { quoi: q }); await charger(); } catch { toast("Ton paiement Coach+ n'a pas suivi : règle-le dans Robot Jobolino"); }
  }

  // La fiche « Mon abonnement » (recherche.js) dit Coach+ quand l'abonné paie le robot : ainsi « J'ai trouvé un poste » propose pause et arrêt
  async function aligner() {
    if (!payant() || owner()) return;
    const a = state.profil?.abonnement || {}, voulu = etat.etat === "pause" ? "pause" : "actif";
    if ((a.formule === "coach_plus" && (a.etat || "actif") === voulu) || (a.etat === "arrete" && etat.fin_prevue)) return;
    const { id: _pid, ...prev } = state.profil || {}, ab = { ...a, formule: "coach_plus", etat: voulu, depuis: a.depuis || todayISO() };
    try { await state.db.doc("profil/main").set({ ...prev, abonnement: ab, updatedAt: new Date().toISOString() }); state.profil = { ...(state.profil || {}), abonnement: ab }; } catch {}
  }

  /* ---------- Panneau dans CV & lettres (sous « Ma fiche ») ---------- */
  function panneau() {
    const anchor = document.getElementById("fi-panel"); if (!anchor) return;
    let el = document.getElementById("rb-panel");
    if (!etat || !etat.ouvert) { if (el) el.remove(); return; }
    if (!el) { anchor.insertAdjacentHTML("afterend", `<div class="panel" id="rb-panel"></div>`); el = document.getElementById("rb-panel"); }
    const ligne = etat.proprio ? "Essais du robot, clés, paiements et coûts." : /^coach_plus_|testeur/.test(etat.formule) && ["actif", "pause", "impaye"].includes(etat.etat)
      ? `${NOMS[etat.formule] || "Coach+"} · ${etat.etat === "actif" ? `${etat.reste} envoi${etat.reste > 1 ? "s" : ""} restant${etat.reste > 1 ? "s" : ""}` : etat.etat === "pause" ? "en pause" : "paiement à régler"}${etat.relie ? "" : " · extension pas encore reliée"}`
      : "Tes candidatures envoyées toutes seules après ton swipe, depuis ton Chrome. Dès 29,90 € par mois.";
    el.innerHTML = `<h2 style="margin:0">🤖 Robot Jobolino</h2><p class="muted" style="margin:2px 0 0;font-size:.86rem">${esc(ligne)}</p><div class="row" style="margin-top:10px"><button type="button" class="small primary" data-rb-open>Ouvrir</button></div>`;
  }

  /* ---------- Démarrage ---------- */
  const _render = render;
  render = function () { const r = _render.apply(this, arguments); try { panneau(); } catch {} return r; };
  (function demarrer(n) {
    if (!(ready() && supa())) return n < 240 && setTimeout(() => demarrer(n + 1), 500);
    if (MODE === "preparer" || MODE === "test") return preparer(MODE === "test");
    charger().then(() => {
      panneau(); aligner();
      if (MODE === "lier") { ouvrir().then(() => { if (ext && !(etat && etat.relie)) setTimeout(() => lier(), 600); }); }
      if (MODE === "merci" || MODE === "annule") { toast(MODE === "merci" ? "Merci ! Ton Coach+ est activé, le robot peut envoyer" : "Paiement annulé : rien n'a été prélevé"); ouvrir(); }
      if (MODE) try { history.replaceState(null, "", location.pathname + location.hash); } catch {}
    });
  })(0);
})();
