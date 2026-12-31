-- Protections du 31/12/2026 (Tullio : « il faut pas que le mec qui a Claude puisse tout perturber de l'application »).
-- Base JOBOLINO seulement (plfxbkyxgjeovxlahasg), éditeur SQL. Rejouable. N'efface rien.
-- À lancer APRÈS jobolino-notifications.sql, correctifs-4e-passe-2026-12-25.sql et correctifs-tour-11-2026-12-25.sql :
-- relancer ensuite un de ces fichiers remettrait l'ancienne version, relancer alors celui-ci.
-- Ne pas lancer sur la base du site (Jobello) : sa push_server_due est celle de rappels-frais.sql, jamais posée ici (vérifié dans
-- la base Jobolino le 31/12 : pas de jobello_rappel_frais). Si rappels-frais.sql y est posé un jour, reprendre ici son étape « frais ».
--
-- Essai du 31/12 avec un compte ordinaire (transaction annulée) : il ne lit et ne modifie que ses propres lignes et fichiers,
-- il ne peut ni s'offrir Coach+, ni toucher aux réglages. Restaient trois façons de gêner TOUT LE MONDE depuis son compte :
-- 1. des préférences de notification illisibles arrêtaient l'envoi des notifications de tous ;
-- 2. aucune limite de taille ni de nombre (fiches, fichiers, rappels) ;
-- 3. une date écrite par la personne la faisait passer devant tous les autres dans la file des envois.

-- ---------- 1. notifications ----------
-- à l'entrée : seulement des oui / non dans les préférences, rien de démesuré
create or replace function public.push_subs_propre() returns trigger language plpgsql set search_path = public as $$
begin
  if pg_column_size(new.sub) > 16000 or length(new.endpoint) > 4000 then raise exception 'appareil refusé'; end if;
  new.prefs := case when jsonb_typeof(new.prefs) = 'object' then
    (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from (select k, v from jsonb_each(new.prefs) e(k, v) where jsonb_typeof(v) = 'boolean' and length(k) <= 40 limit 60) x)
    else '{}'::jsonb end;
  return new;
end $$;
drop trigger if exists push_subs_propre on public.push_subs;
create trigger push_subs_propre before insert or update on public.push_subs for each row execute function public.push_subs_propre();

create or replace function public.push_queue_limites() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if length(new.key) > 300 or length(new.kind) > 40 then return null; end if;
  new.title := left(new.title, 300); new.body := left(new.body, 2000); new.url := left(new.url, 1000);
  -- 500 rappels en attente par personne (13 au plus aujourd'hui) : au-delà, le rappel n'est pas ajouté
  if tg_op = 'INSERT' and new.sent_at is null
     and not exists (select 1 from push_queue q where q.user_id = new.user_id and q.app = new.app and q.key = new.key)
     and (select count(*) from push_queue q where q.user_id = new.user_id and q.sent_at is null) >= 500 then return null; end if;
  return new;
end $$;
drop trigger if exists push_queue_limites on public.push_queue;
create trigger push_queue_limites before insert or update on public.push_queue for each row execute function public.push_queue_limites();

-- à la sortie : plus aucune conversion de ce que la personne a écrit ; 20 rappels et 10 appareils par personne à chaque passage (toutes les minutes)
create or replace function public.push_server_due(p_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  if (select cron_secret from push_config where id = 1) is distinct from p_secret then raise exception 'non autorisé'; end if;
  with due as (
    update push_queue set sent_at = now()
    where sent_at is null and send_at <= now()
    returning user_id, app, key, kind, send_at, title, body, url
  ), rang as (
    select d.*, row_number() over (partition by d.user_id order by (d.kind = 'test') desc, d.send_at desc, d.key) n
    from due d where d.send_at > now() - interval '12 hours' -- un rappel trop vieux (serveur arrêté) n'est plus envoyé
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', d.key, 'kind', d.kind, 'title', d.title, 'body', d.body, 'url', d.url,
    'subs', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'sub', s.sub)), '[]'::jsonb)
             from (select * from push_subs x where x.user_id = d.user_id and x.app = d.app order by x.updated_at desc limit 10) s
             where d.kind = 'test' or coalesce(s.prefs->>d.kind, '') <> 'false')
  )), '[]'::jsonb) into out
  from rang d where d.n <= 20;
  return out;
