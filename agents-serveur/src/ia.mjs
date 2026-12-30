// Préparation d'entretien, 5 questions propres au poste et « Qui sont-ils ? » pour les testeurs / abonnés Coach+ (22/12/2026, demande de
// Tullio : « que tout soit pareil que pour moi »). Chez Tullio, sa tâche Claude traite la file demandes/ia ; ici c'est le serveur.
// L'appli met les demandes dans demandes/ia (iaAuto, comme pour Tullio), puis prévient le serveur (POST /ia) ; le passage de chaque heure
// rattrape ce qui reste. Mêmes consignes que l'appli (aiPrepa, qPosteAI, aiSociete dans index.html), mêmes champs écrits.
import Anthropic from "@anthropic-ai/sdk";
import { cout } from "./agent.mjs";
import { texteProfil, cvDeBase } from "./chercheur.mjs";
import { today } from "./reponses.mjs";
import { gardeSesTaches } from "./proprio.mjs";
import { agentArrete } from "./arret.mjs";
import { contactsPour } from "./contact.mjs";

const FORT = process.env.IA_FORT || "claude-sonnet-5-5";
const RAPIDE = process.env.IA_RAPIDE || "claude-haiku-5-5";
const MAX_PAR_PASSAGE = 6;

function json(texte) {
  const t = String(texte || "").replace(/```(?:json)?/g, "");
  const a = t.search(/[[{]/); if (a < 0) return null;
  const ouvre = t[a], ferme = ouvre === "{" ? "}" : "]", b = t.lastIndexOf(ferme);
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}

function consigne(type, c, profil, cv, societe) {
  const prof = `PROFIL DU CANDIDAT :\n${texteProfil(profil)}\n\nCV :\n${cv ? cv.texte : "(pas de CV)"}`;
  if (type === "prepa") return `Prépare un candidat à son entretien d'embauche, en français et en tutoiement.
Réponds uniquement en JSON :
{"pitch":"présentation orale de 1 minute à la première personne","techniques":[{"q":"question technique probable","r":"réponse conseillée, appuyée sur une expérience précise du CV"}],"rh":[{"q":"","r":""}],"cas":"si une étude de cas ou un exercice est probable, la méthode pour le réussir (sinon vide)","aPoser":["question intelligente à poser au recruteur"],"salaire":"quoi répondre si on demande ses prétentions, avec une fourchette chiffrée","attention":["point faible du profil pour ce poste et comment le présenter"]}
Règles : 6 à 8 questions techniques liées à l'offre et au métier de la société, 4 à 5 questions RH (dont « pourquoi nous », « parlez-moi d'un échec », la disponibilité), 7 à 9 questions à poser rangées par thème (sur le poste, l'équipe, la société, la réussite, pour finir ; jamais le salaire ni le télétravail), 2 à 4 points d'attention. Les réponses citent des faits réels du CV, jamais inventés.${profil.salaire ? ` Prétentions : jamais sous ${profil.salaire} brut annuel.` : ""}

ENTRETIEN : ${c.typeEntretien || ""} ${c.dateEntretien || ""}
POSTE : ${c.poste || ""} chez ${c.entreprise || ""} ${c.groupe ? "(" + c.groupe + ")" : ""}, ${c.ville || ""}. Salaire affiché : ${c.salaire || "non précisé"}.
${c.resume ? "Résumé du poste : " + c.resume : ""}
Mots-clés : ${(c.motsCles || []).join(", ")}
${c.description ? "OFFRE :\n" + String(c.description).slice(0, 5000) : ""}
${(c.preparation || []).length ? "Notes déjà prises : " + c.preparation.join(" | ") : ""}
${c.notes ? "Notes : " + String(c.notes).slice(0, 1500) : ""}
${societe ? "SOCIÉTÉ : " + [societe.activite, (societe.produits || []).join(", "), (societe.actualite || []).join(" "), societe.entretien].filter(Boolean).join(" ") : ""}

${prof}`;
  if (type === "questions") return `Prépare 5 questions d'entretien probables et spécifiques à CE poste (techniques ou liées aux missions, pas les questions générales de parcours, de motivation ou de salaire), avec pour chacune une réponse de 60 à 110 mots à la première personne, fondée uniquement sur des faits réels du CV. Si le CV ne prouve pas une compétence demandée, la réponse le dit honnêtement et montre comment compenser. Réponds uniquement en JSON : [{"q":"…","a":"…"}]

POSTE : ${c.poste || ""} chez ${c.entreprise || ""}. Mots-clés : ${(c.motsCles || []).join(", ")}.
${c.resume || ""}
${String(c.description || "").slice(0, 3500)}

${prof.slice(0, 9000)}`;
  const metier = (profil.postes || [])[0] || profil.titre || "en recherche d'emploi";
  return `Fais une fiche société en français pour un candidat ${metier}. Société : ${c.entreprise}${c.groupe ? " (groupe " + c.groupe + ")" : ""}, ${c.ville || ""}. Poste visé : ${c.poste || ""}.
Réponds uniquement en JSON : {"nom":"","activite":"2-3 phrases","produits":["..."],"clients":["..."],"actualite":["..."],"taille":"","sites":"sites en France","salaire":"fourchette de salaire habituelle pour ce poste dans cette société si tu la connais, sinon vide","avis":"","entretien":"comment se passent généralement les entretiens","mode":"direct si la société embauche pour ses propres produits ou projets, prestataire si c'est une ESN, un cabinet de conseil en ingénierie ou un bureau d'études qui place ses ingénieurs en mission chez des clients"}
N'invente pas de faits précis : si tu n'es pas sûr, laisse le champ vide. Pas d'actualité au-delà de ce que tu sais avec certitude.`;
}

/** Traite la file demandes/ia d'une personne. */
export async function iaPour(sb, cp, owner, client = new Anthropic()) {
  if ((await gardeSesTaches(cp, owner)) !== false) return { faites: 0 };
  const { data: L } = await sb.from("docs").select("path, col, data").eq("owner", owner).or("path.eq.profil/main,path.eq.demandes/ia,col.eq.documents");
  const doc = (L || []).find((d) => d.path === "demandes/ia")?.data;
  const attente = (doc?.liste || []).filter((d) => d.statut === "en_attente" && ["prepa", "questions", "societe"].includes(d.type)).slice(0, MAX_PAR_PASSAGE);
  if (!attente.length) return { faites: 0 };
  const profil = (L.find((d) => d.path === "profil/main") || {}).data || {};
  if (agentArrete(profil) === "accord") return { faites: 0 };   // 25/12/2026 4e passe : accord IA retiré
  const cv = cvDeBase(L.filter((d) => d.col === "documents"), profil);
  const usage = {}; let faites = 0;
  const compter = (m, u) => { const x = (usage[m] ||= { e: 0, s: 0, cl: 0, ce: 0 }); x.e += u.input_tokens || 0; x.s += u.output_tokens || 0; x.cl += u.cache_read_input_tokens || 0; x.ce += u.cache_creation_input_tokens || 0; };
  // marque la demande (relit la file juste avant d'écrire : l'appli a pu en ajouter)
  const marquer = async (id, champs) => {
    const { data: x } = await sb.from("docs").select("data").eq("owner", owner).eq("path", "demandes/ia").maybeSingle();
    const cur = x?.data || { liste: [] };
    cur.liste = (cur.liste || []).map((d) => d.id === id ? { ...d, ...champs } : d);
    await sb.from("docs").upsert({ owner, path: "demandes/ia", col: "demandes", data: cur, updated_at: new Date().toISOString() });
  };
  for (const d of attente) {
    try {
      await marquer(d.id, { statut: "en_cours", prisLe: new Date().toISOString(), par: "serveur" });
      const { data: x } = await sb.from("docs").select("data").eq("owner", owner).eq("path", "candidatures/" + d.cand).maybeSingle();
      const c = x?.data; if (!c) { await marquer(d.id, { statut: "erreur", raison: "candidature introuvable", faitLe: new Date().toISOString() }); continue; }
      const sid = d.societeId || String(c.groupe || c.entreprise || "societe").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const { data: so } = await sb.from("docs").select("data").eq("owner", owner).eq("path", "societes/" + sid).maybeSingle();
      const modele = d.type === "societe" ? RAPIDE : FORT;
      const r = await client.messages.create({ model: modele, max_tokens: d.type === "prepa" ? 8000 : 4000, messages: [{ role: "user", content: consigne(d.type, c, profil, cv, so?.data) }] });
      compter(modele, r.usage);
      const v = json(r.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
      // relue juste avant d'écrire
      const { data: y } = await sb.from("docs").select("data").eq("owner", owner).eq("path", "candidatures/" + d.cand).maybeSingle();
      const cand = y?.data; if (!cand) continue;
      if (d.type === "prepa") {
        if (!v || !(v.techniques || v.pitch)) throw new Error("préparation illisible");
        const qa = (a) => (Array.isArray(a) ? a : []).slice(0, 10).map((q) => ({ q: String(q.q || ""), r: String(q.r || "") })).filter((q) => q.q);
        cand.prepa = { pitch: String(v.pitch || ""), techniques: qa(v.techniques), rh: qa(v.rh), cas: String(v.cas || ""), aPoser: (v.aPoser || []).map(String).slice(0, 9), salaire: String(v.salaire || ""), attention: (v.attention || []).map(String).slice(0, 5), date: today(), origine: "par Claude" };
      } else if (d.type === "questions") {
        const Q = (Array.isArray(v) ? v : []).filter((q) => q && q.q && q.a).slice(0, 5).map((q) => ({ q: String(q.q), a: String(q.a) }));
        if (!Q.length) throw new Error("questions illisibles");
        cand.questionsEntretien = Q;
      } else {
        if (!v || (!v.nom && !v.activite)) throw new Error("fiche société illisible");
        if (!["direct", "prestataire"].includes(v.mode)) delete v.mode;
        const fiche = { ...v, nom: v.nom || c.entreprise, origine: "Fiche rédigée par Claude de mémoire, sans recherche web", date: today() };
        await sb.from("docs").upsert({ owner, path: "societes/" + sid, col: "societes", data: fiche, updated_at: new Date().toISOString() });
      }
      if (d.type !== "societe") { cand.updatedAt = new Date().toISOString(); await sb.from("docs").upsert({ owner, path: "candidatures/" + d.cand, col: "candidatures", data: cand, updated_at: cand.updatedAt }); }
      await marquer(d.id, { statut: "fait", faitLe: new Date().toISOString() }); faites++;
      if (d.type === "prepa") await sb.from("push_queue").upsert({ user_id: owner, app: "jobello", key: "prepa:" + d.cand + ":" + today(), kind: "mails", send_at: new Date().toISOString(), title: `Ta préparation pour ${c.entreprise || "ton entretien"} est prête`, body: "Pitch, questions probables avec les réponses, questions à poser : tout est sur la fiche.", url: "./?ouvrir=" + d.cand }, { onConflict: "user_id,app,key", ignoreDuplicates: true }).then(() => {}, () => {});
    } catch (e) {
      console.error("ia", d.type, ":", e.message);
      await marquer(d.id, { statut: "erreur", raison: String(e.message).slice(0, 120), faitLe: new Date().toISOString() }).catch(() => {});
    }
  }
  const c = +Object.entries(usage).reduce((n, [m, j]) => n + cout(j, m), 0).toFixed(4);
  if (c > 0) await cp.from("envois").insert({ owner, cand_id: "ia", fin: new Date().toISOString(), resultat: "ia", raison: `${faites} préparations`, modele: FORT, jetons: usage, cout_usd: c });
  return { faites, coutUsd: c };
}

/** Toutes les personnes qui ont un pass (ou la bêta) en cours. */
export async function iaTous(sb, cp, client = new Anthropic()) {
  const { data } = await cp.from("abonnes").select("owner");
  const out = [];
  for (const a of data || []) {
    const { data: actif } = await cp.rpc("abonne_actif", { p_owner: a.owner });
    if (!actif) continue;
    try { const r = await iaPour(sb, cp, a.owner, client); if (r.faites) out.push({ owner: a.owner.slice(0, 8), ...r }); } catch (e) { console.error("ia", a.owner.slice(0, 8), e.message); }
    try { const r = await contactsPour(sb, cp, a.owner, client); if (r.faites) out.push({ owner: a.owner.slice(0, 8), contacts: r.faites, coutUsd: r.coutUsd }); } catch (e) { console.error("contact", a.owner.slice(0, 8), e.message); }
  }
  return out;
}
