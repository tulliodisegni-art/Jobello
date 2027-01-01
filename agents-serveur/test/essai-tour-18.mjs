// Tour 18 (01/01/2027) : mail rangé sur la bonne candidature, entretien déplacé, date de décembre lue en janvier, métier du CV, sites sans robot.
import fs from "node:fs";
import assert from "node:assert/strict";
process.env.COACHPLUS_CLE="cle-essai";
const R=await import("../src/reponses.mjs"), G=await import("../src/gmail.mjs");
const hier=R.plusJours(R.today(),-1);
function base(cands){ const T={docs:[{owner:"u",path:"profil/main",col:"profil",data:{accordIA:{ok:true},email:"moi@gmail.com"}},...cands.map(c=>({owner:"u",path:"candidatures/"+c.id,col:"candidatures",data:c}))],gmail:[],envois:[],config:[],push_queue:[]};
 const from=t=>{const f=[];const q={select:()=>q,eq:(k,v)=>(f.push([k,v]),q),gte:()=>q,is:()=>q,or:()=>q,insert:async l=>(T[t].push(l),{error:null}),update:()=>q,upsert:async l=>{const i=T[t].findIndex(x=>x.path===l.path&&x.owner===l.owner);if(t==="docs"&&i>=0)T[t][i]=l;else T[t].push(l);return{error:null}},
 l:()=>(T[t]||[]).filter(l=>f.every(([k,v])=>l[k]===v)),maybeSingle:async()=>({data:q.l()[0]||null,error:null}),then:(a,b)=>Promise.resolve({data:q.l(),error:null}).then(a,b)};return q};
 return {T,db:{from,rpc:async()=>({data:null,error:null}),auth:{admin:{getUserById:async()=>({data:{user:{email:"moi@gmail.com"}}})}}}}; }
const ia=r=>({messages:{create:async a=>a.tools[0].name==="trier"?{usage:{},content:[{type:"tool_use",input:{recrutement:["m1"]}}]}:{usage:{},content:[{type:"tool_use",input:r}]}}});
const mk=(id,entreprise,poste)=>({id,entreprise,poste,statut:"envoyee",dateEnvoi:R.plusJours(R.today(),-8),prochaineRelance:hier,recruteur:{email:"rh@"+entreprise.toLowerCase().replace(/ /g,"")+".fr"},historique:[]});
const lancer = async (cands, r, mail) => { const { T, db } = base(cands); await G.traiterMails(db, db, { owner: "u" }, ia({ ...base0, ...r }), [{ id: "m1", thread: "", de: "x", nom: "RH", objet: "Votre candidature", texte: "Bonjour", date: "", messageId: "<1>", ...mail }]); return T.docs.filter((d) => d.col === "candidatures").map((d) => d.data); };
const base0={type:"refus",match:"",entreprise:"",poste:"",ville:"",resume:"non",conseil:"",reponse:"",salutation:"",objetMail:"",expediteur:"RH",emailExpediteur:"",dateEntretien:"",heureEntretien:"",typeEntretien:"",lienVisio:"",lieu:"",dateMail:"",lienOffre:"",refOffre:"",canal:"",plateforme:"",salaire:"",dateLimite:""};
let L = await lancer([mk("ey", "EY", "Auditeur")], { entreprise: "Disney" }, { adresse: "rh@disney.com" });
assert.equal(L[0].statut, "envoyee", "un refus de Disney ne touche pas EY");
L = await lancer([mk("atos", "Atos", "Chef de projet")], { entreprise: "Stratos" }, { adresse: "rh@stratos.fr" });
assert.equal(L[0].statut, "envoyee", "un refus de Stratos ne touche pas Atos");
L = await lancer([mk("s", "Groupe Safran", "Acheteur")], { entreprise: "Safran" }, { adresse: "rh@safran.fr" });
assert.equal(L[0].statut, "refus", "nom écrit en entier : même société"); assert.equal(L.length, 1);
console.log("✓ 1. Mail rangé sur la bonne société, mot entier");

const invite = { type: "entretien", entreprise: "Acme", dateEntretien: R.plusJours(R.today(), 5), heureEntretien: "10:00" };
L = await lancer([mk("a1", "Acme", "Vendeur"), mk("a2", "Acme", "Caissier")], invite, { adresse: "rh@acme.fr" });
assert.equal(L.length, 2, "pas de 3e fiche"); for (const c of L) { assert.equal(c.statut, "envoyee"); assert.equal(c.mails.length, 1); assert.ok(c.prochaineRelance > R.today(), "pas de relance juste après leur mail"); assert.match(c.mails[0].resume, /Entretien proposé le/); }
L = await lancer([mk("a1", "Acme", "Vendeur"), mk("a2", "Acme", "Caissier")], { ...invite, poste: "Caissier" }, { adresse: "rh@acme.fr" });
assert.deepEqual(L.map((c) => c.statut), ["envoyee", "entretien"], "le poste est dit : la bonne fiche");
L = await lancer([mk("a1", "Acme", "Vendeur"), { ...mk("a2", "Acme", "Caissier"), statut: "refus" }], invite, { adresse: "rh@acme.fr" });
assert.deepEqual(L.map((c) => c.statut), ["entretien", "refus"], "une seule encore ouverte");
console.log("✓ 2. Deux postes chez le même employeur : la personne choisit, rien n'est inventé");