end $$;
revoke all on function public.push_server_due(text) from public;
grant execute on function public.push_server_due(text) to anon, authenticated;

-- ---------- 2. tailles ----------
-- Le plus gros compte au 31/12 : 383 lignes, 3 Mo en tout, 0,4 Mo pour la plus grosse ligne. Rien ne change pour le serveur (service_role).
create or replace function public.docs_ligne() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if length(new.path) > 300 or length(new.col) > 100 then raise exception 'nom de fiche trop long'; end if;
  if pg_column_size(new.data) > 3000000 then raise exception 'fiche trop lourde (3 Mo au maximum)'; end if;
  return new;
end $$;
drop trigger if exists docs_ligne on public.docs;
create trigger docs_ligne before insert or update on public.docs for each row execute function public.docs_ligne();

create or replace function public.docs_total() returns trigger language plpgsql set search_path = public as $$
declare n bigint; t bigint;
begin
  if current_user not in ('authenticated', 'anon') then return null; end if;
  -- une petite modification n'agrandit pas vraiment le compte : le total n'est recompté que pour les ajouts et les grosses lignes
  if tg_op = 'UPDATE' and not exists (select 1 from nouvelles x where pg_column_size(x.data) > 100000) then return null; end if;
  select count(*), coalesce(sum(pg_column_size(data)), 0) into n, t from docs where owner = auth.uid();
  if tg_op = 'INSERT' and n > 10000 then raise exception 'trop de fiches sur ce compte'; end if;
  if t > 100000000 then raise exception 'ce compte est plein'; end if;
  return null;
end $$;
drop trigger if exists docs_total_ajout on public.docs;
create trigger docs_total_ajout after insert on public.docs referencing new table as nouvelles for each statement execute function public.docs_total();
drop trigger if exists docs_total_modif on public.docs;
create trigger docs_total_modif after update on public.docs referencing new table as nouvelles for each statement execute function public.docs_total();

