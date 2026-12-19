-- Coach+ : paiements, paliers, recharges, garde-fous de coût et tableau de bord de Tullio (base de l'appli « Jobolino »).
-- À lancer dans l'éditeur SQL de la base Jobolino, APRÈS supabase/coachplus.sql. Rejouable sans risque.
--
-- Le paiement se fait dans l'appli iPhone / Android (achat intégré Apple et Google, obligatoire pour un abonnement
-- vendu dans une appli). RevenueCat reçoit les achats des deux stores et prévient la fonction « coachplus-paiements »,
-- qui écrit ici. Personne ne peut s'attribuer Coach+ en modifiant ses données : seul le serveur écrit ces tables.
--
-- Paliers (19/12/2026, Tullio) : Coach+ 20 = 29,90 €/mois (20 candidatures envoyées par les agents),
-- Coach+ 40 = 49,90 €/mois (40), recharge +10 = 14,90 € (achat unique, gardée tant qu'elle n'est pas utilisée,
-- prise seulement quand les candidatures du mois sont épuisées).
-- Garde-fous : budget IA d'un abonné par mois (environ 60 % de ce qui reste après Apple/Google et la TVA),
-- plafond global du mois pour tout Coach+, interrupteur général.

-- ---------- paliers ----------
create table if not exists coachplus.paliers (
  id text primary key,                 -- identifiant du produit dans App Store Connect / Play Console / RevenueCat
  nom text not null,
  type text not null,                  -- abonnement | recharge | testeur
  prix_eur numeric(6,2) not null,      -- prix TTC payé par la personne
  envois int not null,                 -- candidatures envoyées par mois (abonnement) ou ajoutées (recharge)
  budget_usd numeric(6,2) not null,    -- coût IA maximum : par mois (abonnement) ou pour la recharge
  ordre int not null default 0
);
insert into coachplus.paliers (id, nom, type, prix_eur, envois, budget_usd, ordre) values
  ('coach_plus_20', 'Coach+ 20', 'abonnement', 29.90, 20, 14, 1),
  ('coach_plus_40', 'Coach+ 40', 'abonnement', 49.90, 40, 24, 2),
  ('coach_plus_recharge_10', 'Recharge +10', 'recharge', 14.90, 10, 7, 3),
  ('testeur', 'Testeur', 'testeur', 0, 10, 8, 9)
on conflict (id) do nothing;

-- ---------- réglages (une seule ligne) ----------
create table if not exists coachplus.config (
  id int primary key default 1 check (id = 1),
  actif boolean not null default true,              -- interrupteur général des agents
  ouvert boolean not null default false,            -- l'offre Coach+ est-elle proposée dans l'appli ?
  plafond_mois_usd numeric(8,2) not null default 50, -- dépense IA maximum du mois, tous abonnés confondus
  rc_ios text,                                      -- clé PUBLIQUE RevenueCat de l'appli iPhone (appl_…), faite pour être dans l'appli
  rc_android text,                                  -- clé PUBLIQUE RevenueCat de l'appli Android (goog_…)
  updated_at timestamptz not null default now()
);
insert into coachplus.config (id) values (1) on conflict (id) do nothing;

-- ---------- abonnés : palier, store, recharges ----------
alter table coachplus.abonnes add column if not exists palier text references coachplus.paliers(id);
alter table coachplus.abonnes add column if not exists recharges int not null default 0;     -- candidatures de recharge pas encore utilisées
alter table coachplus.abonnes add column if not exists renouvelle boolean;                     -- false = résilié, s'arrête à jusqu_au
alter table coachplus.abonnes add column if not exists probleme text;                         -- ex. « paiement refusé »
alter table coachplus.abonnes add column if not exists depuis timestamptz not null default now();

-- Les événements des stores déjà traités (RevenueCat peut renvoyer le même deux fois)
create table if not exists coachplus.evenements (
  id text primary key,
  recu timestamptz not null default now(),
  type text,
  owner uuid,
  produit text,
  store text,
  environnement text,
  prix_eur numeric(8,2),
  resultat text
);
create index if not exists evenements_owner on coachplus.evenements (owner, recu desc);
grant all on all tables in schema coachplus to service_role;
grant all on all sequences in schema coachplus to service_role;

