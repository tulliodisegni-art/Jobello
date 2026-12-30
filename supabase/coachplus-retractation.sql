-- Coach+ : « Renoncer au contrat ici » (droit de rétractation de 14 jours), base « Jobolino ».
-- À lancer dans l'éditeur SQL de la base Jobolino, APRÈS supabase/coachplus-paiements.sql. Rejouable sans risque.
--
-- Depuis le 19/06/2026, un contrat conclu en ligne avec un consommateur doit pouvoir être rétracté en ligne pendant tout
-- le délai : un bouton « Renoncer au contrat ici », puis « Confirmer la rétractation », puis un accusé de réception
-- avec le contenu de la demande, sa date et son heure.
-- Le bouton dépend d'un VRAI achat récent, pas de l'interrupteur « Paiement ouvert » : sans vente personne ne le voit,
-- et si la vente est refermée, ceux qui viennent d'acheter le gardent. Les achats d'essai ne comptent que pour
-- Tullio et les comptes de config.essai_achats.
--
-- L'argent est rendu par Apple ou Google, jamais d'ici. Un pass s'arrête dès la rétractation ; les candidatures d'une
-- recharge sont retirées quand le store annonce le remboursement (coachplus.evenement), pour ne pas les retirer deux fois.
--
-- Accusé par e-mail : clé API Brevo dans le coffre, posée par Tullio dans Supabase › Vault, nom « brevo_cle ».
-- Sans elle, l'accusé reste dans l'appli (à relire et à enregistrer) : à poser AVANT d'ouvrir la vente.

create table if not exists coachplus.retractations (
  reference text primary key,                       -- numéro donné à la personne
  evenement text not null unique,                   -- l'achat visé (coachplus.evenements.id) : une seule demande par achat
  owner uuid not null,                              -- sans lien avec auth.users : la preuve reste si le compte est supprimé
  produit text not null,
  store text,
  achete_le timestamptz not null,
  nom text not null,
  email text not null,
  demande_le timestamptz not null default now(),
  accuse text not null,                             -- texte exact de l'accusé de réception
  mail_le timestamptz,                              -- e-mail confié à Brevo (null : pas de clé)
  traite_le timestamptz                             -- remboursement vérifié par Tullio
);
create index if not exists retractations_owner on coachplus.retractations (owner, demande_le desc);
alter table coachplus.retractations enable row level security;
revoke all on coachplus.retractations from public, anon, authenticated;
grant all on coachplus.retractations to service_role;

-- Dernier jour pour se rétracter : le 14e jour après l'achat, repoussé au lundi s'il tombe un week-end
create or replace function coachplus.fin_retractation(p_achat timestamptz) returns date language sql stable as $$
  select d + case extract(isodow from d)::int when 6 then 2 when 7 then 1 else 0 end
  from (select (p_achat at time zone 'Europe/Paris')::date + 14 as d) x;
$$;

-- Achats que la personne peut encore annuler. Trois jours de marge après la date affichée, pour les jours fériés (25 décembre un vendredi, lundi de Pâques…).
create or replace function coachplus.retractables(p_owner uuid, p_essais boolean)
returns table (evenement text, produit text, store text, achete_le timestamptz, jusqu_au date) language sql stable as $$
  select v.id, split_part(v.produit, ':', 1), v.store, v.recu, coachplus.fin_retractation(v.recu)
  from coachplus.evenements v
  where v.owner = p_owner and v.type in ('NON_RENEWING_PURCHASE', 'INITIAL_PURCHASE')
    -- « coach jusqu'au … » : 1er mois de l'abonnement Coach (30/12/2026) ; les mois suivants (RENEWAL) n'ouvrent pas de nouveau délai
    and (v.resultat ~ '^pass \d+ jours$' or v.resultat like 'recharge +%' or v.resultat like 'coach jusqu''au %')
    and (v.environnement = 'PRODUCTION' or p_essais)
    and (now() at time zone 'Europe/Paris')::date <= coachplus.fin_retractation(v.recu) + 3
    and not exists (select 1 from coachplus.retractations r where r.evenement = v.id)
    -- déjà remboursé par le store
    and not exists (select 1 from coachplus.evenements x where x.owner = v.owner and x.transaction_id = v.transaction_id and x.resultat like '%remboursé%');
$$;
create or replace function coachplus.essais_visibles() returns boolean language sql stable as $$
  select coachplus.est_proprio() or lower(coalesce(auth.jwt()->>'email', '')) = any (c.essai_achats) from coachplus.config c where c.id = 1;
$$;

