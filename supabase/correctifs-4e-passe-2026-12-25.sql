-- Correctifs de la 4e passe (25/12/2026). À lancer dans la base JOBOLINO seulement (plfxbkyxgjeovxlahasg), éditeur SQL,
-- APRÈS coachplus.sql, coachplus-paiements.sql, coachplus-marque-proprio.sql et jobolino-appli.sql. Rejouable.
-- Ne PAS lancer sur la base Jobello (site) : la conservation n'y a pas la même règle (lancement.sql).
-- Attention : relancer ensuite un des anciens fichiers remettrait les anciennes versions ; relancer celui-ci après.
--
-- 1. coachplus : une fiche piégée ne peut plus bloquer l'envoi de tout le monde (prendre, en_attente, a_chercher)
-- 2. essai offert : le compte de revue Apple / Google ne prend pas de place ; pas de 2e essai après suppression du compte
-- 3. notifications : seuls les vrais services de notification sont acceptés
-- 4. effacement « 3 ans » : ne touche plus une personne active restée connectée

-- =====================================================================================================================
-- 1. coachplus.prendre : plus aucune conversion de date écrite par la personne. La remise en file se décide sur la ligne
--    d'envoi du serveur (coachplus.envois), pas sur data->envoi->>debut. « fichiers » n'est compté que si c'est une liste.
-- =====================================================================================================================
create or replace function coachplus.a_des_fichiers(p_envoi jsonb) returns boolean language sql immutable as $$
  select case when jsonb_typeof(p_envoi->'fichiers') = 'array' then jsonb_array_length(p_envoi->'fichiers') > 0 else false end;
$$;

create or replace function coachplus.prendre() returns jsonb language plpgsql security definer set search_path = public, coachplus as $$
declare d public.docs; eid bigint;
begin
  -- candidature « en cours » dont l'envoi est resté sans fin depuis 45 minutes (agent arrêté net) : remise en file
  update public.docs x set data = jsonb_set(x.data, '{envoi,statut}', '"valide"')
  from coachplus.envois e
  where e.fin is null and e.debut < now() - interval '45 minutes'
    and x.owner = e.owner and x.path = 'candidatures/' || e.cand_id and x.col = 'candidatures'
    and x.data->'envoi'->>'statut' = 'en_cours' and x.data->'envoi'->>'agent' = 'coachplus'
    -- pas si la même candidature a été reprise depuis par un envoi plus récent
    and not exists (select 1 from coachplus.envois n where n.owner = e.owner and n.cand_id = e.cand_id and n.fin is null and n.debut >= now() - interval '45 minutes');
  -- l'envoi resté sans fin ne bloque plus le compte
  update coachplus.envois set fin = now(), resultat = 'erreur', raison = 'Agent arrêté avant la fin'
  where fin is null and debut < now() - interval '45 minutes';
  select * into d from public.docs x
  where x.col = 'candidatures'
    and x.data->>'statut' = 'a_envoyer'
    and x.data->'envoi'->>'statut' = 'valide'
    and coachplus.a_des_fichiers(x.data->'envoi')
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

create or replace function coachplus.en_attente() returns int language sql stable security definer set search_path = public, coachplus as $$
  select count(*)::int from public.docs x
  where x.col = 'candidatures' and x.data->>'statut' = 'a_envoyer' and x.data->'envoi'->>'statut' = 'valide'
    and coachplus.a_des_fichiers(x.data->'envoi') and coachplus.peut_envoyer(x.owner)
    and coachplus.pour_serveur(x.owner, x.data->'envoi');
$$;

-- même chose pour le chercheur : « auto » est lu comme un texte, sans conversion
create or replace function coachplus.a_chercher() returns table (owner uuid, reste int, jours_restants int)
language sql stable security definer set search_path = public, coachplus as $$
  select a.owner,
         greatest(0, coachplus.reste(a.owner) - (select count(*)::int from public.docs x where x.owner = a.owner and x.col = 'candidatures'
                                                   and x.data->>'statut' = 'a_envoyer' and x.data->'coachplus'->>'auto' = 'true')),
         greatest(1, ceil(extract(epoch from (a.jusqu_au - now())) / 86400))::int
  from coachplus.abonnes a
  where a.periode_debut is not null and coachplus.peut_envoyer(a.owner) and a.jusqu_au is not null;
