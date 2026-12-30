// PDF du CV adapté et de la lettre, fabriqués SUR LE SERVEUR (21/12/2026) : la candidature part même téléphone fermé.
// On ouvre la page de l'appli Jobolino dans Chromium (sans se connecter) et on appelle SON code de mise en page
// (buildPdf, drawCV, drawLetter, modèles de CV, photo) : le PDF est exactement celui que l'appli aurait fait.
// La photo du CV est lue dans le stockage « fichiers » de la personne et passée à la page.
// Les PDF sont rangés dans fichiers/<owner>/envois/<candidature>-cv.pdf (et -lettre.pdf), avec un lien de 14 jours,
// comme le fait postuler.js dans l'appli.

import { jobelloDurees, dureesAJour } from "./durees.mjs";

const appliUrl = () => process.env.APPLI_URL || "https://tulliodisegni-art.github.io/Jobello/index.html";

/** Ouvre une page de l'appli prête à fabriquer des PDF. À fermer avec page.close(). */
export async function pageAppli(browser) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 1000 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  // pas de connexion, pas de base, pas de mesure d'audience : la page ne sert qu'à mettre en page,
  // seuls les fichiers de l'appli elle-même se chargent
  const hote = new URL(appliUrl()).host;
  await page.route("**/*", (r) => { let h = ""; try { h = new URL(r.request().url()).host; } catch {} return h === hote || r.request().url().startsWith("data:") ? r.continue() : r.abort(); });
  await page.goto(appliUrl(), { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => typeof buildPdf === "function" && typeof docFileName === "function" && typeof state === "object", null, { timeout: 30000 });
  return page;
}

async function photoDe(sb, owner, profil) {
  const id = profil && profil.photoAssetId; if (!id) return null;
  // jamais de « ../ » ni de sous-dossier : la clé du serveur lit tout le stockage, la photo doit rester dans le dossier de ce compte
  if (!/^[\w-]{1,120}$/.test(String(id))) return null;
  try {
    const { data, error } = await sb.storage.from("fichiers").download(owner + "/" + id);
    if (error || !data) return null;
    const buf = Buffer.from(await data.arrayBuffer()), type = data.type || "image/jpeg";
    return { id, url: `data:${type};base64,${buf.toString("base64")}`, fmt: /png/i.test(type) ? "PNG" : "JPEG" };
  } catch { return null; }
}

/**
 * La consigne d'envoi, écrite par le code de l'appli (chromePrompt, comme confier() dans coachplus.js).
 * @param cand     données de la candidature (avec son id)
 * @param tousDocs [{ id, ...data }] les documents utiles (CV de base, CV adapté, lettre)
 */
export async function consigneAppli(page, profil, cand, tousDocs) {
  return page.evaluate(({ profil, cand, tousDocs }) => {
    state.profil = profil; state.docs = tousDocs; state.cands = [cand];
    return chromePrompt(cand, false);
  }, { profil, cand, tousDocs });
}

/**
 * Fabrique les PDF d'une candidature et les range dans le stockage.
 * @param page   page ouverte par pageAppli
 * @param docs   [["cv", docData], ["lettre", docData]]
 * @returns [{ type, nom, url }] (même forme que envoi.fichiers de l'appli)
 */
export async function pdfCandidature(page, sb, owner, profil, candId, docs) {
  const photo = await photoDe(sb, owner, profil);
  // CV en 2 colonnes : le PDF d'origine est repris tel quel dans le stockage, jamais refabriqué depuis le texte lu
  const origine = {};
  for (const [type, d] of docs) {
    if (!(type === "cv" && d.colonnes && d.assetId && !d.pdfGenere && d.pdfAJour !== false)) continue;
    if (!/^[\w-]{1,120}$/.test(String(d.assetId))) throw new Error("PDF d'origine du CV : identifiant refusé");
    const { data, error } = await sb.storage.from("fichiers").download(owner + "/" + d.assetId);
    if (error || !data) throw new Error("PDF d'origine du CV introuvable");
    origine[type] = Buffer.from(await data.arrayBuffer()).toString("base64");
  }
  const faits = await page.evaluate(async ({ profil, photo, docs, origine }) => {
    state.profil = profil;
    try { cvPhoto.c = photo ? { id: photo.id, img: { url: photo.url, fmt: photo.fmt } } : null; } catch {}
    const out = [];
    for (const [type, d] of docs) {
      if (origine[type]) { out.push({ type, nom: docFileName(d), b64: origine[type] }); continue; }
      const blob = await buildPdf(d);
      const b64 = await new Promise((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1]); fr.onerror = ko; fr.readAsDataURL(blob); });
      out.push({ type, nom: docFileName(d), b64 });
    }
    return out;
  }, { profil, photo, docs, origine });
  const fichiers = [];
  for (const f of faits) {
    const chemin = `${owner}/envois/${candId}-${f.type}.pdf`;
    const { error } = await sb.storage.from("fichiers").upload(chemin, Buffer.from(f.b64, "base64"), { upsert: true, contentType: "application/pdf" });
    if (error) throw new Error("rangement du PDF : " + error.message);
    const { data, error: e2 } = await sb.storage.from("fichiers").createSignedUrl(chemin, 14 * 86400);
    if (e2) throw new Error("lien du PDF : " + e2.message);
    fichiers.push({ type: f.type, nom: f.nom, url: data.signedUrl });
  }
  return fichiers;
}

