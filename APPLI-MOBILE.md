# Jobolino sur l'App Store et Google Play

L'appli des stores est la même appli que le site, emballée avec **Capacitor** (dossiers `ios/` et `android/`,
identifiant `fr.officinadisegni.jobolino`). Elle se fabrique sur les serveurs de GitHub : pas besoin de Mac.

## Différences avec le site
- **Pas de code d'invitation** : l'appli des stores est ouverte à tous, avec un compte (e-mail + mot de passe).
- **Fichiers** (PDF de CV et de lettre, export des données, rendez-vous `.ics`, pièces jointes) : feuille de partage
  du téléphone (Enregistrer dans Fichiers, Mail, AirDrop…) au lieu de « Téléchargements » (`native.js`).
- **Pages légales et liens externes** : ouverts dans le navigateur, sur le site.
- **Notifications** : pas encore dans l'appli (il faudra APNs pour l'iPhone et Firebase pour Android) ; l'écran
  Notifications le dit. Sur le site, rien ne change.
- Bouton retour d'Android : ferme la fenêtre ouverte, puis revient à l'accueil, puis quitte.
- Le site ne met pas en ligne les fichiers de l'appli (`ios/`, `android/`, `assets/`, `scripts/`, `native.js`) : voir `deploy.yml`.
  Il publie seulement le paquet de la mise à jour express (`appli/`, voir plus bas).

## Fabriquer les versions de test
GitHub › Actions › « Appli mobile (versions de test) » › Run workflow. À la fin, en bas de la page :
- `jobolino-android-test` : l'APK à installer sur un téléphone Android ;
- `jobolino-ios-simulateur` : l'appli pour le simulateur iPhone (Xcode).

Sur un ordinateur : `npm ci`, puis `npm run sync` (prépare `www/` et le copie dans `ios/` et `android/`).
Icône et écran de lancement : `npm run icones` (la mallette redessinée en vecteur dans `scripts/make_app_assets.mjs`).

## Mise à jour express (nouveau code sans repasser par les stores)
À chaque mise en ligne, le site publie aussi le code web de l'appli : `appli/maj.json` et `appli/web-<numéro>.zip`
(fabriqués par `scripts/paquet_appli.mjs`, appelé dans `deploy.yml`). L'appli installée (`native.js`) lit `maj.json`
au démarrage et à chaque retour dans l'appli, télécharge le paquet en silence et le prend au démarrage suivant.
Module : `@capgo/capacitor-updater` (libre et gratuit), réglé pour ne parler à aucun serveur de Capgo
(`capacitor.config.json` : `autoUpdate` à false, adresses vides) ; rien n'est envoyé à personne.

- **Qui le reçoit** : seulement les numéros d'appli listés dans `appli-natifs.json` (ex. `"1.0"`). La liste est vide au
  départ. Ajouter un numéro seulement quand Apple **et** Google ont validé cette version : pendant leur vérification,
  l'appli garde ainsi son code d'origine, comme l'exigent les règles des stores.
- **Ce qui passe** : textes, écrans, couleurs, corrections (HTML, CSS, JavaScript). **Ce qui ne passe pas** : un nouveau
  module natif (notifications, appareil photo…), l'icône, les permissions. Pour ça, nouvelle version sur les stores, et
  retirer de la liste les anciens numéros qui n'ont pas ce module.
- **Sécurité** : le paquet est vérifié par son empreinte SHA-256. Si le nouveau code ne démarre pas en 15 secondes,
  l'appli revient seule au précédent et ne réessaie pas cette version.
- **Discrétion** : rien ne s'affiche à l'écran (Apple refuse les messages du type « mise à jour en cours »).
- Le numéro du code (`window.APPLI_VERSION`, mis par `scripts/build_www.mjs`) est l'empreinte des fichiers de `www/` :
  même code, même numéro, donc rien à télécharger.

## Reste à faire pour publier
1. **Claude côté serveur** (« Clé Claude posée ») : aujourd'hui chacun utilise sa clé Anthropic ou son compte claude.ai
   (copier-coller) ; pour le public, une fonction Supabase avec la clé de Jobolino et des quotas par formule.
2. **Compte Apple Developer** (99 €/an) : créer l'appli `fr.officinadisegni.jobolino` dans App Store Connect, puis
   ajouter la signature (certificat + profil) aux secrets GitHub pour envoyer sur TestFlight.
3. **Compte Google Play** (25 $) : créer l'appli `fr.officinadisegni.jobolino`, clé de signature, test fermé.
4. **E-mails** : brancher un SMTP (Brevo) dans Supabase, sinon les e-mails de confirmation et de mot de passe oublié ne partent pas.
5. Fiche du store : textes, captures d'écran, réponses « confidentialité » (compte, profil et CV, candidatures,
   documents ; mesure d'audience anonyme ; pas de pistage) — le détail est dans `ios/App/App/PrivacyInfo.xcprivacy`.
