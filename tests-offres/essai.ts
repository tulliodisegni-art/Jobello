for (const [q, v, r] of [["Chargé de communication", "Lyon", 30], ["Assistant RH", "Nantes", 20], ["Ingénieur bureau d'études", "Paris", 30], ["Infirmier", "Bordeaux", 20]] as [string, string, number][]) {
  const parts = await Promise.all([chercherHelloWork(q, v), chercherFranceTravail(q, v, r), chercherLinkedIn(q, v, r), chercherJobijoba(q, v), chercherTalent(q, v)]);
  console.log(`== ${q} / ${v} : HW ${parts[0].length}, FT ${parts[1].length}, LI ${parts[2].length}, JJ ${parts[3].length}, TL ${parts[4].length}`);
  await attendre(800);
}