-- ---------- ce qu'il reste à une personne ----------
create or replace function coachplus.plafond(p_owner uuid) returns int language sql stable as $$
  select coalesce((select a.plafond_mois from coachplus.abonnes a where a.owner = p_owner), 0);
$$;
create or replace function coachplus.recharges(p_owner uuid) returns int language sql stable as $$
  select coalesce((select a.recharges from coachplus.abonnes a where a.owner = p_owner), 0);
$$;
-- Candidatures encore possibles ce mois-ci : celles du mois, puis la réserve de recharges
create or replace function coachplus.reste(p_owner uuid) returns int language sql stable as $$
  select greatest(0, coachplus.plafond(p_owner) - coachplus.utilises_mois(p_owner)) + coachplus.recharges(p_owner);
$$;
-- Coût IA du mois (heure de Paris)
create or replace function coachplus.cout_mois(p_owner uuid) returns numeric language sql stable as $$
  select coalesce(sum(e.cout_usd), 0) from coachplus.envois e
  where (p_owner is null or e.owner = p_owner)
    and e.debut >= date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris';
$$;
-- Budget IA du mois d'une personne : celui de son palier, plus celui des recharges utilisées ce mois-ci
create or replace function coachplus.budget_mois(p_owner uuid) returns numeric language sql stable as $$
  select coalesce((select p.budget_usd from coachplus.abonnes a join coachplus.paliers p on p.id = a.palier where a.owner = p_owner), 14)
       + greatest(0, coachplus.utilises_mois(p_owner) - coachplus.plafond(p_owner))
         * (select budget_usd / envois from coachplus.paliers where id = 'coach_plus_recharge_10');
$$;
-- Peut-on confier une candidature de plus à un agent pour cette personne, maintenant ?
create or replace function coachplus.peut_envoyer(p_owner uuid) returns boolean language sql stable as $$
  select coachplus.abonne_actif(p_owner)
    and (select actif from coachplus.config where id = 1)
    and coachplus.cout_mois(null) < (select plafond_mois_usd from coachplus.config where id = 1)
    and coachplus.cout_mois(p_owner) < coachplus.budget_mois(p_owner)
    -- les candidatures en cours comptent déjà (deux agents ne dépassent pas le compte à eux deux)
    and coachplus.reste(p_owner) > (select count(*) from coachplus.envois e where e.owner = p_owner and e.fin is null and e.debut > now() - interval '20 minutes');
$$;

-- ---------- prendre : même chose qu'avant, avec les nouveaux garde-fous ----------
create or replace function coachplus.prendre() returns jsonb language plpgsql security definer set search_path = public, coachplus as $$
declare d public.docs; eid bigint;
begin
  update public.docs set data = jsonb_set(data, '{envoi,statut}', '"valide"')
  where col = 'candidatures' and data->'envoi'->>'statut' = 'en_cours' and data->'envoi'->>'agent' = 'coachplus'
    and (data->'envoi'->>'debut')::timestamptz < now() - interval '20 minutes';
  -- l'envoi resté sans fin (agent arrêté net) ne bloque plus le compte
  update coachplus.envois set fin = now(), resultat = 'erreur', raison = 'Agent arrêté avant la fin'
  where fin is null and debut < now() - interval '20 minutes';

  select * into d from public.docs x
  where x.col = 'candidatures'
    and x.data->>'statut' = 'a_envoyer'
    and x.data->'envoi'->>'statut' = 'valide'
    and jsonb_array_length(coalesce(x.data->'envoi'->'fichiers', '[]'::jsonb)) > 0
    and coalesce(x.data->'envoi'->>'consigne', '') <> ''
    and coachplus.peut_envoyer(x.owner)
  order by x.data->'envoi'->>'valideLe' nulls last, x.updated_at
  limit 1 for update skip locked;
  if not found then return null; end if;

  update public.docs set data = jsonb_set(data, '{envoi}', coalesce(data->'envoi', '{}'::jsonb) || jsonb_build_object('statut', 'en_cours', 'agent', 'coachplus', 'debut', now(), 'via', 'Agent Coach+')), updated_at = now()
  where owner = d.owner and path = d.path returning * into d;
  insert into coachplus.envois (owner, cand_id) values (d.owner, split_part(d.path, '/', 2)) returning id into eid;
  return jsonb_build_object('envoi_id', eid, 'owner', d.owner, 'path', d.path, 'data', d.data);
