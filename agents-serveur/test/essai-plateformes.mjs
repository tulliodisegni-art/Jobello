// Essai sans réseau : plateformes d'alerte (connues et inconnues), plateformes proposées par métier, « Choisir le service
// public ». Données inventées.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const A = await import("../src/alertes.mjs");
const { creerServicePublic, lireServicePublic, JEU_SP } = await import("../src/veille-sources.mjs");
const { publiquesPour, accepteLePublic, trier } = await import("../src/veille.mjs");
const { source } = await import("../../scripts/plateformes.mjs");

const offre = (url, titre, societe, ville = "Paris") => `<div><a href="${url}">${titre}</a></div><div>${societe}</div><div>${ville}</div>`;
const mail = (adresse, objet, html) => ({ adresse, objet, html });

// plateforme connue sans expéditeur publié : reconnue à son domaine, liens d'un autre domaine écartés
{
  const r = A.alerte(mail("alerte@mail.staffsante.fr", "Nouvelles offres pour vous",
    offre("https://www.staffsante.fr/offre/101", "Infirmier de nuit", "Clinique Fictive") + offre("https://www.staffsante.fr/offre/102", "Aide-soignant", "Ehpad Inventé") + offre("https://pirate.example/offre/103", "Offre piégée", "Pirate")));
  assert.equal(r.site.nom, "Staffsanté");
  assert.deepEqual(r.offres.map((o) => o.url), ["https://www.staffsante.fr/offre/101", "https://www.staffsante.fr/offre/102"]);
  assert.equal(A.alerte(mail("offres@alertes.cadremploi.fr", "Votre alerte : 2 offres", offre("https://www.cadremploi.fr/emploi/detail_offre?offreId=123456", "Chef de projet", "Société A") + offre("https://www.cadremploi.fr/emploi/detail_offre?offreId=123457", "Directeur", "Société B"))).site.nom, "Cadremploi");
  assert.equal(A.siteAlerte("x@indeedmail.com").nom, "Indeed");
  for (const p of JSON.parse(fs.readFileSync(new URL("../src/plateformes.json", import.meta.url))))
    for (const e of p.expediteurs) assert.ok(A.siteAlerte(e.startsWith("@") ? "a" + e : e), p.nom + " " + e);
  console.log("✓ Plateformes connues reconnues, lien vers un autre domaine écarté");
}
// expéditeur inconnu
const deux = offre("https://jobs.boitefictive.fr/jobs/1-comptable", "Comptable", "Atelier Un") + offre("https://boitefictive.fr/offre/2", "Aide comptable", "Atelier Deux");
{
  const r = A.alerte(mail("noreply@boitefictive.fr", "Job alert : comptable", deux));
  assert.equal(r.site.nom, "boitefictive.fr"); assert.deepEqual(r.offres.map((o) => o.entreprise), ["Atelier Un", "Atelier Deux"]);
  assert.equal(A.alerte(mail("noreply@boitefictive.fr", "Bonjour", deux)), null, "sans vocabulaire d'alerte");
  assert.equal(A.alerte(mail("marie@societe.fr", "Nouvelles offres", offre("https://societe.fr/jobs/42", "Comptable", "Société") + '<a href="https://societe.fr/jobs/42">Postuler</a><a href="https://societe.fr/contact">Contact</a>')), null, "un recruteur avec 1 lien");
  assert.equal(A.alerte(mail("marie@gmail.com", "Nouvelles offres", deux.replace(/(jobs\.)?boitefictive\.fr/g, "gmail.com"))), null, "boîte personnelle");
  assert.equal(A.alerte(mail("rh@boitefictive.fr", "Votre candidature : nouvelles offres", deux)), null, "réponse à une candidature");
  assert.equal(A.alerte(mail("noreply@autre.fr", "Job alert", deux)), null, "tous les liens ailleurs");
  console.log("✓ Lecture générique : alerte inconnue lue, mails de recruteurs laissés de côté");
}
// plateformes proposées par métier (le fichier de l'appli est à jour)
{
  assert.equal(fs.readFileSync(new URL("../../plateformes.js", import.meta.url), "utf8"), source, "relancer node scripts/plateformes.mjs");
  const window = {}; vm.runInNewContext(source, { window });
  const pour = (poste, fiche = {}) => window.jbPlateformesPour({ postes: [poste], fiche });
  for (const [poste, attendu] of [["Infirmière", "Staffsanté"], ["Cariste", "Jobtransport"], ["Comptable", "Indeed"], ["Développeur web", "Free-Work"]]) {
    const c = pour(poste), noms = c.une.map((p) => p.nom);
    assert.ok(c.une.length >= 8 && c.une.length <= 12, poste); assert.ok(noms.includes(attendu) && noms.includes("Indeed"), poste + " : " + noms);
    assert.ok(c.une.every((p) => p.alerte_url.startsWith("http")));
    console.log(`  ${poste} : ${c.une.length} + ${c.plus.length} (${noms.join(", ")})`);
  }
  assert.ok(pour("Ingénieur").une.some((p) => p.nom === "APEC"));
  assert.ok(pour("Assistant", { objectif: "alternance" }).une.some((p) => p.nom === "La bonne alternance"));
  console.log("✓ Plateformes proposées selon le métier");
}
// Choisir le service public : extrait fictif
{
  const csv = '\ufeff"Référence";"Intitulé du poste";"Organisme de rattachement";"Localisation du poste";"Date de première publication";"Nature du contrat";"Vos missions"\n' +
    '"X-1";"Comptable F/H";"Conseil départemental fictif";"Créteil (94)";"20/12/2026";"CDD";"Ligne 1\nligne ""deux"" ; suite"\n' +
    '"X-2";"Comptable";"Mairie inventée";"Marseille (13)";"21/12/2026";"";""\n' +
    '"X-3";"Comptable";"Mairie inventée";"Paris (75)";"01/11/2026";"";""\n' +
    '"X-4";"Jardinier";"Mairie inventée";"Paris (75)";"22/12/2026";"";""\n';
  const appels = [];
  const f = async (url) => { appels.push(url); return { status: 200, text: async () => (url === JEU_SP ? JSON.stringify({ resources: [
    { title: "offres-datagouv-20251228.csv", url: "https://x/vieux" }, { title: "offres-datagouv-20261220.csv", url: "https://x/neuf" }, { title: "documentation.pdf", url: "https://x/doc" }] }) : csv) }; };
  const sp = creerServicePublic({ fetch: f }), maintenant = new Date("2026-12-25T06:00:00Z");
  const L = await sp.chercher(maintenant); await sp.chercher(maintenant);
  assert.deepEqual(appels, [JEU_SP, "https://x/neuf"], "lu une seule fois");
  assert.equal(L.length, 3, "plus de 14 jours écarté");
  const profil = { fiche: { codePostal: "94300" }, postes: ["Comptable"] };
  const moi = publiquesPour(L, profil, ["Comptable"]);
  assert.deepEqual(moi.map((o) => [o.url, o.date, o.type]), [["https://choisirleservicepublic.gouv.fr/offre-emploi/comptable-f-h-reference-X-1/", "2026-12-20", "CDD"]]);
  assert.match(moi[0].description, /ligne "deux" ; suite/);
  const t = trier(moi, { profil: { ...profil, prestataires: "non" }, postes: ["Comptable"], alertes: {}, cands: [], maintenant });
  assert.equal(t.length, 1, "un « Conseil départemental » n'est pas un prestataire");
  assert.equal(accepteLePublic(profil), true); assert.equal(accepteLePublic({ fiche: { eviter: "fonction publique" } }), false);
  await assert.rejects(lireServicePublic({ status: 200, text: async () => "a;b\n1;2\n" }, "2026-12-11"), /colonnes/);
  await assert.rejects(creerServicePublic({ fetch: f }).chercher(new Date("2027-03-01")), /trop ancien/);
  console.log("✓ Choisir le service public : fichier lu en flux, 14 jours, poste et région");
}
