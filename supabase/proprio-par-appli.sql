-- Le compte de Tullio passe (ou non) par l'application pour les mails, les réponses, les relances, les préparations
-- d'entretien et les dossiers de compétences. PAS LANCÉ. Faux par défaut : rien ne change, ses tâches Claude continuent.
--
-- À LANCER SEULEMENT APRÈS L'ARRÊT des tâches Claude « Mails recruteurs », « Relances », « Envois auto » et
-- « Dossiers de compétences » (sinon tout partirait deux fois). Il faut aussi mails-pour-tous.sql lancé avant, puis
-- connecter son Gmail et régler le transfert dans l'appli.
-- Ne touche pas à coachplus.pour_serveur : les candidatures sans envoi.agent = 'coachplus' restent hors du serveur.

-- ALLUMER
update coachplus.config set proprio_par_appli = true, updated_at = now() where id = 1;

-- ÉTEINDRE (retour aux tâches Claude : lancer cette ligne seule, puis réactiver les tâches)
-- update coachplus.config set proprio_par_appli = false, updated_at = now() where id = 1;
