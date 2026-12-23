-- Correctifs du jugement de Jobolino (23/12/2026), à lancer UNE fois dans la base « Jobolino » (plfx…), éditeur SQL.
-- Mêmes textes que dans jobolino-appli.sql et coachplus-paiements.sql (déjà à jour pour une installation neuve).
-- 1) La suppression du compte efface aussi le départ immédiat des agents et son jeton dans le coffre.
-- 2) Le statut de propriétaire se lit sur l'e-mail confirmé du compte, plus sur l'e-mail du jeton de connexion.

CREATE OR REPLACE FUNCTION public.delete_my_account()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'agents_prive', 'vault'
AS $function$
declare sid uuid;
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  -- Jugement du 23/12/2026 : ces lignes n'ont pas de lien vers le compte, on les efface à la main (jeton de tâche compris)
  select secret_id into sid from agents_prive.fire where owner = auth.uid();
  if sid is not null then delete from vault.secrets where id = sid; end if;
  delete from agents_prive.fire where owner = auth.uid();
  delete from agents_prive.fire_log where owner = auth.uid();
  delete from auth.users where id = auth.uid();
end $function$;

CREATE OR REPLACE FUNCTION public.offres_set_cle(p_id text, p_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- l'e-mail confirmé du compte (auth.users), pas celui écrit dans le jeton de connexion
  if not exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = 'tulliodisegni@icloud.com' and u.email_confirmed_at is not null) then raise exception 'réservé au propriétaire'; end if;
  insert into offres_config (id, adzuna_id, adzuna_key, maj) values (1, nullif(trim(p_id), ''), nullif(trim(p_key), ''), now())
  on conflict (id) do update set adzuna_id = excluded.adzuna_id, adzuna_key = excluded.adzuna_key, maj = now();
  return true;
end $function$;

-- Jugement du 23/12/2026 : l'e-mail confirmé du compte (auth.users), pas celui écrit dans le jeton de connexion
create or replace function coachplus.est_proprio() returns boolean language sql stable security definer set search_path = auth, public as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = 'tulliodisegni@icloud.com' and u.email_confirmed_at is not null);
$$;
revoke all on function coachplus.est_proprio() from public, anon;
