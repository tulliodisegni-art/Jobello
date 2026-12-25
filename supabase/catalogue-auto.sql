-- Base « Jobolino » (plfxbkyxgjeovxlahasg) : le catalogue d'employeurs qui grandit tout seul (agents-serveur/src/catalogue-auto.mjs).
-- À lancer APRÈS coachplus-paiements.sql et veille-serveur.sql. Relançable. L'interrupteur reste ÉTEINT.

-- Partagé entre les comptes : aucune donnée personnelle (métier + région ou ville → pages carrière)
create table if not exists coachplus.catalogue_auto (
  cle text primary key,                          -- métier|région (ou ville)
  employeurs jsonb not null default '[]'::jsonb, -- [{ nom, carriere, ats, region, secteurs }]
  cree_le timestamptz not null default now(),    -- dernière recherche : rafraîchi au plus tous les 60 jours
  cout_usd numeric not null default 0            -- coût de cette recherche : la somme du mois fait le plafond
);
alter table coachplus.catalogue_auto enable row level security;
revoke all on coachplus.catalogue_auto from public, anon, authenticated;
grant all on coachplus.catalogue_auto to service_role;

alter table coachplus.config add column if not exists catalogue_auto boolean not null default false;
alter table coachplus.config add column if not exists catalogue_auto_usd_mois numeric not null default 5;
