-- Coach (26/12/2026, Tullio : « fais-le payant, c'est comme Coach+ ») : abonnement 14,90 €/mois pour les CV et lettres
-- adaptés, l'entretien et le dossier (tout ce que Claude écrit « soigné »). Base « Jobolino », APRÈS coachplus-paiements.sql.
-- Rejouable sans risque.
--
-- ÉTEINT : tant que coachplus.config.coach_payant = false (valeur de départ), tout le monde a Coach, comme pendant la bêta.
-- Le jour de la sortie : produits dans App Store Connect / Play Console / RevenueCat (identifiant coach_mensuel, droit
-- « coach »), puis  update coachplus.config set coach_payant = true where id = 1;
-- Retour arrière : la même ligne avec false. Les abonnés gardent leur ligne, rien n'est perdu.
--
-- Comme Coach+ : l'achat se fait dans l'appli (Apple / Google), RevenueCat prévient la fonction « coachplus-paiements »,
-- qui appelle coachplus.evenement_coach. Personne ne peut s'attribuer Coach en modifiant ses données.
-- Différence avec Coach+ : c'est un VRAI abonnement qui se renouvelle chaque mois (Coach+ reste un pass de 30 jours).

insert into coachplus.paliers (id, nom, type, prix_eur, envois, budget_usd, duree_jours, ordre)
values ('coach_mensuel', 'Coach', 'coach', 14.90, 0, 3, 30, 0)
on conflict (id) do update set nom = excluded.nom, type = excluded.type, prix_eur = excluded.prix_eur, ordre = excluded.ordre;

alter table coachplus.config add column if not exists coach_payant boolean not null default false;

create table if not exists coachplus.coach_abos (
  owner uuid primary key references auth.users(id) on delete cascade,
  jusqu_au timestamptz,          -- fin de la période payée (date d'expiration donnée par le store)
  renouvelle boolean not null default true,  -- false quand la personne a coupé le renouvellement (elle garde Coach jusqu'à jusqu_au)
  store text,
  essai boolean not null default false,      -- achat de TestFlight / testeurs Google : rien n'est payé
  updated_at timestamptz not null default now()
);
alter table coachplus.coach_abos enable row level security;  -- aucune règle : seul le serveur écrit et lit
revoke all on coachplus.coach_abos from public, anon, authenticated;

-- Coach actif pour ce compte ? Oui si Coach n'est pas encore payant, si un abonnement court encore,
-- si un pass Coach+ est en cours (Coach+ comprend Coach), ou pour le compte de Tullio et le compte de revue d'Apple.
create or replace function coachplus.coach_actif(p_owner uuid) returns boolean language sql stable security definer set search_path = public, coachplus as $$
  select not coalesce((select c.coach_payant from coachplus.config c where c.id = 1), false)
      or exists (select 1 from coachplus.coach_abos a where a.owner = p_owner and a.jusqu_au > now())
      or coachplus.abonne_actif(p_owner)
      or (p_owner = auth.uid() and (coachplus.est_proprio() or coachplus.est_revue()));
$$;

-- Un événement RevenueCat pour l'abonnement Coach (appelé par la fonction coachplus-paiements, jamais par l'appli)
-- p : { id, type, owner, produit, store, environnement, prix_eur, motif, transaction, expiration (ms depuis 1970) }
create or replace function coachplus.evenement_coach(p jsonb) returns text language plpgsql security definer set search_path = public, coachplus as $$
declare o uuid; t text := p->>'type'; fin timestamptz; res text := 'ignore';
  essai boolean := coalesce(p->>'environnement', '') <> 'PRODUCTION';
begin
  if p->>'id' is null or coalesce(p->>'owner', '') !~ '^[0-9a-f-]{36}$' then return 'incomplet'; end if;
  o := (p->>'owner')::uuid;
  if exists (select 1 from coachplus.evenements where id = p->>'id') then return 'deja'; end if;
  if not exists (select 1 from auth.users where id = o) then
    insert into coachplus.evenements (id, type, owner, produit, store, environnement, resultat) values (p->>'id', t, null, p->>'produit', p->>'store', p->>'environnement', 'compte inconnu');
    return 'compte inconnu';
  end if;
  if coalesce(p->>'expiration', '') ~ '^\d+$' then fin := to_timestamp((p->>'expiration')::bigint / 1000.0); end if;
  -- achat d'essai : un abonnement de test chez Apple dure quelques minutes ; on ne donne jamais plus de 1 jour
  if essai and fin is not null then fin := least(fin, now() + interval '1 day'); end if;

  if t in ('INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'SUBSCRIPTION_EXTENDED') and fin is not null then
    insert into coachplus.coach_abos (owner, jusqu_au, renouvelle, store, essai) values (o, fin, true, p->>'store', essai)
    on conflict (owner) do update set jusqu_au = greatest(excluded.jusqu_au, case when coachplus.coach_abos.essai = excluded.essai then coachplus.coach_abos.jusqu_au else excluded.jusqu_au end),
      renouvelle = true, store = excluded.store, essai = excluded.essai, updated_at = now();
    res := 'coach jusqu''au ' || to_char(fin at time zone 'Europe/Paris', 'DD/MM/YYYY');
  elsif t = 'CANCELLATION' and p->>'motif' = 'CUSTOMER_SUPPORT' then
    -- remboursé par Apple ou Google : Coach s'arrête tout de suite
    update coachplus.coach_abos set jusqu_au = now(), renouvelle = false, updated_at = now() where owner = o;
    res := 'coach remboursé';
  elsif t = 'CANCELLATION' then
    -- renouvellement coupé par la personne : elle garde Coach jusqu'à la fin du mois payé
    update coachplus.coach_abos set renouvelle = false, updated_at = now() where owner = o;
    res := 'coach sans renouvellement';
  elsif t = 'EXPIRATION' then
    update coachplus.coach_abos set jusqu_au = least(jusqu_au, now()), renouvelle = false, updated_at = now() where owner = o;
    res := 'coach terminé';
  elsif t = 'BILLING_ISSUE' then
    res := 'coach paiement refusé';  -- le store réessaie ; la date de fin ne bouge pas
  end if;
  insert into coachplus.evenements (id, type, owner, produit, store, environnement, prix_eur, resultat, transaction_id)
  values (p->>'id', t, o, p->>'produit', p->>'store', p->>'environnement', nullif(p->>'prix_eur', '')::numeric, res, nullif(p->>'transaction', ''));
  return res;
end $$;
revoke all on function coachplus.coach_actif(uuid), coachplus.evenement_coach(jsonb) from public, anon, authenticated;
grant execute on function coachplus.coach_actif(uuid), coachplus.evenement_coach(jsonb) to service_role;

-- Ce que l'appli lit : Coach est-il payant, la personne l'a-t-elle, et de quoi l'acheter
create or replace function public.coach_etat() returns jsonb language sql stable security definer set search_path = public, coachplus as $$
  select jsonb_build_object(
    'payant', c.coach_payant,
    'actif', coachplus.coach_actif(auth.uid()),
    'abonne', a.jusqu_au is not null and a.jusqu_au > now(),
    'jusqu_au', a.jusqu_au, 'renouvelle', coalesce(a.renouvelle, false), 'store', a.store,
    'parCoachPlus', coachplus.abonne_actif(auth.uid()),
    'prix', (select p.prix_eur from coachplus.paliers p where p.id = 'coach_mensuel'),
    -- les clés RevenueCat (publiques) seulement quand Coach est payant, ou pour les comptes d'essai de l'achat
    'cles', case when c.coach_payant or coachplus.achat_visible() then jsonb_build_object('ios', c.rc_ios, 'android', c.rc_android) else '{}'::jsonb end)
  from coachplus.config c left join coachplus.coach_abos a on a.owner = auth.uid() where c.id = 1;
$$;
revoke all on function public.coach_etat() from public, anon;
grant execute on function public.coach_etat() to authenticated;
