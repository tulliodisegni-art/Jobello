-- Jobolino : les mails des recruteurs pour TOUS les comptes (25/12/2026, demande de Tullio).
-- PAS LANCÉ : à passer dans l'éditeur SQL de la base Jobolino, APRÈS coachplus.sql, coachplus-paiements.sql et
-- coachplus-gmail.sql. Rejouable. L'envoi automatique de candidatures (Coach+) reste réservé aux abonnés.

alter table coachplus.config add column if not exists mails_pour_tous boolean not null default true;          -- lecture, réponses, relances, alertes
alter table coachplus.config add column if not exists plafond_mails_usd numeric(6,2) not null default 2;       -- Claude, par personne et par mois
alter table coachplus.config add column if not exists proprio_par_appli boolean not null default false;        -- voir proprio-par-appli.sql

-- Ce que l'appli a besoin de savoir pour montrer (ou non) le panneau des mails
create or replace function public.coachplus_mails() returns jsonb language sql stable security definer set search_path = public, coachplus as $$
  select jsonb_build_object('pour_tous', c.mails_pour_tous, 'proprio_par_appli', case when coachplus.est_proprio() then c.proprio_par_appli else false end)
  from coachplus.config c where c.id = 1;
$$;
revoke all on function public.coachplus_mails() from public, anon;
grant execute on function public.coachplus_mails() to authenticated;

-- Le passage de chaque heure tourne aussi quand il n'y a que des comptes sans abonnement avec un Gmail relié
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
revoke all on function coachplus.courrier() from public, anon, authenticated;
grant execute on function coachplus.courrier() to service_role;
