-- Robot d'envoi Jobolino (Coach+) — 17/12/2026, demandé par Tullio (« lance la démarche, je valide à la fin »).
-- L'abonné swipe, son CV et sa lettre sont prêts, et l'extension Chrome Jobolino postule sur SON ordinateur.
-- L'IA passe par l'API Anthropic de Tullio (clé collée par lui dans Jobolino, jamais lisible depuis l'appli),
-- payée par l'abonnement Coach+ (Stripe). Rien ne tourne tant que robot_config.actif = false.
-- Fonction associée : supabase/functions/robot (Verify JWT désactivé : elle vérifie elle-même le jeton).

create table if not exists public.robot_config (
  id int primary key default 1 check (id = 1),
  anthropic_key text,
  stripe_key text,
  stripe_webhook_secret text,
  stripe_webhook_id text,
  stripe_prix jsonb,                               -- identifiants des prix Stripe créés par la fonction : coach_plus_20, coach_plus_40, recharge
  actif boolean not null default false,            -- interrupteur général
  ouvert boolean not null default false,           -- abonnements ouverts à tous (sinon : Tullio et ses testeurs)
  plafond_mois_usd numeric not null default 50,    -- dépense API maximale par mois, tous comptes confondus
  maj timestamptz default now()
);
insert into public.robot_config (id) values (1) on conflict (id) do nothing;
alter table public.robot_config enable row level security; -- aucune règle : illisible depuis l'appli

create table if not exists public.robot_abonnements (
  owner uuid primary key references auth.users(id) on delete cascade,
  formule text not null default 'aucune' check (formule in ('aucune', 'coach_plus_20', 'coach_plus_40', 'testeur')),
  etat text not null default 'inactif' check (etat in ('inactif', 'actif', 'pause', 'arrete', 'impaye')),
  incluses int not null default 0,
  recharges int not null default 0,          -- candidatures achetées en plus, gardées tant qu'elles ne sont pas utilisées
  periode_debut timestamptz,
  periode_fin timestamptz,
  stripe_customer text,
  stripe_subscription text,
  fin_prevue boolean not null default false, -- arrêt demandé : l'abonnement court jusqu'à la fin du mois payé
  maj timestamptz default now()
);
alter table public.robot_abonnements enable row level security;
drop policy if exists robot_abo_lecture on public.robot_abonnements;
create policy robot_abo_lecture on public.robot_abonnements for select using (owner = auth.uid());

-- Jeton de l'extension (seule son empreinte est gardée)
create table if not exists public.robot_jetons (
  owner uuid primary key references auth.users(id) on delete cascade,
  empreinte text not null unique,
  cree timestamptz default now(),
  vu timestamptz
);
alter table public.robot_jetons enable row level security;

-- Une ligne par candidature tentée par le robot
create table if not exists public.robot_envois (
  id bigserial primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  candidature text not null,
  debut timestamptz not null default now(),
  fin timestamptz,
  statut text not null default 'en_cours' check (statut in ('en_cours', 'envoyee', 'bloquee', 'test', 'test_fini')),
  etapes int not null default 0,
  cout_usd numeric not null default 0,
  raison text,
  site text
);
create index if not exists robot_envois_owner_debut on public.robot_envois (owner, debut);
alter table public.robot_envois enable row level security;
drop policy if exists robot_envois_lecture on public.robot_envois;
create policy robot_envois_lecture on public.robot_envois for select using (owner = auth.uid());

-- Chaque appel à Claude, avec son coût
create table if not exists public.robot_usage (
  id bigserial primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  envoi bigint,
  le timestamptz not null default now(),
  usage text,            -- navigation | ecriture
  modele text,
  entree int, sortie int, cache_lu int, cache_ecrit int,
  cout_usd numeric not null default 0
);
create index if not exists robot_usage_le on public.robot_usage (le);
alter table public.robot_usage enable row level security;

-- Événements Stripe déjà traités (un même événement peut arriver deux fois)
create table if not exists public.robot_stripe_evenements (id text primary key, le timestamptz default now());
alter table public.robot_stripe_evenements enable row level security;

revoke all on public.robot_config, public.robot_jetons, public.robot_usage, public.robot_stripe_evenements from anon, authenticated;
revoke insert, update, delete on public.robot_abonnements, public.robot_envois from anon, authenticated;

-- Le propriétaire est reconnu par l'empreinte (SHA-256) de son adresse e-mail, comme pour offres_set_cle
create or replace function public.robot_est_proprio() returns boolean
language sql stable security definer set search_path = public as $$
  select encode(sha256(convert_to(lower(coalesce(auth.jwt()->>'email', '')), 'UTF8')), 'hex') = 'a309116c72e4bae21a0a23be76453f3cb1f3f3bdcc4a7fc7517a92f8a438a85d'
$$;

-- Dépense API du mois en cours (utilisée par la fonction robot pour le plafond)
create or replace function public.robot_cout_mois() returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(cout_usd), 0) from robot_usage where le >= date_trunc('month', now())
$$;
revoke all on function public.robot_cout_mois() from public, anon, authenticated;

