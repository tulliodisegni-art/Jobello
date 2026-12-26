-- Coach+ : agents sur serveur qui envoient les candidatures gardées (base de l'appli « Jobolino », plfxbkyxgjeovxlahasg).
-- À lancer dans l'éditeur SQL de la base Jobolino, APRÈS supabase/jobolino-appli.sql. Rejouable sans risque.
--
-- Qui a droit aux agents : la table coachplus.abonnes, que seul le serveur peut écrire (Stripe, Apple, ou à la main).
-- Une personne ne peut donc pas s'ajouter elle-même en modifiant ses données.
-- Le travail : une candidature dont statut = 'a_envoyer' et envoi.statut = 'valide', avec ses PDF (envoi.fichiers)
-- et sa consigne (envoi.consigne), appartenant à un abonné actif sous son plafond du mois.

create schema if not exists coachplus;
revoke all on schema coachplus from public, anon, authenticated;
grant usage on schema coachplus to service_role;

create table if not exists coachplus.abonnes (
  owner uuid primary key references auth.users(id) on delete cascade,
  actif boolean not null default true,
  source text not null default 'manuel',          -- stripe | apple | manuel
  jusqu_au timestamptz,                          -- fin de la période payée (null = sans limite, ex. compte de Tullio)
  plafond_mois int not null default 60,          -- candidatures envoyées par les agents, par mois
  updated_at timestamptz not null default now()
);

create table if not exists coachplus.envois (
  id bigserial primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  cand_id text not null,
  debut timestamptz not null default now(),
  fin timestamptz,
  resultat text,                                 -- envoyee | bloquee | erreur
  action text,
  raison text,
  etapes int,
  modele text,
  jetons jsonb,
  cout_usd numeric(8,4)
);
create index if not exists envois_owner_debut on coachplus.envois (owner, debut desc);
grant all on all tables in schema coachplus to service_role;
grant all on all sequences in schema coachplus to service_role;

create or replace function coachplus.abonne_actif(p_owner uuid) returns boolean language sql stable as $$
  select exists (select 1 from coachplus.abonnes a where a.owner = p_owner and a.actif and (a.jusqu_au is null or a.jusqu_au > now()));
$$;

-- Envois du mois en cours (heure de Paris) qui comptent dans le plafond : les candidatures vraiment parties
create or replace function coachplus.utilises_mois(p_owner uuid) returns int language sql stable as $$
  select count(*)::int from coachplus.envois e
  where e.owner = p_owner and e.resultat = 'envoyee'
    and e.debut >= date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris';
$$;

-- Le serveur prend la prochaine candidature à envoyer (une seule à la fois, sans doublon entre deux agents)
create or replace function coachplus.prendre() returns jsonb language plpgsql security definer set search_path = public, coachplus as $$
declare d public.docs; eid bigint;
begin
  -- Une candidature restée « en cours » plus de 20 minutes (agent arrêté net) repart dans la file
  update public.docs set data = jsonb_set(data, '{envoi,statut}', '"valide"')
  where col = 'candidatures' and data->'envoi'->>'statut' = 'en_cours' and data->'envoi'->>'agent' = 'coachplus'
    and (data->'envoi'->>'debut')::timestamptz < now() - interval '20 minutes';

  select * into d from public.docs x
  where x.col = 'candidatures'
    and x.data->>'statut' = 'a_envoyer'
    and x.data->'envoi'->>'statut' = 'valide'
    and jsonb_array_length(coalesce(x.data->'envoi'->'fichiers', '[]'::jsonb)) > 0
    and coalesce(x.data->'envoi'->>'consigne', '') <> ''
    and coachplus.abonne_actif(x.owner)
    and coachplus.utilises_mois(x.owner) < (select plafond_mois from coachplus.abonnes a where a.owner = x.owner)
  order by x.data->'envoi'->>'valideLe' nulls last, x.updated_at
  limit 1 for update skip locked;
  if not found then return null; end if;

  update public.docs set data = jsonb_set(data, '{envoi}', coalesce(data->'envoi', '{}'::jsonb) || jsonb_build_object('statut', 'en_cours', 'agent', 'coachplus', 'debut', now(), 'via', 'Agent Coach+')), updated_at = now()
  where owner = d.owner and path = d.path returning * into d;
  insert into coachplus.envois (owner, cand_id) values (d.owner, split_part(d.path, '/', 2)) returning id into eid;
  return jsonb_build_object('envoi_id', eid, 'owner', d.owner, 'path', d.path, 'data', d.data);
end $$;

-- Le serveur note le résultat : la candidature (fusion avec ce qu'elle contient MAINTENANT) et le coût réel
create or replace function coachplus.finir(p_envoi_id bigint, p_patch jsonb, p_histo jsonb, p_suivi jsonb) returns void
language plpgsql security definer set search_path = public, coachplus as $$
declare e coachplus.envois;
begin
  select * into e from coachplus.envois where id = p_envoi_id for update;
  if not found then return; end if;
  update public.docs set
    data = (data || (p_patch - 'envoi')) || jsonb_build_object(
      'envoi', coalesce(data->'envoi', '{}'::jsonb) || coalesce(p_patch->'envoi', '{}'::jsonb),
      'historique', coalesce(data->'historique', '[]'::jsonb) || coalesce(p_histo, '[]'::jsonb)),
    updated_at = now()
  where owner = e.owner and path = 'candidatures/' || e.cand_id;
  update coachplus.envois set fin = now(), resultat = p_suivi->>'resultat', action = p_suivi->>'action', raison = p_suivi->>'raison',
    etapes = (p_suivi->>'etapes')::int, modele = p_suivi->>'modele', jetons = p_suivi->'jetons', cout_usd = (p_suivi->>'cout_usd')::numeric
  where id = p_envoi_id;
end $$;

-- Combien de candidatures attendent un agent (le réveil du serveur ne part que s'il y en a)
create or replace function coachplus.en_attente() returns int language sql stable security definer set search_path = public, coachplus as $$
  select count(*)::int from public.docs x
  where x.col = 'candidatures' and x.data->>'statut' = 'a_envoyer' and x.data->'envoi'->>'statut' = 'valide'
    and jsonb_array_length(coalesce(x.data->'envoi'->'fichiers', '[]'::jsonb)) > 0 and coachplus.abonne_actif(x.owner);
$$;

revoke all on all functions in schema coachplus from public, anon, authenticated;
grant execute on all functions in schema coachplus to service_role;

-- Ce que l'appli peut lire pour la personne connectée : a-t-elle Coach+, combien d'envois ce mois-ci
create or replace function public.coachplus_etat() returns jsonb language sql stable security definer set search_path = public, coachplus as $$
  select jsonb_build_object(
    'actif', coachplus.abonne_actif(auth.uid()),
    'utilises', coachplus.utilises_mois(auth.uid()),
    'plafond', coalesce((select plafond_mois from coachplus.abonnes where owner = auth.uid()), 0));
$$;
revoke all on function public.coachplus_etat() from public, anon;
grant execute on function public.coachplus_etat() to authenticated;

-- ---------- Réveil du serveur ----------
-- Le serveur s'éteint tout seul quand il n'a plus rien à faire (on ne paie que les minutes de travail).
-- Dès qu'une candidature d'abonné est validée, la base l'appelle ; et une fois toutes les 10 minutes s'il reste du travail.
-- Adresse et secret : dans le coffre de la base (Vault), noms « coachplus_url » et « coachplus_cle ».
create or replace function coachplus.reveiller() returns void language plpgsql security definer set search_path = public, coachplus, extensions as $$
declare u text; k text;
begin
  select decrypted_secret into u from vault.decrypted_secrets where name = 'coachplus_url';
  select decrypted_secret into k from vault.decrypted_secrets where name = 'coachplus_cle';
  if u is null or k is null then return; end if;
  perform net.http_post(url := u || '/reveil', headers := jsonb_build_object('x-cle', k, 'content-type', 'application/json'), body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;
revoke all on function coachplus.reveiller() from public, anon, authenticated;

create or replace function coachplus.on_docs() returns trigger language plpgsql security definer set search_path = public, coachplus as $$
begin
  if new.col = 'candidatures' and new.data->'envoi'->>'statut' = 'valide' and new.data->>'statut' = 'a_envoyer'
     and (tg_op = 'INSERT' or coalesce(old.data->'envoi'->>'statut', '') <> 'valide' or old.data->'envoi'->'fichiers' is distinct from new.data->'envoi'->'fichiers')
     and coachplus.abonne_actif(new.owner) then
    perform coachplus.reveiller();
  end if;
  return new;
end $$;
drop trigger if exists coachplus_on_docs on public.docs;
create trigger coachplus_on_docs after insert or update of data on public.docs for each row execute function coachplus.on_docs();

select cron.unschedule('coachplus-reveil') where exists (select 1 from cron.job where jobname = 'coachplus-reveil');
select cron.schedule('coachplus-reveil', '*/10 * * * *', $$ select coachplus.reveiller() where coachplus.en_attente() > 0 $$);
