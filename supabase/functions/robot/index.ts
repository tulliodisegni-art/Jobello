// Fonction Supabase « robot » : le robot d'envoi Jobolino (Coach+), 17/12/2026.
// L'extension Chrome Jobolino, sur l'ordinateur de l'abonné, ouvre chaque offre, décrit la page (champs, boutons)
// et demande ici quoi faire. Cette fonction garde la clé API Anthropic (jamais envoyée à l'extension ni à l'appli),
// vérifie l'abonnement et le compteur de candidatures, appelle Claude et note le coût de chaque appel.
//   - Navigation (remplir, cliquer, joindre) : Claude Sonnet 5.5, sans rien rédiger.
//   - Tout ce qui s'écrit (réponses libres du formulaire) : Claude Opus 5.5, mêmes règles que les lettres.
// Paiement : Stripe (Coach+ 20 / Coach+ 40 / recharge de 10), webhook sur ?webhook=stripe.
// « Verify JWT » est désactivé : la fonction vérifie elle-même le jeton de l'appli, celui de l'extension ou la signature Stripe.
// Tables et fonctions SQL : supabase/robot.sql.

const SB_URL = Deno.env.get("SUPABASE_URL") || "https://vvxkkqcmjrwytagbxdfg.supabase.co";
const SRV = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
// Adresses des services (changées seulement pour les essais en local)
const CLAUDE_URL = Deno.env.get("ROBOT_CLAUDE_URL") || "https://api.anthropic.com";
const STRIPE_URL = Deno.env.get("ROBOT_STRIPE_URL") || "https://api.stripe.com";
const PUB = "sb_publishable_A-kJQIoJXxdXmjHF8iM40g_RP6myhMo";
const PROPRIO = "36cd7f8d-6cb5-4dcc-8a44-b915f98212f2"; // Tullio
const SITE = "https://tulliodisegni-art.github.io/Jobello/";
const FN_URL = `${SB_URL}/functions/v1/robot`;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-robot", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

/* ---------- Formules (prix en centimes, budget d'IA = 60 % du prix, compté en dollars avec 1 $ = 0,90 €) ---------- */
const FORMULES: Record<string, { nom: string; prix: number; incluses: number; budget: number }> = {
  coach_plus_20: { nom: "Jobolino Coach+ 20", prix: 2990, incluses: 20, budget: 19.9 },
  coach_plus_40: { nom: "Jobolino Coach+ 40", prix: 4990, incluses: 40, budget: 33.2 },
  testeur: { nom: "Testeur", prix: 0, incluses: 10, budget: 10 },
};
const RECHARGE = { nom: "Jobolino : 10 candidatures en plus", prix: 1490, nombre: 10, budget: 9.9 };
const PAR_JOUR = 15;        // candidatures automatiques au plus par jour et par personne
const ETAPES_MAX = 45;      // étapes au plus pour une candidature
const NAV = "claude-sonnet-5-5", ECRIT = "claude-opus-5-5";
// $ par million de jetons : entrée, sortie, cache lu, cache écrit (5 min). Tarifs du 17/12/2026.
const PRIX: Record<string, number[]> = {
  "claude-sonnet-5-5": [2, 10, 0.1, 2.5], "claude-opus-5-5": [4, 20, 0.2, 5], "claude-sonnet-5": [2, 10, 0.2, 2.5],
  "claude-opus-5": [5, 25, 0.5, 6.25], "claude-opus-4-8": [5, 25, 0.5, 6.25],
};

/* ---------- Base ---------- */
const H = () => ({ apikey: SRV, Authorization: `Bearer ${SRV}`, "Content-Type": "application/json" });
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { ...init, headers: { ...H(), ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`${path.split("?")[0]} : ${r.status} ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const rpc = (fn: string, args: unknown = {}) => rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
const getDoc = async (owner: string, path: string) => ((await rest(`docs?owner=eq.${owner}&path=eq.${encodeURIComponent(path)}&select=data`)) || [])[0]?.data || null;
const setDoc = (owner: string, path: string, data: unknown) =>
  rest("docs?on_conflict=owner,path", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ owner, path, col: path.split("/").slice(0, -1).join("/"), data, updated_at: new Date().toISOString() }]) });
const config = async () => ((await rest("robot_config?id=eq.1&select=*")) || [])[0] || {};
const abonnement = async (owner: string) => ((await rest(`robot_abonnements?owner=eq.${owner}&select=*`)) || [])[0] || null;
async function majAbonnement(owner: string, patch: Record<string, unknown>) {
  await rest("robot_abonnements?on_conflict=owner", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ owner, ...patch, maj: new Date().toISOString() }]) });
}
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const debutMois = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString(); };
const jourParis = (d = new Date()) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d);
const plusJours = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hote = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

/* ---------- Qui appelle ? ---------- */
type Qui = { id: string; email: string; proprio: boolean };
async function viaAppli(req: Request): Promise<Qui | null> {
  const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tok || tok === PUB) return null;
  const r = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: PUB, Authorization: `Bearer ${tok}` } });
  if (!r.ok) return null;
  const u = await r.json();
  return u?.id ? { id: u.id, email: u.email || "", proprio: u.id === PROPRIO } : null;
}
async function viaExtension(req: Request): Promise<Qui | null> {
  const t = req.headers.get("x-robot") || "";
  if (!/^jbr_[0-9a-f]{48}$/.test(t)) return null;
  const e = await sha256(t);
  const r = ((await rest(`robot_jetons?empreinte=eq.${e}&select=owner`)) || [])[0];
  if (!r) return null;
  rest(`robot_jetons?owner=eq.${r.owner}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ vu: new Date().toISOString() }) }).catch(() => {});
  return { id: r.owner, email: "", proprio: r.owner === PROPRIO };
}

