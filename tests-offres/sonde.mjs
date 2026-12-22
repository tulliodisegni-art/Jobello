// Sonde 2 : structure des pages lisibles (Meteojob, WTTJ, Jobijoba, Talent.com)
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const q = encodeURIComponent("chargé de communication"), l = encodeURIComponent("Lyon");
const get = async (u) => { const r = await fetch(u, { headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html,application/xhtml+xml" }, redirect: "follow" }); return [r.status, await r.text(), r.url]; };
const autour = (t, re, n = 1400) => { const m = t.search(re); return m < 0 ? "(absent)" : t.slice(Math.max(0, m - 300), m + n).replace(/\s+/g, " "); };
const marques = (t) => ["JobPosting", "__NEXT_DATA__", "__NUXT__", "application/ld+json", "algolia", "apiKey", "data-offer-id", "data-id", "itemprop=\"title\"", "job-title", "offer-title", "datePosted"].map((k) => `${k}:${(t.match(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")) || []).length}`).join(" ");
for (const [nom, u, re] of [
  ["Meteojob", `https://www.meteojob.com/jobs?what=${q}&where=${l}`, /charg[ée] de communication/i],
  ["WTTJ", `https://www.welcometothejungle.com/fr/jobs?query=${q}&aroundQuery=Lyon`, /algolia/i],
  ["Jobijoba", `https://www.jobijoba.com/fr/query/?what=${q}&where=${l}`, /\/fr\/annonce\//],
  ["Talent", `https://fr.talent.com/jobs?k=${q}&l=${l}&date=7`, /JobCard/],
]) {
  try { const [s, t, url] = await get(u); console.log(`\n### ${nom} ${s} ${t.length} ${url}\n${marques(t)}\n${autour(t, re)}`);
    const ld = t.match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || []; if (ld.length) console.log("LD:", ld.map((x) => x.slice(0, 500)).join("\n---\n").replace(/\s+/g, " ").slice(0, 2000));
  } catch (e) { console.log(nom, "ERREUR", String(e).slice(0, 100)); }
}
// LinkedIn : rayon (distance en miles), tri par date, page 2
const [s, t] = await get(`https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${q}&location=${l}&distance=25&f_TPR=r604800&sortBy=DD&start=25`);
console.log(`\n### LinkedIn p2 ${s} cartes:${(t.match(/base-search-card__title/g) || []).length}\n${autour(t, /base-search-card__title/, 1800)}`);