$$;

revoke all on function coachplus.a_des_fichiers(jsonb), coachplus.prendre(), coachplus.en_attente(), coachplus.a_chercher() from public, anon, authenticated;
grant execute on function coachplus.a_des_fichiers(jsonb), coachplus.prendre(), coachplus.en_attente(), coachplus.a_chercher() to service_role;

-- =====================================================================================================================
-- 2. Essai offert. On garde une EMPREINTE (SHA-256) de l'e-mail des essais déjà pris, sans lien avec le compte :
--    elle reste après la suppression du compte (à dire dans la politique de confidentialité).
--    Le compte de revue (revue@officinadisegni.fr) ne prend pas de place et peut réactiver l'essai à chaque relecture.
-- =====================================================================================================================
create table if not exists coachplus.essais_pris (
  empreinte text primary key,
  le timestamptz not null default now()
);
alter table coachplus.essais_pris enable row level security;
revoke all on coachplus.essais_pris from public, anon, authenticated;
grant all on coachplus.essais_pris to service_role;

create or replace function coachplus.empreinte(p_email text) returns text language sql immutable as $$
  select encode(sha256(convert_to(lower(trim(p_email)), 'UTF8')), 'hex');
$$;
-- e-mail confirmé du compte (auth.users), jamais celui écrit dans le jeton
create or replace function coachplus.est_revue() returns boolean language sql stable security definer set search_path = auth, public as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = 'revue@officinadisegni.fr' and u.email_confirmed_at is not null);
$$;
create or replace function coachplus.essai_deja_pris() returns boolean language sql stable security definer set search_path = coachplus, auth, public as $$
  select exists (select 1 from auth.users u join coachplus.essais_pris p on p.empreinte = coachplus.empreinte(u.email) where u.id = auth.uid());
$$;
revoke all on function coachplus.empreinte(text), coachplus.est_revue(), coachplus.essai_deja_pris() from public, anon, authenticated;

-- reprise de l'existant : les essais déjà pris sont notés ; la place prise par le compte de revue est rendue
insert into coachplus.essais_pris (empreinte, le)
  select coachplus.empreinte(u.email), a.beta_le from coachplus.abonnes a join auth.users u on u.id = a.owner
  where a.beta_le is not null and u.email is not null and lower(u.email) <> 'revue@officinadisegni.fr'
on conflict (empreinte) do nothing;
update coachplus.abonnes a set beta_le = null from auth.users u
  where u.id = a.owner and lower(u.email) = 'revue@officinadisegni.fr' and a.beta_le is not null;

create or replace function public.coachplus_beta() returns text language plpgsql security definer set search_path = public, coachplus as $$
declare o uuid := auth.uid(); c coachplus.config; a coachplus.abonnes; revue boolean := coachplus.est_revue(); emp text;
begin
  if o is null then raise exception 'connexion nécessaire'; end if;
  select * into c from coachplus.config where id = 1;
  perform pg_advisory_xact_lock(4242);   -- deux personnes en même temps ne dépassent pas le nombre de places
  select * into a from coachplus.abonnes where owner = o;
  select coachplus.empreinte(email) into emp from auth.users where id = o and email is not null;
  if not revue and ((a.owner is not null and a.beta_le is not null) or coachplus.essai_deja_pris()) then return 'deja'; end if;
  if a.owner is not null and coachplus.abonne_actif(o) then return 'actif'; end if;
  if not c.beta or (not revue and (select count(*) from coachplus.abonnes where beta_le is not null) >= c.beta_places) then return 'complet'; end if;
  insert into coachplus.abonnes (owner, actif, source, jusqu_au, plafond_mois, palier, periode_debut, recharges, beta_le)
  values (o, true, 'beta', now() + interval '30 days', c.beta_envois, 'beta', now(), 0, case when revue then null else now() end)
  on conflict (owner) do update set actif = true, source = 'beta', palier = 'beta', plafond_mois = c.beta_envois,
    jusqu_au = now() + interval '30 days', periode_debut = now(), recharges = 0, beta_le = excluded.beta_le, probleme = null, updated_at = now();
  if not revue and emp is not null then insert into coachplus.essais_pris (empreinte) values (emp) on conflict (empreinte) do nothing; end if;
  return 'ok';