-- Ce que l'appli montre à chacun (jamais les clés)
create or replace function public.robot_etat() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare u uuid := auth.uid(); a robot_abonnements; c robot_config; deb timestamptz; util int; pro boolean;
begin
  if u is null then return jsonb_build_object('ouvert', false); end if;
  select * into c from robot_config where id = 1;
  select * into a from robot_abonnements where owner = u;
  pro := robot_est_proprio();
  deb := coalesce(a.periode_debut, date_trunc('month', now()));
  select count(*) into util from robot_envois where owner = u and statut = 'envoyee' and debut >= deb;
  return jsonb_build_object(
    'proprio', pro,
    'actif', coalesce(c.actif, false),
    'ouvert', coalesce(c.ouvert, false) or pro or coalesce(a.formule, '') = 'testeur',
    'paiement', c.stripe_key is not null and c.stripe_webhook_secret is not null and c.stripe_prix is not null,
    'formule', coalesce(a.formule, 'aucune'),
    'etat', coalesce(a.etat, 'inactif'),
    'fin_prevue', coalesce(a.fin_prevue, false),
    'incluses', coalesce(a.incluses, 0),
    'recharges', coalesce(a.recharges, 0),
    'utilisees', util,
    'reste', greatest(0, coalesce(a.incluses, 0) - util) + case when a.etat = 'actif' then coalesce(a.recharges, 0) else 0 end,
    'periode_fin', a.periode_fin,
    'gerer', a.stripe_customer is not null,
    'relie', exists (select 1 from robot_jetons where owner = u),
    'vu', (select vu from robot_jetons where owner = u),
    'derniers', (select coalesce(jsonb_agg(x order by x.debut desc), '[]'::jsonb) from
      (select candidature, statut, debut, fin, raison, site from robot_envois where owner = u order by debut desc limit 12) x)
  );
end $$;
grant execute on function public.robot_etat() to authenticated;

-- Relier l'extension : un jeton neuf (l'ancien ne marche plus), montré une seule fois
create or replace function public.robot_lier() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare u uuid := auth.uid(); t text;
begin
  if u is null then raise exception 'Connecte-toi à Jobolino'; end if;
  t := 'jbr_' || encode(gen_random_bytes(24), 'hex');
  insert into robot_jetons (owner, empreinte, cree, vu) values (u, encode(sha256(convert_to(t, 'UTF8')), 'hex'), now(), null)
  on conflict (owner) do update set empreinte = excluded.empreinte, cree = now(), vu = null;
  return t;
end $$;
revoke all on function public.robot_lier() from public, anon;
grant execute on function public.robot_lier() to authenticated;

create or replace function public.robot_delier() returns boolean
language sql security definer set search_path = public as $$
  delete from robot_jetons where owner = auth.uid() returning true
$$;
grant execute on function public.robot_delier() to authenticated;

