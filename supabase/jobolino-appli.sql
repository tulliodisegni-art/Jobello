-- Base « Jobolino » (appli des stores) : la partie Jobolino de la base « Jobello », copiée le 18/12/2026.
-- Le site Jobolino (sur invitation) et les tâches automatiques de Tullio restent sur la base « Jobello ».
-- Pas de notifications web ici (l'appli des stores ne les a pas encore), pas de liste d'attente ni d'invitations (site seulement).

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;

-- ---------- données de chaque compte (même forme que sur la base Jobello) ----------
create table if not exists public.docs (
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  path text not null,
  col text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (owner, path)
);
create index if not exists docs_owner_col on public.docs (owner, col);
alter table public.docs enable row level security;
drop policy if exists "chacun ses donnees" on public.docs;
create policy "chacun ses donnees" on public.docs for all to public using (owner = auth.uid()) with check (owner = auth.uid());
grant select, insert, update, delete on public.docs to anon, authenticated, service_role;

-- ---------- réglages serveur (secret du cron) et rappels (tables gardées pour que l'appli ne bute sur rien) ----------
create table if not exists public.push_config (
  id integer primary key default 1 check (id = 1),
  cron_secret text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  vapid_public text,
  vapid_private jsonb
);
alter table public.push_config enable row level security;
insert into public.push_config (id) values (1) on conflict (id) do nothing;
revoke all on public.push_config from anon, authenticated;
grant all on public.push_config to service_role;

create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  app text not null,
  sub jsonb not null,
  prefs jsonb not null default '{}'::jsonb,
  appareil text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs (user_id, app);
alter table public.push_subs enable row level security;
drop policy if exists "mes appareils" on public.push_subs;
create policy "mes appareils" on public.push_subs for select to authenticated using (user_id = auth.uid());
drop policy if exists "retirer mes appareils" on public.push_subs;
create policy "retirer mes appareils" on public.push_subs for delete to authenticated using (user_id = auth.uid());
grant select, delete on public.push_subs to authenticated;
grant all on public.push_subs to service_role;

create table if not exists public.push_queue (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  app text not null,
  key text not null,
  kind text not null,
  send_at timestamptz not null,
  title text not null,
  body text,
  url text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, app, key)
);
create index if not exists push_queue_due on public.push_queue (send_at) where sent_at is null;
alter table public.push_queue enable row level security;
drop policy if exists "mes rappels" on public.push_queue;
create policy "mes rappels" on public.push_queue for select to authenticated using (user_id = auth.uid());
grant select on public.push_queue to authenticated;
grant all on public.push_queue to service_role;

create table if not exists public.offres_config (
  id integer primary key default 1 check (id = 1),
  adzuna_id text,
  adzuna_key text,
  maj timestamptz
);
alter table public.offres_config enable row level security;
revoke all on public.offres_config from anon, authenticated;
grant all on public.offres_config to service_role;

-- ---------- départ immédiat des agents (fonction réservée, fermée par défaut : aucun compte n'y a accès ici) ----------
create schema if not exists agents_prive;
revoke all on schema agents_prive from public, anon, authenticated;
create table if not exists agents_prive.fire (
  owner uuid primary key,
  trigger_id text not null,
  secret_id uuid,
  actif boolean not null default true,
  en_cours boolean not null default false,
  en_cours_le timestamptz,
  chrome boolean,
  updated_at timestamptz not null default now(),
  lie_le timestamptz,
  ouvert boolean not null default true
);
create table if not exists agents_prive.fire_log (
  id bigserial primary key,
  owner uuid not null,
  at timestamptz not null default now(),
  raison text,
  request_id bigint
);
create index if not exists fire_log_owner_at on agents_prive.fire_log (owner, at desc);

CREATE OR REPLACE FUNCTION agents_prive.pending(p_owner uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select count(*) from public.docs d,
            jsonb_array_elements(case when jsonb_typeof(d.data->'liste') = 'array' then d.data->'liste' else '[]'::jsonb end) x
          where d.owner = p_owner and d.path = 'demandes/dossiers' and x->>'auto' = 'true' and x->>'statut' = 'en_attente'), 0)::int
       + coalesce((select count(*) from public.docs d
          where d.owner = p_owner and d.col = 'candidatures' and d.data->>'statut' = 'a_envoyer' and d.data->'envoi'->>'statut' = 'valide'), 0)::int
$function$;

CREATE OR REPLACE FUNCTION agents_prive.try_fire(p_owner uuid, p_raison text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r agents_prive.fire; tok text; rid bigint;
begin
  select * into r from agents_prive.fire where owner = p_owner and actif and secret_id is not null for update;
  if not found then return; end if;
  if r.en_cours and coalesce(r.en_cours_le, 'epoch'::timestamptz) > now() - interval '25 minutes' then return; end if;
  if exists (select 1 from agents_prive.fire_log where owner = p_owner and at > now() - interval '20 seconds') then return; end if;
  if (select count(*) from agents_prive.fire_log where owner = p_owner and at > now() - interval '1 hour') >= 20 then return; end if;
  select decrypted_secret into tok from vault.decrypted_secrets where id = r.secret_id;
  if tok is null or tok = '' then return; end if;
  rid := net.http_post(
    url := 'https://api.anthropic.com/v1/claude_code/routines/' || r.trigger_id || '/fire',
    body := jsonb_build_object('text', 'Départ immédiat : ' || coalesce(p_raison, '')),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || tok,
      'anthropic-beta', 'experimental-cc-routine-2026-04-01',
      'anthropic-version', '2023-06-01',
      'Content-Type', 'application/json'),
    timeout_milliseconds := 20000);
  insert into agents_prive.fire_log (owner, raison, request_id) values (p_owner, p_raison, rid);
end $function$;

CREATE OR REPLACE FUNCTION agents_prive.on_docs()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n_new int := 0; n_old int := 0; s_new text; s_old text;
begin
  begin
    if not exists (select 1 from agents_prive.fire where owner = new.owner and actif and secret_id is not null) then return new; end if;
    if new.path = 'demandes/dossiers' then
      select count(*) into n_new from jsonb_array_elements(case when jsonb_typeof(new.data->'liste') = 'array' then new.data->'liste' else '[]'::jsonb end) x
        where x->>'auto' = 'true' and x->>'statut' = 'en_attente';
      if tg_op = 'UPDATE' then
        select count(*) into n_old from jsonb_array_elements(case when jsonb_typeof(old.data->'liste') = 'array' then old.data->'liste' else '[]'::jsonb end) x
          where x->>'auto' = 'true' and x->>'statut' = 'en_attente';
      end if;
      if n_new > n_old then perform agents_prive.try_fire(new.owner, 'nouvelle offre swipée'); end if;
    elsif new.col = 'candidatures' then
      s_new := new.data->'envoi'->>'statut';
      if tg_op = 'UPDATE' then s_old := old.data->'envoi'->>'statut'; end if;
      if s_new = 'valide' and new.data->>'statut' = 'a_envoyer' and s_old is distinct from 'valide' and s_old is distinct from 'en_cours' then
        perform agents_prive.try_fire(new.owner, 'candidature validée');
      end if;
    end if;
  exception when others then
    raise warning 'agents on_docs: %', sqlerrm; -- le départ immédiat ne doit jamais bloquer l'appli
  end;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION agents_prive.on_fin()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  begin
    if old.en_cours and not new.en_cours and coalesce(new.chrome, true) and agents_prive.pending(new.owner) > 0 then
      perform agents_prive.try_fire(new.owner, 'reste du travail');
    end if;
  exception when others then
    raise warning 'agents on_fin: %', sqlerrm;
  end;
  return new;
end $function$;

drop trigger if exists agents_on_docs on public.docs;
create trigger agents_on_docs after insert or update of data on public.docs for each row execute function agents_prive.on_docs();
drop trigger if exists agents_on_fin on agents_prive.fire;
create trigger agents_on_fin after update of en_cours on agents_prive.fire for each row execute function agents_prive.on_fin();

CREATE OR REPLACE FUNCTION public.agents_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r agents_prive.fire; l agents_prive.fire_log; st int; err text;
begin
  select * into r from agents_prive.fire where owner = auth.uid();
  if not found then return jsonb_build_object('disponible', false); end if;
  if not r.ouvert then
    -- départ immédiat automatique fermé : l'appli propose le bouton « Lancer mes agents maintenant » (page de la tâche Claude)
    return jsonb_build_object(
      'disponible', false,
      'lancer', r.trigger_id is not null,
      'tache', r.trigger_id,
      'enCours', r.en_cours and coalesce(r.en_cours_le, 'epoch'::timestamptz) > now() - interval '25 minutes',
      'enCoursLe', r.en_cours_le);
  end if;
  select * into l from agents_prive.fire_log where owner = r.owner and at >= coalesce(r.lie_le, '-infinity'::timestamptz) order by at desc limit 1;
  if l.request_id is not null then
    select status_code, error_msg into st, err from net._http_response where id = l.request_id;
  end if;
  return jsonb_build_object(
    'disponible', true,
    'relie', r.actif and r.secret_id is not null,
    'tache', r.trigger_id,
    'enCours', r.en_cours and coalesce(r.en_cours_le, 'epoch'::timestamptz) > now() - interval '25 minutes',
    'enCoursLe', r.en_cours_le,
    'dernier', l.at, 'raison', l.raison, 'statut', st, 'erreur', err);
end $function$;

CREATE OR REPLACE FUNCTION public.agents_set_token(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); r agents_prive.fire; t text := btrim(coalesce(p_token, ''));
begin
  if uid is null then raise exception 'Connecte-toi à Jobello'; end if;
  select * into r from agents_prive.fire where owner = uid for update;
  if not found then raise exception 'Le départ immédiat n''est pas encore ouvert sur ce compte'; end if;
  if length(t) < 20 or length(t) > 600 or t !~ '^[A-Za-z0-9_.-]+$' then raise exception 'Ce n''est pas la clé : copie le jeton de la tâche (il commence par sk-ant-)'; end if;
  if r.secret_id is null then
    r.secret_id := vault.create_secret(t, 'agents_fire_' || uid::text, 'Jeton du départ immédiat Jobello');
  else
    perform vault.update_secret(r.secret_id, t);
  end if;
  update agents_prive.fire set secret_id = r.secret_id, actif = true, en_cours = false, lie_le = now(), updated_at = now() where owner = uid;
  return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.agents_unlink()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); sid uuid;