end $$;
revoke all on function public.coachplus_beta() from public, anon;
grant execute on function public.coachplus_beta() to authenticated;

-- comme dans coachplus-paiements.sql ; seules les deux lignes de « beta » changent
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
    'beta', jsonb_build_object('ouverte', c.beta and (c.ouvert or not coachplus.achat_visible()) and (coachplus.est_revue() or (select count(*) from coachplus.abonnes where beta_le is not null) < c.beta_places),
                               'deja', not coachplus.est_revue() and (a.beta_le is not null or coachplus.essai_deja_pris()), 'envois', c.beta_envois, 'jours', 30),
    'cles', case when coachplus.achat_visible() then jsonb_build_object('ios', c.rc_ios, 'android', c.rc_android) else '{}'::jsonb end,
    'paliers', (select jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.nom, 'type', p.type, 'prix', p.prix_eur, 'envois', p.envois, 'jours', p.duree_jours) order by p.ordre)
                from coachplus.paliers p where p.type not in ('testeur', 'beta')))
  from coachplus.config c left join coachplus.abonnes a on a.owner = auth.uid() where c.id = 1;
$$;
revoke all on function public.coachplus_etat() from public, anon;
grant execute on function public.coachplus_etat() to authenticated;

-- =====================================================================================================================
-- 3. push_register : la fonction « notifications » envoie une requête à l'adresse enregistrée. On n'accepte que les
--    services de notification connus (Google, Mozilla, Apple, Microsoft), ou un jeton d'appli iPhone / Android.
-- =====================================================================================================================
create or replace function public.push_register(p_app text, p_endpoint text, p_sub jsonb, p_prefs jsonb, p_appareil text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  if coalesce(p_sub->>'type', '') in ('apns', 'fcm') then
    if length(coalesce(p_sub->>'token', '')) not between 16 and 4096 or p_sub->>'token' !~ '^[A-Za-z0-9_:-]+$' then raise exception 'jeton de notification refusé'; end if;
  elsif p_sub ? 'type'
     or p_sub->>'endpoint' is distinct from p_endpoint
     or coalesce(p_endpoint, '') !~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)(:443)?/' then
    raise exception 'adresse de notification refusée';
  end if;
  insert into push_subs (endpoint, user_id, app, sub, prefs, appareil) values (p_endpoint, auth.uid(), p_app, p_sub, coalesce(p_prefs, '{}'), p_appareil)
  on conflict (endpoint) do update set user_id = auth.uid(), app = excluded.app, sub = excluded.sub, prefs = excluded.prefs, appareil = coalesce(excluded.appareil, push_subs.appareil), updated_at = now();
end $$;
revoke all on function public.push_register(text, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.push_register(text, text, jsonb, jsonb, text) to authenticated, service_role;

-- =====================================================================================================================
-- 4. Effacement après 3 ans sans activité. last_sign_in_at ne bouge pas quand la session se renouvelle seule : on prend
--    le plus récent de la dernière connexion, du dernier renouvellement de session et de la dernière donnée modifiée.
--    (La tâche planifiée « jobello-conservation » existe déjà et appelle cette fonction.)
-- =====================================================================================================================
create or replace function public.jobello_conservation() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from push_queue where app = 'jobello' and sent_at is not null and sent_at < now() - interval '30 days';
  delete from docs d
  using auth.users u
  where d.owner = u.id
    and greatest(
          coalesce(u.last_sign_in_at, u.created_at),
          (select max(greatest(s.refreshed_at at time zone 'UTC', s.updated_at)) from auth.sessions s where s.user_id = u.id),
          (select max(x.updated_at) from docs x where x.owner = u.id)
        ) < now() - interval '3 years';
end $$;
revoke all on function public.jobello_conservation() from public, anon, authenticated;
grant execute on function public.jobello_conservation() to service_role;