-- Réglages du propriétaire : clés (écrites, jamais relues), interrupteurs, plafond
create or replace function public.robot_set_config(p jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not robot_est_proprio() then raise exception 'réservé au propriétaire'; end if;
  update robot_config set
    anthropic_key = case when nullif(trim(p->>'anthropic_key'), '') is not null then trim(p->>'anthropic_key') when p->>'effacer' = 'anthropic' then null else anthropic_key end,
    stripe_key = case when nullif(trim(p->>'stripe_key'), '') is not null then trim(p->>'stripe_key') when p->>'effacer' = 'stripe' then null else stripe_key end,
    stripe_webhook_secret = case when p->>'effacer' = 'stripe' then null else stripe_webhook_secret end,
    stripe_webhook_id = case when p->>'effacer' = 'stripe' then null else stripe_webhook_id end,
    stripe_prix = case when p->>'effacer' = 'stripe' then null else stripe_prix end,
    actif = coalesce((p->>'actif')::boolean, actif),
    ouvert = coalesce((p->>'ouvert')::boolean, ouvert),
    plafond_mois_usd = coalesce((p->>'plafond_mois_usd')::numeric, plafond_mois_usd),
    maj = now()
  where id = 1;
  return true;
end $$;
revoke all on function public.robot_set_config(jsonb) from public, anon;
grant execute on function public.robot_set_config(jsonb) to authenticated;

-- Donner (ou retirer) l'accès « testeur » à quelqu'un : 10 candidatures par mois, gratuites pour lui
create or replace function public.robot_testeur(p_email text, p_oui boolean) returns text
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if not robot_est_proprio() then raise exception 'réservé au propriétaire'; end if;
  select id into u from auth.users where lower(email) = lower(trim(p_email));
  if u is null then return 'inconnu'; end if;
  if p_oui then
    insert into robot_abonnements (owner, formule, etat, incluses, periode_debut, periode_fin, maj)
    values (u, 'testeur', 'actif', 10, date_trunc('month', now()), date_trunc('month', now()) + interval '1 month', now())
    on conflict (owner) do update set formule = 'testeur', etat = 'actif', incluses = 10,
      periode_debut = date_trunc('month', now()), periode_fin = date_trunc('month', now()) + interval '1 month', maj = now()
    where robot_abonnements.stripe_subscription is null;
  else
    update robot_abonnements set etat = 'inactif', maj = now() where owner = u and formule = 'testeur';
  end if;
  return 'ok';
end $$;
revoke all on function public.robot_testeur(text, boolean) from public, anon;
grant execute on function public.robot_testeur(text, boolean) to authenticated;

-- Tableau de bord du propriétaire : coûts réels, abonnés, derniers envois
create or replace function public.robot_admin() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c robot_config; m timestamptz := date_trunc('month', now());
begin
  if not robot_est_proprio() then raise exception 'réservé au propriétaire'; end if;
  select * into c from robot_config where id = 1;
  return jsonb_build_object(
    'config', jsonb_build_object('anthropic', c.anthropic_key is not null, 'stripe', c.stripe_key is not null,
      'webhook', c.stripe_webhook_secret is not null and c.stripe_prix is not null, 'test', coalesce(c.stripe_key like 'sk_test_%' or c.stripe_key like 'rk_test_%', false),
      'actif', c.actif, 'ouvert', c.ouvert, 'plafond', c.plafond_mois_usd),
    'mois', jsonb_build_object(
      'cout_usd', (select coalesce(sum(cout_usd), 0) from robot_usage where le >= m),
      'envoyees', (select count(*) from robot_envois where debut >= m and statut = 'envoyee'),
      'bloquees', (select count(*) from robot_envois where debut >= m and statut = 'bloquee'),
      'tests', (select count(*) from robot_envois where debut >= m and statut in ('test', 'test_fini')),
      'cout_moyen_usd', (select round(avg(cout_usd)::numeric, 3) from robot_envois where debut >= m and statut in ('envoyee', 'test_fini'))),
    'abonnes', (select coalesce(jsonb_agg(x order by x.formule, x.email), '[]'::jsonb) from (
      select u.email, a.formule, a.etat, a.incluses, a.recharges, a.periode_fin,
        (select count(*) from robot_envois e where e.owner = a.owner and e.statut = 'envoyee' and e.debut >= coalesce(a.periode_debut, m)) as utilisees,
        (select coalesce(sum(cout_usd), 0) from robot_usage g where g.owner = a.owner and g.le >= m) as cout_usd
      from robot_abonnements a join auth.users u on u.id = a.owner where a.formule <> 'aucune') x),
    'derniers', (select coalesce(jsonb_agg(x order by x.debut desc), '[]'::jsonb) from (
      select u.email, e.candidature, e.statut, e.site, e.etapes, round(e.cout_usd::numeric, 3) as cout_usd, e.raison, e.debut
      from robot_envois e join auth.users u on u.id = e.owner order by e.debut desc limit 25) x)
  );
end $$;
revoke all on function public.robot_admin() from public, anon;
grant execute on function public.robot_admin() to authenticated;

notify pgrst, 'reload schema';
