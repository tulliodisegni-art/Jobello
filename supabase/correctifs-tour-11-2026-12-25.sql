-- Tour 11 de la 4e passe (25/12/2026). Base JOBOLINO seulement (plfxbkyxgjeovxlahasg), éditeur SQL.
-- À lancer APRÈS correctifs-4e-passe-2026-12-25.sql, mails-pour-tous.sql et veille-serveur.sql. Rejouable.
-- 31/12/2026 : protections-2026-12-31.sql reprend coachplus.prendre (chacun son tour) : le relancer après celui-ci.
-- Relancer ensuite correctifs-4e-passe-2026-12-25.sql remettrait l'ancienne version : relancer celui-ci après.
--
-- coachplus.prendre : après 45 minutes, une fiche dont l'agent a déjà cliqué ne repasse plus « valide » (double envoi),
-- elle passe « à vérifier par toi ». Le serveur note le clic dans envoi.clic (agents-serveur/src/clic.mjs).

create or replace function coachplus.prendre() returns jsonb language plpgsql security definer set search_path = public, coachplus as $$
declare d public.docs; eid bigint;
begin
  -- tour 11 : arrêté net APRÈS un clic qui a pu envoyer (envoi.clic = numéro de cet envoi) : jamais remise en file
  update public.docs x set data = x.data || jsonb_build_object(
      'envoi', (x.data->'envoi') || jsonb_build_object('statut', 'bloquee', 'action', 'main', 'parToi', false, 'fin', now(),
        'raison', 'À vérifier par toi : l''agent s''est arrêté après avoir cliqué, ta candidature est peut-être déjà partie.'),
      'historique', coalesce(x.data->'historique', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('date', to_char(now() at time zone 'Europe/Paris', 'YYYY-MM-DD'),
        'texte', 'À vérifier par toi : l''agent s''est arrêté après avoir cliqué. Regarde tes mails avant de renvoyer.'))),
    updated_at = now()
  from coachplus.envois e
  where e.fin is null and e.debut < now() - interval '45 minutes'
    and x.owner = e.owner and x.path = 'candidatures/' || e.cand_id and x.col = 'candidatures'
    and x.data->'envoi'->>'statut' = 'en_cours' and x.data->'envoi'->>'agent' = 'coachplus'
    and x.data->'envoi'->>'clic' = e.id::text
    and not exists (select 1 from coachplus.envois n where n.owner = e.owner and n.cand_id = e.cand_id and n.fin is null and n.debut >= now() - interval '45 minutes');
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

revoke all on function coachplus.prendre() from public, anon, authenticated;
grant execute on function coachplus.prendre() to service_role;
