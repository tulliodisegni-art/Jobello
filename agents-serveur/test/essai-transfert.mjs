// Essai sans réseau : réception des mails transférés depuis Gmail (SMTP local), confirmation du transfert, adresse par personne.
import assert from "node:assert/strict";
import net from "node:net";
process.env.COACHPLUS_CLE = "cle-essai";
process.env.RECEPTION_ATTENTE_MS = "999999";
const G = await import("../src/gmail.mjs");
const { demarrerReception, confirmationGmail, versMail } = await import("../src/reception.mjs");
const { simpleParser } = await import("mailparser");

const OWNER = "11111111-2222-3333-4444-555555555555";
const adresse = G.adresseTransfert(OWNER);
assert.match(adresse, /^j[0-9a-f]{12}@suivi\.officinadisegni\.fr$/);
assert.equal(G.adresseTransfert(OWNER), adresse, "toujours la même adresse pour la même personne");
assert.notEqual(G.adresseTransfert("autre"), adresse);
assert.equal(G.LECTURE_DIRECTE, false, "pas de lecture directe de la boîte (gmail.readonly) sauf GMAIL_LECTURE=1");

// fausse base : une ligne gmail
const ligne = { owner: OWNER, email: "lea@gmail.com", adresse, transfert: {}, traites: [], erreur: null };
const cp = {
  from: () => { let f = []; const b = { select: () => b, eq: (k, v) => (f.push([k, v]), b), maybeSingle: async () => ({ data: f.every(([k, v]) => ligne[k] === v) ? { ...ligne } : null }),
    update: (v) => ({ eq: async () => { Object.assign(ligne, v); return {}; } }) }; return b; },
  rpc: async () => ({ data: true }),
};
const { serveur, enAttente, vider } = demarrerReception({ sb: { from: () => { const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ data: null }), then: (ok) => Promise.resolve({ data: [] }).then(ok) }; return b; } }, cp, port: 0, client: { messages: { create: async () => ({ content: [{ type: "tool_use", input: { recrutement: [] } }], usage: {} }) } } });
await new Promise((r) => setTimeout(r, 300));
const port = serveur.server.address().port;

function smtp(lignes) {
  return new Promise((ok, ko) => {
    const s = net.connect(port, "127.0.0.1"), rep = []; let i = 0, tampon = "";
    s.on("data", (d) => {
      tampon += d.toString();
      while (/\r\n/.test(tampon)) {
        const l = tampon.slice(0, tampon.indexOf("\r\n")); tampon = tampon.slice(tampon.indexOf("\r\n") + 2);
        if (/^\d{3}-/.test(l)) continue;
        rep.push(l);
        if (i < lignes.length) s.write(lignes[i++] + "\r\n"); else { s.end(); ok(rep); }
      }
    });
    s.on("error", ko);
  });
}
const mail = (de, objet, texte, id) => [`From: ${de}`, `To: lea@gmail.com`, `Subject: ${objet}`, `Message-ID: <${id}@exemple>`, "Date: Tue, 22 Dec 2026 09:00:00 +0100", "Content-Type: text/plain; charset=utf-8", "", texte, "."].join("\r\n");

// adresse inconnue : refusée
let r = await smtp(["EHLO google.com", "MAIL FROM:<x@gmail.com>", "RCPT TO:<inconnu@suivi.officinadisegni.fr>", "QUIT"]);
assert.match(r[3], /^550/);
r = await smtp(["EHLO google.com", "MAIL FROM:<x@gmail.com>", "RCPT TO:<qui@autre-domaine.fr>", "QUIT"]);
assert.match(r[3], /^550/);
console.log("✓ Adresse inconnue ou autre domaine refusés (jamais de relais)");

// confirmation Gmail : code gardé
const conf = ["From: Gmail Team <forwarding-noreply@google.com>", "To: " + adresse, "Subject: (#123456789) Gmail Forwarding Confirmation", "Content-Type: text/plain", "",
  "lea@gmail.com has requested to automatically forward mail to your email address " + adresse + ".", "Confirmation code: 123456789", "."].join("\r\n");
r = await smtp(["EHLO google.com", "MAIL FROM:<forwarding-noreply@google.com>", `RCPT TO:<${adresse}>`, "DATA", conf, "QUIT"]);
assert.match(r[4], /^354/); assert.match(r[5], /^250/);
await new Promise((x) => setTimeout(x, 100));
assert.equal(ligne.transfert.code, "123456789");
console.log("✓ Confirmation du transfert Gmail : code gardé pour l'appli");

// un mail de recruteur transféré : mis en attente puis traité
r = await smtp(["EHLO google.com", "MAIL FROM:<lea@gmail.com>", `RCPT TO:<${adresse.toUpperCase()}>`, "DATA", mail("Paul RH <paul@acme.fr>", "Entretien", "Bonjour Léa, êtes-vous disponible mardi ?", "m1"), "QUIT"]);
assert.match(r[5], /^250/);
await new Promise((x) => setTimeout(x, 100));
const lot = enAttente.get(OWNER); assert.equal(lot.mails.length, 1);
assert.equal(lot.mails[0].adresse, "paul@acme.fr"); assert.equal(lot.mails[0].boite, "lea@gmail.com"); assert.match(lot.mails[0].texte, /mardi/);
assert.equal(lot.mails[0].thread, ""); assert.equal(lot.mails[0].messageId, "<m1@exemple>");
clearTimeout(lot.minuterie); await vider(OWNER);
assert.equal(ligne.transfert.confirme, true); assert.equal(ligne.transfert.recus, 1); assert.ok(ligne.traites.includes(lot.mails[0].id));
console.log("✓ Mail transféré reçu, rangé avec la bonne personne, jamais lu deux fois");

// fonctions pures
const m = await simpleParser(Buffer.from(["From: forwarding-noreply@google.com", "Subject: x", "", "Code de confirmation : 987654321", "https://mail-settings.google.com/mail/vf-%5Babc%5D-xyz"].join("\r\n")));
assert.deepEqual(confirmationGmail(m), { code: "987654321", lien: "https://mail-settings.google.com/mail/vf-%5Babc%5D-xyz", pour: "" });
assert.equal(confirmationGmail(await simpleParser(Buffer.from("From: paul@acme.fr\r\n\r\nCode 123456789"))), null);
const v = versMail(await simpleParser(Buffer.from("From: a@b.fr\r\nSubject: s\r\nContent-Type: text/html\r\n\r\n<p>Bonjour</p>")), Buffer.from("x"), "lea@gmail.com");
assert.equal(v.texte, "Bonjour");
serveur.close();
console.log("✓ Transfert : tous les essais sont passés");
process.exit(0);