-- Envoi par Brevo (le même service que les mails de connexion). Faux s'il n'y a pas de clé.
create or replace function coachplus.mail(p_a text, p_objet text, p_texte text) returns boolean
language plpgsql security definer set search_path = public, coachplus, vault, extensions as $$
declare k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'brevo_cle';
  if coalesce(k, '') = '' then return false; end if;
  perform net.http_post(url := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object('api-key', k, 'content-type', 'application/json'),
    body := jsonb_build_object('sender', jsonb_build_object('name', 'Jobolino', 'email', 'no-reply@officinadisegni.fr'),
      'replyTo', jsonb_build_object('email', 'contact@officinadisegni.fr'),
      'to', jsonb_build_array(jsonb_build_object('email', p_a)), 'subject', p_objet, 'textContent', p_texte),
    timeout_milliseconds := 8000);
  return true;
end $$;

revoke all on function coachplus.fin_retractation(timestamptz), coachplus.retractables(uuid, boolean), coachplus.essais_visibles(), coachplus.mail(text, text, text) from public, anon, authenticated;

-- ---------- ce que l'appli lit : achats annulables, et accusés déjà reçus ----------
create or replace function public.coachplus_retractation() returns jsonb language sql stable security definer set search_path = public, coachplus as $$
  select jsonb_build_object(
    'achats', coalesce((select jsonb_agg(jsonb_build_object('id', a.evenement, 'produit', a.produit, 'nom', p.nom, 'type', p.type, 'store', a.store,
                                         'achete_le', a.achete_le, 'jusqu_au', a.jusqu_au) order by a.achete_le desc)
                        from coachplus.retractables(auth.uid(), coachplus.essais_visibles()) a join coachplus.paliers p on p.id = a.produit), '[]'::jsonb),
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('reference', r.reference, 'demande_le', r.demande_le, 'store', r.store, 'accuse', r.accuse,
                                           'email', r.email, 'mail', r.mail_le is not null) order by r.demande_le desc)
                          from coachplus.retractations r where r.owner = auth.uid()), '[]'::jsonb));
$$;
revoke all on function public.coachplus_retractation() from public, anon;
grant execute on function public.coachplus_retractation() to authenticated;