end $$;

-- ---------- finir : même chose qu'avant, et une recharge est utilisée au-delà des candidatures du mois ----------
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
  if p_suivi->>'resultat' = 'envoyee' and e.resultat is distinct from 'envoyee'
     and coachplus.utilises_mois(e.owner) > coachplus.plafond(e.owner) then
    update coachplus.abonnes set recharges = greatest(0, recharges - 1), updated_at = now() where owner = e.owner;
  end if;
end $$;

create or replace function coachplus.en_attente() returns int language sql stable security definer set search_path = public, coachplus as $$
  select count(*)::int from public.docs x
  where x.col = 'candidatures' and x.data->>'statut' = 'a_envoyer' and x.data->'envoi'->>'statut' = 'valide'
    and jsonb_array_length(coalesce(x.data->'envoi'->'fichiers', '[]'::jsonb)) > 0 and coachplus.peut_envoyer(x.owner);
$$;

-- ---------- un achat du store (appelé par la fonction coachplus-paiements, jamais par l'appli) ----------
-- p : { id, type, owner, produit, store, environnement, expire (ms), prix_eur, motif }
create or replace function coachplus.evenement(p jsonb) returns text language plpgsql security definer set search_path = public, coachplus as $$
declare o uuid := (p->>'owner')::uuid; t text := p->>'type'; pal coachplus.paliers; fin timestamptz; res text := 'ignore';
begin
  if p->>'id' is null or o is null then return 'incomplet'; end if;
  if exists (select 1 from coachplus.evenements where id = p->>'id') then return 'deja'; end if;
  if not exists (select 1 from auth.users where id = o) then
    insert into coachplus.evenements (id, type, owner, produit, store, environnement, resultat) values (p->>'id', t, null, p->>'produit', p->>'store', p->>'environnement', 'compte inconnu');
    return 'compte inconnu';
  end if;
  -- Play : « coach_plus_20:mensuel » ; Apple : « coach_plus_20 »
  select * into pal from coachplus.paliers where id = split_part(coalesce(p->>'produit', ''), ':', 1);
  fin := case when p->>'expire' ~ '^\d+$' then to_timestamp((p->>'expire')::bigint / 1000.0) end;

  if t in ('INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'SUBSCRIPTION_EXTENDED', 'TEMPORARY_ENTITLEMENT_GRANT')
     and pal.type = 'abonnement' then
    insert into coachplus.abonnes (owner, actif, source, jusqu_au, plafond_mois, palier, renouvelle, probleme)
    values (o, true, coalesce(p->>'store', 'store'), fin, pal.envois, pal.id, true, null)
    on conflict (owner) do update set actif = true, source = excluded.source, jusqu_au = excluded.jusqu_au,
      plafond_mois = excluded.plafond_mois, palier = excluded.palier, renouvelle = true, probleme = null, updated_at = now()
    -- le compte de Tullio (manuel, sans fin) n'est jamais remplacé par un achat de test
    where coachplus.abonnes.source <> 'manuel' or coachplus.abonnes.jusqu_au is not null;
    res := 'abonnement ' || pal.id;
  elsif t = 'NON_RENEWING_PURCHASE' and pal.type = 'recharge' then
    insert into coachplus.abonnes (owner, actif, source, jusqu_au, plafond_mois, palier, recharges)
    values (o, false, coalesce(p->>'store', 'store'), now(), 0, null, pal.envois)
    on conflict (owner) do update set recharges = coachplus.abonnes.recharges + pal.envois, updated_at = now();
    res := 'recharge +' || pal.envois;
  elsif t = 'CANCELLATION' and pal.type = 'recharge' and p->>'motif' = 'CUSTOMER_SUPPORT' then
    update coachplus.abonnes set recharges = greatest(0, recharges - pal.envois), updated_at = now() where owner = o;
    res := 'recharge remboursée';
  elsif t = 'CANCELLATION' and pal.type = 'abonnement' then
    -- résilié : il garde l'accès jusqu'à la fin de la période payée ; remboursé : s'arrête tout de suite
    update coachplus.abonnes set renouvelle = false, updated_at = now(),
      jusqu_au = case when p->>'motif' = 'CUSTOMER_SUPPORT' then now() else coalesce(fin, jusqu_au) end
    where owner = o and source <> 'manuel';
    res := case when p->>'motif' = 'CUSTOMER_SUPPORT' then 'remboursé' else 'résilié' end;
  elsif t = 'BILLING_ISSUE' then
    update coachplus.abonnes set probleme = 'paiement refusé', updated_at = now() where owner = o;
    res := 'paiement refusé';
  elsif t = 'EXPIRATION' and pal.type = 'abonnement' then
    update coachplus.abonnes set actif = false, jusqu_au = coalesce(fin, now()), updated_at = now() where owner = o and source <> 'manuel';
    res := 'expiré';
  end if;
  insert into coachplus.evenements (id, type, owner, produit, store, environnement, prix_eur, resultat)
  values (p->>'id', t, o, p->>'produit', p->>'store', p->>'environnement', nullif(p->>'prix_eur', '')::numeric, res);
  return res;
end $$;

revoke all on all functions in schema coachplus from public, anon, authenticated;
grant execute on all functions in schema coachplus to service_role;

-- ---------- ce que l'appli lit pour la personne connectée ----------
create or replace function public.coachplus_etat() returns jsonb language sql stable security definer set search_path = public, coachplus as $$
  select jsonb_build_object(
    'actif', coachplus.abonne_actif(auth.uid()),
    'utilises', coachplus.utilises_mois(auth.uid()),
    'plafond', coachplus.plafond(auth.uid()),
    'recharges', coachplus.recharges(auth.uid()),
    'reste', coachplus.reste(auth.uid()),
    'palier', a.palier, 'source', a.source, 'jusqu_au', a.jusqu_au, 'renouvelle', a.renouvelle, 'probleme', a.probleme,
    'ouvert', c.ouvert, 'enService', c.actif,
    'cles', jsonb_build_object('ios', c.rc_ios, 'android', c.rc_android),
    'paliers', (select jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.nom, 'type', p.type, 'prix', p.prix_eur, 'envois', p.envois) order by p.ordre)
                from coachplus.paliers p where p.type <> 'testeur'))
  from coachplus.config c left join coachplus.abonnes a on a.owner = auth.uid() where c.id = 1;
