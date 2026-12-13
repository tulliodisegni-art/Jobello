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

## Fabriquer les versions de test
GitHub › Actions › « Appli mobile (versions de test) » › Run workflow. À la fin, en bas de la page :
- `jobolino-android-test` : l'APK à installer sur un téléphone Android ;
- `jobolino-ios-simulateur` : l'appli pour le simulateur iPhone (Xcode).

Sur un ordinateur : `npm ci`, puis `npm run sync` (prépare `www/` et le copie dans `ios/` et `android/`).
Icône et écran de lancement : `npm run icones` (la mallette redessinée en vecteur dans `scripts/make_app_assets.mjs`).

## Reste à faire pour publier
1. **Claude côté serveur** (« Clé Claude posée ») : aujourd'hui chacun utilise sa clé Anthropic ou son compte claude.ai
   (copier-coller) ; pour le public, une fonction Supabase avec la clé de Jobolino et des quotas par formule.
2. **Compte Apple Developer** (99 €/an) : créer l'appli `fr.officinadisegni.jobolino` dans App Store Connect, puis
   ajouter la signature (certificat + profil) aux secrets GitHub pour envoyer sur TestFlight.
3. **Compte Google Play** (25 $) : créer l'appli `fr.officinadisegni.jobolino`, clé de signature, test fermé.
4. **E-mails** : brancher un SMTP (Brevo) dans Supabase, sinon les e-mails de confirmation et de mot de passe oublié ne partent pas.
5. Fiche du store : textes, captures d'écran, réponses « confidentialité » (compte, profil et CV, candidatures,
   documents ; mesure d'audience anonyme ; pas de pistage) — le détail est dans `ios/App/App/PrivacyInfo.xcprivacy`.