-- ---------- « Confirmer la rétractation » ----------
create or replace function public.coachplus_retracter(p_achat text, p_nom text, p_email text) returns jsonb
language plpgsql security definer set search_path = public, coachplus as $$
declare o uuid := auth.uid(); a record; r coachplus.retractations; pal coachplus.paliers; quand text; m boolean;
begin
  if o is null then raise exception 'connexion nécessaire'; end if;
  p_nom := trim(regexp_replace(coalesce(p_nom, ''), '\s+', ' ', 'g')); p_email := trim(coalesce(p_email, ''));
  if length(p_nom) not between 2 and 120 then raise exception 'indique ton nom'; end if;
  if length(p_email) > 200 or p_email !~ '^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$' then raise exception 'indique une adresse e-mail valide'; end if;
  perform pg_advisory_xact_lock(hashtext('retractation ' || o::text));   -- deux appuis de suite ne font qu'une demande
  select * into r from coachplus.retractations where evenement = p_achat and owner = o;
  if not found then
    select * into a from coachplus.retractables(o, coachplus.essais_visibles()) where evenement = p_achat;
    if not found then raise exception 'cet achat ne peut plus être annulé ici'; end if;
    select * into pal from coachplus.paliers where id = a.produit;
    r.reference := 'R-' || to_char(now() at time zone 'Europe/Paris', 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    quand := to_char(now() at time zone 'Europe/Paris', 'DD/MM/YYYY "à" HH24:MI:SS') || ' (heure de Paris)';
    r.accuse := concat_ws(E'\n',
      'Accusé de réception de ta rétractation', '',
      'Nous avons bien reçu ta demande le ' || quand || '.', '',
      'Référence : ' || r.reference,
      'Nom : ' || p_nom,
      'E-mail : ' || p_email,
      'Contrat : ' || pal.nom || ' (Jobolino)',
      'Acheté le : ' || to_char(a.achete_le at time zone 'Europe/Paris', 'DD/MM/YYYY'),
      'Achat n° : ' || a.evenement,
      'Demande : je renonce à ce contrat.', '',
      case when a.store = 'APP_STORE' then 'Ton paiement a été encaissé par Apple, qui fait aussi les remboursements. Fais ta demande à Apple ici : https://reportaproblem.apple.com'
           when a.store = 'PLAY_STORE' then 'Ton paiement a été encaissé par Google, et le remboursement passera par Google Play.'
           else 'Le remboursement passera par le magasin où tu as payé.' end,
      -- un abonnement se renouvelle : seul le compte Apple ou Google de la personne peut couper le renouvellement
      case when pal.type = 'coach' then 'Pour ne plus être débité, coupe aussi le renouvellement : '
        || case when a.store = 'PLAY_STORE' then 'https://play.google.com/store/account/subscriptions' else 'https://apps.apple.com/account/subscriptions' end end, '',
      'Vendeur : Tullio Disegni, Officina Disegni, 29 avenue Paul-Déroulède, 94300 Vincennes.',
      'Une question : contact@officinadisegni.fr');
    m := coachplus.mail(p_email, 'Ta rétractation est bien reçue (' || r.reference || ')', r.accuse);
    perform coachplus.mail('contact@officinadisegni.fr', 'Rétractation ' || pal.nom || ' à traiter (' || r.reference || ')', r.accuse);
    insert into coachplus.retractations (reference, evenement, owner, produit, store, achete_le, nom, email, accuse, mail_le)
    values (r.reference, a.evenement, o, a.produit, a.store, a.achete_le, p_nom, p_email, r.accuse, case when m then now() end) returning * into r;
    -- le pass s'arrête tout de suite, sauf si un pass plus récent a pris la suite ; le compte de Tullio n'est jamais touché
    if pal.type = 'pass' and not exists (select 1 from coachplus.evenements v where v.owner = o and v.recu > a.achete_le and v.resultat ~ '^pass \d+ jours$') then
      update coachplus.abonnes set jusqu_au = least(jusqu_au, now()), updated_at = now() where owner = o and jusqu_au is not null and source not in ('manuel', 'beta', 'testeur');
    end if;
    -- l'abonnement Coach s'arrête aussi tout de suite, sauf s'il a été repris depuis
    if pal.type = 'coach' and not exists (select 1 from coachplus.evenements v where v.owner = o and v.recu > a.achete_le and v.type = 'INITIAL_PURCHASE' and v.resultat like 'coach jusqu''au %') then
      update coachplus.coach_abos set jusqu_au = least(jusqu_au, now()), renouvelle = false, updated_at = now() where owner = o;
    end if;
  end if;
  return jsonb_build_object('reference', r.reference, 'demande_le', r.demande_le, 'store', r.store, 'accuse', r.accuse, 'email', r.email, 'mail', r.mail_le is not null);
end $$;
revoke all on function public.coachplus_retracter(text, text, text) from public, anon;
grant execute on function public.coachplus_retracter(text, text, text) to authenticated;

-- ---------- « Je demande que ça commence tout de suite » (30/12/2026) ----------
-- La case cochée juste avant de payer : on garde qui, quoi et quand (preuve de la demande de début avant les 14 jours).
create table if not exists coachplus.debuts_immediats (
  id bigint generated always as identity primary key,
  owner uuid not null,                              -- sans lien avec auth.users, comme les rétractations
  produit text not null,
  demande_le timestamptz not null default now()
);
alter table coachplus.debuts_immediats enable row level security;
revoke all on coachplus.debuts_immediats from public, anon, authenticated;
grant all on coachplus.debuts_immediats to service_role;
create or replace function public.coachplus_debut(p_produit text) returns void language plpgsql security definer set search_path = public, coachplus as $$
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  if not exists (select 1 from coachplus.paliers where id = p_produit) then raise exception 'produit inconnu'; end if;
  -- 20 demandes par jour au plus et par compte : assez pour des essais, pas pour remplir la table
  if (select count(*) from coachplus.debuts_immediats where owner = auth.uid() and demande_le > now() - interval '1 day') >= 20 then return; end if;
  insert into coachplus.debuts_immediats (owner, produit) values (auth.uid(), p_produit);
end $$;
revoke all on function public.coachplus_debut(text) from public, anon;
grant execute on function public.coachplus_debut(text) to authenticated;

-- ---------- Tullio : les demandes à traiter, et « remboursé » ----------
create or replace function public.coachplus_retractations(p_traitee text default null) returns jsonb language plpgsql security definer set search_path = public, coachplus as $$
begin
  if not coachplus.est_proprio() then raise exception 'réservé au propriétaire'; end if;
  if p_traitee is not null then update coachplus.retractations set traite_le = now() where reference = p_traitee and traite_le is null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('reference', reference, 'produit', produit, 'store', store, 'nom', nom, 'email', email,
                                    'achete_le', achete_le, 'demande_le', demande_le, 'mail', mail_le is not null) order by demande_le)
                   from coachplus.retractations where traite_le is null), '[]'::jsonb);
end $$;
revoke all on function public.coachplus_retractations(text) from public, anon;
grant execute on function public.coachplus_retractations(text) to authenticated;
