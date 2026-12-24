# Note pour la relecture d'Apple, à utiliser avec les achats (BROUILLON)

Mise à jour : la vente est fermée, `relecture.notes` ne parle que de l'essai offert (textes avec achats : `textes-avec-achats.md`). Ce brouillon est gardé
pour mémoire.

Pas encore envoyée. La note en service (`relecture.notes` de `fiche.json`) dit « No in-app purchases » : c'est vrai tant que la
vente est fermée et que les achats ne sont pas joints à une version. Le jour où ils le sont, remplacer sa dernière ligne par :

> - In-app purchases (Coach+, optional): "coach_plus_pass" (non-renewing, 30 days, up to 200 applications) and
>   "coach_plus_recharge_50" (consumable, +50 applications during an active pass). No subscription, nothing renews automatically.
>   To test: sign in with the demo account, open Coach+, tick the two boxes, then buy the pass. This account sees exactly what
>   the public sees. In the sandbox the pass gives a small number of applications, enough to check it.
> - The demo account belongs to a fictional person, so its agent runs in demonstration mode: the app shows the full flow and
>   says that nothing was sent. For real users, applications are really submitted.
> - With Coach+, an agent on our server finds job offers that match the user's CV and criteria (50% or more) and submits
>   applications on their behalf. The user agrees to this before starting, can follow each application in the app, and signs in
>   to employer websites themselves when needed. Coach+ does not guarantee interviews or a job, and the app says so before purchase.
> - The rest of the app is free and works without Coach+. No ads, no tracking.

Et remplacer « Nothing is sent to employers automatically: the user copies or sends documents themselves. » par :

> Without Coach+, nothing is sent to employers automatically: the user copies or sends documents themselves.

À vérifier avant l'envoi : la vente est ouverte (sinon le compte de démonstration ne voit pas l'écran
d'achat, comme le public), les clés RevenueCat sont posées, et la phrase de la note
en service sur les notifications (« not in the app yet ») est toujours vraie.
