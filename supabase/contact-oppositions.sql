-- Base « Jobolino » (plfxbkyxgjeovxlahasg) : les personnes qui ne veulent plus être proposées comme contact (opposition.html,
-- agents-serveur/src/contact.mjs). À lancer AVANT de déployer le serveur : sans cette table, il ne propose personne. Relançable.
-- Seule une empreinte du nom est gardée, jamais le nom.
create table if not exists coachplus.contact_oppositions (
  empreinte text primary key check (empreinte ~ '^[0-9a-f]{64}$'),
  le timestamptz not null default now()
);
alter table coachplus.contact_oppositions enable row level security;
revoke all on coachplus.contact_oppositions from public, anon, authenticated;
grant all on coachplus.contact_oppositions to service_role;
