const postes = ["Ingénieur", "Chargé de communication", "Développeur", "Commercial", "Data", "Infirmier"];
for (const [nom, lien] of [
  ["Page HTML (Jobijoba)", "https://www.jobijoba.com/fr/query/?what=developpeur&where=Paris"],
  ["Page HTML (HelloWork)", "https://www.hellowork.com/fr-fr/emploi/recherche.html?k=ingenieur"],
  ["Page HTML (Bertin)", "https://www.bertin-technologies.fr/carrieres/"],
  ["Page HTML (Ville de Lyon)", "https://www.lyon.fr/emploi"],
]) {
  const L = await chercherSiteCarriere(nom, lien, postes);
  console.log(`== ${nom} : ${L.length} offres`);
  for (const o of L.slice(0, 4)) console.log(`   ${o.titre} | ${o.q} | ${o.url.slice(0, 100)}`);
}