/**
 * Juste avant qu'un agent joigne les PDF d'une candidature : si une durée écrite dans le CV ou la lettre a avancé depuis,
 * le texte est enregistré (ancien gardé) et ces PDF-là sont refaits. Rien ne change : aucun navigateur n'est lancé.
 * Jamais bloquant : au moindre souci, les fichiers existants partent et c'est noté au journal.
 * @param c      données de la candidature
 * @param lancer () => navigateur (lancerChromium)
 * @returns la liste des fichiers à joindre (envoi.fichiers, à jour si possible)
 */
export async function fichiersAJour({ sb, owner, candId, c, lancer, maintenant = new Date() }) {
  const existants = c.envoi?.fichiers || [];
  if (c.statut !== "a_envoyer" || !existants.some((f) => f.url)) return existants;
  let browser = null;
  try {
    const lire = async (path) => {
      const { data, error } = await sb.from("docs").select("data").eq("owner", owner).eq("path", path).maybeSingle();
      if (error) throw new Error("lecture : " + error.message);
      return data ? data.data : null;
    };
    const cvId = c.cvAdapte || c.cv, cv = cvId ? await lire("documents/" + cvId) : null, lettre = c.lettre ? await lire("documents/" + c.lettre) : null;
    const jour = `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, "0")}-${String(maintenant.getDate()).padStart(2, "0")}`;
    const refaire = [];
    for (const [type, id, d] of [["cv", cvId, cv], ["lettre", c.lettre, lettre]]) {
      if (!d || !existants.some((f) => f.type === type)) continue;
      if (type === "cv" && d.colonnes && d.assetId && !d.pdfGenere && d.pdfAJour !== false) continue; // le PDF d'origine part
      const contenu = dureesAJour(d.contenu || "", { maintenant, cvTexte: type === "cv" ? d.contenu || "" : cv?.contenu || "", redigeLe: jobelloDurees.redigeLe(d) });
      // texte déjà recalculé par l'appli, mais PDF pas encore refaits
      if (contenu === (d.contenu || "") && !(d.dureesMaj && c.envoi.fichiersLe && d.dureesMaj > c.envoi.fichiersLe)) continue;
      refaire.push({ type, id, d, contenu });
    }
    if (!refaire.length) return existants;
    // un document déjà parti avec une autre candidature n'est jamais modifié
    const { data: autres, error } = await sb.from("docs").select("data").eq("owner", owner).eq("col", "candidatures");
    if (error) throw new Error("lecture : " + error.message);
    const parti = (id) => (autres || []).some((x) => x.data && x.data.statut !== "a_envoyer" && [x.data.cv, x.data.cvAdapte, x.data.lettre].includes(id));
    const docs = [];
    for (const { type, id, d, contenu } of refaire) {
      if ((type === "lettre" || d.adapte) && parti(id)) continue; // le CV de base sert aux suivantes : il avance
      let data = { ...d, contenu };
      if (contenu !== (d.contenu || "")) {
        data = { ...data, dureesLe: jour, dureesMaj: maintenant.toISOString(), ...(d.versionPrecedente ? {} : { versionPrecedente: { contenu: d.contenu || "", date: String(d.updatedAt || d.createdAt || "").slice(0, 10) } }),
          ...(d.pdfGenere && d.assetId ? { pdfAJour: false } : d.assetId ? { dureesPerimees: true } : {}) };
        const { error: e2 } = await sb.from("docs").update({ data, updated_at: maintenant.toISOString() }).eq("owner", owner).eq("path", "documents/" + id);
        if (e2) throw new Error("écriture : " + e2.message);
      }
      docs.push([type, { ...data, id }]);
    }
    if (!docs.length) return existants;
    browser = await lancer();
    const neufs = await pdfCandidature(await pageAppli(browser), sb, owner, (await lire("profil/main")) || {}, candId, docs);
    return existants.map((f) => neufs.find((n) => n.type === f.type) || f);
  } catch (e) { console.error("durées :", candId, "PDF pas refaits, les fichiers existants partent :", e.message); return existants; }
  finally { await browser?.close().catch(() => {}); }
}
