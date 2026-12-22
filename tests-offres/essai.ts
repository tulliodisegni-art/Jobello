const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const WIN = UA;
const u1 = "https://www.hellowork.com/fr-fr/emploi/recherche.html?k=Infirmier&st=date&d=w&l=Bordeaux";
const u2 = "https://www.hellowork.com/fr-fr/emploi/recherche.html?k=Infirmier&l=Bordeaux&st=date&d=w";
for (const [nom, u, h] of [
  ["win+html", u1, { "User-Agent": WIN, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html,application/xhtml+xml" }],
  ["mac+html", u1, { "User-Agent": MAC, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html,application/xhtml+xml" }],
  ["mac+json", u2, { "User-Agent": MAC, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html,application/xhtml+xml,application/json" }],
  ["win+json", u2, { "User-Agent": WIN, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html,application/xhtml+xml,application/json" }],
  ["mac+html u2", u2, { "User-Agent": MAC, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html,application/xhtml+xml" }],
] as [string, string, Record<string, string>][]) {
  const r = await fetch(u, { headers: h }); const t = await r.text();
  console.log("HW", nom, r.status, t.length, (t.match(/\/fr-fr\/emplois\/\d+\.html/g) || []).length);
  await attendre(1500);
}
const hw = await chercherHelloWork("Infirmier", "Bordeaux"); console.log("chercherHelloWork", hw.length, hw[0] && JSON.stringify(hw[0]).slice(0, 300));
for (const v of ["Lyon", "Paris"]) { const li = await chercherLinkedIn("Chargé de communication", v, 30); console.log("LinkedIn", v, li.length); await attendre(3000); }
