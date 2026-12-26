// Chargée dans chaque processus d'essai (lancer.mjs) : aucune connexion vers un hôte réel. La tentative est coupée
// avant de partir et notée ; lancer.mjs fait alors échouer l'essai, même si le code essayé a avalé l'erreur.
import net from "node:net";
import fs from "node:fs";
const LOCAL = /^(localhost|127(\.\d+){3}|0\.0\.0\.0|::1?|::ffff:127(\.\d+){3})$/i;
const connecter = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) {
  const x = Array.isArray(a[0]) ? a[0][0] : a[0];
  const o = typeof x === "object" && x ? x : typeof x === "string" && !/^\d+$/.test(x) ? { path: x } : { port: x, host: typeof a[1] === "string" ? a[1] : "" };
  const hote = o.path ? "" : String(o.host || "localhost");
  if (hote && !LOCAL.test(hote)) {
    if (process.env.GARDE_RESEAU_LOG) fs.appendFileSync(process.env.GARDE_RESEAU_LOG, `${hote}:${o.port} (${process.argv[1]})\n`);
    process.nextTick(() => this.destroy(new Error("essai : connexion vers un hôte réel interdite (" + hote + ")")));
    return this;
  }
  return connecter.apply(this, a);
};
