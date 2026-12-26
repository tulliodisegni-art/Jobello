-- Essai offert Coach+ : une fois par TÉLÉPHONE, plus seulement par compte (26/12/2026).
-- À lancer dans la base JOBOLINO seulement (plfxbkyxgjeovxlahasg), éditeur SQL, APRÈS correctifs-4e-passe-2026-12-25.sql,
-- et AVANT de publier la version de l'appli qui envoie l'empreinte. Rejouable.
-- Attention : relancer ensuite correctifs-4e-passe ou coachplus-paiements.sql recréerait l'ancienne coachplus_beta() à
-- côté de celle-ci (appel ambigu) ; relancer ce fichier après.
--
-- L'appli iPhone / Android envoie une empreinte SHA-256 de l'identifiant du téléphone (appareil.js), jamais l'identifiant.
-- Sans empreinte (site, ou ancienne version de l'appli) : comportement inchangé (les places sont déjà limitées).
-- La ligne reste après la suppression du compte (pas de clé étrangère vers auth.users), comme coachplus.essais_pris.
-- Le compte de revue Apple / Google n'est ni bloqué ni noté.

begin;

create table if not exists coachplus.beta_appareils (
  empreinte text primary key check (empreinte ~ '^[0-9a-f]{64}$'),
  owner uuid,
  pris_le timestamptz default now()
);
alter table coachplus.beta_appareils enable row level security;
revoke all on coachplus.beta_appareils from public, anon, authenticated;
grant all on coachplus.beta_appareils to service_role;

drop function if exists public.coachplus_beta();
create or replace function public.coachplus_beta(p_empreinte text default null) returns text language plpgsql security definer set search_path = public, coachplus as $$
declare o uuid := auth.uid(); c coachplus.config; a coachplus.abonnes; revue boolean := coachplus.est_revue(); emp text;
  tel text := case when p_empreinte ~ '^[0-9a-f]{64}$' then p_empreinte end;   -- null : site, ou empreinte invalide
begin
  if o is null then raise exception 'connexion nécessaire'; end if;
  select * into c from coachplus.config where id = 1;
  perform pg_advisory_xact_lock(4242);   -- deux personnes en même temps ne dépassent pas le nombre de places
  select * into a from coachplus.abonnes where owner = o;
  select coachplus.empreinte(email) into emp from auth.users where id = o and email is not null;
  if not revue and ((a.owner is not null and a.beta_le is not null) or coachplus.essai_deja_pris()
     or exists (select 1 from coachplus.beta_appareils where empreinte = tel and owner is distinct from o)) then return 'deja'; end if;
  if a.owner is not null and coachplus.abonne_actif(o) then return 'actif'; end if;
  if not c.beta or (not revue and (select count(*) from coachplus.abonnes where beta_le is not null) >= c.beta_places) then return 'complet'; end if;
  insert into coachplus.abonnes (owner, actif, source, jusqu_au, plafond_mois, palier, periode_debut, recharges, beta_le)
  values (o, true, 'beta', now() + interval '30 days', c.beta_envois, 'beta', now(), 0, case when revue then null else now() end)
  on conflict (owner) do update set actif = true, source = 'beta', palier = 'beta', plafond_mois = c.beta_envois,
    jusqu_au = now() + interval '30 days', periode_debut = now(), recharges = 0, beta_le = excluded.beta_le, probleme = null, updated_at = now();
  if not revue and emp is not null then insert into coachplus.essais_pris (empreinte) values (emp) on conflict (empreinte) do nothing; end if;
  if not revue and tel is not null then insert into coachplus.beta_appareils (empreinte, owner) values (tel, o) on conflict (empreinte) do nothing; end if;
  return 'ok';
end $$;
revoke all on function public.coachplus_beta(text) from public, anon;
grant execute on function public.coachplus_beta(text) to authenticated;

commit;