/* ---------- Droits : abonnement, compteur, budget ---------- */
async function droits(q: Qui) {
  const [c, a] = await Promise.all([config(), abonnement(q.id)]);
  const deb = a?.periode_debut || debutMois();
  const env = (await rest(`robot_envois?owner=eq.${q.id}&debut=gte.${encodeURIComponent(deb)}&select=statut,cout_usd,debut`)) || [];
  const utilisees = env.filter((e: any) => e.statut === "envoyee").length;
  const cout = env.reduce((s: number, e: any) => s + Number(e.cout_usd || 0), 0);
  const F = a && a.etat === "actif" ? FORMULES[a.formule] : null;
  // recharges = stock de candidatures achetées en plus, pris seulement quand le mois inclus est épuisé (voir fin())
  const incluses = F ? (a.incluses || F.incluses) : 0, recharges = a?.recharges || 0, prisesEnRecharge = Math.max(0, utilisees - incluses);
  const budget = (F ? F.budget : 0) + ((recharges + prisesEnRecharge) / RECHARGE.nombre) * RECHARGE.budget;
  const depuisHier = new Date(Date.now() - 864e5).toISOString();
  const aujourdhui = env.filter((e: any) => e.debut >= depuisHier && e.statut !== "test" && e.statut !== "test_fini").length;
  const reste = q.proprio ? 99 : Math.max(0, incluses - utilisees) + (a?.etat === "actif" ? recharges : 0);
  let pourquoi = "";
  if (!c.actif) pourquoi = "Le robot Jobolino est en pause pour l'instant.";
  else if (!c.anthropic_key) pourquoi = "Le robot n'est pas encore branché.";
  else if (!q.proprio && !F) pourquoi = a?.etat === "pause" ? "Ton abonnement est en pause." : a?.etat === "impaye" ? "Le dernier paiement n'est pas passé : mets ta carte à jour." : "Il faut un abonnement Coach+ pour l'envoi automatique.";
  else if (!q.proprio && reste <= 0) pourquoi = "Tu as utilisé toutes tes candidatures du mois. Prends une recharge de 10 pour continuer.";
  else if (!q.proprio && cout >= budget) pourquoi = "Le budget de ce mois est atteint : prends une recharge de 10 pour continuer.";
  else if (!q.proprio && aujourdhui >= PAR_JOUR) pourquoi = `Pas plus de ${PAR_JOUR} candidatures automatiques par jour : la suite part demain.`;
  return { c, a, utilisees, incluses, reste, cout, budget, aujourdhui, peut: !pourquoi, pourquoi, formule: a?.formule || "aucune", periode_fin: a?.periode_fin || null };
}
async function plafondAtteint(c: any) {
  const m = Number(await rpc("robot_cout_mois")) || 0;
  return m >= Number(c.plafond_mois_usd || 50);
}

/* ---------- Claude ---------- */
async function claude(cle: string, corps: Record<string, unknown>, usage: string, owner: string, envoi: number | null) {
  const r = await fetch(`${CLAUDE_URL}/v1/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": cle, "anthropic-version": "2026-10-21", "anthropic-beta": "server-side-fallback-2026-07-01" },
    body: JSON.stringify({ ...corps, fallbacks: "default" }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Claude ${r.status} : ${j?.error?.message || "erreur"}`);
  const u = j.usage || {}, p = PRIX[j.model] || PRIX[String(corps.model)] || PRIX[ECRIT];
  const cout = ((u.input_tokens || 0) * p[0] + (u.output_tokens || 0) * p[1] + (u.cache_read_input_tokens || 0) * p[2] + (u.cache_creation_input_tokens || 0) * p[3]) / 1e6;
  await rest("robot_usage", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify([{ owner, envoi, usage, modele: j.model || corps.model, entree: u.input_tokens || 0, sortie: u.output_tokens || 0, cache_lu: u.cache_read_input_tokens || 0, cache_ecrit: u.cache_creation_input_tokens || 0, cout_usd: cout }]) });
  const texte = (j.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim();
  return { texte, cout, refus: j.stop_reason === "refusal", coupe: j.stop_reason === "max_tokens" };
}