-- fichiers : 25 Mo par fichier (l'appli en accepte 8), 3 000 fichiers et 500 Mo par personne
update storage.buckets set file_size_limit = 26214400 where id = 'fichiers' and file_size_limit is distinct from 26214400;
create or replace function public.fichiers_place() returns boolean language sql stable security definer set search_path = public, storage as $$
  select count(*) < 3000 and coalesce(sum((o.metadata->>'size')::bigint), 0) < 500000000
  from storage.objects o where o.bucket_id = 'fichiers' and (storage.foldername(o.name))[1] = auth.uid()::text;
$$;
revoke all on function public.fichiers_place() from public, anon;
grant execute on function public.fichiers_place() to authenticated, service_role;
drop policy if exists "fichiers place" on storage.objects;
create policy "fichiers place" on storage.objects as restrictive for insert to authenticated with check (bucket_id <> 'fichiers' or public.fichiers_place());

-- droits jamais utilisés par l'appli : vider une table d'un coup ne passe pas par la règle « chacun ses données »
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;

-- ---------- 3. chacun son tour dans la file des envois (correctifs-tour-11-2026-12-25.sql, seul le tri change) ----------
create or replace function coachplus.prendre() returns jsonb language plpgsql security definer set search_path = public, coachplus as $$
declare d public.docs; eid bigint;
begin
  -- tour 11 : arrêté net APRÈS un clic qui a pu envoyer (envoi.clic = numéro de cet envoi) : jamais remise en file
  update public.docs x set data = x.data || jsonb_build_object(
      'envoi', (x.data->'envoi') || jsonb_build_object('statut', 'bloquee', 'action', 'main', 'parToi', false, 'fin', now(),
        'raison', 'À vérifier par toi : l''agent s''est arrêté après avoir cliqué, ta candidature est peut-être déjà partie.'),
      'historique', coalesce(x.data->'historique', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('date', to_char(now() at time zone 'Europe/Paris', 'YYYY-MM-DD'),
        'texte', 'À vérifier par toi : l''agent s''est arrêté après avoir cliqué. Regarde tes mails avant de renvoyer.'))),
    updated_at = now()
  from coachplus.envois e
  where e.fin is null and e.debut < now() - interval '45 minutes'
    and x.owner = e.owner and x.path = 'candidatures/' || e.cand_id and x.col = 'candidatures'
    and x.data->'envoi'->>'statut' = 'en_cours' and x.data->'envoi'->>'agent' = 'coachplus'
    and x.data->'envoi'->>'clic' = e.id::text
    and not exists (select 1 from coachplus.envois n where n.owner = e.owner and n.cand_id = e.cand_id and n.fin is null and n.debut >= now() - interval '45 minutes');
  -- candidature « en cours » dont l'envoi est resté sans fin depuis 45 minutes (agent arrêté net) : remise en file
  update public.docs x set data = jsonb_set(x.data, '{envoi,statut}', '"valide"')
  from coachplus.envois e
  where e.fin is null and e.debut < now() - interval '45 minutes'
    and x.owner = e.owner and x.path = 'candidatures/' || e.cand_id and x.col = 'candidatures'
    and x.data->'envoi'->>'statut' = 'en_cours' and x.data->'envoi'->>'agent' = 'coachplus'
    -- pas si la même candidature a été reprise depuis par un envoi plus récent
    and not exists (select 1 from coachplus.envois n where n.owner = e.owner and n.cand_id = e.cand_id and n.fin is null and n.debut >= now() - interval '45 minutes');
  -- l'envoi resté sans fin ne bloque plus le compte
  update coachplus.envois set fin = now(), resultat = 'erreur', raison = 'Agent arrêté avant la fin'
  where fin is null and debut < now() - interval '45 minutes';
  select * into d from public.docs x
  where x.col = 'candidatures'
    and x.data->>'statut' = 'a_envoyer'
    and x.data->'envoi'->>'statut' = 'valide'
    and coachplus.a_des_fichiers(x.data->'envoi')
    and coalesce(x.data->'envoi'->>'consigne', '') <> ''
    and coachplus.peut_envoyer(x.owner)
    and coachplus.pour_serveur(x.owner, x.data->'envoi')
  -- 31/12/2026 : chacun son tour. « valideLe » est écrit par la personne : à lui seul, il laissait passer devant tout le monde.
  -- D'abord qui a le moins d'agents au travail, puis qui a été servi il y a le plus longtemps, puis sa candidature la plus ancienne.
  order by (select count(*) from coachplus.envois e where e.owner = x.owner and e.fin is null),
    (select max(e.debut) from coachplus.envois e where e.owner = x.owner) nulls first,
    x.data->'envoi'->>'valideLe' nulls last, x.updated_at
  limit 1 for update skip locked;
  if not found then return null; end if;

  update public.docs set data = jsonb_set(data, '{envoi}', coalesce(data->'envoi', '{}'::jsonb) || jsonb_build_object('statut', 'en_cours', 'agent', 'coachplus', 'debut', now(), 'via', 'Agent Coach+')), updated_at = now()
  where owner = d.owner and path = d.path returning * into d;
  insert into coachplus.envois (owner, cand_id) values (d.owner, split_part(d.path, '/', 2)) returning id into eid;
  return jsonb_build_object('envoi_id', eid, 'owner', d.owner, 'path', d.path, 'data', d.data);
end $$;

revoke all on function coachplus.prendre() from public, anon, authenticated;
grant execute on function coachplus.prendre() to service_role;
