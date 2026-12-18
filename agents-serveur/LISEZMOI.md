# Agents Coach+ (serveur)

Les agents qui envoient les candidatures des abonnés Coach+ de l'appli Jobolino, depuis un navigateur sur serveur.

## Comment ça marche
1. La personne garde une offre d'un swipe. L'appli prépare le dossier (CV adapté + lettre) puis le confie à l'agent (`coachplus.js`) : `envoi.statut = "valide"` avec la consigne, et `postuler.js` fabrique les PDF.
2. La base (`supabase/coachplus.sql`) réveille le serveur (`/reveil`), seulement pour un abonné actif sous son plafond du mois.
3. Le serveur prend la candidature (`coachplus.prendre()`), ouvre l'offre dans Chromium, et Claude (Sonnet 5.5) remplit le formulaire, joint les PDF et envoie. Chaque étape s'affiche dans « En direct » (`direct/<id>`).
4. Le résultat est noté (`coachplus.finir()`) : « envoyée » avec relance à J+7, ou « bloquée » avec la page à finir. Le coût réel de chaque envoi est gardé dans `coachplus.envois`.
5. Sans travail pendant 4 minutes, le serveur s'éteint ; l'hébergeur le rallume au prochain réveil.

## Garde-fous (dans le code, pas seulement dans la consigne)
- Jamais de mot de passe tapé, de moyen de paiement, de newsletter : `navigateur.mjs` refuse l'action.
- LinkedIn, Indeed, Apec, France Travail, HelloWork : arrêt immédiat (ils exigent le compte de la personne).
- Défi « je ne suis pas un robot » visible : arrêt, jamais de résolution.
- 25 étapes et 9 minutes au plus par candidature ; plafond de 60 envois réussis par mois et par abonné.

## Essai local (sans réseau ni clé Claude)
```
cd agents-serveur && npm install && npm test
```

## Mise en ligne (Fly.io, Paris)
1. `fly launch --no-deploy --copy-config` puis `fly deploy` (dans ce dossier).
2. Secrets : `fly secrets set SUPABASE_URL=https://plfxbkyxgjeovxlahasg.supabase.co SUPABASE_SECRET_KEY=… ANTHROPIC_API_KEY=… COACHPLUS_CLE=…`
3. Base Jobolino : lancer `supabase/coachplus.sql`, puis mettre dans Vault `coachplus_url` (https://jobolino-agents.fly.dev) et `coachplus_cle` (le même secret).
4. Donner Coach+ à quelqu'un (en attendant Stripe / Apple) : `insert into coachplus.abonnes (owner) values ('<id du compte>');`