const REGLES_NAV = `Tu es le robot d'envoi de Jobolino. Tu postules à une offre d'emploi à la place d'un candidat, dans son propre navigateur Chrome, pendant qu'il n'est pas devant l'écran. À chaque étape tu reçois la page telle qu'elle est (champs et boutons numérotés [ref], extrait du texte) et le journal de ce que tu as déjà fait. Tu réponds par l'état et les prochaines actions (8 au plus).

Ce que tu fais :
- Sur l'annonce, clique sur le bouton pour postuler (« Postuler », « Apply », « Je postule »…). S'il y a le choix, préfère postuler sans compte, en candidature rapide ou en invité.
- Remplis chaque champ avec les informations du dossier du candidat, exactement comme elles sont écrites. Ne touche pas un champ déjà bien rempli.
- Joins le CV (fichier "cv") dans le champ du CV et la lettre (fichier "lettre") dans le champ de la lettre de motivation. Un seul champ de fichier sans précision : le CV.
- Champ de message ou de lettre en texte : colle le message de candidature ou la lettre du dossier, tels quels.
- Question ouverte (motivation, « pourquoi nous », expérience à décrire, toute réponse libre de plus d'une phrase) : action "ecrire" avec la question exacte dans "question". Un rédacteur écrit la réponse. N'écris jamais toi-même un texte libre.
- Questions courtes (disponibilité, préavis, prétentions, permis, mobilité, autorisation de travail, années d'expérience, comment avez-vous connu l'offre) : réponds avec le dossier. Si le dossier ne donne pas la réponse et que le champ est obligatoire, utilise "ecrire" pour qu'un rédacteur choisisse une réponse honnête et prudente. Si la question porte sur un diplôme, un permis ou un droit de travailler absent du dossier, bloque (blocage "main") en disant quelle information manque.
- Coche les cases obligatoires de consentement au traitement des données pour cette candidature. Ne coche jamais une newsletter, des offres commerciales ou une alerte e-mail.
- Quand tout ce qui est visible est rempli, clique sur le bouton qui passe à l'étape suivante ou qui envoie.
- Quand la page confirme que la candidature est partie (« merci », « candidature envoyée », « application submitted »…) : état "envoyee", sans action.

Quand tu t'arrêtes (état "bloque", sans action) :
- La page demande de créer un compte ou de choisir un mot de passe, sans autre moyen de postuler : blocage "compte".
- La page demande de se connecter (identifiant et mot de passe, ou code reçu par e-mail ou SMS) : blocage "connexion".
- CAPTCHA, « je ne suis pas un robot », vérification d'identité : blocage "main".
- L'offre n'existe plus ou est expirée : blocage "expiree".
- L'offre se postule seulement par e-mail (adresse affichée, pas de formulaire) : blocage "mail", avec l'adresse dans "raison".
- La même page revient après deux essais, ou tu ne comprends pas la page : blocage "main".
"raison" : une phrase en français simple, pour le candidat.

Jamais : payer, saisir un mot de passe, un code ou un numéro de carte, créer un compte, toucher à ses autres candidatures, cliquer sur une publicité.

Actions :
- remplir : ref d'un champ texte, "valeur" = texte à écrire.
- choisir : ref d'une liste déroulante, "valeur" = texte exact de l'option.
- cocher / decocher : ref d'une case à cocher ou d'un bouton radio.
- joindre : ref d'un champ de fichier, "fichier" = "cv" ou "lettre".
- cliquer : ref d'un bouton ou d'un lien. Après un "cliquer", plus aucune action : la page va changer.
- ecrire : ref du champ, "question" = la question exacte.
- attendre : la page charge encore.
Laisse vides les propriétés qui ne servent pas.`;

const REGLE_TEST = `\n\nMODE TEST : ne clique JAMAIS sur le bouton final qui envoie la candidature (« Envoyer », « Soumettre », « Submit », « Envoyer ma candidature »…). Quand il ne reste plus que ce clic, réponds l'état "pret", sans action.`;

const REGLES_ECRIT = `Tu écris, à la place du candidat, la réponse à une question d'un formulaire de candidature. Le recruteur la lira.
- À la première personne, dans la langue de la question.
- Ton humain et sobre, phrases simples et bien tournées, vocabulaire précis du métier du candidat. Pas de formules creuses, pas d'emphase, pas de tirets ni de listes, pas d'emoji.
- Seulement des faits présents dans le dossier : jamais une compétence, un diplôme ou une expérience qu'il n'a pas, et jamais la mention d'une compétence qui lui manque.
- Longueur : 2 à 5 phrases, sauf si la question appelle une réponse courte (un chiffre, oui ou non, une date) ou si une limite est donnée.
- Question fermée sans réponse dans le dossier : la réponse honnête la plus prudente (« À discuter » pour un salaire, « Dès que possible, selon mon préavis » pour une disponibilité).
Réponds uniquement par le texte à mettre dans le champ.`;

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["etat", "blocage", "raison", "actions"],
  properties: {
    etat: { type: "string", enum: ["continuer", "envoyee", "pret", "bloque"] },
    blocage: { type: "string", enum: ["", "compte", "connexion", "main", "expiree", "mail"] },
    raison: { type: "string" },
    actions: { type: "array", items: { type: "object", additionalProperties: false, required: ["type", "ref", "valeur", "fichier", "question"], properties: {
      type: { type: "string", enum: ["remplir", "choisir", "cocher", "decocher", "joindre", "cliquer", "ecrire", "attendre"] },
      ref: { type: "string" }, valeur: { type: "string" }, fichier: { type: "string", enum: ["", "cv", "lettre"] }, question: { type: "string" },
    } } },
  },
};

