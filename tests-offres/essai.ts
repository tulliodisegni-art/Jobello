const postes = ["Ingénieur", "Chargé de communication", "Développeur", "Commercial", "Data"];
for (const [nom, lien] of [
  ["Medtronic (Workday)", "https://medtronic.wd1.myworkdayjobs.com/MedtronicCareers"],
  ["Ubisoft (SmartRecruiters)", "https://jobs.smartrecruiters.com/Ubisoft2"],
  ["Mistral (Lever)", "https://jobs.lever.co/mistral"],
  ["Datadog (Greenhouse)", "https://job-boards.greenhouse.io/datadog"],
  ["Page HTML (France Travail)", "https://candidat.francetravail.fr/offres/recherche?motsCles=ingenieur"],
  ["Page HTML (Jobijoba)", "https://www.jobijoba.com/fr/query/?what=developpeur&where=Paris"],
]) {
  const L = await chercherSiteCarriere(nom, lien, postes);
  console.log(`== ${nom} : ${L.length} offres`);
  for (const o of L.slice(0, 3)) console.log(`   ${o.titre} | ${o.ville} | ${o.date} | ${o.q} | ${o.url.slice(0, 90)}`);
}
