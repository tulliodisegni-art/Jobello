// Fonction Supabase « synchro-fichiers » : copie les fichiers du compte de Tullio (CV, pièces jointes, PDF envoyés)
// entre la base du site (Jobello) et celle de l'appli des stores (Jobolino). Complète la synchro des fiches
// (supabase/synchro-tullio.sql), qui ne copie pas les fichiers.
//
// Le même code est déployé dans les 2 bases, sans « Verify JWT ». Il est protégé par la clé de synchro (en-tête x-cle),
// vérifiée par la base elle-même (public.synchro_fichiers_cle_ok) : la clé n'est écrite nulle part ailleurs.
// - Base Jobello : la tâche pg_cron « jobolino-fichiers » l'appelle toutes les 5 minutes. Elle compare les 2 listes
//   et copie ce qui manque d'un côté (ou ce qui a changé, le plus récent gagne). Elle ne supprime jamais rien.
// - Base Jobolino : elle donne sa liste, lit ou écrit un fichier, à la demande de la base Jobello.
// Seul le dossier de Tullio (fichiers/36cd7f8d-…/) est concerné.

const SB_URL = Deno.env.get("SUPABASE_URL") || "";
const NOUVELLE = "https://plfxbkyxgjeovxlahasg.supabase.co";
const EST_NOUVELLE = SB_URL.includes("plfxbkyxgjeovxlahasg");
const TULLIO = "36cd7f8d-6cb5-4dcc-8a44-b915f98212f2";
const BUCKET = "fichiers";
const MAX_FICHIERS = 25, MAX_OCTETS = 40 * 1024 * 1024; // par passage : le reste part au passage suivant

// clé secrète du serveur : la nouvelle (SUPABASE_SECRET_KEYS « default »), sinon l'ancienne service_role
const SRV = (() => {
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); if (k && k.default) return String(k.default); } catch { /* ancienne clé */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
})();
const H = (extra: Record<string, string> = {}): Record<string, string> =>
  SRV.startsWith("sb_") ? { apikey: SRV, ...extra } : { apikey: SRV, Authorization: `Bearer ${SRV}`, ...extra };
const json = (o: unknown, status = 200) => Response.json(o, { status });

type Fichier = { n: string; t: number; m: string; u: string }; // nom complet, taille, type, mis à jour le

// seulement Jobolino : pas les photos de Mijonote ni les fichiers des autres applis rangés dans le même dossier
const AUTRES_APPLIS = /^(mijonote|goodfood|repz|qg|rc|rl|gf|mj|mach1|reparloc|cozyspots)(\/|$)/;
const cheminOk = (c: string) => c.startsWith(TULLIO + "/") && !c.includes("..") && c.length < 500 && !AUTRES_APPLIS.test(c.slice(TULLIO.length + 1));
const chemin = (c: string) => c.split("/").map(encodeURIComponent).join("/");

async function rpc(fn: string, args: Record<string, unknown>) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: H({ "Content-Type": "application/json" }), body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${fn} : ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
const cleOk = async (cle: string) => !!cle && (await rpc("synchro_fichiers_cle_ok", { p_cle: cle })) === true;
const listeLocale = async () => (await rpc("synchro_fichiers_liste", {})) as Fichier[];

async function lireLocal(c: string): Promise<Blob> {
  const r = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${chemin(c)}`, { headers: H() });
  if (!r.ok) throw new Error(`lecture ${r.status}`);
  return r.blob();
}
async function ecrireLocal(c: string, b: Blob, type: string) {
  const r = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${chemin(c)}`, {
    method: "POST", headers: H({ "Content-Type": type || "application/octet-stream", "x-upsert": "true" }), body: b,
  });
  if (!r.ok) throw new Error(`écriture ${r.status} ${(await r.text()).slice(0, 200)}`);
}