/* La page vue par l'extension, en texte court */
type Champ = { ref: string; type: string; label?: string; nom?: string; aide?: string; requis?: boolean; valeur?: string; options?: string[]; coche?: boolean; max?: number; accepte?: string };
type Page = { url: string; titre?: string; texte?: string; champs?: Champ[]; boutons?: { ref: string; texte: string }[]; captcha?: boolean; cadres?: number };
function pageEnTexte(p: Page, journal: string[]) {
  const coupe = (s: unknown, n: number) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
  const L = [`Adresse : ${coupe(p.url, 300)}`, `Titre : ${coupe(p.titre, 150)}`];
  if (p.captcha) L.push("Un CAPTCHA est visible sur la page.");
  L.push("", "Champs :");
  for (const c of (p.champs || []).slice(0, 80)) {
    const nom = coupe(c.label || c.nom || c.aide, 140) || "(sans libellé)";
    let l = `[${c.ref}] ${c.type} « ${nom} »${c.requis ? " *obligatoire" : ""}`;
    if (c.options?.length) l += ` options : ${c.options.slice(0, 40).map((o) => coupe(o, 60)).join(" | ")}`;
    if (c.type === "case" || c.type === "radio") l += c.coche ? " = cochée" : " = non cochée";
    else if (c.type === "fichier") l += c.valeur ? ` = ${coupe(c.valeur, 60)}` : " = vide" + (c.accepte ? ` (accepte ${coupe(c.accepte, 40)})` : "");
    else l += ` = ${JSON.stringify(coupe(c.valeur, 120))}`;
    if (c.max) l += ` (max ${c.max} caractères)`;
    L.push(l);
  }
  if (!(p.champs || []).length) L.push("(aucun champ visible)");
  L.push("", "Boutons et liens :");
  for (const b of (p.boutons || []).slice(0, 60)) L.push(`[${b.ref}] « ${coupe(b.texte, 80)} »`);
  L.push("", "Texte de la page (extrait) :", coupe(p.texte, 3500));
  L.push("", "Journal :", journal.length ? journal.slice(-14).map((j) => "- " + coupe(j, 200)).join("\n") : "- (début)");
  return L.join("\n");
}

/* ---------- Dossier d'une candidature (préparé par l'appli dans robot/consignes) ---------- */
async function dossierDe(owner: string, id: string) {
  const doc = await getDoc(owner, "robot/consignes");
  const it = (doc?.liste || []).find((x: any) => x.id === id);
  if (!it) return null;
  const F = (it.fichiers || []).filter((f: any) => f.url);
  const texte = [`Dossier du candidat pour cette candidature`, `Offre : ${it.poste || ""} chez ${it.entreprise || ""}${it.lien ? " (" + it.lien + ")" : ""}`,
    it.consigne || "", "", `Fichiers prêts : ${F.length ? F.map((f: any) => (f.type === "cv" ? "CV" : "lettre") + " « " + (f.nom || f.type) + " »").join(", ") : "aucun"}${F.some((f: any) => f.type === "lettre") ? "" : ". Pas de lettre en fichier : si une lettre est obligatoire, joins le CV et mets la lettre du dossier dans un champ texte s'il y en a un."}`].join("\n");
  return { it, texte, fichiers: F };
}

/* ---------- Actions de l'extension ---------- */
async function liste(q: Qui, test: boolean) {
  const d = await droits(q);
  // Chez Tullio, ses agents Claude envoient déjà : le robot ne sert chez lui qu'aux essais (jamais deux envois pour une offre)
  if (q.proprio && !test) return { liste: [], pourquoi: "Chez toi, tes agents Claude envoient déjà : le robot sert seulement aux essais (« Tester sans envoyer »)." };
  if (!d.peut && !(test && (q.proprio || d.a?.formule === "testeur") && d.c.actif && d.c.anthropic_key)) return { liste: [], pourquoi: d.pourquoi };
  const doc = await getDoc(q.id, "robot/consignes");
  const items = (doc?.liste || []).filter((x: any) => (test ? x.mode === "test" : x.mode !== "test") && x.lien && (x.fichiers || []).some((f: any) => f.url));
  const out = [];
  const max = test ? 10 : Math.min(d.reste, PAR_JOUR - d.aujourdhui);
  for (const it of items) {
    if (out.length >= max) break;
    if (!test) {
      const c = await getDoc(q.id, "candidatures/" + it.id);
      const e = c?.envoi;
      const coince = e?.statut === "en_cours" && e.agent === "robot Jobolino" && Date.now() - Date.parse(e.debut || 0) > 3600e3;
      if (!c || c.statut !== "a_envoyer" || !(e?.statut === "valide" || coince)) continue;
      if (/(^|\.)linkedin\.com$/i.test(hote(it.lien))) { // LinkedIn interdit les robots : on laisse l'abonné envoyer lui-même
        await setDoc(q.id, "candidatures/" + it.id, { ...c, envoi: { ...e, statut: "bloquee", action: "main", raison: "LinkedIn n'autorise pas les robots : envoie celle-ci toi-même, en une minute", fin: new Date().toISOString() } });
        continue;
      }
    }
    out.push({ id: it.id, entreprise: it.entreprise || "", poste: it.poste || "", url: it.reprise || it.lien, fichiers: it.fichiers.filter((f: any) => f.url) });
  }
  return { liste: out, reste: d.reste, pourquoi: out.length ? "" : d.pourquoi };
}

