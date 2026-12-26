-- 26/12/2026 : le serveur des agents (Fly) s'endort quand il n'a rien à faire et met plus de 4 secondes à se réveiller.
-- Avec timeout_milliseconds := 4000, la base raccrochait avant qu'il réponde et la demande était perdue : la veille
-- serveur n'avait jamais tourné (coachplus.veille_journal vide), les passages mails et recherche non plus.
-- Essai du 26/12 10h48 UTC avec 60 s : réponse 202, journal écrit 20 s plus tard. pg_net attend en tâche de fond :
-- rien n'est bloqué dans la base pendant ce temps. À lancer une fois dans la base Jobolino (relançable).
-- Ne redéfinit que ces 4 fonctions, avec le même corps que leur dernière version (coachplus.sql, mails-pour-tous.sql,
-- coachplus-paiements.sql, veille-serveur.sql) : seul le délai change.

create or replace function coachplus.reveiller() returns void language plpgsql security definer set search_path = public, coachplus, extensions as $$
declare u text; k text;
begin
  select decrypted_secret into u from vault.decrypted_secrets where name = 'coachplus_url';
  select decrypted_secret into k from vault.decrypted_secrets where name = 'coachplus_cle';
  if u is null or k is null then return; end if;
  perform net.http_post(url := u || '/reveil', headers := jsonb_build_object('x-cle', k, 'content-type', 'application/json'), body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;

create or replace function coachplus.courrier() returns void language plpgsql security definer set search_path = public, coachplus, extensions as $$
declare u text; k text;
begin
  select decrypted_secret into u from vault.decrypted_secrets where name = 'coachplus_url';
  select decrypted_secret into k from vault.decrypted_secrets where name = 'coachplus_cle';
  if u is null or k is null or not (
       exists (select 1 from coachplus.abonnes a where coachplus.abonne_actif(a.owner))
    or exists (select 1 from coachplus.gmail g, coachplus.config c where c.id = 1 and c.mails_pour_tous and g.jeton <> '' and g.erreur is null)
  ) then return; end if;
  perform net.http_post(url := u || '/mails', headers := jsonb_build_object('x-cle', k, 'content-type', 'application/json'), body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;

create or replace function coachplus.chercher() returns void language plpgsql security definer set search_path = public, coachplus, extensions as $$
declare u text; k text;
begin
  select decrypted_secret into u from vault.decrypted_secrets where name = 'coachplus_url';
  select decrypted_secret into k from vault.decrypted_secrets where name = 'coachplus_cle';
  if u is null or k is null or not exists (select 1 from coachplus.a_chercher() where reste > 0) then return; end if;
  perform net.http_post(url := u || '/chercher', headers := jsonb_build_object('x-cle', k, 'content-type', 'application/json'), body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;

create or replace function coachplus.veille() returns void language plpgsql security definer set search_path = public, coachplus, extensions as $$
declare u text; k text;
begin
  select decrypted_secret into u from vault.decrypted_secrets where name = 'coachplus_url';
  select decrypted_secret into k from vault.decrypted_secrets where name = 'coachplus_cle';
  delete from coachplus.veille_vues where le < now() - interval '60 days';
  delete from coachplus.veille_journal where jour < current_date - 90;
  if u is null or k is null then return; end if;
  perform net.http_post(url := u || '/veille', headers := jsonb_build_object('x-cle', k, 'content-type', 'application/json'), body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;

revoke all on function coachplus.reveiller(), coachplus.courrier(), coachplus.chercher(), coachplus.veille() from public, anon, authenticated;
grant execute on function coachplus.courrier(), coachplus.veille() to service_role;
