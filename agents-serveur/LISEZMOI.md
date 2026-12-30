# Agents Coach+ (serveur)

Les agents qui envoient les candidatures des abonnés Coach+ de l'appli Jobolino, depuis un navigateur sur serveur.

## Comment ça marche
0. **Le chercheur** (`chercheur.mjs`, deux fois par jour, `POST /chercher` appelé par la base) : pour chaque pass en cours, il lit les offres trouvées pour la personne (`alertes/jour`), les note avec Claude Haiku 5.5 (CV contre annonce) et garde SEULEMENT celles à 50 % ou plus, 3 au plus par société, jamais de prestataire si la personne n'en veut pas, offres de 14 jours au plus. Pour chacune, Claude Sonnet 5.5 écrit le dossier (CV adapté, lettre, message, analyse), avec les mêmes règles que les dossiers de Tullio. Les candidatures arrivent « À envoyer », marquées `coachplus.auto`. **PDF et consigne sont faits sur le serveur** (`pdf.mjs`) : Chromium ouvre la page de l'appli (`APPLI_URL`, sans connexion, rien d'autre que ses propres fichiers) et appelle son code (`buildPdf`, `chromePrompt`), donc mêmes modèles de CV et même photo que dans l'appli ; les PDF vont dans `fichiers/<owner>/envois/`, la candidature passe « valide » et l'agent l'envoie, téléphone fermé. Si ça échoue, l'appli le fait à sa prochaine ouverture. Rythme : ce qui reste du pass réparti sur les jours qui restent. Distance : `profil.conditions.rayonKm` (0 = toute la France) vérifiée à vol d'oiseau (geo.api.gouv.fr) ; l'appli dit « Dans un rayon de N km, j'ai trouvé seulement X offres à 50 % et plus » et propose d'élargir.
1. Ou bien la personne garde une offre d'un swipe. L'appli prépare le dossier (CV adapté + lettre) puis le confie à l'agent (`coachplus.js`) : `envoi.statut = "valide"` avec la consigne, et `postuler.js` fabrique les PDF.
2. La base (`supabase/coachplus.sql`) réveille le serveur (`/reveil`), seulement pour un abonné actif sous son plafond du mois.
3. Le serveur prend la candidature (`coachplus.prendre()`), ouvre l'offre dans Chromium, et Claude remplit le formulaire, joint les PDF et envoie. Le petit modèle (Haiku 5.5) commence ; le fort (Sonnet 5.5) prend la suite seulement s'il bloque (deux actions ratées, arrêt « site » ou « question »). Chaque étape s'affiche dans « En direct » (`direct/<id>`).
3 bis. **Prends la main** : connexion, création de compte, « je ne suis pas un robot », question sans réponse. L'agent garde la page ouverte (15 minutes au plus), écrit `main: { id, serveur, action, raison, jusqua }` dans `direct/<id>` et envoie une notification. La personne touche « Prendre la main » : une seule fenêtre (`la-main.js`), deux choix (« je débloque, l'agent termine » ou « je finis tout moi-même »). La page prend la taille exacte de son écran, à sa netteté, et un vrai champ est posé sur chaque champ du site (`GET /main/<id>/vue` : image, champs, étape passée ; `POST /main/<id>/geste` : toucher, écrire, choisir, défiler, joindre le CV ou la lettre, fini, envoyée). `POST /main/demander` : l'agent au travail (ou relancé, `envoi.mainLe`) donne sa page à sa prochaine étape. Le délai est prolongé tant qu'elle remplit (25 minutes au plus). « J'ai envoyé » : l'agent s'arrête là. Les routes `etat`, `image` et `action` restent pour les applis déjà installées. Le contenu d'un champ mot de passe n'est jamais renvoyé. Chaque requête porte le jeton de connexion Supabase de la personne, vérifié par le serveur. Ce qu'elle tape va directement dans la page, jamais à Claude ni dans un journal. L'agent reprend ensuite tout seul. La connexion est gardée chiffrée (`coachplus.sessions`, clé `SESSIONS_CLE` du serveur) pour les fois suivantes.
4. Le résultat est noté (`coachplus.finir()`) : « envoyée » avec relance à J+7, ou « bloquée » avec la page à finir. Le coût réel de chaque envoi est gardé dans `coachplus.envois`.
4 bis. **Gmail** (`gmail.mjs`, toutes les heures de 8 h à 20 h, `POST /mails` appelé par la base, cron `coachplus-mails`) : pour chaque personne qui a connecté son Gmail (bouton « Connecter mon Gmail » dans le panneau Coach+), le serveur envoie d'abord ce qu'elle a VALIDÉ dans l'appli (réponse au recruteur `reponseMail.valide`, remerciement `mailAuto.valide`, candidature par e-mail `mailCandidature.valide` avec les PDF), texte exact, puis lit les nouveaux mails : Claude Haiku trie ceux des recruteurs, Claude Sonnet les lit avec les mêmes règles que « Importer un mail » (fiche mise à jour, mail dans l'historique, réponse préparée mais jamais validée), notification. Jeton Google chiffré dans `coachplus.gmail`. Connexion : `POST /gmail/lien` (jeton Supabase) → Google → `GET /gmail/retour` → retour dans l'appli `?gmail=ok`. Projet Google Cloud « jobolino » (compte Google de Tullio), appli publiée sans validation Google : 100 personnes au plus, écran « appli non validée » à passer.
4 ter. **Le compte de Tullio** (abonné « manuel » sans date de fin, `proprio.mjs`) : tant que `coachplus.config.proprio_par_appli` est faux (défaut), le serveur envoie ses candidatures confiées à Coach+, rien d'autre : préparations d'entretien, dossiers de compétences et mails restent à ses tâches Claude. À vrai (`supabase/proprio-par-appli.sql`, à lancer SEULEMENT après l'arrêt de ses tâches « Mails recruteurs », « Relances », « Envois auto » et « Dossiers de compétences »), son compte est traité comme les autres. `pour_serveur` ne change pas.
4 quater. **Mails pour tous** (25/12/2026, `supabase/mails-pour-tous.sql`) : avec `config.mails_pour_tous` (vrai par défaut), lecture des mails transférés, réponses, relances et alertes emploi marchent pour tout compte connecté, sans pass ni place bêta. Sans abonnement : Claude ne lit les mails qu'avec `profil.accordIA.ok`, les relances attendent que le transfert marche, et aucune candidature ne part (réservé aux abonnés). Coût Claude : `config.plafond_mails_usd` (2 $) par personne et par mois ; au-delà, rangement sans IA, dit dans l'appli. Attention : ce coût compte aussi dans `plafond_mois_usd` (50 $). Relances : interrupteur « Relancer tout seul », 7 jours entre deux mails à la même personne, 2 par candidature, 8 par passage, 20 par jour.
**Alertes emploi** (`alertes.mjs`) : un mail d'Indeed, LinkedIn, APEC, Welcome to the Jungle, Cadremploi, HelloWork, Meteojob, Glassdoor ou Jobteaser qui contient des offres les ajoute à `alertes/jour` (mêmes filtres que la recherche, 3 par groupe) ; lecture sans IA, Claude Haiku en repli. Seuls les liens du domaine du site sont gardés, jamais suivis. Aucune candidature n'est créée.
5. Sans travail pendant 4 minutes, le serveur s'éteint ; l'hébergeur le rallume au prochain réveil.

## Garde-fous (dans le code, pas seulement dans la consigne)
- Jamais de mot de passe tapé, de moyen de paiement, de newsletter : `navigateur.mjs` refuse l'action.
- **Sites qui interdisent les robots** (Indeed, HelloWork, APEC, Cadremploi, Welcome to the Jungle, LinkedIn, Meteojob, Glassdoor, Jobteaser, Monster) : l'agent n'ouvre pas la page et n'y remplit JAMAIS un formulaire, même après « Prends la main » (`siteSansRobot` dans `navigateur.mjs` : arrêt avant ouverture, arrêt en cours de route, aucune action sur un cadre de ces sites, navigation remplacée par une page vide). `site-employeur.mjs` cherche la même offre chez l'employeur, avec ce que l'alerte mail dit déjà : sociétés cibles et catalogue, sinon recherche web par Claude Haiku (3 recherches au plus, cache de 7 jours par société et intitulé dans `cache/sitesEmployeur`), lecture par les adaptateurs de la veille. Envoi automatique seulement si : même société, intitulé proche à 80 % ou référence identique, même ville ou département, une seule offre possible, annonce non anonyme. Trouvée : `lienPostuler` = employeur, `lienOrigine` gardé. Sinon : « à envoyer par toi » (`envoi.parToi`), CV et lettre prêts, notification. La recherche web doit être autorisée dans la console Anthropic.
- France Travail : la personne se connecte (« Prends la main »), puis l'agent continue.
- Défi « je ne suis pas un robot » visible : l'agent ne le résout jamais, la personne le fait (« Prends la main »).
- 25 étapes et 9 minutes de travail au plus par candidature (le temps passé par la personne ne compte pas) ; plafond du pass (200 envois réussis en 30 jours) et budget Claude par pass, vérifiés par la base.

## Essai local (sans réseau ni clé Claude)
Gmail (connexion, lecture, envoi seulement du validé : `test/essai-gmail.mjs`), parcours complet, connexion refusée sans la personne, sites interdits aux robots (`test/essai-site-employeur.mjs`), « Prends la main » de bout en bout (jeton vérifié, mot de passe jamais envoyé à Claude), connexions chiffrées.
```
cd agents-serveur && npm install && npm test
```

## Mise en ligne (Fly.io, Paris)
1. Base Jobolino : lancer `supabase/coachplus.sql` puis `supabase/coachplus-paiements.sql` (ils créent aussi dans le coffre `coachplus_url`, `coachplus_cle` et `coachplus_sessions`, lus par le serveur au démarrage) ; dans Settings › API › Exposed schemas, ajouter `coachplus` (seul le serveur, avec la clé secrète, y a accès). Déployer la fonction `offres` (toute la France quand `rayonKm` = 0 ou plus de 60 km).
2. Secrets du dépôt GitHub : `FLY_API_TOKEN`, `ANTHROPIC_API_KEY`, `COACHPLUS_SUPABASE_SECRET_KEY`. Puis Actions › « Agents Coach+ sur Fly.io » › Run workflow (`.github/workflows/agents-fly.yml`, jamais automatique) : crée l'appli Fly, met les 3 secrets, déploie.
3. **Une seule machine** (le workflow fait `fly scale count 1`) : la page de « Prends la main » vit dans la mémoire de cette machine.
4. **Bêta gratuite** : `coachplus.config.beta` (ouverte), `beta_places` (10), `beta_envois` (50 candidatures en 30 jours, budget 7 $ chacun). Le testeur l'active lui-même dans l'appli (une fois par compte, `coachplus_beta()`), sans store ni paiement. Réglages dans le tableau des coûts. Plafond global du mois (`plafond_mois_usd`, 50 $) : les agents s'arrêtent au-delà.
5. **Paiement, prêt mais coupé** (`coachplus.config.ouvert` = false pendant la bêta ; Tullio seul l'ouvre : tableau des coûts › « Paiement ouvert »). Coupé, `coachplus_etat` ne donne pas les clés RevenueCat à l'appli : aucun achat possible, dans aucune version installée. Une fois les clés posées, le compte de Tullio et ceux de `config.essai_achats` (compte de revue d'Apple) voient l'achat avant tout le monde. Un achat d'essai (hors `PRODUCTION`) n'ouvre que 30 candidatures (recharge : 1).
   - Fonction `coachplus-paiements` (Verify JWT décoché). Son mot de passe est dans le coffre (`coachplus_webhook`) ; Tullio le copie dans le tableau des coûts › « Copier l'en-tête du webhook » et le colle dans RevenueCat › Integrations › Webhooks. Adresse : `https://plfxbkyxgjeovxlahasg.supabase.co/functions/v1/coachplus-paiements`.
   - Produits Apple : Actions › « App Store Connect » › « Achats Coach+ » (lit `stores/app-store/fiche.json`, crée en brouillon) : `coach_plus_pass` (abonnement non renouvelable, 49,99 €) et `coach_plus_recharge_50` (consommable, 14,99 €). Google : deux produits ponctuels avec les mêmes identifiants, consommables, après création du compte marchand.
   - Rétractation (14 jours, « Renoncer au contrat ici ») : lancer `supabase/coachplus-retractation.sql` après `coachplus-paiements.sql`. Le bouton n'apparaît qu'après un vrai achat récent. L'accusé part par e-mail si la clé API Brevo est dans le coffre (nom `brevo_cle`, posée par Tullio) ; sinon il reste dans l'appli. Demandes à traiter : tableau des coûts.
   - Avant d'ouvrir : `coachplus-retractation.sql` lancé et `brevo_cle` posée, conditions de vente publiées, RevenueCat ajouté à la confidentialité, note de relecture d'Apple (« No in-app purchases ») corrigée, capture de l'écran d'achat, achats joints à la version envoyée à Apple.
5 bis. Gmail : lancer `supabase/coachplus-gmail.sql` ; identifiants de l'appli Google dans le coffre (`coachplus_google_id`, `coachplus_google_secret`) ; adresse de retour autorisée chez Google : `https://jobolino.officinadisegni.fr/gmail/retour`.
6. Offrir un pass d'essai : tableau des coûts › « Offrir 30 jours », ou `select coachplus_offrir('adresse@…')` connecté en propriétaire.


## 4 ter. Gmail en envoi seul + transfert (22/12/2026, choix de Tullio, sans audit Google)
- Jobolino ne demande plus que `gmail.send` (et `openid email`). La lecture directe (`gmail.readonly`) est gardée tant que
  `GMAIL_LECTURE` n'est pas à `0` : à couper quand le transfert marche, puis retirer gmail.readonly de la console Google.
- Chaque personne a son adresse Jobolino `j<12 caractères>@suivi.officinadisegni.fr` (coachplus.gmail.adresse). Elle règle
  dans Gmail le transfert vers cette adresse (marche à suivre dans le panneau Coach+). Le serveur reçoit en SMTP
  (src/reception.mjs, port 25 → 2525), confirme le transfert tout seul (sinon le code s'affiche dans l'appli), trie et range
  les mails comme la lecture directe (traiterMails).
- DNS chez OVH (zone officinadisegni.fr) :
  - `jobolino` CNAME `jobolino-agents.fly.dev.` (pages publiques + /gmail/retour ; certificat créé par le workflow)
  - `mx` AAAA `<IPv6 de l'appli, affichée par le workflow>`
  - `suivi` MX 10 `mx.officinadisegni.fr.`
- Console Google : domaine autorisé officinadisegni.fr, URI de retour https://jobolino.officinadisegni.fr/gmail/retour,
  pages https://jobolino.officinadisegni.fr/ et /confidentialite, puis `ADRESSE_PUBLIQUE=https://jobolino.officinadisegni.fr`.

## La veille d'offres de tous les comptes (POST /veille)

`src/veille.mjs` (sources dans `src/veille-sources.mjs`, employeurs dans `src/catalogue-employeurs.json`), appelée 3 fois par jour par la base.
Avant la première fois : lancer `supabase/veille-serveur.sql`. Secrets facultatifs : `JOOBLE_KEY` (clé demandée sur fr.jooble.org/api/about),
`FT_CLIENT_ID` et `FT_CLIENT_SECRET` (francetravail.io) ; sans eux, ces deux sources sont sautées.
Réglages : `VEILLE_LOT` (100 personnes par passage), `VEILLE_MINUTES` (45), `VEILLE_BUDGET_USD` (3 dollars de notes Claude par jour, tous comptes ; ensuite note par mots-clés).
Claude ne note que si la personne a coché la case dédiée dans « Mes offres automatiques » (`profil.accordIA.veille`).

## Catalogue qui grandit tout seul (éteint par défaut)

Le catalogue fixe est fait pour l'ingénierie. `src/catalogue-auto.mjs` fait chercher à Claude (Sonnet 5.5 + recherche web) les employeurs d'un couple
métier + région (ou ville), ne garde que les pages carrière autorisées (mêmes règles que la veille, robots.txt compris) et lisibles, et les partage entre
les comptes (`coachplus.catalogue_auto`), rafraîchis au plus tous les 60 jours. 10 nouveaux couples au plus par passage.
Claude ne reçoit que le métier et le lieu, et la recherche n'est lancée que pour une personne avec `profil.accordIA.ok`.

Pour l'allumer : lancer `supabase/catalogue-auto.sql`, puis `update coachplus.config set catalogue_auto = true where id = 1;`.
Plafond : `catalogue_auto_usd_mois` (5 $ par mois ; il peut être dépassé du coût d'une recherche), distinct de `VEILLE_BUDGET_USD`.
Plafond atteint : plus de recherche, les listes déjà payées restent utilisées. Interrupteur éteint : catalogue fixe seul.
Coût et résultat de chaque recherche : lignes « Catalogue auto : » du journal du serveur.

## Candidature faite par le Chrome de la personne (26/12/2026)
Ordre automatique : le serveur essaie ; si le site le refuse (HTTP 403, 429, 451 ou page de blocage anti-robot) et qu'aucun
clic n'a pu envoyer, la fiche attend « navigateur » (`envoi.statut=bloquee`, `envoi.action=navigateur`) et l'extension
Jobolino la fait quand Chrome est ouvert (`src/chrome.mjs` : `POST /chrome/prendre` et `/chrome/pas`, jeton de la personne).
Captcha, connexion, code, paiement et question restent « à toi ». Base : `supabase/agent-chrome.sql` à lancer AVANT de
redéployer.
Domaine : l'agent ne va que sur le domaine du lien de départ, le site carrière connu de l'employeur ou un hébergeur de
candidatures connu (liste `HEBERGEURS` de `src/chrome.mjs`) ; ailleurs, « à toi ».
`EXTENSION_IDS` (facultatif) : identifiants des extensions acceptées, séparés par des virgules (défaut
`ddoahnegfdahekkbjlfjdfnbaljgdmge`, l'extension chargée à la main ; `EXTENSION_ID` reste prise en compte). **Après la
publication sur le Chrome Web Store**, ajouter l'identifiant de la boutique :
`EXTENSION_IDS=ddoahnegfdahekkbjlfjdfnbaljgdmge,<id de la boutique>`.

## La vraie page dans « Mes agents »
Après chaque étape, l'agent du serveur garde une image de la page (`src/capture.mjs`, JPEG 480 px, stockage privé `captures`, jamais avec un champ mot de passe, code ou carte), effacée à la fin. Base Jobolino : lancer `supabase/captures-agent.sql` (sans lui, l'appli garde le dessin). Pas d'image depuis l'extension Chrome.
