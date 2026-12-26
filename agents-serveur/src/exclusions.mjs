// Entreprises que la personne ne veut jamais contacter (26/12/2026) : son employeur actuel surtout. Aucune offre gardée,
// aucun envoi par l'agent, aucun mail.
// exclusions : début — bloc identique dans index.html, agents-serveur/src/exclusions.mjs et supabase/functions/offres/index.ts (essai-exclusion.mjs le vérifie)
/* « Entreprises à ne jamais contacter » (fiche.jamaisContacter), employeur actuel, et sociétés écrites dans « Ce que tu ne veux pas » */
const exNet = (s) => {
  let v = String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b([a-z])\./g, "$1").replace(/[^a-z0-9]+/g, " ").trim().replace(/^(le |la |les )?(groupe|group) /, "");
  for (;;) { // formes juridiques et « Group », « France » à la fin (« Air France », « Banque de France » restent entiers)
    const m = v.match(/^(.*) (sas|sasu|sa|sarl|eurl|se|inc|ltd|gmbh|group|groupe|france)$/);
    if (!m || m[1].length < (m[2] === "france" ? 4 : 2) || /(^| )(de|du|d|en)$/.test(m[1])) return v;
    v = m[1];
  }
};
function exclusTermes(profil) {
  const p = profil || {}, f = p.fiche || {}, T = [];
  const sans = (s) => String(s || "").replace(/\([^)]*\)?/g, " ");
  // sur : écrit comme une entreprise (champ dédié, employeur) ; sinon un mot de « Ce que tu ne veux pas » (4 lettres au moins)
  const ajoute = (brut, sur, nom) => { const v = exNet(brut); if (v.length >= (sur ? 2 : 4)) T.push({ v, sur, nom: String(nom || brut).replace(/\s+/g, " ").trim() }); };
  [].concat(f.jamaisContacter || []).join("\n").split(/[,;\n]+/).forEach((x) => ajoute(sans(x), true));
  [f.employeurActuel, p.employeurActuel].forEach((x) => { if (x) ajoute(sans(x), true); });
  const chez = sans(f.metierActuel).match(/(?:\bchez |@)\s*(.+)$/i); if (chez) ajoute(chez[1], true);
  // « Vinea Distribution (mon employeur actuel, ne jamais postuler) » : la parenthèse dit que c'est une entreprise
  const DIT = /employeur|entreprise|soci[eé]t[eé]|bo[iî]te|postuler|contacter/i;
  String(f.eviter || "").replace(/\(([^)]*)\)?/g, (_, d) => (DIT.test(d) ? " \u0001 " : " ")).split(/[,;\n]+/).forEach((x) => {
    const sur = x.indexOf("\u0001") >= 0 || DIT.test(x), brut = x.replace(/\u0001/g, " ");
    if (!sur) return ajoute(brut, false);
    ajoute(exNet(brut).replace(/\b(mon|ma|mes|employeur|actuel|actuelle|entreprise|societe|boite|ne|pas|jamais|surtout|postuler|contacter|chez|a|mon)\b/g, " "), true, brut);
  });
  return T;
}
/** La société exclue que touche cette offre ou candidature ("" = aucune). o : { entreprise, groupe, titre, poste, url, lien, texte } */
function societeExclue(profil, o) {
  const T = exclusTermes(profil);
  if (!T.length || !o) return "";
  const dans = (a, b) => (" " + a + " ").indexOf(" " + b + " ") >= 0;
  const noms = [o.entreprise, o.groupe].map(exNet).filter(Boolean), titre = exNet(o.titre || o.poste), texte = exNet(o.texte);
  const hote = String(o.url || o.lien || "").replace(/^[a-z]+:\/\//i, "").split(/[/?#]/)[0].toLowerCase().replace(/[^a-z0-9]/g, "");
  const t = T.find((t) => {
    const colle = t.v.replace(/ /g, "");
    if (noms.some((n) => n.replace(/ /g, "") === colle || dans(n, t.v) || (n.length >= (t.sur ? 3 : 4) && dans(t.v, n)))) return true;
    if (dans(titre, "chez " + t.v) || dans(texte, "chez " + t.v)) return true;
    // société pas encore connue (offre partagée) : nom de l'entreprise dans l'intitulé, le texte partagé ou l'adresse du site
    if (!t.sur || t.v.length < 4) return false;
    return dans(texte, t.v) || (!noms.length && (dans(titre, t.v) || (colle.length >= 5 && hote.indexOf(colle) >= 0)));
  });
  return t ? t.nom : "";
}
// exclusions : fin

export const RAISON_EXCLUE = (nom) => `Exclue par toi (${nom}) : rien n'est envoyé à cette entreprise.`;
export { exNet, exclusTermes, societeExclue };
