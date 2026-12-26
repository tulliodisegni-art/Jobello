/* Jobolino : les moments de victoire (évolution du 23/12/2026).
   Quand une candidature décroche un entretien, reçoit une offre ou que le poste est accepté, une petite carte s'affiche
   avec une illustration et des confettis (sans confettis si le téléphone demande moins d'animations).
   Ça marche que le changement vienne de la personne ou d'un mail lu automatiquement. Chaque victoire ne s'affiche qu'une fois. */
(function () {
  const st = window.jobelloStore || { get: (k, d) => d, set: () => {} };
  const vues = new Set(st.get("fetes", []) || []);
  let avant = null;

  const ILL = {
    entretien: `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" fill="#efe6fb"/><rect x="28" y="34" width="64" height="56" rx="10" fill="#fff" stroke="#8e4fd8" stroke-width="4"/><path d="M28 52h64" stroke="#8e4fd8" stroke-width="4"/><path d="M44 26v14M76 26v14" stroke="#8e4fd8" stroke-width="5" stroke-linecap="round"/><path d="m46 70 10 10 20-20" fill="none" stroke="#22a061" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    offre: `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" fill="#dff3ea"/><rect x="26" y="44" width="68" height="46" rx="8" fill="#fff" stroke="#0e7a5a" stroke-width="4"/><path d="m28 48 32 24 32-24" fill="none" stroke="#0e7a5a" stroke-width="4" stroke-linejoin="round"/><circle cx="86" cy="40" r="14" fill="#22a061"/><path d="m80 40 4 4 8-8" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    acceptee: `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" fill="#fff1dc"/><path d="M40 30h40v18a20 20 0 0 1-40 0z" fill="#e9b949"/><path d="M40 36H28a12 12 0 0 0 12 14M80 36h12a12 12 0 0 1-12 14" fill="none" stroke="#e9b949" stroke-width="5"/><rect x="54" y="66" width="12" height="14" fill="#c99a2e"/><rect x="42" y="80" width="36" height="10" rx="3" fill="#0d3a63"/></svg>`,
  };

  // sans société connue : « l'employeur », avec sa majuscule en début de phrase
  function texte(type, c0, premier) {
    const [titre, phrase] = texte0(type, c0, premier);
    return [titre, phrase.charAt(0).toUpperCase() + phrase.slice(1)];
  }
  function texte0(type, c0, premier) {
    const minus = (x) => /^\p{Lu}\p{Ll}/u.test(x || "") ? x.charAt(0).toLowerCase() + x.slice(1) : x; // « comme commerciale terrain », pas « comme Commerciale terrain »
    const c = { ...c0, poste: /^offre partagée/i.test(c0.poste || "") ? "" : minus(String(c0.poste || "").trim()) }; // anciennes fiches sans poste
    const e = c.entreprise || "l'employeur";
    if (type === "acceptee") return ["Poste accepté !", `Félicitations : tu rejoins ${e}${c.poste ? " comme " + c.poste : ""}. Tout ce travail a payé.`];
    if (type === "offre") return [premier ? "Ta première offre !" : "Une offre !", `${e} veut te recruter${c.poste ? " pour le poste " + (/^[aeiouyàâéèêëîïôûh]/i.test(c.poste) ? "d'" : "de ") + c.poste : ""}. Prends le temps de bien répondre : Claude peut comparer le salaire au marché.`];
    // appel ou entretien déjà passé, noté après coup : ni « veut te rencontrer » ni « prépare-toi »
    const passe = c.dateEntretien && (c.dateEntretien < todayISO() || c.entretienNote === c.dateEntretien);
    if (passe) return [premier ? "Ton premier entretien !" : "Entretien noté !", `C'est noté pour ton échange avec ${e}. Ajoute ce qui s'est dit et la suite dans le dossier.`];
    return [premier ? "Ton premier entretien !" : "Entretien décroché !", `${e} veut te rencontrer${c.poste ? " pour le poste " + (/^[aeiouyàâéèêëîïôûh]/i.test(c.poste) ? "d'" : "de ") + c.poste : ""}. Prépare-toi avec l'antisèche de l'entretien dans le dossier.`];
  }

  const css = document.createElement("style");
  css.textContent = `
  #jb-win{position:fixed;inset:0;z-index:10002;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(14,31,43,.5);overflow:hidden}
  #jb-win .w{position:relative;background:var(--surface,#fff);color:var(--fg,#0e1f2b);border-radius:18px;padding:26px 22px 20px;max-width:360px;width:100%;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.25);animation:jbwin .45s cubic-bezier(.2,1.4,.4,1)}
  #jb-win svg{width:120px;height:120px;display:block;margin:0 auto 10px}
  #jb-win h2{margin:0 0 8px;font-family:var(--display,inherit);font-size:1.75rem;line-height:1.15}
  #jb-win p{margin:0 0 18px;color:var(--muted,#56697a);line-height:1.45}
  #jb-win .r{display:flex;gap:10px}#jb-win button{flex:1;font:inherit;font-weight:600;min-height:48px;border-radius:12px;cursor:pointer;border:1px solid var(--line,#d5e5df);background:transparent;color:inherit}
  #jb-win button.ok{background:var(--accent,#0e7a5a);border-color:var(--accent,#0e7a5a);color:var(--accent-ink,#fff)}
  #jb-win i{position:absolute;top:-12px;width:8px;height:12px;border-radius:4px;animation:jbcf 2.4s ease-in forwards;pointer-events:none}
  @keyframes jbwin{from{transform:scale(.8);opacity:0}to{transform:none;opacity:1}}
  @keyframes jbcf{to{transform:translateY(105vh) rotate(540deg)}}
  @media (prefers-reduced-motion:reduce){#jb-win .w{animation:none}#jb-win i{display:none}}`;
  document.head.appendChild(css);

  const file = [];
  function montrer(type, c, premier) {
    // « Mode discret » : ni fenêtre ni confettis (l'écran se voit), juste un petit message qui ne dit rien
    const d0 = typeof state !== "undefined" ? state.profil?.notifDiscret : undefined;
    if (typeof d0 === "boolean" ? d0 : st.get("notifDiscret", false)) { if (typeof toast === "function") toast("Dossier mis à jour"); return; }
    if (document.getElementById("jb-win")) return file.push([type, c, premier]);
    const [t, p] = texte(type, c, premier);
    const d = document.createElement("div"); d.id = "jb-win"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "jb-win-t");
    const cols = ["#22a061", "#e9b949", "#8e4fd8", "#4f7fd6", "#e8782f", "#e0559b"];
    d.innerHTML = Array.from({ length: 36 }, (_, k) => `<i style="left:${(k * 97) % 100}%;background:${cols[k % cols.length]};animation-delay:${(k % 9) * 0.12}s"></i>`).join("")
      + `<div class="w">${ILL[type]}<h2 id="jb-win-t"></h2><p></p><div class="r"><button type="button" class="no">Fermer</button><button type="button" class="ok">${type === "acceptee" ? "Super" : "Voir le dossier"}</button></div></div>`;
    d.querySelector("h2").textContent = t; d.querySelector("p").textContent = p;
    const fin = (ouvrir) => { d.remove(); if (ouvrir && type !== "acceptee" && typeof openCand === "function") { try { openCand(c.id); } catch (e) {} } const n = file.shift(); if (n) setTimeout(() => montrer(...n), 300); };
    d.querySelector(".no").onclick = () => fin(false); d.querySelector(".ok").onclick = () => fin(true);
    d.addEventListener("click", (e) => { if (e.target === d) fin(false); });
    document.body.appendChild(d); setTimeout(() => d.querySelector(".ok").focus(), 60);
    try { window.mesure && mesure("victoire", { type }); } catch (e) {}
  }

  function noter(k) { vues.add(k); st.set("fetes", [...vues].slice(-300)); }
  function verifier() {
    const S = typeof state !== "undefined" ? state : null;
    if (!S || !S.loaded) return;
    const now = {}; (S.cands || []).forEach((c) => { if (c.id) now[c.id] = { statut: c.statut, issue: c.issue || "" }; });
    if (avant) {
      (S.cands || []).forEach((c) => {
        const a = avant[c.id], n = now[c.id]; if (!a || !n) return;
        let type = "";
        if (n.issue === "acceptee" && a.issue !== "acceptee") type = "acceptee";
        else if (n.statut === "offre" && a.statut !== "offre") type = "offre";
        else if (n.statut === "entretien" && ["a_envoyer", "envoyee", "relancee"].includes(a.statut)) type = "entretien";
        if (!type || vues.has(c.id + ":" + type)) return;
        noter(c.id + ":" + type);
        const autres = (S.cands || []).filter((x) => x.id !== c.id);
        const premier = type === "offre" ? !autres.some((x) => x.statut === "offre" || x.offre || x.issue === "acceptee")
          : type === "entretien" ? !autres.some((x) => ["entretien", "offre"].includes(x.statut) || (x.entretiens || []).length || x.dateEntretien) : false;
        montrer(type, c, premier);
      });
    }
    avant = now;
  }
  setInterval(verifier, 1500);
  window.jobelloVictoire = (type, c) => montrer(type, c || {}, false); // pour essayer
})();