begin
  if uid is null then raise exception 'Connecte-toi à Jobello'; end if;
  select secret_id into sid from agents_prive.fire where owner = uid for update;
  if sid is not null then perform vault.update_secret(sid, ''); end if;
  update agents_prive.fire set actif = false, updated_at = now() where owner = uid;
  return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.agents_reveil()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then return jsonb_build_object('ok', false); end if;
  if not exists (select 1 from agents_prive.fire where owner = uid) then return jsonb_build_object('ok', false); end if;
  n := agents_prive.pending(uid);
  if n > 0 then perform agents_prive.try_fire(uid, 'ordinateur allumé'); end if;
  return jsonb_build_object('ok', true, 'enAttente', n);
end $function$;


-- ---------- fonctions appelées par l'appli ----------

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

CREATE OR REPLACE FUNCTION public.offres_etat()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Depuis le 11/12/2026 la recherche auto passe par HelloWork et France Travail, sans clé : toujours active
  select jsonb_build_object('cle', true, 'source', 'HelloWork, France Travail', 'maj', '2026-12-11'::text)
$function$;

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

CREATE OR REPLACE FUNCTION public.push_sync(p_app text, p_kinds text[], p_items jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int;
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  delete from push_queue q where q.user_id = auth.uid() and q.app = p_app and q.sent_at is null and q.kind = any(p_kinds)
    and not exists (select 1 from jsonb_array_elements(p_items) i where i->>'key' = q.key);
  insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
    select auth.uid(), p_app, i->>'key', i->>'kind', (i->>'send_at')::timestamptz, i->>'title', i->>'body', i->>'url'
    from jsonb_array_elements(p_items) i where (i->>'send_at')::timestamptz > now() - interval '5 minutes'
  on conflict (user_id, app, key) do update set kind = excluded.kind, send_at = excluded.send_at, title = excluded.title, body = excluded.body, url = excluded.url
    where push_queue.sent_at is null;
  get diagnostics n = row_count;
  delete from push_queue where user_id = auth.uid() and sent_at < now() - interval '30 days';
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.push_register(p_app text, p_endpoint text, p_sub jsonb, p_prefs jsonb, p_appareil text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  insert into push_subs (endpoint, user_id, app, sub, prefs, appareil) values (p_endpoint, auth.uid(), p_app, p_sub, coalesce(p_prefs, '{}'), p_appareil)
  on conflict (endpoint) do update set user_id = auth.uid(), app = excluded.app, sub = excluded.sub, prefs = excluded.prefs, appareil = coalesce(excluded.appareil, push_subs.appareil), updated_at = now();
end $function$;

CREATE OR REPLACE FUNCTION public.push_public_key()
 RETURNS text
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select vapid_public from push_config where id = 1 $function$;

CREATE OR REPLACE FUNCTION public.push_test(p_app text, p_title text, p_body text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
  values (auth.uid(), p_app, 'test:' || extract(epoch from now())::bigint, 'test', now(), p_title, p_body, './');
$function$;


-- Conservation (même règle que sur la base Jobello) : rappels envoyés depuis 30 jours, comptes sans connexion depuis 3 ans
create or replace function public.jobello_conservation()
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  delete from push_queue where app = 'jobello' and sent_at is not null and sent_at < now() - interval '30 days';
  delete from docs d
  using auth.users u
  where d.owner = u.id
    and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '3 years';
end $function$;

-- ---------- droits sur les fonctions (comme sur la base Jobello) ----------
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated, service_role;
revoke all on function public.offres_etat() from public, anon;
grant execute on function public.offres_etat() to authenticated, service_role;
revoke all on function public.offres_set_cle(text, text) from public, anon;
grant execute on function public.offres_set_cle(text, text) to authenticated, service_role;
revoke all on function public.push_sync(text, text[], jsonb) from public, anon;
grant execute on function public.push_sync(text, text[], jsonb) to authenticated, service_role;
revoke all on function public.push_register(text, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.push_register(text, text, jsonb, jsonb, text) to authenticated, service_role;
revoke all on function public.push_test(text, text, text) from public, anon;
grant execute on function public.push_test(text, text, text) to authenticated, service_role;
revoke all on function public.jobello_conservation() from public, anon, authenticated;
grant execute on function public.jobello_conservation() to service_role;
revoke all on all functions in schema agents_prive from public, anon, authenticated;

-- ---------- fichiers (CV, pièces jointes, PDF envoyés) ----------
insert into storage.buckets (id, name, public) values ('fichiers', 'fichiers', false) on conflict (id) do nothing;
drop policy if exists "chacun ses fichiers" on storage.objects;
create policy "chacun ses fichiers" on storage.objects for all to public
  using (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (auth.uid())::text)
  with check (bucket_id = 'fichiers' and (storage.foldername(name))[1] = (auth.uid())::text);

-- ---------- tâches planifiées ----------
select cron.schedule('jobello-conservation', '15 3 * * *', 'select public.jobello_conservation()');
select cron.schedule('offres-auto', '5 6 * * *', $cron$
  select net.http_post(
    url := 'https://plfxbkyxgjeovxlahasg.supabase.co/functions/v1/offres',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron', (select cron_secret from public.push_config where id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
$cron$);