$$;
revoke all on function public.coachplus_etat() from public, anon;
grant execute on function public.coachplus_etat() to authenticated;

-- ---------- tableau de bord de Tullio (lui seul) ----------
create or replace function coachplus.est_proprio() returns boolean language sql stable as $$
  select lower(coalesce(auth.jwt()->>'email', '')) = 'tulliodisegni@icloud.com';
$$;

create or replace function public.coachplus_admin() returns jsonb language plpgsql stable security definer set search_path = public, coachplus as $$
declare debut timestamptz := date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris'; r jsonb;
begin
  if not coachplus.est_proprio() then raise exception 'réservé au propriétaire'; end if;
  select jsonb_build_object(
    'config', (select jsonb_build_object('actif', actif, 'ouvert', ouvert, 'plafond_mois_usd', plafond_mois_usd,
                 'cle_ios', rc_ios is not null, 'cle_android', rc_android is not null) from coachplus.config where id = 1),
    'mois', jsonb_build_object(
      'cout_usd', coachplus.cout_mois(null),
      'envoyees', (select count(*) from coachplus.envois where debut >= debut_m and resultat = 'envoyee'),
      'bloquees', (select count(*) from coachplus.envois where debut >= debut_m and resultat = 'bloquee'),
      'erreurs', (select count(*) from coachplus.envois where debut >= debut_m and resultat = 'erreur'),
      'cout_moyen_usd', (select round(avg(cout_usd), 3) from coachplus.envois where debut >= debut_m and resultat = 'envoyee'),
      'ventes_eur', (select coalesce(sum(prix_eur), 0) from coachplus.evenements where recu >= debut_m and environnement = 'PRODUCTION' and type in ('INITIAL_PURCHASE', 'RENEWAL', 'NON_RENEWING_PURCHASE'))),
    'abonnes', (select jsonb_build_object(
      'actifs', count(*) filter (where coachplus.abonne_actif(owner)),
      'par_palier', coalesce((select jsonb_object_agg(coalesce(palier, source), n) from (select palier, source, count(*) n from coachplus.abonnes where coachplus.abonne_actif(owner) group by 1, 2) x), '{}'::jsonb),
      'resilies', count(*) filter (where renouvelle = false and coachplus.abonne_actif(owner)),
      'probleme_paiement', count(*) filter (where probleme is not null and coachplus.abonne_actif(owner)))
      from coachplus.abonnes),
    'gros_couts', coalesce((select jsonb_agg(x) from (
      select left(a.owner::text, 8) as compte, coachplus.cout_mois(a.owner) as cout_usd, coachplus.budget_mois(a.owner) as budget_usd, coachplus.utilises_mois(a.owner) as envoyees
      from coachplus.abonnes a where coachplus.abonne_actif(a.owner) order by 2 desc limit 5) x), '[]'::jsonb),
    'derniers', coalesce((select jsonb_agg(x) from (
      select e.debut, e.resultat, e.action, left(e.raison, 120) as raison, e.etapes, e.cout_usd from coachplus.envois e order by e.debut desc limit 15) x), '[]'::jsonb)
  ) into r from (select debut as debut_m) m;
  return r;
