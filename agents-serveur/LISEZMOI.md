# Agents Coach+ (serveur)

Les agents qui envoient les candidatures des abonnés Coach+ de l'appli Jobolino, depuis un navigateur sur serveur.

## Comment ça marche
0. **Le chercheur** (`chercheur.mjs`, deux fois par jour, `POST /chercher` appelé par la base) : pour chaque pass en cours, il lit les offres trouvées pour la personne (`alertes/jour`), les note avec Claude Haiku 5.5 (CV contre annonce) et garde SEULEMENT celles à 50 % ou plus, 3 au plus par société, jamais de prestataire si la personne n'en veut pas, offres de 14 jours au plus. Pour chacune, Claude Sonnet 5.5 écrit le dossier (CV adapté, lettre, message, analyse), avec les mêmes règles que les dossiers de Tullio. Les candidatures arrivent « À envoyer », marquées `coachplus.auto` ; l'appli fabrique les PDF à la prochaine ouverture et les confie à l'agent. Rythme : ce qui reste du pass réparti sur les jours qui restent.
1. Ou bien la personne garde une offre d'un swipe. L'appli prépare le dossier (CV adapté + lettre) puis le confie à l'agent (`coachplus.js`) : `envoi.statut = "valide"` avec la consigne, et `postuler.js` fabrique les PDF.
2. La base (`supabase/coachplus.sql`) réveille le serveur (`/reveil`), seulement pour un abonné actif sous son plafond du mois.
3. Le serveur prend la candidature (`coachplus.prendre()`), ouvre l'offre dans Chromium, et Claude remplit le formulaire, joint les PDF et envoie. Le petit modèle (Haiku 5.5) commence ; le fort (Sonnet 5.5) prend la suite seulement s'il bloque (deux actions ratées, arrêt « site » ou « question »). Chaque étape s'affiche dans « En direct » (`direct/<id>`).
3 bis. **Prends la main** : connexion, création de compte, « je ne suis pas un robot », question sans réponse. L'agent garde la page ouverte (15 minutes au plus), écrit `main: { id, serveur, action, raison, jusqua }` dans `direct/<id>` et envoie une notification. La personne ouvre l'écran « À toi de jouer » de l'appli (`coachplus.js`), qui montre la page en direct (`GET /main/<id>/image`) et envoie ses gestes (`POST /main/<id>/action` : toucher, taper, Entrée, champ suivant, défiler, « C'est bon, continue »). Chaque requête porte le jeton de connexion Supabase de la personne, vérifié par le serveur. Ce qu'elle tape va directement dans la page, jamais à Claude ni dans un journal. L'agent reprend ensuite tout seul. La connexion est gardée chiffrée (`coachplus.sessions`, clé `SESSIONS_CLE` du serveur) pour les fois suivantes.
4. Le résultat est noté (`coachplus.finir()`) : « envoyée » avec relance à J+7, ou « bloquée » avec la page à finir. Le coût réel de chaque envoi est gardé dans `coachplus.envois`.
5. Sans travail pendant 4 minutes, le serveur s'éteint ; l'hébergeur le rallume au prochain réveil.

## Garde-fous (dans le code, pas seulement dans la consigne)
- Jamais de mot de passe tapé, de moyen de paiement, de newsletter : `navigateur.mjs` refuse l'action.
- LinkedIn : arrêt immédiat, toujours (il interdit les agents). Indeed, Apec, France Travail, HelloWork : la personne se connecte (« Prends la main »), puis l'agent continue.
- Défi « je ne suis pas un robot » visible : l'agent ne le résout jamais, la personne le fait (« Prends la main »).
- 25 étapes et 9 minutes de travail au plus par candidature (le temps passé par la personne ne compte pas) ; plafond du pass (200 envois réussis en 30 jours) et budget Claude par pass, vérifiés par la base.

## Essai local (sans réseau ni clé Claude)
Parcours complet, connexion refusée sans la personne, LinkedIn, « Prends la main » de bout en bout (jeton vérifié, mot de passe jamais envoyé à Claude), connexions chiffrées.
```
cd agents-serveur && npm install && npm test
```

## Mise en ligne (Fly.io, Paris)
1. `fly launch --no-deploy --copy-config` puis `fly deploy` (dans ce dossier).
2. Secrets : `fly secrets set SUPABASE_URL=https://plfxbkyxgjeovxlahasg.supabase.co SUPABASE_SECRET_KEY=… ANTHROPIC_API_KEY=… COACHPLUS_CLE=… SESSIONS_CLE=$(openssl rand -base64 32)`
3. **Une seule machine** (`fly scale count 1`) : la page de « Prends la main » vit dans la mémoire de cette machine.
4. Base Jobolino : lancer `supabase/coachplus.sql` puis `supabase/coachplus-paiements.sql` ; dans Settings › API › Exposed schemas, ajouter `coachplus` (seul le serveur, avec la clé secrète, y a accès) ; mettre dans Vault `coachplus_url` (https://jobolino-agents.fly.dev) et `coachplus_cle` (le même secret).
5. Paiement : fonction `supabase/functions/coachplus-paiements` (Verify JWT décoché, secret `COACHPLUS_WEBHOOK`), webhook RevenueCat vers elle avec l'en-tête `Authorization: Bearer <COACHPLUS_WEBHOOK>`. Produits : `coach_plus_pass` (Apple : abonnement non renouvelable ; Google : produit intégré consommable) à 49,99 €, `coach_plus_recharge_50` à 14,99 €. Clés publiques RevenueCat à coller dans l'appli (Coach+ › tableau des coûts › Réglages).
6. Offrir un pass d'essai : tableau des coûts › « Offrir 30 jours », ou `select coachplus_offrir('adresse@…')` connecté en propriétaire.
