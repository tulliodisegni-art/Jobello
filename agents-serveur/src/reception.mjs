// Réception des mails transférés (22/12/2026, choix de Tullio « Sans audit : envoi + transfert »).
// Chaque personne a SA propre adresse Jobolino (adresseTransfert : j<code>@suivi.officinadisegni.fr). Elle règle une fois dans
// Gmail le transfert de ses mails vers cette adresse ; le serveur les reçoit ici (SMTP, port 25), garde seulement ceux des
// recruteurs et fait exactement comme avec la lecture directe : fiche à jour, réponse préparée (ou envoyée si la case
// « Répondre tout seul » est cochée). Les autres mails ne sont ni gardés ni lus au-delà du tri.
// Le mail de confirmation de Gmail (« … souhaite transférer ses e-mails ») arrive aussi ici : le serveur confirme tout seul et
// garde le code, que l'appli montre au cas où Gmail le demande.
import crypto from "node:crypto";
import { SMTPServer } from "smtp-server";
import { simpleParser } from "mailparser";
import Anthropic from "@anthropic-ai/sdk";
import { accesMails } from "./proprio.mjs";
import { estDemo } from "./demo.mjs";
import { DOMAINE_RECEPTION, traiterMails, prevenirPasLu, envoyerValides, boite, acces, _pourEssais } from "./gmail.mjs";

const { sansHtml } = _pourEssais;
const TAILLE_MAX = 15e6;
const REPRISES = [2, 10, 30, 60, 120, 240].map((m) => m * 60e3);   // mail pas lu (Claude ou base en panne) : relu un peu plus tard
const ATTENTE_MS = +(process.env.RECEPTION_ATTENTE_MS || 15000);   // on regroupe les mails qui arrivent ensemble