end $$;
revoke all on function public.coachplus_admin() from public, anon;
grant execute on function public.coachplus_admin() to authenticated;

-- Réglages par Tullio : ouvrir l'offre, couper les agents, plafond du mois, clés publiques RevenueCat
create or replace function public.coachplus_reglages(p jsonb) returns jsonb language plpgsql security definer set search_path = public, coachplus as $$
begin
  if not coachplus.est_proprio() then raise exception 'réservé au propriétaire'; end if;
  if p ? 'rc_ios' and coalesce(p->>'rc_ios', '') <> '' and p->>'rc_ios' !~ '^appl_[A-Za-z0-9]+$' then raise exception 'la clé iPhone commence par appl_'; end if;
  if p ? 'rc_android' and coalesce(p->>'rc_android', '') <> '' and p->>'rc_android' !~ '^goog_[A-Za-z0-9]+$' then raise exception 'la clé Android commence par goog_'; end if;
  update coachplus.config set
    actif = coalesce((p->>'actif')::boolean, actif),
    ouvert = coalesce((p->>'ouvert')::boolean, ouvert),
    plafond_mois_usd = coalesce((p->>'plafond_mois_usd')::numeric, plafond_mois_usd),
    rc_ios = case when p ? 'rc_ios' then nullif(trim(p->>'rc_ios'), '') else rc_ios end,
    rc_android = case when p ? 'rc_android' then nullif(trim(p->>'rc_android'), '') else rc_android end,
    updated_at = now()
  where id = 1;
  return public.coachplus_admin()->'config';
end $$;
revoke all on function public.coachplus_reglages(jsonb) from public, anon;
grant execute on function public.coachplus_reglages(jsonb) to authenticated;

-- Offrir Coach+ à un testeur (Tullio seul) : 10 candidatures par mois pendant p_mois mois, sans paiement
create or replace function public.coachplus_offrir(p_email text, p_mois int default 1) returns text language plpgsql security definer set search_path = public, coachplus as $$
declare o uuid;
begin
  if not coachplus.est_proprio() then raise exception 'réservé au propriétaire'; end if;
  select id into o from auth.users where lower(email) = lower(trim(p_email));
  if o is null then return 'Aucun compte Jobolino avec cette adresse'; end if;
  insert into coachplus.abonnes (owner, actif, source, jusqu_au, plafond_mois, palier, renouvelle)
  values (o, true, 'testeur', now() + make_interval(months => greatest(1, least(p_mois, 12))), 10, 'testeur', false)
  on conflict (owner) do update set actif = true, source = 'testeur', palier = 'testeur', plafond_mois = 10, renouvelle = false,
    jusqu_au = greatest(coalesce(coachplus.abonnes.jusqu_au, now()), now()) + make_interval(months => greatest(1, least(p_mois, 12))), updated_at = now()
  where coachplus.abonnes.source in ('testeur', 'manuel') or not coachplus.abonne_actif(coachplus.abonnes.owner);
  return 'Coach+ testeur offert';
end $$;
revoke all on function public.coachplus_offrir(text, int) from public, anon;
grant execute on function public.coachplus_offrir(text, int) to authenticated;
