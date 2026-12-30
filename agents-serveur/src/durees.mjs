// Durées des CV et lettres qui avancent avec le temps (le bloc vient de index.html : garder les deux identiques).
// durées : début — bloc identique dans index.html et agents-serveur/src/durees.mjs (essai-durees.mjs le vérifie)
/* Les durées écrites dans les CV et les lettres avancent avec le temps, par calcul seulement (aucun appel à l'IA).
   On ne change que ce qu'on sait recalculer : dans le doute, le texte reste tel quel. */
const jobelloDurees = (() => {
  const MOIS = {};
  ["janvier janv jan january", "fevrier fevr fev february feb", "mars mar march", "avril avr april apr", "mai may", "juin june jun", "juillet juil juill july jul", "aout august aug",
    "septembre sept sep september", "octobre oct october", "novembre nov november", "decembre dec december"].forEach((l, i) => l.split(" ").forEach((m) => (MOIS[m] = i + 1)));
  const numMois = (m) => MOIS[String(m || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f.]/g, "")] || 0;
  const DATE = "(?:(?<!\\p{L})(\\p{L}{3,9})\\.?[\\s*_]*|(?<![\\d/])(?:\\d{1,2}/)?(0?[1-9]|1[0-2])\\s*/\\s*)?(?<!\\d)((?:19|20)\\d{2})(?!\\d)";
  const PRESENT = "(?<!\\p{L})(?:aujourd\\s*['’ʼ‘´`]?\\s*hui|à ce jour|présent|present|en cours|today|now)(?!\\p{L})";
  const SEP = "[\\s*_]*(?:(?:[-–—→]|(?<!\\p{L})(?:à|au|to|until|jusqu['’ʼ]à)(?!\\p{L}))[\\s*_]*)?";
  const DUREE = "(?:(\\d{1,2}|un|one)\\s+(ans?|années?|years?|yrs?)(?:\\s*(?:et|and|,)?\\s*(\\d{1,2})\\s+(?:mois|months?|mos?))?|(\\d{1,3})\\s+(mois|months?|mos?))(?!\\p{L})";
  const APRES = new RegExp("^([\\s*_)]*(?:[·•|(,]|[-–—])[\\s*_]*)(" + DUREE + ")", "iu");
  /* Avant iOS 16.4, Safari ne lit pas « (?<! » : écrit entre barres obliques, il empêcherait TOUTE l'appli de s'ouvrir.
     Ces recherches passent donc par rx(), et sur ces téléphones le texte reste tel quel (le serveur recalcule avant l'envoi). */
  const rx = (s, f = "iu") => new RegExp(s, f);
  let lisible = true; try { rx("(?<!a)b"); } catch { lisible = false; }
  const moisDe = (mot, chiffre) => (chiffre ? +chiffre : numMois(mot));
  const ind = (a, m) => a * 12 + m - 1;                                  // mois compté depuis l'an 0
  const indDate = (d) => ind(d.getFullYear(), d.getMonth() + 1);         // date locale
  const indTexte = (s) => { const m = /^(\d{4})-(\d{2})/.exec(String(s || "")); return m ? ind(+m[1], +m[2]) : null; };
  const ecrireDuree = (n, en) => {
    const a = Math.floor(n / 12), m = n % 12, an = a ? (en ? `${a} year${a > 1 ? "s" : ""}` : `${a} an${a > 1 ? "s" : ""}`) : "", mo = m ? (en ? `${m} month${m > 1 ? "s" : ""}` : `${m} mois`) : "";
    return [an, mo].filter(Boolean).join(en ? " " : " et ");
  };

  /* La rubrique de chaque ligne : "exp", "edu", "stage", "autre" ou "" (avant la première) */
  const rubriques = (lignes) => {
    let r = "";
    return lignes.map((l) => {
      const t = l.replace(/[*_#:]/g, "").trim();
      const titre = t.length <= 48 && !/\d|[·•|]/.test(t) && (t === t.toUpperCase() || /^(exp[ée]riences?( professionnelles?)?|(professional |work )?experience|parcours( professionnel| scolaire| académique)?|formations?|education|études|dipl[ôo]mes?|certifications?|compétences|(key )?skills|langues|languages|projets?|projects?|profile?|loisirs|centres d['’]intérêt|interests|bénévolat|volunteering|stages?|internships?)$/i.test(t));
      if (titre) {
        if (/FORMATION|EDUCATION|[ÉE]TUDES|DIPL|CERTIF|SCOLAIRE|ACAD[ÉE]MIQUE/i.test(t)) r = "edu";
        else if (/EXP[ÉE]RIENCE|PARCOURS|EMPLOI|EMPLOYMENT|CAREER/i.test(t)) r = "exp";
        else if (/^(STAGES?|INTERNSHIPS?)$/i.test(t)) r = "stage";
        else if (/COMP[ÉE]TENCE|SKILL|LANGUE|LANGUAGE|PROJE|PROFIL|LOISIR|INT[ÉE]R|B[ÉE]N[ÉE]VOL|VOLUNT|INFORMATIQUE/i.test(t)) r = "autre";
      }
      return r;
    });
  };

  /* La ligne d'un poste en cours avec sa durée écrite : { avant, debut (mois compté ou null), sep, ancien, n, en, apres } */
  const posteEnCours = (l) => {
    if (!lisible) return null;
    for (const p of l.matchAll(rx(PRESENT, "giu"))) {
      const fin = p.index + p[0].length, d = APRES.exec(l.slice(fin)); if (!d) continue;
      const avant = l.slice(0, p.index), x = rx(DATE + SEP + "$").exec(avant), m = x ? moisDe(x[1], x[2]) : 0;
      const unite = d[4] || d[7], en = /^(year|yr|month|mos?$)/i.test(unite), a = d[3] ? (/^\d/.test(d[3]) ? +d[3] : 1) : 0;
      return { marque: p.index, debut: m ? ind(+x[3], m) : null, ou: fin + d[1].length, ancien: d[2], n: d[3] ? a * 12 + +(d[5] || 0) : +d[6], en };
    }
    return null;
  };
  /* La même ligne sans la durée d'un poste en cours (pour la retrouver après un recalcul) */
  const sansDuree = (ligne) => {
    const l = String(ligne || "").trim(), p = posteEnCours(l); if (!p) return l;
    return (l.slice(0, p.ou).replace(/[\s*_]*(?:[·•|(,]|[-–—])[\s*_]*$/, "") + l.slice(p.ou + p.ancien.length).replace(/^\)/, "")).trim();
  };

  /* Les périodes de travail lues dans un CV (stages et années sabbatiques exclus, alternances comprises).
     illisible : une période sans mois précis, on ne peut alors rien recompter. */
  const periodes = (texte) => {
    const lignes = String(texte || "").split("\n"), rub = rubriques(lignes), aExp = rub.includes("exp"), liste = [];
    let illisible = false;
    lignes.forEach((l, i) => {
      if (aExp ? rub[i] !== "exp" : ["edu", "stage", "autre"].includes(rub[i])) return;
      if (!aExp && rx(String.raw`(?<!\p{L})(licence|master|bachelor|bts|dut|dipl[ôo]m|baccalaur|université|university|école|school|formation)`, "iu").test(l)) return;
      const trouve = [];
      // « Janv. – mars 2024 » : l'année vaut pour les deux mois
      const reste = l.replace(rx(String.raw`(?<!\p{L})(\p{L}{3,9})\.?\s*[-–—]\s*(\p{L}{3,9})\.?\s+((?:19|20)\d{2})`, "gu"), (tout, a, b, an) => { if (!numMois(a) || !numMois(b)) return tout; trouve.push([ind(+an, numMois(a)), ind(+an, numMois(b))]); return " "; });
      for (const x of reste.matchAll(rx(DATE + SEP + "(?:" + DATE + "|(" + PRESENT + "))", "giu"))) {
        const m1 = moisDe(x[1], x[2]), m2 = x[7] ? 0 : moisDe(x[4], x[5]);
        if (m1 && (x[7] || m2)) trouve.push([ind(+x[3], m1), x[7] ? null : ind(+x[6], m2)]);
        else if (l.trim().length < 110 && !/^\s*[-•–*]\s/.test(l) && /(^|[·•|(,:—–])[\s*_]*$/.test(reste.slice(0, x.index))) illisible = true; // une ligne de poste, pas une mission « plan 2020-2025 »
      }
      const p = posteEnCours(l), seule = !trouve.length && rx(DATE).exec(l);
      if (p && p.debut === null) illisible = true;
      else if (seule && moisDe(seule[1], seule[2]) && rx("[·•|(][\\s*_]*" + DUREE).test(l)) illisible = true; // « Juin 2022 · 3 mois »
      if (!trouve.length) return;
      // le titre est parfois au-dessus des dates, l'entreprise et « — Stage » en dessous
      const nue = !/\p{L}{3}/u.test(l.replace(rx(DATE + "|" + PRESENT + "|" + DUREE, "giu"), (t) => (/\d|hui|present|présent|cours|today|now|jour/i.test(t) ? " " : t)));
      const dessus = nue && i ? lignes[i - 1] : "", dessous = lignes[i + 1] || "";
      if (rx(String.raw`(?<!\p{L})(stage|stagiaire|internship|intern)(?!\p{L})`, "iu").test(l + "\n" + dessus) || /(^|[—–\-·|(,])\s*(stage|internship)(?!\p{L})/iu.test(dessous)) return;
      if (/sabbati|c[ée]sure|gap year|career break/i.test(l + "\n" + dessus + "\n" + (dessous.length < 90 ? dessous : ""))) return;
      liste.push(...trouve);
    });
    return { liste, illisible };
  };
  const totalMois = (liste, a) => { const s = new Set(); for (const [d, f] of liste) for (let k = d; k <= Math.min(f ?? a, a); k++) s.add(k); return s.size; };

  const NB = { un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const MOTS_FR = "zéro un deux trois quatre cinq six sept huit neuf dix onze douze".split(" "), MOTS_EN = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");
  const arrondi = (n) => (n < 12 ? { v: n, an: false } : { v: Math.floor(n / 12), an: true });

  /* cvTexte : le CV d'où viennent les périodes ; redigeLe : quand le texte a été écrit ou recalculé (AAAA-MM-JJ) */
  function dureesAJour(texte, { maintenant = new Date(), cvTexte = texte, redigeLe } = {}) {
    if (!texte || !lisible) return texte || "";
    const now = indDate(maintenant), jour = [maintenant.getFullYear(), maintenant.getMonth() + 1, maintenant.getDate()], alors = indTexte(redigeLe);
    const P = alors === null ? { liste: [], illisible: true } : periodes(cvTexte);
    const S0 = P.illisible ? 0 : totalMois(P.liste, alors), S1 = P.illisible ? 0 : totalMois(P.liste, now);
    const enCours = alors === null ? [] : [...new Set(periodes(cvTexte).liste.filter(([d, f]) => f === null && d <= alors).map(([d]) => d))];
    // la phrase cite l'annonce (« vous demandez 2 ans d'expérience ») ou une période finie aussi longue (« 2 ans, 2019-2021 ») :
    // ce total-là n'avance pas. « Avec 5 ans d'expérience, je recherche un poste » est bien le sien : on regarde AVANT le nombre.
    const DEMANDE = /demand|exig(?!eant)|requi|requér|souhait(?:ez|é|on)|(?:re)?cherch(?:ez|ons|e une?\s)|minimum|au moins|annonce|at least|look(?:ing)? for|seek/i;
    const DEMANDE_APRES = /^[^,;:]{0,60}?(?:minimum|(?:demandé|exigé|souhaité|requis)(?:e?s?)(?!\p{L})|required|que vous (?:demand|exig|recherch|cherch|souhait))/iu;
    const SIEN = /(?:mes|mon|j['’ʼ]ai|forte?s? de|my|i have)[\s*]*$/i;
    const PERIODE = /((?:19|20)\d{2})\s*(?:-|–|—|à|to)\s*(?:\d{1,2}\/)?((?:19|20)\d{2})/gi;
    const pasLeSien = (l, i, long, n) => {
      const debut = Math.max(...[".", "!", "?", ";"].map((x) => l.lastIndexOf(x + " ", i))) + 1, avant = l.slice(debut, i), apres = l.slice(i + long).split(/[.!?;](?:\s|$)/)[0];
      if ((DEMANDE.test(avant) && !SIEN.test(avant)) || DEMANDE_APRES.test(apres)) return true;
      return [...(avant + " | " + apres).matchAll(PERIODE)].some((p) => Math.abs(p[2] - p[1] - n) <= 1);
    };
    const total = (tout, n, e1, mot, e2, i, l) => {
      const N = Math.floor(S1 / 12);
      if (pasLeSien(l, i, tout.length, +n)) return tout;
      if (P.illisible || Math.floor(S0 / 12) !== +n || N <= +n || /(plus de|moins de|près de|environ|presque|over|more than|nearly|about|dont|including|of which|\d\s*(?:à|ou|-|–|to|or)|entre \d+ et)[\s*]*$/i.test(l.slice(0, i))) return tout;
      return N + e1 + (N > 1 && /^(an|année|year)$/i.test(mot) ? mot + "s" : mot) + e2;
    };
    const depuis = (en) => (tout, debut, n, esp, mot) => {
      if (enCours.length !== 1) return tout;
      const a = arrondi(alors - enCours[0] + 1), b = arrondi(now - enCours[0] + 1), N = /^\d/.test(n) ? +n : NB[n.toLowerCase()];
      const enAns = /^(an|année|year)/i.test(mot);
      if (N !== a.v || enAns !== a.an || (a.v === b.v && a.an === b.an) || b.v < 1) return tout;
      const nombre = /^\d/.test(n) || b.v > 12 ? String(b.v) : (en ? MOTS_EN : MOTS_FR)[b.v];
      const unite = !b.an ? (en ? (b.v > 1 ? "months" : "month") : "mois") : (/^ann/i.test(mot) ? "année" : en ? "year" : "an") + (b.v > 1 ? "s" : "");
      return debut + nombre + esp + unite;
    };
    const passe = (a, m, j) => m > 0 && j > 0 && (a - jour[0] || m - jour[1] || j - jour[2]) < 0;
    const lignes = String(texte).split("\n"), rub = rubriques(lignes);
    return lignes.map((l, i) => {
      // a) la durée d'un poste en cours (mois comptés inclus, comme LinkedIn)
      const p = rub[i] === "edu" ? null : posteEnCours(l);
      if (p && p.debut !== null) { const n = now - p.debut + 1; if (n >= 1 && n !== p.n) l = l.slice(0, p.ou) + ecrireDuree(n, p.en) + l.slice(p.ou + p.ancien.length); }
      // b) le total d'expérience
      l = l.replace(rx(String.raw`(?<![\d,.])(\d{1,2})((?:\*\*)?\s+(?:\*\*)?)(ans|an|années|année)((?:\*\*)?\s+(?:\*\*)?d['’ʼ]\s*exp[ée]rience)`, "giu"), total)
        .replace(rx(String.raw`(?<![\d,.])(\d{1,2})((?:\*\*)?\s+(?:\*\*)?)(years|year)((?:\*\*)?\s+(?:\*\*)?of\s+(?:(?!experience)[\p{L}&/-]+\s+){0,3}(?:\*\*)?experience)`, "giu"), total);
      // c) « depuis un an » (poste en cours du CV)
      l = l.replace(rx(String.raw`(?<!\p{L})(depuis\s+(?:\*\*)?)(\d{1,2}|un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze)(\s+)(ans|an|mois|années|année)(?!\p{L})(?!\s+et\s+(?:demi|quelques|\S+\s+mois))`, "giu"), depuis(false))
        .replace(rx(String.raw`((?:have|has|['’]ve)\s+been\b[^.!?\n]{0,120}?(?<!\p{L})for\s+(?:\*\*)?)(\d{1,2}|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(\s+)(years|year|months|month)(?!\p{L})(?!\s+and\s)`, "giu"), depuis(true));
      // d) une date de disponibilité passée
      l = l.replace(rx(String.raw`(?<!\p{L})(disponible(?:\s|\*\*)+)(?:à partir du|dès le|à compter du)\s+(\*\*)?(?:(1er|\d{1,2})\s+(\p{L}+)\s+((?:19|20)\d{2})|(\d{1,2})/(\d{1,2})/((?:19|20)\d{2}))`, "giu"),
        (tout, debut, gras, j, m, a, j2, m2, a2) => (passe(+(a || a2), a ? numMois(m) : +m2, parseInt(j || j2, 10)) ? debut + (gras || "") + "immédiatement" : tout));
      return l.replace(rx(String.raw`(?<!\p{L})(available\s+(?:\*\*)?)(?:from|as of|starting(?:\s+on)?)\s+(\*\*)?(?:(\p{L}+)\s+(\d{1,2})(?:st|nd|rd|th)?,?|(\d{1,2})(?:st|nd|rd|th)?\s+(\p{L}+))\s+((?:19|20)\d{2})`, "giu"),
        (tout, debut, gras, m, j, j2, m2, a) => (passe(+a, numMois(m || m2), +(j || j2)) ? debut + (gras || "") + "immediately" : tout));
    }).join("\n");
  }
  /* Les postes en cours qui ont une durée écrite mais pas de mois de début : on demande, on n'invente rien */
  function postesSansDebut(texte) {
    if (!lisible) return [];
    const lignes = String(texte || "").split("\n"), rub = rubriques(lignes);
    return lignes.filter((l, i) => { const p = rub[i] !== "edu" && l.length < 140 && !/^\s*[-•–]/.test(l) && !rx(String.raw`(?<!\p{L})(formation|licence|master|bts)(?!\p{L})`, "iu").test(l) && posteEnCours(l); return !!p && p.debut === null; });
  }
  /* La réponse à « Depuis quand ? » (AAAA-MM), écrite dans la ligne */
  function ecrireDebut(texte, ligne, ym) {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(ym || ""), p = m && posteEnCours(ligne); if (!p || p.debut !== null) return texte;
    const date = (p.en ? ["Jan.", "Feb.", "Mar.", "Apr.", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."] : ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."])[+m[2] - 1] + " " + m[1];
    const avant = ligne.slice(0, p.marque), annee = rx("(?<![\\d/])(?:19|20)\\d{2}(?=" + SEP + "$)").exec(avant);
    const neuve = (annee ? avant.slice(0, annee.index) + date + avant.slice(annee.index + 4) : avant + date + " – ") + ligne.slice(p.marque);
    return String(texte).split("\n").map((l) => (l === ligne ? neuve : l)).join("\n");
  }
  const redigeLe = (d) => String((d && (d.dureesLe || d.updatedAt || d.createdAt)) || "").slice(0, 10) || undefined;
  return { dureesAJour, postesSansDebut, ecrireDebut, sansDuree, ecrireDuree, redigeLe };
})();
const { dureesAJour, postesSansDebut } = jobelloDurees;
// durées : fin
export { jobelloDurees, dureesAJour, postesSansDebut };
