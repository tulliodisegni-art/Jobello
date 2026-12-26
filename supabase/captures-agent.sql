-- La vraie page que l'agent remplit, montrée dans « Mes agents » : une image par candidature, PRIVÉE, effacée à la fin.
-- Base JOBOLINO seulement (plfxbkyxgjeovxlahasg), éditeur SQL. À lancer après coachplus.sql (coffre coachplus_url et
-- coachplus_cle). Rejouable.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('captures', 'captures', false, 102400, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 102400, allowed_mime_types = array['image/jpeg'];

-- La personne LIT ses images (dossier à son identifiant), rien d'autre. Seul le serveur (clé secrète) écrit et efface.
drop policy if exists "captures : chacun lit les siennes" on storage.objects;
create policy "captures : chacun lit les siennes" on storage.objects for select to authenticated
  using (bucket_id = 'captures' and (storage.foldername(name))[1] = auth.uid()::text);

-- Filet : une image restée (serveur arrêté en route) est effacée avant 24 h. La base ne fait que la désigner au serveur,
-- qui l'efface par l'API du stockage : un DELETE ici laisserait le fichier.
create or replace function coachplus.purger_captures() returns void language plpgsql security definer set search_path = public, coachplus, extensions as $$
declare u text; k text; l jsonb;
begin
  select jsonb_agg(name) into l from (select name from storage.objects where bucket_id = 'captures' and coalesce(updated_at, created_at) < now() - interval '22 hours' limit 500) x;
  if l is null then return; end if;
  select decrypted_secret into u from vault.decrypted_secrets where name = 'coachplus_url';
  select decrypted_secret into k from vault.decrypted_secrets where name = 'coachplus_cle';
  if u is null or k is null then return; end if;
  perform net.http_post(url := u || '/captures/purge', headers := jsonb_build_object('x-cle', k, 'content-type', 'application/json'), body := jsonb_build_object('chemins', l), timeout_milliseconds := 60000);
end $$;
revoke all on function coachplus.purger_captures() from public, anon, authenticated;

select cron.unschedule('captures-purge') where exists (select 1 from cron.job where jobname = 'captures-purge');
select cron.schedule('captures-purge', '17 * * * *', $$ select coachplus.purger_captures() $$);