const visio = { ...mk("b", "Beta", "Dev"), statut: "entretien", typeEntretien: "Visio Teams", lienVisio: "https://teams.microsoft.com/l/x" };
L = await lancer([visio], { type: "entretien", entreprise: "Beta", typeEntretien: "Sur place", lieu: "3 rue A, Lyon", dateEntretien: R.plusJours(R.today(), 3) }, { adresse: "rh@beta.fr" });
assert.equal(L[0].lienVisio, ""); assert.equal(L[0].lieuEntretien, "3 rue A, Lyon");
L = await lancer([visio], { type: "entretien", entreprise: "Beta", heureEntretien: "15:00", dateEntretien: R.plusJours(R.today(), 3) }, { adresse: "rh@beta.fr" });
assert.equal(L[0].lienVisio, visio.lienVisio, "heure changée seulement : le lien reste");
console.log("✓ 3. Visio devenue « sur place » : l'ancien lien s'en va");

const page = fs.readFileSync(new URL("../../index.html", import.meta.url), "utf8"), fn = (nom) => { const a = page.indexOf(`function ${nom}(`); return page.slice(a, page.indexOf("\n}\n", a) + 2); };
const rdv = new Function(fn("rdvDansTexte") + "; return rdvDansTexte;")(), jan = new Date(2027, 0, 1, 10, 0);
assert.deepEqual(rdv("Suite à notre échange du 18 décembre, entretien le jeudi 7 janvier à 14h", jan), { d: "2027-01-07", h: "14:00" });
assert.equal(rdv("rdv le 28 décembre annulé", jan), null);
assert.deepEqual(rdv("entretien le 15 juin à 9h", jan), { d: "2027-06-15", h: "09:00" });
console.log("✓ 4. « 18 décembre » écrit en janvier : l'année d'avant");

const acc = fs.readFileSync(new URL("../../accueil.js", import.meta.url), "utf8"), coupe = new Function("return " + acc.match(/r\.postes = \[casseTitre\(titre\.split\((\/.*\/i)\)\[0\]/)[1])();
for (const [t, v] of [["Magasinier cariste, 8 ans d'expérience", "Magasinier cariste"], ["Comptable (5 ans d'expérience)", "Comptable"], ["Développeur web 3 ans d'expérience", "Développeur web"], ["Chef de projet | Lyon", "Chef de projet"], ["Aide-soignante", "Aide-soignante"]]) assert.equal(t.split(coupe)[0].trim(), v);
console.log("✓ 5. CV : le métier visé sans les années d'expérience");

const rx = page.match(/^const SITES_SANS_ROBOT = (.*);$/m)[1], rx2 = fs.readFileSync(new URL("../../mon-claude-regles.js", import.meta.url), "utf8").match(/SANS_ROBOT = (.*);/)[1];
assert.equal(rx, rx2, "même liste partout");
const d = fn("chromePrompt"); assert.ok(d.includes("N'ouvre pas LinkedIn, Indeed")); assert.ok(!/indeedFind/.test(d));
console.log("✓ 6. Consigne pour Claude : jamais un site qui interdit les robots");

{
  const { memeSociete } = await import("../src/gmail.mjs"), c = (...n) => n.map((entreprise) => ({ entreprise })), n = (L, x) => memeSociete(L, x).length;
  assert.equal(n(c("Essilor"), "EssilorLuxottica"), 1); assert.equal(n(c("La Poste"), "Groupe La Poste"), 1); assert.equal(n(c("Carrefour Market"), "Carrefour"), 1);
  assert.equal(n(c("Essilor", "Essilor"), "EssilorLuxottica"), 2, "deux postes, même société"); assert.equal(n(c("Carrefour Market", "Carrefour City"), "CarrefourMarketing"), 1); assert.equal(n(c("Renault", "Renault Trucks"), "RenaultTrucksFrance"), 0, "deux possibles : on ne devine pas");
  assert.equal(n(c("Disney"), "EY"), 0); assert.equal(n(c("Orange"), "Orangerie du Parc"), 0);
  console.log("✓ 7. Nom collé reconnu, sans deviner");
}
