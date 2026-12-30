/* La boucle d'une candidature : prendre → ouvrir → (lire → demander au serveur → agir) jusqu'à la fin → fermer (sauf si la personne doit finir).
   Sans rien de Chrome ici : l'essai (agents-serveur/test/essai-chrome.mjs) la fait tourner avec Playwright.
   api(route, corps) parle au serveur ; nav = { ouvrir, lire, adresse, agir, attendre, fermer }. */
const hote = (u) => { try { return new URL(u).hostname; } catch { return ""; } };

export async function faireCandidature(api, nav) {
  const p = await api("prendre", {});
  if (!p || p.rien || !p.envoiId) return null;
  const envoiId = p.envoiId;
  let resultats = [], garder = false, raison = "", clic = false; // clic : un clic a été fait depuis la dernière lecture
  // bloquée (connexion, compte, question à la personne) : l'onglet reste ouvert sur la page, pour que la personne finisse
  const finir = (fin) => { garder = !!fin && fin.resultat !== "envoyee" && fin.resultat !== "annulee"; raison = (fin && fin.raison) || ""; return fin; };
  const serveur = async (corps) => { try { return await api("pas", { envoiId, ...corps }); } catch (e) { e.serveur = true; throw e; } };
  try {
    await nav.ouvrir(p.url);
    for (let tour = 0; tour < 60; tour++) {
      const vu = await nav.lire();
      clic = false;
      const r = await serveur({ page: vu.page, signaux: vu.signaux, resultats });
      if (r.fin) return finir(r.fin);
      resultats = [];
      for (const a of r.actions || []) {
        // l'onglet est parti sur un autre site depuis la lecture : plus aucune action, la page repasse d'abord par le serveur
        if (hote(await nav.adresse()) !== hote(vu.page.url)) { resultats.push("pas faite : la page a changé de site"); break; }
        if (a.nom === "cliquer") clic = true;
        try { resultats.push(await nav.agir(a, r.fichiers || {})); }
        catch (e) { if (e.ferme) throw e; resultats.push("ÉCHEC : " + String(e.message || e).split("\n")[0].slice(0, 160)); }
      }
      if (!r.actions || !r.actions.length) await nav.attendre(3000);
    }
    return finir((await serveur({ erreur: "trop d'étapes", resultats })).fin || null);
  } catch (e) {
    // serveur injoignable : on ne dit rien, la candidature retournera attendre toute seule
    if (!e.serveur) await serveur({ resultats, ...(e.ferme ? { abandon: true, clic } : { erreur: String(e.message || e).slice(0, 160) }) }).catch(() => {});
    return null;
  } finally { await nav.fermer(garder, raison); }
}
