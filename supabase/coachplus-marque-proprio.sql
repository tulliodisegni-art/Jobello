-- Coach+ : sur le compte de Tullio, le serveur ne prend que les candidatures marquées « coachplus » (24/12/2026).
-- À lancer dans la base Jobolino (plfxbkyx…), avant d'activer son compte dans coachplus.abonnes. Rejouable, aucune donnée changée.
-- Copie exacte des fonctions de coachplus-paiements.sql. Retour arrière : désactiver d'abord son compte, puis enlever la ligne
-- « pour_serveur » dans prendre() et en_attente().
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

create or replace function coachplus.en_attente() returns int language sql stable security definer set search_path = public, coachplus as $$
  select count(*)::int from public.docs x
  where x.col = 'candidatures' and x.data->>'statut' = 'a_envoyer' and x.data->'envoi'->>'statut' = 'valide'
    and jsonb_array_length(coalesce(x.data->'envoi'->'fichiers', '[]'::jsonb)) > 0 and coachplus.peut_envoyer(x.owner)
    and coachplus.pour_serveur(x.owner, x.data->'envoi');
$$;

revoke all on function coachplus.pour_serveur(uuid, jsonb), coachplus.prendre(), coachplus.en_attente() from public, anon, authenticated;
grant execute on function coachplus.pour_serveur(uuid, jsonb), coachplus.prendre(), coachplus.en_attente() to service_role;
