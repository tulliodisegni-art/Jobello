# Extension Chrome « Jobolino » (1.4.0)

Deux choses, pour les gens qui ont un ordinateur :

1. **Garder cette offre** : sur la page d'une offre (Indeed, LinkedIn, HelloWork, Welcome to the Jungle, site
   carrière…), un clic sur l'icône Jobolino puis « Garder cette offre ». L'offre arrive dans le compte Jobolino
   (base de l'appli des stores) et son CV + sa lettre se préparent à la prochaine ouverture de l'appli.
2. **Laisser Jobolino postuler depuis ce Chrome** (interrupteur, éteint au départ) : les grands sites refusent les
   serveurs (403, Cloudflare). Quand ça arrive, la candidature Coach+ attend « le navigateur » et l'extension la
   fait, dans un onglet au premier plan (on voit chaque champ entouré et le texte s'écrire, bandeau « Jobolino remplit… » avec Arrêter ; bloquée, l'onglet reste ouvert pour finir), dès que Chrome est ouvert. Chrome fermé : elle attend.

## Règles
- Éteint : l'extension ne lit que l'onglet ouvert, et seulement au clic de la personne (`activeTab`).
- Allumé : Chrome demande l'accès aux sites en `https` (permission facultative, retirée quand on éteint).
  Elle ne lit et ne remplit que la page de l'employeur, dans l'onglet qu'elle a ouvert, pour une candidature que la
  personne a choisie.
- Allumé, elle lit aussi le texte des offres gardées (`demandes/gardees`, d'abord, toutes les 30 minutes) et de la liste (`alertes/jour`) dont Jobolino n'a que le titre, dans un onglet en
  arrière-plan fermé aussitôt : 2 par minute au plus, un échec n'est réessayé que le lendemain, jamais sur les sites qui
  interdisent les robots. Rien n'est cliqué. Le texte est rangé dans `alertes/textes` (30/12/2026). Rien d'autre.
- Jamais de mot de passe, de code, de moyen de paiement ni de « je ne suis pas un robot » : la candidature repasse
  « à toi ». Jamais sur les sites qui interdisent les robots. Rien n'est contourné.
- « Garder cette offre » reste `sansEnvoi: true` et `via: "chrome"` : rien ne part sans un geste dans l'appli.
- Connexion : e-mail + code à 6 chiffres, le même compte que dans l'appli. Pas de création de compte ici.
- Sites contactés par l'extension : la base Jobolino et le serveur Jobolino (`jobolino-agents.fly.dev`, routes
  `/chrome/`, réveillé seulement quand une candidature attend).

## Fichiers
`popup.*` (fenêtre), `commun.js` (session), `background.js` (alarme 1 minute, onglet), `agent.js` (boucle), `annonces.js` (offres à lire),
`page.js` (lecture et actions dans la page, portage de `agents-serveur/src/navigateur.mjs`).

## Avant de l'utiliser
Base Jobolino : lancer `supabase/agent-chrome.sql`, puis redéployer le serveur des agents.
Le serveur n'accepte que l'identifiant d'extension `ddoahnegfdahekkbjlfjdfnbaljgdmge` (variable `EXTENSION_IDS`, liste séparée par des virgules).

## Essayer sans le Chrome Web Store
1. `chrome://extensions` → activer « Mode développeur » (en haut à droite).
2. « Charger l'extension non empaquetée » → choisir ce dossier `extension-chrome`.
3. Épingler l'icône Jobolino (pièce de puzzle → épingle).
Une extension non empaquetée a un autre identifiant : mettre son identifiant dans `EXTENSION_IDS` sur un serveur d'essai.

## Publier (pas fait)
Compte développeur Chrome Web Store : 5 $ une fois (prix annoncé par Google, vérifier à la caisse), validation
en 2 étapes du compte Google, puis fiche (captures, politique de confidentialité : confidentialite.html).
Ensuite, mettre l'adresse de la fiche dans `LIEN_EXTENSION` (coachplus.js) et ajouter l'identifiant de la boutique à
`EXTENSION_IDS` sur le serveur (`ddoahnegfdahekkbjlfjdfnbaljgdmge,<id de la boutique>`), sinon il la refuse.
