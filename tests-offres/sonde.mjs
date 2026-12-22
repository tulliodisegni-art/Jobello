// Sonde 3 : blocs complets Jobijoba et Talent.com
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const q = encodeURIComponent("chargé de communication"), l = encodeURIComponent("Lyon");
const get = async (u) => { const r = await fetch(u, { headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html" }, redirect: "follow" }); return [r.status, await r.text(), r.url]; };
let [s, t, u] = await get(`https://www.jobijoba.com/fr/query/?what=${q}&where=${l}&period=7`);
let blocs = t.split('<div class="offer" data-id=').slice(1);
console.log("JOBIJOBA", s, u, "blocs", blocs.length);
console.log(blocs[1]?.slice(0, 3500).replace(/\s+/g, " "));
[s, t, u] = await get(`https://fr.talent.com/jobs?k=${q}&l=${l}&date=7`);
const i = t.indexOf('class="JobCard_card'); console.log("\nTALENT", s, u, "cartes", (t.match(/class="JobCard_card/g) || []).length);
console.log(t.slice(i, i + 3000).replace(/\s+/g, " "));