async function demarrer(q: Qui, id: string, test: boolean) {
  const d = await droits(q);
  const testOk = test && (q.proprio || d.a?.formule === "testeur") && d.c.actif && d.c.anthropic_key;
  if (!d.peut && !testOk) return { erreur: d.pourquoi };
  if (await plafondAtteint(d.c)) return { erreur: "Le plafond de dépense du mois est atteint : le robot reprend le mois prochain." };
  const dos = await dossierDe(q.id, id);
  if (!dos) return { erreur: "Dossier introuvable : ouvre Jobolino une fois pour le préparer." };
  if (!test && q.proprio) return { erreur: "Chez toi, le robot sert seulement aux essais." };
  if (!test) {
    const c = await getDoc(q.id, "candidatures/" + id);
    if (!c || c.statut !== "a_envoyer") return { erreur: "Cette candidature n'est plus à envoyer." };
    await setDoc(q.id, "candidatures/" + id, { ...c, envoi: { ...(c.envoi || {}), statut: "en_cours", agent: "robot Jobolino", debut: new Date().toISOString() } });
  }
  const [row] = await rest("robot_envois", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify([{ owner: q.id, candidature: id, statut: test ? "test" : "en_cours", site: hote(dos.it.lien) }]) });
  return { envoi: row.id, url: dos.it.reprise || dos.it.lien, fichiers: dos.fichiers };
}

