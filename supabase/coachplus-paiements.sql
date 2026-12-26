-- Coach+ : paiement unique (pass 30 jours), recharges, garde-fous de coût et tableau de bord de Tullio (base « Jobolino »).
-- À lancer dans l'éditeur SQL de la base Jobolino, APRÈS supabase/coachplus.sql. Rejouable sans risque.
--
-- Le paiement se fait dans l'appli iPhone / Android (achat intégré Apple et Google, obligatoire pour un service
-- numérique vendu dans une appli). RevenueCat reçoit les achats des deux stores et prévient la fonction
-- « coachplus-paiements », qui écrit ici. Personne ne peut s'attribuer Coach+ en modifiant ses données.
--
-- Formule (21/12/2026, Tullio) : PLUS D'ABONNEMENT. Un PASS Coach+ payé une fois, 49,99 € pour 30 jours,
-- jusqu'à 200 candidatures envoyées par les agents, SEULEMENT des offres où le CV correspond à 50 % ou plus.
-- Rien ne se renouvelle : la personne rachète un pass si elle veut.
-- Recharge +50 candidatures = 14,99 € (seulement pendant un pass, gardée jusqu'à la fin du pass).
-- Pas de garantie d'entretien ni de mois offert (Tullio, 21/12) : la pub ne promet pas d'entretiens.
-- Garde-fous : budget IA par pass, plafond global du mois pour tout Coach+, interrupteur général.

-- ---------- formules ----------
create table if not exists coachplus.paliers (
  id text primary key,                 -- identifiant du produit dans App Store Connect / Play Console / RevenueCat
  nom text not null,
  type text not null,                  -- pass | recharge | testeur
  prix_eur numeric(6,2) not null,      -- prix TTC payé par la personne
  envois int not null,                 -- candidatures comprises (pass) ou ajoutées (recharge)
  budget_usd numeric(6,2) not null,    -- coût IA maximum du pass ou de la recharge
  duree_jours int not null default 30,
  ordre int not null default 0
);
alter table coachplus.paliers add column if not exists duree_jours int not null default 30;
insert into coachplus.paliers (id, nom, type, prix_eur, envois, budget_usd, duree_jours, ordre) values
  ('coach_plus_pass', 'Pass Coach+ 30 jours', 'pass', 49.99, 200, 22, 30, 1),
  ('coach_plus_recharge_50', 'Recharge +50', 'recharge', 14.99, 50, 6, 0, 2),
  ('testeur', 'Testeur', 'testeur', 0, 30, 4, 30, 9),
  ('beta', 'Bêta gratuite', 'beta', 0, 50, 7, 30, 8)
on conflict (id) do update set nom = excluded.nom, type = excluded.type, prix_eur = excluded.prix_eur, envois = excluded.envois,
  budget_usd = excluded.budget_usd, duree_jours = excluded.duree_jours, ordre = excluded.ordre;
delete from coachplus.paliers where type = 'abonnement' or id = 'coach_plus_recharge_10';  -- anciennes formules (jamais vendues)

-- ---------- réglages (une seule ligne) ----------
create table if not exists coachplus.config (
  id int primary key default 1 check (id = 1),
  actif boolean not null default true,              -- interrupteur général des agents
  ouvert boolean not null default false,            -- l'offre Coach+ est-elle proposée dans l'appli ?
  plafond_mois_usd numeric(8,2) not null default 50, -- dépense IA maximum du mois, toutes personnes confondues
  rc_ios text,                                      -- clé PUBLIQUE RevenueCat de l'appli iPhone (appl_…), faite pour être dans l'appli
  rc_android text,                                  -- clé PUBLIQUE RevenueCat de l'appli Android (goog_…)
  updated_at timestamptz not null default now()
);
insert into coachplus.config (id) values (1) on conflict (id) do nothing;
-- Comptes qui voient l'achat AVANT l'ouverture (avec le compte de Tullio), pour l'essayer sans payer : compte de revue d'Apple
alter table coachplus.config add column if not exists essai_achats text[] not null default '{}'; -- 2e passe du 23/12/2026 : le compte de revue voit ce que voit le public (règle Apple 2.3.1)
-- Bêta gratuite : chaque compte peut l'activer UNE fois lui-même dans l'appli, tant qu'il reste des places
alter table coachplus.config add column if not exists beta boolean not null default true;
alter table coachplus.config add column if not exists beta_places int not null default 10;
alter table coachplus.config add column if not exists beta_envois int not null default 50;
alter table coachplus.abonnes add column if not exists beta_le timestamptz;   -- date où la bêta a été prise (une seule fois par compte)

-- ---------- personnes Coach+ : pass en cours, recharges ----------
alter table coachplus.abonnes add column if not exists palier text references coachplus.paliers(id);
alter table coachplus.abonnes add column if not exists recharges int not null default 0;     -- candidatures de recharge pas encore utilisées
alter table coachplus.abonnes add column if not exists periode_debut timestamptz;              -- début du pass en cours (null = mois civil, compte de Tullio)
alter table coachplus.abonnes add column if not exists passes int not null default 0;          -- nombre de pass achetés
alter table coachplus.abonnes add column if not exists probleme text;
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
-- Numéro de l'achat chez Apple ou Google : le remboursement porte le même, on sait donc quel achat est remboursé
alter table coachplus.evenements add column if not exists transaction_id text;
-- Candidatures de l'ancien pass passées en réserve par cet achat (à reprendre si l'ancien pass est remboursé)
alter table coachplus.evenements add column if not exists report int not null default 0;
create index if not exists evenements_owner on coachplus.evenements (owner, recu desc);

