-- Base « Jobolino » (plfxbkyxgjeovxlahasg) : la veille d'offres sur le serveur des agents (agents-serveur/src/veille.mjs).
-- À lancer APRÈS coachplus.sql et coachplus-paiements.sql, et après le déploiement du serveur. Relançable.

-- Journal par personne et par jour : sert au plafond de 40 notes par jour, à la reprise au passage suivant et au suivi du coût
create table if not exists coachplus.veille_journal (
  owner uuid not null references auth.users (id) on delete cascade,
  jour date not null,
  le timestamptz not null default now(),
  notees int not null default 0,
  cout_usd numeric not null default 0,
  data jsonb not null default '{}'::jsonb,   -- derniers passages : sources lues, échecs, jetons
  primary key (owner, jour)
);
-- Offres déjà notées (pour ne pas les repayer). Distinct de coachplus.vues : le chercheur Coach+ garde les siennes.
create table if not exists coachplus.veille_vues (
  owner uuid not null references auth.users (id) on delete cascade,
  cle text not null,
  score int,
  le timestamptz not null default now(),
  primary key (owner, cle)
);
-- Quota partagé des API (Jooble : 100 requêtes par jour)
create table if not exists coachplus.veille_quota (jour date not null, source text not null, n int not null default 0, primary key (jour, source));

alter table coachplus.veille_journal enable row level security;
alter table coachplus.veille_vues enable row level security;
alter table coachplus.veille_quota enable row level security;
revoke all on coachplus.veille_journal, coachplus.veille_vues, coachplus.veille_quota from public, anon, authenticated;
grant all on coachplus.veille_journal, coachplus.veille_vues, coachplus.veille_quota to service_role;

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
revoke all on function coachplus.veille() from public, anon, authenticated;
grant execute on function coachplus.veille() to service_role;

-- 3 passages par jour : 6 h 30, 11 h 30 et 16 h 30 UTC = 7 h 30, 12 h 30 et 17 h 30 à Paris en hiver (une heure plus tard en été).
-- À la demie : la fonction « offres » tourne vers 6 h 05 UTC et écrit aussi dans alertes/jour.
select cron.unschedule('veille-serveur') where exists (select 1 from cron.job where jobname = 'veille-serveur');
select cron.schedule('veille-serveur', '30 6,11,16 * * *', $$ select coachplus.veille() $$);