async function etape(q: Qui, body: any) {
  const envoi = Number(body.envoi);
  const [e] = (await rest(`robot_envois?id=eq.${envoi}&owner=eq.${q.id}&select=*`)) || [];
  if (!e || !["en_cours", "test"].includes(e.statut)) return { erreur: "Envoi inconnu ou déjà fini." };
  const test = e.statut === "test";
  if (e.etapes >= ETAPES_MAX) return { etat: "bloque", blocage: "main", raison: "Le formulaire est trop long pour le robot : il reste à finir à la main.", actions: [] };
  const d = await droits(q);
  if (!test && !q.proprio && d.cout >= d.budget) return { etat: "bloque", blocage: "main", raison: "Budget du mois atteint : le robot s'arrête ici.", actions: [] };
  if (await plafondAtteint(d.c)) return { etat: "bloque", blocage: "main", raison: "Le robot fait une pause jusqu'au mois prochain.", actions: [] };
  if (!d.c.anthropic_key) return { erreur: "Robot non branché." };
  const dos = await dossierDe(q.id, e.candidature);
  if (!dos) return { erreur: "Dossier introuvable." };
  const page: Page = body.page || { url: "" };
  const journal: string[] = Array.isArray(body.journal) ? body.journal.map(String) : [];
  let cout = 0;
  const nav = await claude(d.c.anthropic_key, {
    model: NAV, max_tokens: 4000, thinking: { type: "adaptive" },
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    system: [{ type: "text", text: REGLES_NAV + (test ? REGLE_TEST : "") }, { type: "text", text: dos.texte, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: pageEnTexte(page, journal) }],
  }, "navigation", q.id, envoi);
  cout += nav.cout;
  let r: any;
  try { r = JSON.parse(nav.texte); } catch { r = { etat: "bloque", blocage: "main", raison: nav.refus ? "Le robot a refusé cette page." : "Le robot n'a pas compris la page.", actions: [] }; }
  const actions = [];
  const champ = (ref: string) => (page.champs || []).find((c) => c.ref === ref);
  for (const a of (r.actions || []).slice(0, 8)) {
    if (a.type !== "ecrire") { actions.push(a); continue; }
    const ch = champ(a.ref);
    const w = await claude(d.c.anthropic_key, {
      model: ECRIT, max_tokens: 8000, output_config: { effort: "medium" },
      system: [{ type: "text", text: REGLES_ECRIT }, { type: "text", text: dos.texte, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: `Question du formulaire : ${a.question || ch?.label || ""}\n${ch?.options?.length ? "Choix possibles : " + ch.options.join(" | ") + "\nRéponds par un de ces choix, tel quel.\n" : ""}${ch?.max ? `Limite : ${ch.max} caractères.\n` : ""}Site : ${hote(page.url)}\n\nExtrait de la page :\n${String(page.texte || "").slice(0, 1500)}` }],
    }, "ecriture", q.id, envoi);
    cout += w.cout;
    if (w.refus || !w.texte) { r = { etat: "bloque", blocage: "main", raison: "Une question du formulaire demande ta réponse.", actions: [] }; actions.length = 0; break; }
    actions.push({ type: ch?.options?.length ? "choisir" : "remplir", ref: a.ref, valeur: ch?.max ? w.texte.slice(0, ch.max) : w.texte, fichier: "", question: "" });
  }
  await rest(`robot_envois?id=eq.${envoi}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ etapes: e.etapes + 1, cout_usd: Number(e.cout_usd || 0) + cout }) });
  return { etat: r.etat, blocage: r.blocage || "", raison: r.raison || "", actions: r.etat === "continuer" ? actions : [] };
}

async function fin(q: Qui, body: any) {
  const envoi = Number(body.envoi);
  const [e] = (await rest(`robot_envois?id=eq.${envoi}&owner=eq.${q.id}&select=*`)) || [];
  if (!e) return { erreur: "Envoi inconnu." };
  const test = e.statut === "test" || e.statut === "test_fini";
  const statut = test ? "test_fini" : body.statut === "envoyee" ? "envoyee" : "bloquee";
  const raison = String(body.raison || "").slice(0, 300), page = String(body.page || "").slice(0, 500);
  await rest(`robot_envois?id=eq.${envoi}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ statut, fin: new Date().toISOString(), raison: raison || null, site: hote(page) || e.site }) });
  if (test) return { ok: true };
  const c = await getDoc(q.id, "candidatures/" + e.candidature);
  if (!c) return { ok: true };
  const now = new Date().toISOString();
  if (statut === "envoyee") {
    // Au-delà des candidatures incluses du mois, chaque envoi prend une recharge
    const dr = await droits(q);
    if (!q.proprio && dr.a && dr.utilisees > dr.incluses && (dr.a.recharges || 0) > 0) await majAbonnement(q.id, { recharges: dr.a.recharges - 1 });
    const d = jourParis();
    await setDoc(q.id, "candidatures/" + e.candidature, { ...c, statut: "envoyee", dateEnvoi: d, prochaineRelance: plusJours(d, 7),
      historique: [...(c.historique || []), { date: d, texte: `Candidature envoyée par le robot Jobolino${hote(page) ? " sur " + hote(page) : ""}` }],
      envoi: { ...(c.envoi || {}), statut: "envoyee", fin: now, via: "robot Jobolino", page } });
  } else {
    const action = ["compte", "connexion", "mail"].includes(body.blocage) ? body.blocage : "main";
    const R: Record<string, string> = { compte: "le site demande de créer un compte", connexion: "le site demande de te reconnecter", expiree: "l'offre n'est plus en ligne" };
    await setDoc(q.id, "candidatures/" + e.candidature, { ...c, envoi: { ...(c.envoi || {}), statut: "bloquee", action, raison: raison || R[body.blocage] || "le robot n'a pas pu finir", page, fin: now, via: "robot Jobolino" } });
  }
  return { ok: true };
}