-- Connexions gardées après « Prends la main » : chiffrées par le serveur des agents (clé SESSIONS_CLE, jamais ici)
create table if not exists coachplus.sessions (
  owner uuid primary key references auth.users(id) on delete cascade,
  etat text not null,
  maj timestamptz not null default now()
);
-- Offres déjà notées par le chercheur (on ne les relit pas)
create table if not exists coachplus.vues (
  owner uuid not null references auth.users(id) on delete cascade,
  cle text not null,
  score int,
  le timestamptz not null default now(),
  primary key (owner, cle)
);
grant all on all tables in schema coachplus to service_role;
grant all on all sequences in schema coachplus to service_role;

-- ---------- la période qui compte : le pass en cours, ou le mois civil (compte de Tullio, testeurs anciens) ----------
create or replace function coachplus.periode_debut(p_owner uuid) returns timestamptz language sql stable as $$
  select coalesce((select a.periode_debut from coachplus.abonnes a where a.owner = p_owner),
                  date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris');
$$;
-- Candidatures vraiment envoyées pendant la période (même nom qu'avant : coachplus.sql et l'appli l'utilisent)
create or replace function coachplus.utilises_mois(p_owner uuid) returns int language sql stable as $$
  select count(*)::int from coachplus.envois e
  where e.owner = p_owner and e.resultat = 'envoyee' and e.debut >= coachplus.periode_debut(p_owner);
$$;
create or replace function coachplus.plafond(p_owner uuid) returns int language sql stable as $$
  select coalesce((select a.plafond_mois from coachplus.abonnes a where a.owner = p_owner), 0);
$$;
create or replace function coachplus.recharges(p_owner uuid) returns int language sql stable as $$
  select coalesce((select a.recharges from coachplus.abonnes a where a.owner = p_owner), 0);
$$;
-- Candidatures encore possibles : celles du pass, puis la réserve de recharges
create or replace function coachplus.reste(p_owner uuid) returns int language sql stable as $$
  select greatest(0, coachplus.plafond(p_owner) - coachplus.utilises_mois(p_owner)) + coachplus.recharges(p_owner);
$$;
-- Coût IA : d'une personne pendant sa période, ou de tout Coach+ pendant le mois civil (p_owner null)
create or replace function coachplus.cout_mois(p_owner uuid) returns numeric language sql stable as $$
  select coalesce(sum(e.cout_usd), 0) from coachplus.envois e
  where case when p_owner is null then e.debut >= date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris'
             else e.owner = p_owner and e.debut >= coachplus.periode_debut(p_owner) end;
$$;
-- Budget IA de la période : celui du pass, plus celui des recharges déjà utilisées
create or replace function coachplus.budget_mois(p_owner uuid) returns numeric language sql stable as $$
  select coalesce((select p.budget_usd from coachplus.abonnes a join coachplus.paliers p on p.id = a.palier where a.owner = p_owner), 22)
       + greatest(0, coachplus.utilises_mois(p_owner) - coachplus.plafond(p_owner))
         * (select budget_usd / envois from coachplus.paliers where id = 'coach_plus_recharge_50');
$$;
-- Peut-on confier une candidature de plus à un agent pour cette personne, maintenant ?
create or replace function coachplus.peut_envoyer(p_owner uuid) returns boolean language sql stable as $$
  select coachplus.abonne_actif(p_owner)
    and (select actif from coachplus.config where id = 1)
    and coachplus.cout_mois(null) < (select plafond_mois_usd from coachplus.config where id = 1)
    and coachplus.cout_mois(p_owner) < coachplus.budget_mois(p_owner)
    -- les candidatures en cours comptent déjà (deux agents ne dépassent pas le compte à eux deux)
    and coachplus.reste(p_owner) > (select count(*) from coachplus.envois e where e.owner = p_owner and e.fin is null and e.debut > now() - interval '45 minutes');
$$;

-- ---------- prendre : avec les garde-fous ; 45 minutes avant de reprendre une candidature « en cours »
-- (la personne peut avoir pris la main jusqu'à 15 minutes pour se connecter) ----------
-- Le compte de Tullio (abonné « manuel » sans date de fin, voir agents-serveur/src/proprio.mjs) garde aussi ses tâches Claude :
-- le serveur n'y prend que les candidatures marquées envoi.agent = 'coachplus'. Sans ça, une offre swipée sur le site
-- (sans marque) serait prise par les deux agents et partirait deux fois. Rien ne change pour les autres comptes.
create or replace function coachplus.pour_serveur(p_owner uuid, p_envoi jsonb) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_envoi->>'agent', '') = 'coachplus'
      or not exists (select 1 from coachplus.abonnes a where a.owner = p_owner and a.source = 'manuel' and a.jusqu_au is null);
$$;
create or replace function coachplus.prendre() returns jsonb language plpgsql security definer set search_path = public, coachplus as $$
declare d public.docs; eid bigint;
begin
  update public.docs set data = jsonb_set(data, '{envoi,statut}', '"valide"')
  where col = 'candidatures' and data->'envoi'->>'statut' = 'en_cours' and data->'envoi'->>'agent' = 'coachplus'
    and (data->'envoi'->>'debut')::timestamptz < now() - interval '45 minutes';
  -- l'envoi resté sans fin (agent arrêté net) ne bloque plus le compte
  update coachplus.envois set fin = now(), resultat = 'erreur', raison = 'Agent arrêté avant la fin'
  where fin is null and debut < now() - interval '45 minutes';
  select * into d from public.docs x
  where x.col = 'candidatures'
    and x.data->>'statut' = 'a_envoyer'
    and x.data->'envoi'->>'statut' = 'valide'
    and jsonb_array_length(coalesce(x.data->'envoi'->'fichiers', '[]'::jsonb)) > 0
    and coalesce(x.data->'envoi'->>'consigne', '') <> ''
    and coachplus.peut_envoyer(x.owner)
    and coachplus.pour_serveur(x.owner, x.data->'envoi')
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
    and jsonb_array_length(coalesce(x.data->'envoi'->'fichiers', '[]'::jsonb)) > 0 and coachplus.peut_envoyer(x.owner)
    and coachplus.pour_serveur(x.owner, x.data->'envoi');
$$;

-- ---------- un achat du store (appelé par la fonction coachplus-paiements, jamais par l'appli) ----------
-- p : { id, type, owner, produit, store, environnement, prix_eur, motif }
create or replace function coachplus.evenement(p jsonb) returns text language plpgsql security definer set search_path = public, coachplus as $$
declare o uuid; t text := p->>'type'; pal coachplus.paliers; a coachplus.abonnes; res text := 'ignore'; reste_avant int := 0; tx text := nullif(p->>'transaction', '');
  achete timestamptz; suivant coachplus.evenements;
  essai boolean := coalesce(p->>'environnement', '') <> 'PRODUCTION';
begin
  if p->>'id' is null or coalesce(p->>'owner', '') !~ '^[0-9a-f-]{36}$' then return 'incomplet'; end if;
  o := (p->>'owner')::uuid;
  if exists (select 1 from coachplus.evenements where id = p->>'id') then return 'deja'; end if;
  if not exists (select 1 from auth.users where id = o) then
    insert into coachplus.evenements (id, type, owner, produit, store, environnement, resultat) values (p->>'id', t, null, p->>'produit', p->>'store', p->>'environnement', 'compte inconnu');
    return 'compte inconnu';
  end if;
  select * into pal from coachplus.paliers where id = split_part(coalesce(p->>'produit', ''), ':', 1);
  select * into a from coachplus.abonnes where owner = o for update;
  -- Achat d'essai (TestFlight, testeurs Google, revue d'Apple : rien n'est payé) : seulement de quoi vérifier que tout marche
  if essai and pal.type = 'pass' then select * into pal from coachplus.paliers where id = 'testeur'; pal.type := 'pass'; end if;
  if essai and pal.type = 'recharge' then pal.envois := 1; end if;

  if t in ('NON_RENEWING_PURCHASE', 'INITIAL_PURCHASE') and pal.type = 'pass' then
    if a.owner is not null and a.source = 'manuel' and a.jusqu_au is null then
      res := 'compte manuel inchangé';  -- le compte de Tullio n'est jamais remplacé par un achat de test
    else
      -- un pass encore en cours : les candidatures non utilisées passent en réserve, rien n'est perdu
      if a.owner is not null and coachplus.abonne_actif(o) then reste_avant := greatest(0, coachplus.plafond(o) - coachplus.utilises_mois(o)); end if;
      insert into coachplus.abonnes (owner, actif, source, jusqu_au, plafond_mois, palier, periode_debut, passes, probleme)
      values (o, true, coalesce(p->>'store', 'store'), now() + make_interval(days => pal.duree_jours), pal.envois, pal.id, now(), 1, null)
      on conflict (owner) do update set actif = true, source = excluded.source, jusqu_au = excluded.jusqu_au, plafond_mois = excluded.plafond_mois,
        palier = excluded.palier, periode_debut = excluded.periode_debut, passes = coachplus.abonnes.passes + 1,
        recharges = coachplus.abonnes.recharges + reste_avant, probleme = null, updated_at = now();
      res := 'pass ' || pal.duree_jours || ' jours';
    end if;
  elsif t in ('NON_RENEWING_PURCHASE', 'INITIAL_PURCHASE') and pal.type = 'recharge' then
    insert into coachplus.abonnes (owner, actif, source, jusqu_au, plafond_mois, palier, recharges)
    values (o, false, coalesce(p->>'store', 'store'), now(), 0, null, pal.envois)
    on conflict (owner) do update set recharges = coachplus.abonnes.recharges + pal.envois, updated_at = now();
    res := 'recharge +' || pal.envois;
  elsif t = 'CANCELLATION' and p->>'motif' = 'CUSTOMER_SUPPORT' and pal.type = 'recharge' then
    update coachplus.abonnes set recharges = greatest(0, recharges - pal.envois), updated_at = now() where owner = o;
    res := 'recharge remboursée';
  elsif t = 'CANCELLATION' and p->>'motif' = 'CUSTOMER_SUPPORT' and pal.type = 'pass' then
    -- remboursé par Apple ou Google : le pass s'arrête tout de suite, sauf si un autre pass a été acheté depuis.
    -- Dans ce cas le nouveau continue, sans les candidatures de l'ancien passées en réserve.
    select recu into achete from coachplus.evenements
    where owner = o and transaction_id = tx and resultat ~ '^pass \d+ jours$' order by recu limit 1;
    select * into suivant from coachplus.evenements
    where owner = o and recu > achete and resultat ~ '^pass \d+ jours$' order by recu limit 1;
    if suivant.id is not null then
      update coachplus.abonnes set recharges = greatest(0, recharges - suivant.report), updated_at = now() where owner = o;
      res := 'ancien pass remboursé';
    else
      update coachplus.abonnes set jusqu_au = now(), updated_at = now() where owner = o and not (source = 'manuel' and jusqu_au is null);
      res := 'pass remboursé';
    end if;
  end if;
  insert into coachplus.evenements (id, type, owner, produit, store, environnement, prix_eur, resultat, transaction_id, report)
  values (p->>'id', t, o, p->>'produit', p->>'store', p->>'environnement', nullif(p->>'prix_eur', '')::numeric, res, tx, reste_avant);
  return res;
end $$;

-- ---------- le chercheur : qui a besoin d'offres, et combien ----------
-- Pass en cours, agents en marche, budget pas épuisé ; reste = candidatures possibles moins les dossiers déjà prêts
create or replace function coachplus.a_chercher() returns table (owner uuid, reste int, jours_restants int)
language sql stable security definer set search_path = public, coachplus as $$
  select a.owner,
         greatest(0, coachplus.reste(a.owner) - (select count(*)::int from public.docs x where x.owner = a.owner and x.col = 'candidatures'
                                                   and x.data->>'statut' = 'a_envoyer' and (x.data->'coachplus'->>'auto')::boolean)),
         greatest(1, ceil(extract(epoch from (a.jusqu_au - now())) / 86400))::int
  from coachplus.abonnes a
  where a.periode_debut is not null and coachplus.peut_envoyer(a.owner) and a.jusqu_au is not null;
$$;
create or replace function coachplus.chercher() returns void language plpgsql security definer set search_path = public, coachplus, extensions as $$
declare u text; k text;
begin
  select decrypted_secret into u from vault.decrypted_secrets where name = 'coachplus_url';
  select decrypted_secret into k from vault.decrypted_secrets where name = 'coachplus_cle';
  if u is null or k is null or not exists (select 1 from coachplus.a_chercher() where reste > 0) then return; end if;
  perform net.http_post(url := u || '/chercher', headers := jsonb_build_object('x-cle', k, 'content-type', 'application/json'), body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;
-- Cinq passages par jour (22/12/2026, Tullio), à 7 h 10, 10 h 10, 13 h 10, 16 h 10 et 19 h 10 (heure de Paris en hiver),
-- 10 minutes après chaque recherche des offres (fonction « offres »). Le quota et le budget du pass ne changent pas.
select cron.unschedule('coachplus-recherche') where exists (select 1 from cron.job where jobname = 'coachplus-recherche');
select cron.schedule('coachplus-recherche', '10 6,9,12,15,18 * * *', $$ select coachplus.chercher() $$);

revoke all on all functions in schema coachplus from public, anon, authenticated;
grant execute on all functions in schema coachplus to service_role;

-- ---------- ce que l'appli lit pour la personne connectée ----------
-- L'achat est-il visible pour ce compte ? Oui si Tullio a ouvert l'offre ; sinon seulement pour les comptes d'essai,
-- et seulement une fois RevenueCat branché. Tant que c'est non, l'appli ne reçoit pas les clés : aucun achat possible.
-- Jugement du 23/12/2026 : l'e-mail confirmé du compte (auth.users), pas celui écrit dans le jeton de connexion
create or replace function coachplus.est_proprio() returns boolean language sql stable security definer set search_path = auth, public as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = 'tulliodisegni@icloud.com' and u.email_confirmed_at is not null);
$$;
revoke all on function coachplus.est_proprio() from public, anon;
create or replace function coachplus.achat_visible() returns boolean language sql stable as $$
  select c.ouvert or ((c.rc_ios is not null or c.rc_android is not null)
      and (coachplus.est_proprio() or lower(coalesce(auth.jwt()->>'email', '')) = any (c.essai_achats)))
  from coachplus.config c where c.id = 1;
$$;
create or replace function public.coachplus_etat() returns jsonb language sql stable security definer set search_path = public, coachplus as $$
  select jsonb_build_object(
    'actif', coachplus.abonne_actif(auth.uid()),
    'utilises', coachplus.utilises_mois(auth.uid()),
    'plafond', coachplus.plafond(auth.uid()),
    'recharges', coachplus.recharges(auth.uid()),
    'reste', coachplus.reste(auth.uid()),
    'palier', a.palier, 'source', a.source, 'jusqu_au', a.jusqu_au, 'debut', a.periode_debut,
    'passes', coalesce(a.passes, 0), 'probleme', a.probleme,
    'ouvert', coachplus.achat_visible(), 'enService', c.actif,
    'beta', jsonb_build_object('ouverte', c.beta and (c.ouvert or not coachplus.achat_visible()) and (select count(*) from coachplus.abonnes where beta_le is not null) < c.beta_places,
                               'deja', a.beta_le is not null, 'envois', c.beta_envois, 'jours', 30),
    'cles', case when coachplus.achat_visible() then jsonb_build_object('ios', c.rc_ios, 'android', c.rc_android) else '{}'::jsonb end,
    'paliers', (select jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.nom, 'type', p.type, 'prix', p.prix_eur, 'envois', p.envois, 'jours', p.duree_jours) order by p.ordre)
                from coachplus.paliers p where p.type not in ('testeur', 'beta')))
  from coachplus.config c left join coachplus.abonnes a on a.owner = auth.uid() where c.id = 1;
$$;
revoke all on function public.coachplus_etat() from public, anon;
grant execute on function public.coachplus_etat() to authenticated;

-- ---------- tableau de bord de Tullio (lui seul) ----------

-- Tableau des coûts : par mois civil (12 derniers mois) et en direct pour le mois en cours.
-- Prix nets : TVA 20 % retirée, puis commission du store (15 % : programme petites entreprises d'Apple et Google).
create or replace function public.coachplus_admin() returns jsonb language plpgsql stable security definer set search_path = public, coachplus as $$
declare debut_m timestamptz := date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris'; r jsonb; usd_eur numeric := 0.92;
begin
  if not coachplus.est_proprio() then raise exception 'réservé au propriétaire'; end if;
  select jsonb_build_object(
    'config', (select jsonb_build_object('actif', actif, 'ouvert', ouvert, 'plafond_mois_usd', plafond_mois_usd,
                 'beta', beta, 'beta_places', beta_places, 'beta_envois', beta_envois,
                 'beta_prises', (select count(*) from coachplus.abonnes where beta_le is not null),
                 'cle_ios', rc_ios is not null, 'cle_android', rc_android is not null) from coachplus.config where id = 1),
    'usd_eur', usd_eur,
    'mois', jsonb_build_object(
      'cout_usd', coachplus.cout_mois(null),
      'envoyees', (select count(*) from coachplus.envois where debut >= debut_m and resultat = 'envoyee'),
      'bloquees', (select count(*) from coachplus.envois where debut >= debut_m and resultat = 'bloquee'),
      'erreurs', (select count(*) from coachplus.envois where debut >= debut_m and resultat = 'erreur'),
      'cout_moyen_usd', (select round(avg(cout_usd), 3) from coachplus.envois where debut >= debut_m and resultat = 'envoyee'),
      'cout_par_envoi_usd', (select round(sum(cout_usd) / nullif(count(*) filter (where resultat = 'envoyee'), 0), 3) from coachplus.envois where debut >= debut_m),
      'passes', (select count(*) from coachplus.evenements where recu >= debut_m and environnement = 'PRODUCTION' and resultat ~ '^pass \d+ jours$'),
      'recharges', (select count(*) from coachplus.evenements where recu >= debut_m and environnement = 'PRODUCTION' and resultat like 'recharge +%'),
      'ventes_eur', (select coalesce(sum(prix_eur), 0) from coachplus.evenements where recu >= debut_m and environnement = 'PRODUCTION' and (resultat ~ '^pass \d+ jours$' or resultat like 'recharge +%')),
      'remboursements', (select count(*) from coachplus.evenements where recu >= debut_m and environnement = 'PRODUCTION' and resultat like '%remboursé%')),
    'historique', coalesce((select jsonb_agg(h order by h.mois desc) from (
      select to_char(m.l, 'YYYY-MM') as mois,
        (select coalesce(sum(prix_eur), 0) from coachplus.evenements v where v.environnement = 'PRODUCTION' and (v.resultat ~ '^pass \d+ jours$' or v.resultat like 'recharge +%')
           and v.recu >= m.d and v.recu < m.f) as ventes_eur,
        (select count(*) from coachplus.evenements v where v.environnement = 'PRODUCTION' and v.resultat ~ '^pass \d+ jours$' and v.recu >= m.d and v.recu < m.f) as passes,
        (select coalesce(sum(cout_usd), 0) from coachplus.envois e where e.debut >= m.d and e.debut < m.f) as cout_usd,
        (select count(*) from coachplus.envois e where e.resultat = 'envoyee' and e.debut >= m.d and e.debut < m.f) as envoyees
      -- mois à l'heure de Paris : l = 1er du mois (heure locale), d et f = début et fin en temps universel
      from (select l, l at time zone 'Europe/Paris' as d, (l + interval '1 month') at time zone 'Europe/Paris' as f
            from generate_series(date_trunc('month', now() at time zone 'Europe/Paris') - interval '11 months',
                                 date_trunc('month', now() at time zone 'Europe/Paris'), interval '1 month') g(l)) m) h
      where h.ventes_eur > 0 or h.cout_usd > 0 or h.mois = to_char(debut_m at time zone 'Europe/Paris', 'YYYY-MM')), '[]'::jsonb),
    'personnes', (select jsonb_build_object(
      'en_cours', count(*) filter (where coachplus.abonne_actif(owner)),
      'par_formule', coalesce((select jsonb_object_agg(coalesce(palier, source), n) from (select palier, source, count(*) n from coachplus.abonnes where coachplus.abonne_actif(owner) group by 1, 2) x), '{}'::jsonb),
      'rachats', count(*) filter (where passes > 1))
      from coachplus.abonnes),
    'gros_couts', coalesce((select jsonb_agg(x) from (
      select left(a.owner::text, 8) as compte, coachplus.cout_mois(a.owner) as cout_usd, coachplus.budget_mois(a.owner) as budget_usd, coachplus.utilises_mois(a.owner) as envoyees
      from coachplus.abonnes a where coachplus.abonne_actif(a.owner) order by 2 desc limit 5) x), '[]'::jsonb),
    'derniers', coalesce((select jsonb_agg(x) from (
      select e.debut, e.resultat, e.action, left(e.raison, 120) as raison, e.etapes, e.cout_usd from coachplus.envois e order by e.debut desc limit 20) x), '[]'::jsonb)
  ) into r;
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
    beta = coalesce((p->>'beta')::boolean, beta),
    beta_places = greatest(0, least(1000, coalesce((p->>'beta_places')::int, beta_places))),
    beta_envois = greatest(1, least(200, coalesce((p->>'beta_envois')::int, beta_envois))),
    rc_ios = case when p ? 'rc_ios' then nullif(trim(p->>'rc_ios'), '') else rc_ios end,
    rc_android = case when p ? 'rc_android' then nullif(trim(p->>'rc_android'), '') else rc_android end,
    updated_at = now()
  where id = 1;
  return public.coachplus_admin()->'config';
end $$;
revoke all on function public.coachplus_reglages(jsonb) from public, anon;
grant execute on function public.coachplus_reglages(jsonb) to authenticated;

-- Offrir Coach+ à un testeur (Tullio seul) : 30 candidatures pendant p_mois × 30 jours, sans paiement
create or replace function public.coachplus_offrir(p_email text, p_mois int default 1) returns text language plpgsql security definer set search_path = public, coachplus as $$
declare o uuid;
begin
  if not coachplus.est_proprio() then raise exception 'réservé au propriétaire'; end if;
  select id into o from auth.users where lower(email) = lower(trim(p_email));
  if o is null then return 'Aucun compte Jobolino avec cette adresse'; end if;
  insert into coachplus.abonnes (owner, actif, source, jusqu_au, plafond_mois, palier, periode_debut)
  values (o, true, 'testeur', now() + make_interval(months => greatest(1, least(p_mois, 12))), 30, 'testeur', now())
  on conflict (owner) do update set actif = true, source = 'testeur', palier = 'testeur', plafond_mois = 30, periode_debut = now(),
    jusqu_au = greatest(coalesce(coachplus.abonnes.jusqu_au, now()), now()) + make_interval(months => greatest(1, least(p_mois, 12))), updated_at = now()
  where coachplus.abonnes.source in ('testeur', 'manuel') or not coachplus.abonne_actif(coachplus.abonnes.owner);
  return 'Coach+ testeur offert';
end $$;
revoke all on function public.coachplus_offrir(text, int) from public, anon;
grant execute on function public.coachplus_offrir(text, int) to authenticated;

-- Bêta gratuite : la personne connectée l'active elle-même (une fois par compte, dans la limite des places)
create or replace function public.coachplus_beta() returns text language plpgsql security definer set search_path = public, coachplus as $$
declare o uuid := auth.uid(); c coachplus.config; a coachplus.abonnes;
begin
  if o is null then raise exception 'connexion nécessaire'; end if;
  select * into c from coachplus.config where id = 1;
  perform pg_advisory_xact_lock(4242);   -- deux personnes en même temps ne dépassent pas le nombre de places
  select * into a from coachplus.abonnes where owner = o;
  if a.owner is not null and a.beta_le is not null then return 'deja'; end if;
  if a.owner is not null and coachplus.abonne_actif(o) then return 'actif'; end if;
  if not c.beta or (select count(*) from coachplus.abonnes where beta_le is not null) >= c.beta_places then return 'complet'; end if;
  insert into coachplus.abonnes (owner, actif, source, jusqu_au, plafond_mois, palier, periode_debut, recharges, beta_le)
  values (o, true, 'beta', now() + interval '30 days', c.beta_envois, 'beta', now(), 0, now())
  on conflict (owner) do update set actif = true, source = 'beta', palier = 'beta', plafond_mois = c.beta_envois,
    jusqu_au = now() + interval '30 days', periode_debut = now(), recharges = 0, beta_le = now(), probleme = null, updated_at = now();
  return 'ok';
end $$;
revoke all on function public.coachplus_beta() from public, anon;
grant execute on function public.coachplus_beta() to authenticated;

-- Clés du serveur des agents, rangées dans le coffre (créées une seule fois, jamais montrées) :
-- coachplus_cle = clé des appels base → serveur (/reveil, /chercher), coachplus_sessions = clé AES des connexions gardées.
-- Le serveur les lit au démarrage avec la clé secrète : l'hébergeur n'a pas besoin de les connaître.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'coachplus_url') then
    perform vault.create_secret('https://jobolino-agents.fly.dev', 'coachplus_url');
  end if;
  if not exists (select 1 from vault.secrets where name = 'coachplus_cle') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'coachplus_cle');
  end if;
  if not exists (select 1 from vault.secrets where name = 'coachplus_sessions') then
    perform vault.create_secret(encode(decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex'), 'base64'), 'coachplus_sessions');
  end if;
end $$;
create or replace function coachplus.cles_serveur() returns jsonb language sql stable security definer set search_path = public, vault as $$
  select jsonb_build_object(
    'coachplus', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_cle'),
    'sessions', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_sessions'),
    'google_id', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_google_id'),
    'google_secret', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_google_secret'));
$$;
revoke all on function coachplus.cles_serveur() from public, anon, authenticated;
grant execute on function coachplus.cles_serveur() to service_role;

-- Mot de passe du webhook RevenueCat : créé ici dans le coffre, lu par la fonction « coachplus-paiements » ;
-- Tullio seul peut le copier (tableau des coûts › Copier l'en-tête du webhook) pour le coller dans RevenueCat.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'coachplus_webhook') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'coachplus_webhook');
  end if;
end $$;
create or replace function coachplus.cle_webhook() returns text language sql stable security definer set search_path = public, vault as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_webhook';
$$;
revoke all on function coachplus.cle_webhook() from public, anon, authenticated;
grant execute on function coachplus.cle_webhook() to service_role;
create or replace function public.coachplus_webhook_entete() returns text language plpgsql stable security definer set search_path = public, coachplus as $$
begin
  if not coachplus.est_proprio() then raise exception 'réservé au propriétaire'; end if;
  return 'Bearer ' || coachplus.cle_webhook();
end $$;
revoke all on function public.coachplus_webhook_entete() from public, anon;
grant execute on function public.coachplus_webhook_entete() to authenticated;
