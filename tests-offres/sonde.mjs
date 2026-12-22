// Sonde : quels sites d'offres répondent à un serveur (sans navigateur), comme la fonction « offres »
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const q = encodeURIComponent("chargé de communication"), l = encodeURIComponent("Lyon");
const sites = [
  ["Indeed", `https://fr.indeed.com/jobs?q=${q}&l=${l}&fromage=7`, /data-jk="/g],
  ["Indeed RSS", `https://fr.indeed.com/rss?q=${q}&l=${l}`, /<item>/g],
  ["LinkedIn guest", `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${q}&location=${l}&f_TPR=r604800&start=0`, /base-search-card__title/g],
  ["Apec page", `https://www.apec.fr/candidat/recherche-emploi.html/emploi?motsCles=${q}`, /detail-offre/g],
  ["Cadremploi", `https://www.cadremploi.fr/emploi/liste_offres?motscles=${q}&lieux=${l}`, /detail_offre/g],
  ["Meteojob", `https://www.meteojob.com/jobsearch/offers?what=${q}&where=${l}`, /offre-d-emploi/g],
  ["Monster", `https://www.monster.fr/emploi/recherche?q=${q}&where=${l}`, /jobTitle/g],
  ["WTTJ page", `https://www.welcometothejungle.com/fr/jobs?query=${q}`, /ALGOLIA/g],
  ["Jobijoba", `https://www.jobijoba.com/fr/query/?what=${q}&where=${l}`, /\/fr\/annonce\//g],
  ["Talent.com", `https://fr.talent.com/jobs?k=${q}&l=${l}`, /JobCard|"jobTitle"/g],
  ["Jooble", `https://fr.jooble.org/SearchResult?ukw=${q}&rgns=${l}`, /jobCard|"position"/g],
  ["Optioncarriere", `https://www.optioncarriere.com/emploi?s=${q}&l=${l}`, /<article class="job/g],
  ["Glassdoor", `https://www.glassdoor.fr/Emploi/emplois.htm?sc.keyword=${q}`, /JobCard|jobCard/g],
  ["Jobteaser", `https://www.jobteaser.com/fr/job-offers?q=${q}`, /job-ad|jobAd/g],
  ["Keljob", `https://www.keljob.com/recherche?q=${q}&w=${l}`, /offre/g],
  ["HelloWork", `https://www.hellowork.com/fr-fr/emploi/recherche.html?k=${q}&l=${l}&st=date&d=w`, /\/fr-fr\/emplois\/\d+\.html/g],
  ["France Travail", `https://candidat.francetravail.fr/offres/recherche?motsCles=${q}&emission=7&tri=1`, /data-id-offre="/g],
];
for (const [nom, url, re] of sites) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html,application/xhtml+xml,application/json" }, redirect: "follow" });
    const t = await r.text();
    console.log(`${nom.padEnd(16)} ${r.status} ${String(t.length).padStart(8)} o  repères: ${(t.match(re) || []).length}  ${/captcha|cf-chl|datadome|access denied/i.test(t) ? "BLOQUÉ?" : ""}  ${r.url.slice(0, 90)}`);
    if (nom === "WTTJ page") console.log("   ", (t.match(/"ALGOLIA_[A-Z_]+":"[^"]+"/g) || []).slice(0, 6).join(" "));
    if (["Apec page", "Meteojob", "Cadremploi", "Monster", "Talent.com", "Optioncarriere", "Jobijoba", "Jooble", "Keljob"].includes(nom)) console.log("    extrait:", t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(1500, 2300));
    if (nom === "LinkedIn guest") console.log("    html:", t.slice(0, 1500).replace(/\s+/g, " "));
  } catch (e) { console.log(`${nom.padEnd(16)} ERREUR ${String(e).slice(0, 80)}`); }
}
try {
  const r = await fetch("https://www.apec.fr/cms/webservices/rechercheOffre", { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ motsCles: "chargé de communication", lieux: [], fonctions: [], statutPoste: [], typesContrat: [], typesConvention: ["143684", "143685", "143686", "143687"], niveauxExperience: [], idsEtablissement: [], secteursActivite: [], typesTeletravail: [], idNomZonesDeplacement: [], positionNumbersExcluded: [], typeClient: "CADRE", sorts: [{ type: "DATE", direction: "DESCENDING" }], pagination: { range: 20, startIndex: 0 }, activeFiltre: true, pointGeolocDeReference: { distance: 0 } }) });
  const t = await r.text(); console.log("Apec API", r.status, t.length, t.slice(0, 900));
} catch (e) { console.log("Apec API ERREUR", String(e).slice(0, 80)); }
