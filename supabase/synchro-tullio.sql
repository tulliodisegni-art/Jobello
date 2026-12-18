-- Synchro du compte de Tullio entre la base « Jobello » (vvxkkq…, site + agents) et la base « Jobolino » (plfxbkyx…, appli des stores).
-- Installée le 18/12/2026. Sans elle, l'appli des stores ne voyait pas le travail des agents (tâches Claude du projet Jobello).
-- Ordre : 00 dans les deux bases, 01 + 03 dans la base Jobello, 02 (avec l'empreinte de la clé) dans la base Jobolino.
-- Arrêter : update synchro.etat set actif = false (base Jobello) ou select cron.unschedule('jobolino-synchro').

-- ========== 00 : commun aux deux bases ==========
-- Synchro du compte de Tullio entre la base « Jobello » (site + agents) et la base « Jobolino » (appli des stores).
-- Partie COMMUNE aux deux bases : journal des changements, trigger, application des changements reçus.
-- Seul le compte de Tullio (36cd7f8d-…) est concerné, et seulement les données Jobolino.
create schema if not exists synchro;
revoke all on schema synchro from public, anon, authenticated;

create table if not exists synchro.journal (
  id bigserial primary key,
  path text not null,
  le timestamptz not null default clock_timestamp()
);
create index if not exists journal_path_le on synchro.journal (path, le desc);
revoke all on synchro.journal from public, anon, authenticated;

-- note chaque changement fait ICI (appli, site, agents) ; pas ceux qui viennent de l'autre base (drapeau synchro.en_cours)
create or replace function synchro.noter()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_owner uuid; v_path text; v_col text;
begin
  begin
    if coalesce(current_setting('synchro.en_cours', true), '') = '1' then return null; end if;
    if tg_op = 'DELETE' then v_owner := old.owner; v_path := old.path; v_col := old.col;
    else v_owner := new.owner; v_path := new.path; v_col := new.col; end if;
    if v_owner = '36cd7f8d-6cb5-4dcc-8a44-b915f98212f2'::uuid
       and v_col !~ '^(mijonote|goodfood|repz|qg|rc|rl|gf|mj|mach1|reparloc|cozyspots)(/|$)' then
      insert into synchro.journal (path) values (v_path);
    end if;
  exception when others then
    raise warning 'synchro noter: %', sqlerrm; -- ne doit jamais bloquer l'appli
  end;
  return null;
end $function$;
drop trigger if exists synchro_noter on public.docs;
create trigger synchro_noter after insert or update or delete on public.docs
  for each row execute function synchro.noter();

-- applique les changements venus de l'autre base ; le plus récent gagne (heure du serveur où le changement a été fait)
-- garde-fou : jamais plus de 5 suppressions d'un coup (ex. compte supprimé dans une base, ménage automatique)
create or replace function synchro.appliquer(p_changes jsonb)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  c jsonb; n integer := 0;
  tullio constant uuid := '36cd7f8d-6cb5-4dcc-8a44-b915f98212f2';
  suppr_ok boolean;
begin
  if jsonb_typeof(p_changes) <> 'array' then return 0; end if;
  suppr_ok := (select count(*) from jsonb_array_elements(p_changes) x where coalesce((x->>'supprime')::boolean, false)) <= 5;
  perform set_config('synchro.en_cours', '1', true);
  for c in select x from jsonb_array_elements(p_changes) x loop
    continue when coalesce(c->>'path', '') = '';
    continue when coalesce(c->>'col', '') ~ '^(mijonote|goodfood|repz|qg|rc|rl|gf|mj|mach1|reparloc|cozyspots)(/|$)';
    continue when exists (select 1 from synchro.journal j where j.path = c->>'path' and j.le > (c->>'le')::timestamptz);
    if coalesce((c->>'supprime')::boolean, false) then
      continue when not suppr_ok;
      delete from public.docs x where x.owner = tullio and x.path = c->>'path';
    else
      continue when coalesce(c->>'col', '') = '' or c->'data' is null or jsonb_typeof(c->'data') = 'null';
      insert into public.docs as d (owner, path, col, data, updated_at)
      values (tullio, c->>'path', c->>'col', c->'data', coalesce((c->>'updated_at')::timestamptz, now()))
      on conflict (owner, path) do update
        set col = excluded.col, data = excluded.data, updated_at = excluded.updated_at
        where d.data is distinct from excluded.data or d.col is distinct from excluded.col;
    end if;
    n := n + 1;
  end loop;
  perform set_config('synchro.en_cours', '', true);
  return n;
end $function$;
revoke all on function synchro.appliquer(jsonb) from public, anon, authenticated;

-- les changements notés ici après p_apres (100 lignes du journal au plus), avec l'état actuel de chaque document
create or replace function synchro.changements(p_apres bigint)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare m bigint; r jsonb;
begin
  -- les changements des 5 dernières secondes attendent le passage suivant (une écriture encore en cours ne doit pas être sautée)
  select max(id) into m from (select j.id from synchro.journal j where j.id > coalesce(p_apres, 0)
    and j.le < clock_timestamp() - interval '5 seconds' order by j.id limit 100) t;
  if m is null then return jsonb_build_object('max', null, 'changes', '[]'::jsonb); end if;
  select coalesce(jsonb_agg(jsonb_build_object('path', p.path, 'le', p.le, 'col', d.col, 'data', d.data,
           'updated_at', d.updated_at, 'supprime', d.path is null)), '[]'::jsonb)
    into r
    from (select j.path, max(j.le) as le from synchro.journal j where j.id > coalesce(p_apres, 0) and j.id <= m group by j.path) p
    left join public.docs d on d.owner = '36cd7f8d-6cb5-4dcc-8a44-b915f98212f2'::uuid and d.path = p.path;
  return jsonb_build_object('max', m, 'changes', r);
end $function$;
revoke all on function synchro.changements(bigint) from public, anon, authenticated;

-- ========== 01 : base Jobello (mène la synchro) ==========
-- Base « Jobello » (vvxkkq…, site + agents) : c'est elle qui mène la synchro, toutes les minutes (pg_cron + pg_net).
-- La clé est tirée au hasard ici et ne sort que vers la base Jobolino (dans le corps des appels) : seule son empreinte y est posée.
create table if not exists synchro.cle (
  id integer primary key default 1 check (id = 1),
  cle text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
revoke all on synchro.cle from public, anon, authenticated;
insert into synchro.cle (id) values (1) on conflict (id) do nothing;

create table if not exists synchro.etat (
  id integer primary key default 1 check (id = 1),
  lu bigint not null default 0,          -- dernier numéro du journal de la base Jobolino déjà appliqué ici
  envoye bigint not null default 0,      -- dernier numéro du journal d'ici déjà appliqué là-bas
  req_lire bigint, req_lire_le timestamptz,
  req_ecrire bigint, req_ecrire_le timestamptz, req_ecrire_max bigint,
  dernier_ok timestamptz, derniere_erreur text, derniere_erreur_le timestamptz,
  actif boolean not null default true
);
revoke all on synchro.etat from public, anon, authenticated;
insert into synchro.etat (id) values (1) on conflict (id) do nothing;

create or replace function synchro.tic()
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  e synchro.etat;
  k text;
  rep record;
  p jsonb;
  n integer;
  msg text := '';
  base constant text := 'https://plfxbkyxgjeovxlahasg.supabase.co/rest/v1/rpc/';
  hdr constant jsonb := jsonb_build_object('apikey', 'sb_publishable_SqXqsjyHPQ9D8bb7k_JdfQ_VYYqN8Hv', 'Content-Type', 'application/json');
begin
  select * into e from synchro.etat where id = 1 for update skip locked;
  if not found or not e.actif then return 'pas actif'; end if;
  select c.cle into k from synchro.cle c where c.id = 1;

  -- 1. réponse de la dernière lecture (changements faits dans l'appli)
  if e.req_lire is not null then
    select r.status_code, r.content, r.error_msg into rep from net._http_response r where r.id = e.req_lire;
    if found then
      if rep.status_code = 200 then
        p := rep.content::jsonb;
        n := synchro.appliquer(p->'changes');
        if (p->>'max') is not null then e.lu := greatest(e.lu, (p->>'max')::bigint); end if;
        e.dernier_ok := now();
        msg := msg || 'reçus ' || n || '. ';
      else
        e.derniere_erreur := 'lire ' || coalesce(rep.status_code::text, '?') || ' ' || left(coalesce(rep.error_msg, rep.content, ''), 300);
        e.derniere_erreur_le := now();
      end if;
      e.req_lire := null;
    elsif e.req_lire_le < now() - interval '3 minutes' then
      e.req_lire := null;
    end if;
  end if;

  -- 2. réponse du dernier envoi (changements faits ici)
  if e.req_ecrire is not null then
    select r.status_code, r.content, r.error_msg into rep from net._http_response r where r.id = e.req_ecrire;
    if found then
      if rep.status_code = 200 then
        e.envoye := greatest(e.envoye, e.req_ecrire_max);
        e.dernier_ok := now();
        msg := msg || 'envoyés ' || coalesce(rep.content, '?') || '. ';
      else
        e.derniere_erreur := 'ecrire ' || coalesce(rep.status_code::text, '?') || ' ' || left(coalesce(rep.error_msg, rep.content, ''), 300);
        e.derniere_erreur_le := now();
      end if;
      e.req_ecrire := null;
    elsif e.req_ecrire_le < now() - interval '3 minutes' then
      e.req_ecrire := null;
    end if;
  end if;

  -- 3. nouvelles demandes (parties après la fin de cette transaction)
  if e.req_lire is null then
    e.req_lire := net.http_post(url := base || 'jobolino_synchro_lire',
      body := jsonb_build_object('p_cle', k, 'p_apres', e.lu), headers := hdr, timeout_milliseconds := 30000);
    e.req_lire_le := now();
  end if;
  if e.req_ecrire is null then
    p := synchro.changements(e.envoye);
    if (p->>'max') is not null then
      e.req_ecrire := net.http_post(url := base || 'jobolino_synchro_ecrire',
        body := jsonb_build_object('p_cle', k, 'p_changes', p->'changes'), headers := hdr, timeout_milliseconds := 30000);
      e.req_ecrire_le := now();
      e.req_ecrire_max := (p->>'max')::bigint;
    end if;
  end if;

  update synchro.etat set lu = e.lu, envoye = e.envoye, req_lire = e.req_lire, req_lire_le = e.req_lire_le,
    req_ecrire = e.req_ecrire, req_ecrire_le = e.req_ecrire_le, req_ecrire_max = e.req_ecrire_max,
    dernier_ok = e.dernier_ok, derniere_erreur = e.derniere_erreur, derniere_erreur_le = e.derniere_erreur_le
  where id = 1;

  delete from synchro.journal j where j.id <= e.envoye and j.le < now() - interval '7 days';
  return msg;
end $function$;
revoke all on function synchro.tic() from public, anon, authenticated;
-- (le cron est posé à la fin, une fois la base Jobolino prête : 03_cron_ancienne.sql)

-- ========== 02 : base Jobolino ==========
-- Base « Jobolino » (plfxbkyx…, appli des stores) : répond aux appels de la base Jobello (après 00_commun.sql).
create table if not exists synchro.cle (
  id integer primary key default 1 check (id = 1),
  empreinte text not null
);
revoke all on synchro.cle from public, anon, authenticated;
insert into synchro.cle (id, empreinte) values (1, '__EMPREINTE__')
  on conflict (id) do update set empreinte = excluded.empreinte;

create or replace function public.jobolino_synchro_lire(p_cle text, p_apres bigint default 0)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not exists (select 1 from synchro.cle c where c.empreinte = encode(extensions.digest(coalesce(p_cle, ''), 'sha256'), 'hex')) then
    raise exception 'refusé';
  end if;
  delete from synchro.journal j where j.le < now() - interval '7 days';
  return synchro.changements(p_apres);
end $function$;

create or replace function public.jobolino_synchro_ecrire(p_cle text, p_changes jsonb)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not exists (select 1 from synchro.cle c where c.empreinte = encode(extensions.digest(coalesce(p_cle, ''), 'sha256'), 'hex')) then
    raise exception 'refusé';
  end if;
  return synchro.appliquer(p_changes);
end $function$;

revoke all on function public.jobolino_synchro_lire(text, bigint) from public, authenticated;
revoke all on function public.jobolino_synchro_ecrire(text, jsonb) from public, authenticated;
grant execute on function public.jobolino_synchro_lire(text, bigint) to anon;
grant execute on function public.jobolino_synchro_ecrire(text, jsonb) to anon;

-- pour comparer les deux bases au démarrage (empreinte de chaque document)
create or replace function public.jobolino_synchro_empreintes(p_cle text)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
begin
  if not exists (select 1 from synchro.cle c where c.empreinte = encode(extensions.digest(coalesce(p_cle, ''), 'sha256'), 'hex')) then
    raise exception 'refusé';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('path', d.path, 'md5', md5(d.data::text), 'updated_at', d.updated_at)), '[]'::jsonb)
          from public.docs d where d.owner = '36cd7f8d-6cb5-4dcc-8a44-b915f98212f2'::uuid);
end $function$;
revoke all on function public.jobolino_synchro_empreintes(text) from public, authenticated;
grant execute on function public.jobolino_synchro_empreintes(text) to anon;

-- l'appli se met à jour d'elle-même quand un agent change quelque chose (comme sur le site)
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;

-- ========== 03 : base Jobello, en dernier ==========
select cron.schedule('jobolino-synchro', '* * * * *', 'select synchro.tic()');
