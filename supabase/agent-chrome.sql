-- Coach+ : les candidatures faites par le Chrome de la personne (extension Jobolino), 26/12/2026.
-- Base JOBOLINO seulement (plfxbkyxgjeovxlahasg), éditeur SQL. À lancer APRÈS correctifs-tour-11-2026-12-25.sql. Rejouable.
-- N'ajoute que deux fonctions : rien ne change pour coachplus.prendre, ni pour les comptes sans l'extension.
--
-- Une candidature « attend le navigateur » quand envoi.statut = 'bloquee' et envoi.action = 'navigateur' (le site a refusé
-- notre serveur). coachplus.prendre ne prend que les « valide » : le serveur et Chrome ne prennent jamais la même.

-- Le serveur, pour l'extension : au plus une candidature de CETTE personne à la fois
create or replace function coachplus.prendre_chrome(p_owner uuid) returns jsonb
language plpgsql security definer set search_path = public, coachplus as $$
declare d public.docs; eid bigint;
begin
  -- deux Chrome (ou deux appels) de la même personne passent l'un après l'autre
  perform pg_advisory_xact_lock(hashtextextended('chrome:' || p_owner::text, 0));

  -- Chrome fermé au milieu (rien depuis 15 minutes) : après un clic qui a pu envoyer → à vérifier par la personne ;
  -- sinon la candidature retourne attendre le navigateur.
  update public.docs x set data = x.data || jsonb_build_object('envoi', (x.data->'envoi') ||
      case when x.data->'envoi'->>'clic' = e.id::text then jsonb_build_object('statut', 'bloquee', 'action', 'main', 'parToi', false, 'par', '', 'fin', now(),
             'raison', 'À vérifier par toi : l''agent s''est arrêté après avoir cliqué, ta candidature est peut-être déjà partie.')
           else jsonb_build_object('statut', 'bloquee', 'action', 'navigateur', 'par', '', 'fin', now(), 'raison', 'Ce site refuse notre serveur.') end),
    updated_at = now()
  from coachplus.envois e
  where e.owner = p_owner and e.fin is null and e.debut < now() - interval '15 minutes'
    and x.owner = e.owner and x.path = 'candidatures/' || e.cand_id and x.col = 'candidatures'
    and x.data->'envoi'->>'statut' = 'en_cours' and x.data->'envoi'->>'par' = 'chrome';
  update coachplus.envois e set fin = now(), resultat = 'erreur', raison = 'Chrome arrêté avant la fin'
  where e.owner = p_owner and e.fin is null and e.debut < now() - interval '15 minutes'
    and exists (select 1 from public.docs x where x.owner = e.owner and x.path = 'candidatures/' || e.cand_id and x.data->'envoi'->>'statut' = 'bloquee');

  -- une seule à la fois
  if exists (select 1 from public.docs x where x.owner = p_owner and x.col = 'candidatures'
             and x.data->'envoi'->>'statut' = 'en_cours' and x.data->'envoi'->>'par' = 'chrome') then return null; end if;

  select * into d from public.docs x
  where x.owner = p_owner and x.col = 'candidatures'
    and x.data->>'statut' = 'a_envoyer'
    and x.data->'envoi'->>'statut' = 'bloquee'
    and x.data->'envoi'->>'action' = 'navigateur'
    and coachplus.a_des_fichiers(x.data->'envoi')
    and coalesce(x.data->'envoi'->>'consigne', '') <> ''
    and coachplus.peut_envoyer(x.owner)
    and coachplus.pour_serveur(x.owner, x.data->'envoi')
  order by x.data->'envoi'->>'valideLe' nulls last, x.updated_at
  limit 1 for update skip locked;
  if not found then return null; end if;

  update public.docs set data = jsonb_set(data, '{envoi}', (data->'envoi') || jsonb_build_object('statut', 'en_cours', 'agent', 'coachplus', 'par', 'chrome', 'debut', now(), 'via', 'Agent Coach+ (ton Chrome)')), updated_at = now()
  where owner = d.owner and path = d.path returning * into d;
  insert into coachplus.envois (owner, cand_id) values (d.owner, split_part(d.path, '/', 2)) returning id into eid;
  return jsonb_build_object('envoi_id', eid, 'owner', d.owner, 'path', d.path, 'data', d.data);
end $$;
revoke all on function coachplus.prendre_chrome(uuid) from public, anon, authenticated;
grant execute on function coachplus.prendre_chrome(uuid) to service_role;

-- L'extension dit « je suis là » (ou « j'arrête ») : deux champs du profil écrits d'un coup, sans réécrire le reste.
-- security invoker : les règles de la table (chaque compte ses lignes) s'appliquent.
create or replace function public.coachplus_chrome_vu(p_actif boolean) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  update public.docs set data = data || jsonb_build_object('coachplusChrome', coalesce(p_actif, false), 'coachplusChromeVu', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')), updated_at = now()
  where owner = auth.uid() and path = 'profil/main';
end $$;
revoke all on function public.coachplus_chrome_vu(boolean) from public, anon;
grant execute on function public.coachplus_chrome_vu(boolean) to authenticated;