/* ---------- base Jobolino : répond à la base Jobello ---------- */
async function repondre(req: Request, q: URLSearchParams) {
  const action = q.get("action") || "", c = q.get("chemin") || "";
  if (action === "liste") return json(await listeLocale());
  if (!cheminOk(c)) return json({ erreur: "chemin refusé" }, 400);
  if (action === "lire") { const b = await lireLocal(c); return new Response(b, { headers: { "Content-Type": b.type || "application/octet-stream" } }); }
  if (action === "ecrire" && req.method === "POST") { await ecrireLocal(c, await req.blob(), q.get("type") || ""); return json({ ok: true }); }
  return json({ erreur: "action inconnue" }, 400);
}

/* ---------- base Jobello : compare et copie ---------- */
async function orchestrer(cle: string) {
  const distant = (action: string, c = "", type = "") =>
    `${NOUVELLE}/functions/v1/synchro-fichiers?action=${action}${c ? "&chemin=" + encodeURIComponent(c) : ""}${type ? "&type=" + encodeURIComponent(type) : ""}`;
  const hd = { "x-cle": cle };
  const rl = await fetch(distant("liste"), { method: "POST", headers: hd });
  if (!rl.ok) throw new Error(`liste de l'appli : ${rl.status} ${(await rl.text()).slice(0, 200)}`);
  const ici = (await listeLocale()).filter((f) => cheminOk(f.n)), la = ((await rl.json()) as Fichier[]).filter((f) => cheminOk(f.n));
  const I = new Map(ici.map((f) => [f.n, f])), L = new Map(la.map((f) => [f.n, f]));
  // à copier : absent de l'autre côté, ou taille différente et plus récent ici
  const versAppli = ici.filter((f) => { const d = L.get(f.n); return !d || (d.t !== f.t && f.u > d.u); });
  const versSite = la.filter((f) => { const d = I.get(f.n); return !d || (d.t !== f.t && f.u > d.u); });
  let n = 0, octets = 0; const erreurs: string[] = [], faits = { versAppli: 0, versSite: 0 };
  const budget = (f: Fichier) => n < MAX_FICHIERS && octets + f.t <= MAX_OCTETS;
  for (const f of versAppli) {
    if (!budget(f)) break;
    try {
      const b = await lireLocal(f.n);
      const r = await fetch(distant("ecrire", f.n, f.m || b.type), { method: "POST", headers: { ...hd, "Content-Type": "application/octet-stream" }, body: b });
      if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 120)}`);
      n++; octets += f.t; faits.versAppli++;
    } catch (e) { erreurs.push(`→ appli ${f.n.slice(37)} : ${String(e).slice(0, 160)}`); }
  }
  for (const f of versSite) {
    if (!budget(f)) break;
    try {
      const r = await fetch(distant("lire", f.n), { method: "POST", headers: hd });
      if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 120)}`);
      const b = await r.blob();
      await ecrireLocal(f.n, b, f.m || b.type);
      n++; octets += f.t; faits.versSite++;
    } catch (e) { erreurs.push(`→ site ${f.n.slice(37)} : ${String(e).slice(0, 160)}`); }
  }
  return { site: ici.length, appli: la.length, ...faits, restent: versAppli.length + versSite.length - n - erreurs.length, erreurs };
}

Deno.serve(async (req) => {
  const q = new URL(req.url).searchParams;
  try {
    if (!SRV) return json({ erreur: "configuration" }, 500);
    if (!(await cleOk(req.headers.get("x-cle") || ""))) return json({ erreur: "non autorisé" }, 401);
    if (EST_NOUVELLE) return await repondre(req, q);
    const res = await orchestrer(req.headers.get("x-cle")!);
    if (res.erreurs.length) console.log("synchro-fichiers", JSON.stringify(res));
    return json(res);
  } catch (e) {
    console.log("synchro-fichiers erreur", String(e));
    return json({ erreur: String(e).slice(0, 300) }, 500);
  }
});
