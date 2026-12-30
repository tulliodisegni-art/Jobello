// 30/12/2026 (vérification juridique, oui de Tullio) : casier judiciaire et condamnations jamais enregistrés.
// La loi (Code pénal 226-19, RGPD art. 10, loi Informatique et Libertés art. 46) interdit de garder cette réponse,
// même « Non, aucune » et même avec l'accord de la personne. Elle y répond elle-même sur le site de l'employeur.
// Même règle dans l'appli : reponses.js (RX_CASIER, essai-casier.mjs vérifie qu'elles sont identiques).
export const RX_CASIER = /condamn|casier|ant[ée]c[ée]dents? (?:judiciaire|p[ée]na)|(?:infraction|poursuite|sanction|peine|enqu[êe]te|proc[ée]dure)s? (?:p[ée]na|judiciaire)|mise? en examen|\bd[ée]lits?\b|criminal[ _-]?(?:record|histor|background|conviction|offen[cs]e|charge|proceeding|check)|\bconvicted\b|\b(?:any|prior|past|previous|unspent|spent) convictions?\b|felon|misdemeano/i;

/** La consigne sans les réponses déjà données sur le casier (candidatures préparées avant, ou ancienne version de l'appli). */
export function sansCasier(consigne) {
  const L = String(consigne || "").split("\n"), out = [];
  if (!L.some((l) => RX_CASIER.test(l))) return String(consigne || "");
  let retire = false;
  for (const l of L) {
    if (/^\s*- .*→/.test(l)) retire = RX_CASIER.test(l);
    else if (retire && (!l.trim() || /^(?:- |Ne paie rien)/.test(l))) retire = false;   // fin d'une réponse écrite sur plusieurs lignes
    if (!retire) out.push(l);
  }
  return out.join("\n");
}

/** Le profil sans ces réponses, ou null s'il n'y a rien à retirer. */
export function profilSansCasier(p) {
  const parle = (...x) => x.some((v) => RX_CASIER.test(String(v ?? "")));
  const r = p?.reponses, m = p?.reponsesFormulaires, d = { ...p }; let change = false;
  if (r && typeof r === "object") {
    const n = { ...r };
    if ("condamnations" in n) { delete n.condamnations; change = true; }
    if (Array.isArray(n.autres)) { const a = n.autres.filter((x) => !parle(x?.q, x?.r)); if (a.length < n.autres.length) { n.autres = a; change = true; } }
    d.reponses = n;
  }
  if (m && typeof m === "object") {
    const n = Object.fromEntries(Object.entries(m).filter(([k, v]) => !parle(k, v)));
    if (Object.keys(n).length < Object.keys(m).length) { d.reponsesFormulaires = n; change = true; }
  }
  return change ? d : null;
}

/** La candidature sans ces réponses (consigne et réponses recopiées), ou null s'il n'y a rien à retirer. */
export function candSansCasier(c) {
  const e = c?.envoi; if (!e) return null;
  const consigne = e.consigne ? sansCasier(e.consigne) : e.consigne, reponses = Array.isArray(e.reponses) ? e.reponses.filter((x) => !RX_CASIER.test(String(x?.libelle || ""))) : e.reponses;
  if (consigne === e.consigne && (reponses || []).length === (e.reponses || []).length) return null;
  return { ...c, envoi: { ...e, ...(e.consigne ? { consigne } : {}), ...(reponses ? { reponses } : {}) } };
}

/** Ménage au démarrage du serveur : efface ce qui a été enregistré avant (ou par une ancienne version de l'appli),
 *  et les empreintes d'essai de plus de 3 ans (durée annoncée dans confidentialite.html). */
export async function menage(sb, cp) {
  let n = 0;
  const ecrire = async (d, data) => {
    const le = new Date().toISOString();
    // seulement si la fiche n'a pas bougé entre-temps : jamais une saisie écrasée (sinon, au prochain démarrage)
    const { data: l, error } = await sb.from("docs").update({ data: { ...data, updatedAt: le }, updated_at: le }).eq("owner", d.owner).eq("path", d.path).eq("updated_at", d.updated_at).select("path");
    if (error) throw error;
    n += l?.length || 0;
  };
  const lire = async (filtre) => {
    const tout = [];
    for (let i = 0; ; i += 200) {
      const { data, error } = await filtre(sb.from("docs").select("owner,path,data,updated_at")).order("owner").order("path").range(i, i + 199);
      if (error) throw error;
      tout.push(...(data || [])); if ((data || []).length < 200) return tout;
    }
  };
  for (const d of await lire((q) => q.eq("path", "profil/main").or("data->reponses.not.is.null,data->reponsesFormulaires.not.is.null"))) { const p = profilSansCasier(d.data); if (p) await ecrire(d, p); }
  for (const d of await lire((q) => q.eq("col", "candidatures").or("data->envoi->>consigne.ilike.*casier*,data->envoi->>consigne.ilike.*condamn*,data->envoi->>reponses.ilike.*casier*,data->envoi->>reponses.ilike.*condamn*"))) {
    if (d.data?.envoi?.statut === "en_cours") continue;   // l'agent travaille dessus : la prochaine fois
    const c = candSansCasier(d.data); if (c) await ecrire(d, c);
  }
  const limite = new Date(); limite.setUTCFullYear(limite.getUTCFullYear() - 3);
  for (const [t, col] of [["essais_pris", "le"], ["beta_appareils", "pris_le"]]) { const { error } = await cp.from(t).delete().lt(col, limite.toISOString()); if (error) throw error; }
  return n;
}
