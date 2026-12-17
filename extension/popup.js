/* Jobolino : fenêtre de l'extension (relier, autoriser, heures, lancer, historique). */
const $ = (id) => document.getElementById(id);
const APP = "https://tulliodisegni-art.github.io/Jobello/";
const ORIGINES = { origins: ["https://*/*", "http://*/*"] };
const envoyer = (m) => new Promise((ok) => chrome.runtime.sendMessage(m, (r) => ok(r || {})));
const heureFr = (iso) => new Date(iso).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const MOTS = { envoyee: "envoyée ✓", bloquee: "à finir à la main", test_fini: "test : rempli, pas envoyé" };

async function afficher(serveur = true) {
  const loc = await chrome.storage.local.get(["jeton", "proprio", "heures", "historique", "relieLe"]);
  const relie = !!loc.jeton;
  $("lien-etat").innerHTML = relie ? '<span class="ok">Reliée à ton compte Jobolino</span>' : '<span class="ko">Pas encore reliée</span>';
  $("b-relier").hidden = relie;
  $("b-delier").hidden = !relie;
  for (const id of ["c-actions", "c-heures", "c-histo", "c-abo"]) $(id).hidden = !relie;

  const permis = await chrome.permissions.contains(ORIGINES);
  $("c-autor").hidden = !relie || permis;
  $("b-lancer").disabled = !permis;
  $("b-tester").disabled = !permis;

  const heures = loc.heures || ["09:00", "18:00"];
  $("heures").innerHTML = "";
  for (const h of heures) {
    const s = document.createElement("span"); s.className = "heure"; s.textContent = h.replace(":", " h ");
    const x = document.createElement("button"); x.textContent = "×"; x.title = "Retirer";
    x.onclick = () => changerHeures(heures.filter((y) => y !== h));
    s.appendChild(x); $("heures").appendChild(s);
  }
  if (!heures.length) $("heures").textContent = "Aucune : seulement quand tu touches « Envoyer maintenant ».";

  const histo = loc.historique || [];
  $("histo").innerHTML = histo.length ? "" : "<li>Rien pour l'instant.</li>";
  for (const h of histo.slice(0, 15)) {
    const li = document.createElement("li");
    li.textContent = h.quoi + (h.statut ? " : " + (MOTS[h.statut] || h.statut) : "");
    const sm = document.createElement("small"); sm.textContent = heureFr(h.le); li.appendChild(sm);
    $("histo").appendChild(li);
  }

  const { etat } = await chrome.storage.session.get("etat");
  $("c-encours").hidden = !etat;
  if (etat) $("encours-txt").textContent = etat.etape ? `${etat.test ? "Test · " : ""}${etat.en} · ${etat.poste || ""} (étape ${etat.etape})` : etat.en;

  if (relie && serveur) {
    const s = await envoyer({ type: "etat-serveur" });
    if (s.erreur) { $("abo-etat").textContent = s.erreur; return; }
    $("b-tester").hidden = !(s.proprio || s.testeur);
    const formule = { coach_plus_20: "Coach+ 20", coach_plus_40: "Coach+ 40", testeur: "Testeur" }[s.formule] || (s.proprio ? "Compte de Tullio" : "");
    $("abo-etat").innerHTML = "";
    const p = document.createElement("p");
    p.textContent = s.peut ? `${formule ? formule + " · " : ""}${s.reste != null ? s.reste + " envoi" + (s.reste > 1 ? "s" : "") + " restant" + (s.reste > 1 ? "s" : "") + " ce mois-ci" : "Prêt"}` : (s.pourquoi || "Envois en pause");
    p.className = s.peut ? "ok" : "ko";
    $("abo-etat").appendChild(p);
  }
}

async function changerHeures(h) {
  h = [...new Set(h)].sort();
  await envoyer({ type: "heures", heures: h });
  afficher();
}

$("b-relier").onclick = () => { chrome.tabs.create({ url: APP + "?robot=lier" }); $("lien-aide").hidden = false; };
$("b-autoriser").onclick = async () => { await chrome.permissions.request(ORIGINES).catch(() => false); afficher(); };
$("b-lancer").onclick = async () => { await envoyer({ type: "lancer", test: false }); setTimeout(afficher, 400); };
$("b-tester").onclick = async () => { await envoyer({ type: "lancer", test: true }); setTimeout(afficher, 400); };
$("b-arreter").onclick = async () => { await envoyer({ type: "arreter" }); setTimeout(afficher, 400); };
$("b-ajouter").onclick = async () => { const v = $("nouvelle").value; if (!/^\d\d:\d\d$/.test(v)) return; const { heures = ["09:00", "18:00"] } = await chrome.storage.local.get("heures"); changerHeures([...heures, v]); };
$("b-delier").onclick = async (e) => { e.preventDefault(); if (!confirm("Délier l'extension ? Les envois automatiques s'arrêtent.")) return; await envoyer({ type: "delier" }); afficher(); };
chrome.storage.onChanged.addListener(() => afficher(false));
afficher();
