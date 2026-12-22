const postes = ["Ingénieur", "Chargé de communication", "Développeur", "Commercial", "Technicien"];
for (const [nom, lien] of [
  ["Air Liquide (Workday)", "https://airliquidehr.wd3.myworkdayjobs.com/AirLiquideExternalCareer"],
  ["Medtronic (Workday)", "https://medtronic.wd1.myworkdayjobs.com/MedtronicCareers"],
  ["Decathlon (SmartRecruiters)", "https://jobs.smartrecruiters.com/Decathlon"],
  ["Qonto (Lever)", "https://jobs.lever.co/qonto"],
  ["Doctolib (Greenhouse)", "https://job-boards.greenhouse.io/doctolib"],
  ["Bertin (Taleez)", "https://bertin-technologies.taleez.com/"],
  ["Sodern", "https://www.sodern.com/website/fr/carrieres/"],
]) {
  const t0 = Date.now(); const L = await chercherSiteCarriere(nom, lien, postes);
  console.log(`== ${nom} : ${L.length} offres (${Date.now() - t0} ms)`);
  for (const o of L.slice(0, 3)) console.log(`   ${o.titre} | ${o.ville} | ${o.date} | ${o.q} | ${o.url.slice(0, 90)}`);
}