/** Le mail de confirmation de Gmail : code et lien. */
export function confirmationGmail(m) {
  const de = (m.from?.value?.[0]?.address || "").toLowerCase();
  if (!/^forwarding-noreply@google\.com$/.test(de)) return null;
  const t = m.text || sansHtml(m.html || "");
  const code = (t.match(/(?:confirmation code|code de confirmation)\s*:?\s*(\d{6,12})/i) || t.match(/\b(\d{9})\b/) || [])[1] || "";
  const lien = (t.match(/https:\/\/mail-settings\.google\.com\/mail\/vf-[^\s)>"]+/) || t.match(/https:\/\/mail\.google\.com\/mail\/vf-[^\s)>"]+/) || [])[0] || "";
  const pour = (t.match(/([^\s@<>()"]+@gmail\.com)/i) || [])[1] || "";
  return { code, lien, pour };
}

/** Le mail reçu, dans la forme que traiterMails attend. */
export function versMail(m, brut, boiteEmail) {
  const messageId = m.messageId || "";
  const id = "f" + crypto.createHash("sha256").update(messageId || brut).digest("hex").slice(0, 16);
  const de = m.from?.text || "", a = m.from?.value?.[0] || {};
  return { id, thread: "", boite: boiteEmail || "", de, adresse: (a.address || "").trim(), nom: (a.name || "").trim(), objet: m.subject || "",
    date: (m.date || new Date()).toUTCString(), messageId, html: m.html || "", texte: String(m.text || sansHtml(m.html || "") || "").trim() };
}

// Clic sur le lien de confirmation de Gmail (la page demande de cliquer « Confirmer » : on envoie son formulaire)
async function confirmer(lien) {
  try {
    const r = await fetch(lien, { redirect: "follow" }); const h = await r.text();
    const f = h.match(/<form[^>]*action="([^"]+)"[^>]*>([\s\S]*?)<\/form>/i);
    if (!f) return false;   // pas de formulaire : on ne sait pas si c'est confirmé (Google demande souvent d'être connecté)
    const champs = new URLSearchParams();
    for (const i of f[2].matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"[^>]*>/gi)) champs.append(i[1], i[2].replace(/&amp;/g, "&"));
    const action = new URL(f[1].replace(/&amp;/g, "&"), r.url).toString();
    if (!/^https:\/\/(mail-settings|mail)\.google\.com\//.test(action)) return false;
    const r2 = await fetch(action, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: champs });
    if (!r2.ok) return false;
    const fin = await r2.text();
    return /(peut maintenant transférer|can now forward|a bien été confirmé|has been confirmed)/i.test(fin) && !/<form/i.test(fin);
  } catch (e) { console.error("transfert confirmation :", e.message); return false; }
}

/**
 * Démarre la réception. occupe(true|false) prévient le serveur pour qu'il ne s'éteigne pas pendant le travail.
 */
export function demarrerReception({ sb, cp, port = +(process.env.SMTP_PORT || 2525), client = new Anthropic(), occupe = () => {} }) {
  const enAttente = new Map();   // owner -> { mails: [], minuterie }
  const trouver = async (adresse) => {
    const a = String(adresse || "").toLowerCase().trim();
    if (!a.endsWith("@" + DOMAINE_RECEPTION)) return null;
    const { data } = await cp.from("gmail").select("*").eq("adresse", a).maybeSingle();
    return data || null;
  };
  /* Chaque mail pas lu a SA propre échéance : les autres mails qui arrivent entre-temps ne consomment pas ses reprises. */
  const aRevoir = new Map();   // mail → { owner, minuterie }
  const reprendre = (mail) => {
    const x = aRevoir.get(mail); if (!x) return; aRevoir.delete(mail); clearTimeout(x.minuterie); occupe(false);
    const lot = enAttente.get(x.owner) || { mails: [] }; lot.mails.push(mail); enAttente.set(x.owner, lot);
    return vider(x.owner);
  };
  const remettre = async (owner, mails) => {
    for (const m of mails) {
      m.essais = (m.essais || 0) + 1;
      if (m.essais > REPRISES.length) { await prevenirPasLu(sb, owner, m).catch((e) => console.error("transfert, mail pas lu :", e.message)); continue; }
      occupe(true); aRevoir.set(m, { owner, minuterie: setTimeout(() => reprendre(m), REPRISES[m.essais - 1]) });
    }
  };
  const vider = async (owner) => {
    const lot = enAttente.get(owner); enAttente.delete(owner);
    if (!lot || !lot.mails.length) return;
    clearTimeout(lot.minuterie);
    let aRelire = lot.mails;   // tant que rien n'est lu, une erreur les remet tous en attente
    occupe(true);
    try {
      const { data: g, error } = await cp.from("gmail").select("*").eq("owner", owner).maybeSingle();
      if (error) throw error;   // base muette : les mails sont gardés
      if (!g) { aRelire = []; return; }
      const deja = new Set(g.traites || []);
      const mails = lot.mails.filter((m) => !deja.has(m.id));
      const t = { ...(g.transfert || {}), confirme: true, dernier: new Date().toISOString(), recus: ((g.transfert || {}).recus || 0) + mails.length };
      aRelire = mails;
      await cp.from("gmail").update({ transfert: t, maj: new Date().toISOString() }).eq("owner", owner);
      if (!mails.length) return;
      const qui = await accesMails(cp, owner, { recu: true });   // abonné, ou mails ouverts à tous ; jamais Tullio sans proprio_par_appli
      if (!qui) { aRelire = []; return; }
      const r = await traiterMails(sb, cp, g, client, mails, qui);
      // 31/12/2026 (tour 9) : « traité » une fois lu, pas avant : une panne perdait la réponse du recruteur
      aRelire = mails.filter((m) => (r.aReprendre || []).includes(m.id));
      const lus = mails.filter((m) => !aRelire.includes(m)).map((m) => m.id);
      if (lus.length) {
        const { data: apres } = await cp.from("gmail").select("traites").eq("owner", owner).maybeSingle();
        await cp.from("gmail").update({ traites: [...lus, ...(apres?.traites || g.traites || [])].slice(0, 400) }).eq("owner", owner);
      }
      if (r.auto && g.jeton && !g.erreur && (await estDemo(sb, owner)) === false) { const gm = boite(await acces(cp, g), false); await envoyerValides(sb, cp, g, gm, qui); }
      console.log("transfert", owner.slice(0, 8), ":", JSON.stringify(r));
    } catch (e) { console.error("transfert", owner.slice(0, 8), ":", e.message); aRelire = aRelire.filter((m) => !m.fait); }
    finally { await remettre(owner, aRelire); occupe(false); }
  };

  const serveur = new SMTPServer({
    name: "mx." + DOMAINE_RECEPTION.split(".").slice(1).join("."),
    banner: "Jobolino",
    authOptional: true, disabledCommands: ["AUTH"], size: TAILLE_MAX, logger: false,
    async onRcptTo(adresse, session, fait) {
      try {
        const g = await trouver(adresse.address);
        if (!g) return fait(Object.assign(new Error("Adresse inconnue"), { responseCode: 550 }));
        (session.owners ||= new Map()).set(g.owner, g.email);
        fait();
      } catch { fait(Object.assign(new Error("Réessayez plus tard"), { responseCode: 451 })); }
    },
    onData(flux, session, fait) {
      const morceaux = []; let n = 0;
      flux.on("data", (b) => { n += b.length; if (n <= TAILLE_MAX) morceaux.push(b); });
      flux.on("end", async () => {
        if (flux.sizeExceeded || n > TAILLE_MAX) return fait(Object.assign(new Error("Message trop gros"), { responseCode: 552 }));
        const brut = Buffer.concat(morceaux);
        try {
          const m = await simpleParser(brut, { skipImageLinks: true, skipTextToHtml: true });
          for (const [owner, email] of session.owners || []) {
            const conf = confirmationGmail(m);
            if (conf) {
              const ok = conf.lien ? await confirmer(conf.lien) : false;
              const { data: g } = await cp.from("gmail").select("transfert").eq("owner", owner).maybeSingle();
              await cp.from("gmail").update({ transfert: { ...(g?.transfert || {}), code: conf.code, lien: conf.lien, codeLe: new Date().toISOString(), confirmeAuto: ok }, maj: new Date().toISOString() }).eq("owner", owner);
              console.log("transfert", owner.slice(0, 8), ": confirmation Gmail reçue", ok ? "(confirmée)" : "(code gardé)");
              continue;
            }
            const lot = enAttente.get(owner) || { mails: [] };
            lot.mails.push(versMail(m, brut, email));
            clearTimeout(lot.minuterie); lot.minuterie = setTimeout(() => vider(owner), ATTENTE_MS);
            enAttente.set(owner, lot); occupe(true); setTimeout(() => occupe(false), ATTENTE_MS + 1000);
          }
          fait();
        } catch (e) { console.error("réception :", e.message); fait(Object.assign(new Error("Réessayez plus tard"), { responseCode: 451 })); }
      });
    },
  });
  serveur.on("error", (e) => console.error("smtp :", e.message));
  serveur.listen(port, () => console.log("Réception des mails transférés sur le port", port));
  return { serveur, enAttente, vider, aRevoir, reprendre };
}
