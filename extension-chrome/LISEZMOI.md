# Extension Chrome « Jobolino : garder cette offre »

Pour les gens qui cherchent sur leur ordinateur : sur la page d'une offre (Indeed, LinkedIn, HelloWork,
Welcome to the Jungle, site carrière…), on clique sur l'icône Jobolino puis sur « Garder cette offre ».
L'offre arrive dans le compte Jobolino (base de l'appli des stores) et son CV + sa lettre se préparent
à la prochaine ouverture de l'appli, comme après un swipe.

## Règles
- L'extension ne lit que l'onglet ouvert, et seulement au clic de la personne (`activeTab`).
  Aucun script posé sur les sites, aucune lecture automatique (Indeed, LinkedIn, HelloWork… interdisent les robots).
- Connexion : e-mail + code à 6 chiffres, le même compte que dans l'appli. Pas de création de compte ici.
- L'offre rejoint `demandes/gardees` avec `sansEnvoi: true` et `via: "chrome"` : rien ne part chez un recruteur
  sans un geste dans l'appli, même avec Coach+.
- Le seul site contacté est la base Jobolino (`plfxbkyxgjeovxlahasg.supabase.co`).

## Essayer sans le Chrome Web Store
1. `chrome://extensions` → activer « Mode développeur » (en haut à droite).
2. « Charger l'extension non empaquetée » → choisir ce dossier `extension-chrome`.
3. Épingler l'icône Jobolino (pièce de puzzle → épingle).

## Publier (pas fait)
Compte développeur Chrome Web Store : 5 $ une fois (prix annoncé par Google, vérifier à la caisse), validation
en 2 étapes du compte Google, puis fiche (captures, politique de confidentialité : confidentialite.html).