/* ---------- Stripe ---------- */
const STRIPE_VERSION = "2024-06-20";
function form(o: Record<string, unknown>, pre = "", out: string[] = []) {
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    const key = pre ? `${pre}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => typeof x === "object" ? form(x as Record<string, unknown>, `${key}[${i}]`, out) : out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(x))}`));
    else if (typeof v === "object") form(v as Record<string, unknown>, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out.join("&");
}
async function stripe(cle: string, chemin: string, params?: Record<string, unknown>, methode = "POST") {
  const r = await fetch(`${STRIPE_URL}/v1/${chemin}${methode === "GET" && params ? "?" + form(params) : ""}`, {
    method: methode, headers: { Authorization: `Bearer ${cle}`, "Stripe-Version": STRIPE_VERSION, ...(methode === "GET" ? {} : { "Content-Type": "application/x-www-form-urlencoded" }) },
    body: methode === "GET" ? undefined : form(params || {}),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Stripe : ${j?.error?.message || r.status}`);
  return j;
}

// Une seule fois, par Tullio : crée les produits, les prix et le webhook dans son compte Stripe
async function installerStripe(q: Qui) {
  if (!q.proprio) return { erreur: "Réservé au propriétaire." };
  const c = await config();
  if (!c.stripe_key) return { erreur: "Colle d'abord ta clé secrète Stripe." };
  const prix: Record<string, string> = { ...(c.stripe_prix || {}) };
  for (const [k, f] of Object.entries({ coach_plus_20: FORMULES.coach_plus_20, coach_plus_40: FORMULES.coach_plus_40 })) {
    if (prix[k]) continue;
    const p = await stripe(c.stripe_key, "prices", { currency: "eur", unit_amount: f.prix, recurring: { interval: "month" }, product_data: { name: f.nom }, lookup_key: "jobolino_" + k, metadata: { formule: k } });
    prix[k] = p.id;
  }
  if (!prix.recharge) prix.recharge = (await stripe(c.stripe_key, "prices", { currency: "eur", unit_amount: RECHARGE.prix, product_data: { name: RECHARGE.nom }, lookup_key: "jobolino_recharge", metadata: { formule: "recharge" } })).id;
  let wid = c.stripe_webhook_id, secret = c.stripe_webhook_secret;
  if (!wid || !secret) {
    const w = await stripe(c.stripe_key, "webhook_endpoints", { url: `${FN_URL}?webhook=stripe`, api_version: STRIPE_VERSION, description: "Jobolino : abonnements Coach+",
      enabled_events: ["checkout.session.completed", "invoice.paid", "invoice.payment_failed", "customer.subscription.updated", "customer.subscription.deleted"] });
    wid = w.id; secret = w.secret;
  }
  await rest("robot_config?id=eq.1", { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ stripe_prix: prix, stripe_webhook_id: wid, stripe_webhook_secret: secret, maj: new Date().toISOString() }) });
  return { ok: true, test: /^(sk|rk)_test_/.test(c.stripe_key) };
}

async function paiement(q: Qui, body: any) {
  const c = await config();
  if (!c.stripe_key || !c.stripe_prix) return { erreur: "Les abonnements ne sont pas encore ouverts." };
  const a = await abonnement(q.id);
  const quoi = String(body.quoi || "");
  const retour = { success_url: `${SITE}?robot=merci`, cancel_url: `${SITE}?robot=annule` };
  const client = a?.stripe_customer ? { customer: a.stripe_customer } : { customer_email: q.email || undefined };
  if (quoi === "recharge") {
    if (!(a && a.etat === "actif" && FORMULES[a.formule] && a.formule !== "testeur")) return { erreur: "La recharge s'ajoute à un abonnement Coach+ actif." };
    const s = await stripe(c.stripe_key, "checkout/sessions", { mode: "payment", line_items: [{ price: c.stripe_prix.recharge, quantity: 1 }], ...retour, ...client,
      client_reference_id: q.id, locale: "fr", metadata: { owner: q.id, type: "recharge" }, ...(a?.stripe_customer ? {} : { customer_creation: "always" }) });
    return { url: s.url };
  }
  if (!FORMULES[quoi] || quoi === "testeur") return { erreur: "Formule inconnue." };
  // Déjà abonné : on change de palier sur l'abonnement en cours (au prorata)
  if (a?.stripe_subscription && ["actif", "pause", "impaye"].includes(a.etat)) {
    const sub = await stripe(c.stripe_key, `subscriptions/${a.stripe_subscription}`, undefined, "GET");
    await stripe(c.stripe_key, `subscriptions/${a.stripe_subscription}`, { items: [{ id: sub.items.data[0].id, price: c.stripe_prix[quoi] }], metadata: { owner: q.id, formule: quoi }, cancel_at_period_end: false, proration_behavior: "create_prorations" });
    return { ok: true, change: true };
  }
  const s = await stripe(c.stripe_key, "checkout/sessions", { mode: "subscription", line_items: [{ price: c.stripe_prix[quoi], quantity: 1 }], ...retour, ...client,
    client_reference_id: q.id, locale: "fr", allow_promotion_codes: true, metadata: { owner: q.id, type: "abonnement", formule: quoi },
    subscription_data: { metadata: { owner: q.id, formule: quoi } } });
  return { url: s.url };
}

async function gerer(q: Qui, body: any) {
  const c = await config(), a = await abonnement(q.id);
  if (!c.stripe_key || !a?.stripe_subscription) return { erreur: "Pas d'abonnement payant à gérer." };
  const quoi = String(body.quoi || "");
  if (quoi === "portail") return { url: (await stripe(c.stripe_key, "billing_portal/sessions", { customer: a.stripe_customer, return_url: SITE, locale: "fr" })).url };
  const P: Record<string, Record<string, unknown>> = {
    pause: { pause_collection: { behavior: "void" } }, reprendre: { pause_collection: "", cancel_at_period_end: false }, arreter: { cancel_at_period_end: true },
  };
  if (!P[quoi]) return { erreur: "Action inconnue." };
  const sub = await stripe(c.stripe_key, `subscriptions/${a.stripe_subscription}`, P[quoi]);
  await suivreAbonnement(c, sub);
  return { ok: true };
}

// L'état de l'abonnement Stripe recopié dans robot_abonnements
async function suivreAbonnement(c: any, sub: any, owner?: string) {
  const qui = owner || sub.metadata?.owner || ((await rest(`robot_abonnements?stripe_subscription=eq.${sub.id}&select=owner`)) || [])[0]?.owner;
  if (!qui) return;
  const priceId = sub.items?.data?.[0]?.price?.id;
  const formule = Object.entries(c.stripe_prix || {}).find(([, v]) => v === priceId)?.[0] || sub.metadata?.formule || "coach_plus_20";
  const etat = sub.status === "canceled" ? "arrete" : sub.pause_collection ? "pause" : ["past_due", "unpaid", "incomplete"].includes(sub.status) ? "impaye" : ["active", "trialing"].includes(sub.status) ? "actif" : "inactif";
  await majAbonnement(qui, { formule: FORMULES[formule] ? formule : "coach_plus_20", etat, incluses: FORMULES[formule]?.incluses || 20, stripe_customer: sub.customer, stripe_subscription: sub.id,
    fin_prevue: !!sub.cancel_at_period_end,
    ...(sub.current_period_start ? { periode_debut: new Date(sub.current_period_start * 1000).toISOString(), periode_fin: new Date(sub.current_period_end * 1000).toISOString() } : {}) });
}

async function webhook(req: Request) {
  const c = await config();
  const brut = await req.text();
  const sig = req.headers.get("stripe-signature") || "";
  const t = /t=(\d+)/.exec(sig)?.[1], v1s = [...sig.matchAll(/v1=([0-9a-f]+)/g)].map((m) => m[1]);
  if (!c.stripe_webhook_secret || !t || !v1s.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return json({ erreur: "signature" }, 400);
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(c.stripe_webhook_secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const attendu = hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${t}.${brut}`)));
  const egal = (a: string, b: string) => a.length === b.length && [...a].reduce((s, ch, i) => s | (ch.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
  if (!v1s.some((v) => egal(v, attendu))) return json({ erreur: "signature" }, 400);
  const ev = JSON.parse(brut), o = ev.data?.object || {};
  if (((await rest(`robot_stripe_evenements?id=eq.${encodeURIComponent(ev.id)}&select=id`)) || []).length) return json({ deja: true }); // déjà traité
  if (ev.type === "checkout.session.completed") {
    const owner = o.metadata?.owner || o.client_reference_id;
    if (owner && o.metadata?.type === "recharge" && o.payment_status === "paid") {
      const a = await abonnement(owner);
      await majAbonnement(owner, { recharges: (a?.recharges || 0) + RECHARGE.nombre, ...(o.customer && !a?.stripe_customer ? { stripe_customer: o.customer } : {}) });
    }
    if (owner && o.metadata?.type === "abonnement" && o.subscription) await suivreAbonnement(c, await stripe(c.stripe_key, `subscriptions/${o.subscription}`, undefined, "GET"), owner);
  }
  if (ev.type === "invoice.paid" && o.subscription) { // nouveau mois payé : la période (et donc le compteur) repart
    const a = ((await rest(`robot_abonnements?stripe_subscription=eq.${o.subscription}&select=owner`)) || [])[0];
    await suivreAbonnement(c, await stripe(c.stripe_key, `subscriptions/${o.subscription}`, undefined, "GET"), a?.owner);
  }
  if (ev.type === "invoice.payment_failed" && o.subscription) {
    const a = ((await rest(`robot_abonnements?stripe_subscription=eq.${o.subscription}&select=owner`)) || [])[0];
    if (a) await majAbonnement(a.owner, { etat: "impaye" });
  }
  if (ev.type === "customer.subscription.updated" || ev.type === "customer.subscription.deleted") await suivreAbonnement(c, o);
  await rest("robot_stripe_evenements?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify([{ id: ev.id }]) });
  return json({ ok: true });
}

/* ---------- Entrée ---------- */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (new URL(req.url).searchParams.get("webhook") === "stripe") return await webhook(req);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");
    // L'extension (jeton x-robot)
    if (["etat_robot", "liste", "demarrer", "etape", "fin", "delier"].includes(action)) {
      const q = await viaExtension(req);
      if (!q) return json({ erreur: "Extension non reliée : relie-la depuis Jobolino." }, 401);
      if (action === "etat_robot") { const d = await droits(q); return json({ peut: d.peut, pourquoi: d.pourquoi, reste: d.reste, formule: d.formule, proprio: q.proprio, testeur: d.a?.formule === "testeur" }); }
      if (action === "liste") return json(await liste(q, !!body.test));
      if (action === "demarrer") return json(await demarrer(q, String(body.candidature || ""), !!body.test));
      if (action === "etape") return json(await etape(q, body));
      if (action === "fin") return json(await fin(q, body));
      if (action === "delier") { await rest(`robot_jetons?owner=eq.${q.id}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }); return json({ ok: true }); }
    }
    // L'appli (jeton de connexion)
    const q = await viaAppli(req);
    if (!q) return json({ erreur: "Connecte-toi à Jobolino." }, 401);
    if (action === "paiement") return json(await paiement(q, body));
    if (action === "gerer") return json(await gerer(q, body));
    if (action === "installer_stripe") return json(await installerStripe(q));
    return json({ erreur: "Action inconnue." }, 400);
  } catch (e) {
    console.log("robot", String(e));
    return json({ erreur: String((e as Error).message || e) }, 500);
  }
});
