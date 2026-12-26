-- Coach+ : « Connecter mon Gmail » (22/12/2026, choix de Tullio). Pour les testeurs et les abonnés Coach+, comme pour
-- Tullio : le serveur des agents lit toutes les heures les mails des recruteurs dans leur Gmail, met les candidatures à
-- jour (entretien, refus, demande…) et prépare la réponse ; il envoie depuis leur Gmail SEULEMENT les mails qu'ils ont
-- validés dans l'appli (« Valider et envoyer »). Rien ne part sans leur accord.
-- À lancer dans l'éditeur SQL de la base Jobolino, APRÈS coachplus.sql et coachplus-paiements.sql. Rejouable.
--
-- Le jeton Google de la personne est chiffré par le serveur (AES-256-GCM, clé coachplus_sessions) : la base ne garde
-- qu'un texte illisible. Les identifiants de l'appli Google (coachplus_google_id / coachplus_google_secret) sont dans
-- le coffre, lus par le serveur au démarrage.

create table if not exists coachplus.gmail (
  owner uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  jeton text not null,                     -- jeton de renouvellement Google, chiffré par le serveur
  depuis timestamptz not null default now(),
  lu_jusqua timestamptz not null default now() - interval '3 days',
  traites text[] not null default '{}',   -- derniers mails déjà lus (identifiants Gmail)
  erreur text,                             -- 'reconnecter' quand Google a retiré l'accès
  maj timestamptz not null default now()
);
grant all on coachplus.gmail to service_role;

-- Ce que l'appli affiche (jamais le jeton)
create or replace function public.coachplus_gmail() returns jsonb language sql stable security definer set search_path = public, coachplus as $$
  select coalesce((select jsonb_build_object('email', g.email, 'depuis', g.depuis, 'erreur', g.erreur, 'lu', g.lu_jusqua)
                   from coachplus.gmail g where g.owner = auth.uid()), '{}'::jsonb);
$$;
revoke all on function public.coachplus_gmail() from public, anon;
grant execute on function public.coachplus_gmail() to authenticated;

-- Clés du serveur : on ajoute les identifiants de l'appli Google
create or replace function coachplus.cles_serveur() returns jsonb language sql stable security definer set search_path = public, vault as $$
  select jsonb_build_object(
    'coachplus', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_cle'),
    'sessions', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_sessions'),
    'google_id', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_google_id'),
    'google_secret', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_google_secret'));
$$;
revoke all on function coachplus.cles_serveur() from public, anon, authenticated;
grant execute on function coachplus.cles_serveur() to service_role;

-- Toutes les heures de 8 h à 20 h (Paris, choix de Tullio le 22/12) : le serveur lit les boîtes connectées et envoie les mails validés
create or replace function coachplus.courrier() returns void language plpgsql security definer set search_path = public, coachplus, extensions as $$
declare u text; k text;
begin
  select decrypted_secret into u from vault.decrypted_secrets where name = 'coachplus_url';
  select decrypted_secret into k from vault.decrypted_secrets where name = 'coachplus_cle';
  -- 22/12 : aussi sans Gmail, pour les préparations d'entretien (demandes/ia) des testeurs et abonnés
  if u is null or k is null or not exists (select 1 from coachplus.abonnes a where coachplus.abonne_actif(a.owner)) then return; end if;
  perform net.http_post(url := u || '/mails', headers := jsonb_build_object('x-cle', k, 'content-type', 'application/json'), body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;
revoke all on function coachplus.courrier() from public, anon, authenticated;
grant execute on function coachplus.courrier() to service_role;
select cron.unschedule('coachplus-mails') where exists (select 1 from cron.job where jobname = 'coachplus-mails');
select cron.schedule('coachplus-mails', '0 7-19 * * *', $$ select coachplus.courrier() $$);

-- 22/12/2026 (choix de Tullio, « Sans audit : envoi + transfert ») : Jobolino ne garde que le droit d'ENVOYER depuis Gmail.
-- Les mails des recruteurs arrivent par un transfert Gmail que la personne règle vers SA propre adresse Jobolino
-- (<code>@suivi.officinadisegni.fr), reçue par le serveur. lecture = l'ancien accès en lecture directe (gardé tant que le
-- transfert n'est pas en place). transfert = { code de confirmation Gmail, confirme, dernier mail reçu }.
alter table coachplus.gmail add column if not exists lecture boolean not null default true;
alter table coachplus.gmail add column if not exists adresse text;
alter table coachplus.gmail add column if not exists transfert jsonb not null default '{}'::jsonb;
create or replace function public.coachplus_gmail() returns jsonb language sql stable security definer set search_path = public, coachplus as $$
  select coalesce((select jsonb_build_object('email', g.email, 'depuis', g.depuis, 'erreur', g.erreur, 'lu', g.lu_jusqua,
                     'lecture', g.lecture, 'adresse', g.adresse, 'transfert', g.transfert)
                   from coachplus.gmail g where g.owner = auth.uid()), '{}'::jsonb);
$$;
revoke all on function public.coachplus_gmail() from public, anon;
grant execute on function public.coachplus_gmail() to authenticated;
