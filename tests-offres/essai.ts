for (const [q, v, r] of [["Chargé de communication", "Lyon", 30], ["Infirmier", "Bordeaux", 20], ["Ingénieur bureau d'études", "Paris", 30]] as [string, string, number][]) {
  const t0 = Date.now();
  const L = await Promise.all([chercherHelloWork(q, v), chercherFranceTravail(q, v, r), chercherLinkedIn(q, v, r), chercherJobijoba(q, v), chercherTalent(q, v)]);
  console.log(`\n== ${q} / ${v} (${Date.now() - t0} ms) : ` + L.map((x) => `${x[0]?.source || "?"} ${x.length}`).join(", "));
  for (const x of L) for (const o of x.slice(0, 2)) console.log(`  [${o.source}] ${o.titre} | ${o.entreprise} | ${o.ville} | ${o.type} | ${o.date} | ${o.url.slice(0, 80)}`);
  const n = L.flat().map((o) => noter(o, { contrats: ["CDI"] }, q)); console.log("  notes fonce/tente/bof:", ["fonce", "tente", "bof"].map((k) => n.filter((x) => x.verdict === k).length).join("/"));
}
