/* Jobolino : le pont entre l'appli (page ouverte dans Chrome) et l'extension.
   - L'appli demande « relier » : elle crée un jeton (robot_lier) et le passe ici ; l'extension le garde.
   - L'appli sait que l'extension est installée (message « robot-present »).
   - Quand l'appli a préparé les dossiers (?robot=preparer), l'extension est prévenue. */
(function () {
  const ORIGINE = location.origin;
  const dire = (m) => window.postMessage({ source: "jobolino-robot", ...m }, ORIGINE);
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.origin !== ORIGINE || !e.data || e.data.source !== "jobolino-app") return;
    const d = e.data;
    if (d.type === "robot-jeton" && /^jbr_[0-9a-f]{48}$/.test(d.jeton || "")) {
      chrome.runtime.sendMessage({ type: "jeton", jeton: d.jeton, proprio: !!d.proprio }, (r) => dire({ type: "robot-lie", ok: !!(r && r.ok) }));
    }
    if (d.type === "robot-delier") chrome.runtime.sendMessage({ type: "delier" }, () => dire({ type: "robot-delie" }));
    if (d.type === "robot-pret") chrome.runtime.sendMessage({ type: "prepare-fini", n: d.n || 0 });
    if (d.type === "robot-qui") chrome.runtime.sendMessage({ type: "etat-local" }, (r) => dire({ type: "robot-present", ...(r || {}) }));
  });
  chrome.runtime.sendMessage({ type: "etat-local" }, (r) => dire({ type: "robot-present", ...(r || {}) }));
})();
