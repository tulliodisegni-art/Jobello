-- 2e passe de jugement du 23/12/2026, à lancer une fois dans la base Jobolino (plfx…), après correctifs-jugement-2026-12-23.sql.
-- Le compte de revue Apple / Google (revue@officinadisegni.fr) doit voir exactement ce que voit le public
-- (règle Apple 2.3.1 : pas de fonction cachée). Il n'est plus dans la liste des essais d'achat.
-- Côté serveur des agents (demo.mjs), ce compte ne fait rien partir pour de vrai : ni candidature, ni mail Gmail.
alter table coachplus.config alter column essai_achats set default '{}';
update coachplus.config set essai_achats = array_remove(essai_achats, 'revue@officinadisegni.fr') where id = 1;
