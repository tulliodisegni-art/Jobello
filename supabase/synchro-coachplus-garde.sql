-- Garde Coach+ dans la synchro du compte de Tullio (24/12/2026, PR Jobello #219).
-- Pourquoi : la synchro remplace le document entier (le plus récent gagne). Si le serveur Coach+ a pris une candidature
-- (en_cours, puis envoyee) dans la base Jobolino et qu'une écriture arrive dans la base Jobello avant la recopie, la vieille
-- version (« valide ») revenait des deux côtés et le serveur la renvoyait. Maintenant, pour une candidature dont
-- envoi.agent = 'coachplus', l'envoi ne recule jamais (comparaison date par date, voir envoi_recule). « Réessayer », « Envoyer » et « Ne pas l'envoyer »
-- posent une date neuve et passent. Après une fusion, le document fusionné est noté au journal pour repartir vers l'autre base.
-- À lancer SEULEMENT dans la base Jobolino (plfxbkyx…), celle où le serveur Coach+ travaille, avant d'activer Coach+ sur le compte
-- de Tullio. Pas dans la base Jobello : avec la garde des deux côtés, les deux copies peuvent rester différentes et se renvoyer le
-- document à chaque minute (essai du 24/12 : 6 à 12 cas sur 1200). D'un seul côté : aucun cas sur 4200, aucun double envoi.
-- Rejouable. Pour revenir en arrière : éteindre d'abord Coach+ sur le compte de Tullio, puis relancer la partie 00 de
-- supabase/synchro-tullio.sql (les deux petites fonctions envoi_date et envoi_recule restent, sans effet).

-- Une date de l'envoi, ou null si elle manque ou ne se lit pas (une date mal écrite ne doit jamais bloquer la synchro)
create or replace function synchro.envoi_date(e jsonb, k text) returns timestamptz language plpgsql stable set search_path to '' as $$
begin
  if coalesce(e->>k, '') !~ '^\d{4}-\d{2}-\d{2}' then return null; end if;
  return (e->>k)::timestamptz;
exception when others then return null;
end $$;
-- La copie reçue ferait-elle reculer l'envoi d'une candidature Coach+ ? On compare date par date (même clé, donc même horloge :
-- debut et fin viennent du serveur, valideLe, relanceLe et annuleLe de l'appareil). Elle recule si une date locale est plus
-- récente ou lui manque, sans qu'elle apporte elle-même une date plus neuve. Si chacune a du neuf (ex. « Réessayer » sur le
-- site pendant que l'agent envoie), l'envoi en cours gagne, sauf
-- « Annuler l'envoi », qui doit toujours arrêter l'agent.
create or replace function synchro.envoi_recule(local jsonb, recu jsonb) returns boolean language sql stable set search_path to '' as $$
  with k(c) as (select unnest(array['debut', 'fin', 'demandeLe', 'valideLe', 'relanceLe', 'annuleLe'])),
  d as (select c, synchro.envoi_date(local->'envoi', c) l, synchro.envoi_date(recu->'envoi', c) r from k)
  select coalesce(local->'envoi'->>'agent', '') = 'coachplus'
     -- « Annuler l'envoi » (annuleLe plus neuf) arrête aussi un agent au travail : il relit la fiche avant chaque clic
     and not (local->'envoi'->>'statut' = 'en_cours' and coalesce(recu->'envoi'->>'statut', '') in ('pause', 'annulee')
              and exists (select 1 from d where c = 'annuleLe' and r is not null and (l is null or r > l)))
     and coalesce(recu->'envoi'->>'statut', '') <> 'envoyee'  -- « envoyée » gagne toujours, d'un côté comme de l'autre : les deux bases se rejoignent
     and ((local->'envoi'->>'statut' = 'envoyee' and coalesce(recu->'envoi'->>'statut', '') <> 'envoyee')  -- une candidature partie ne redevient jamais « à envoyer » ni « annulée »
      or (local->'envoi'->>'statut' = 'en_cours' and recu->'envoi'->>'statut' = 'valide'
          and not exists (select 1 from d where c in ('debut', 'fin') and r is not null and (l is null or r > l)))  -- sauf si le serveur a déjà fini ce travail-là ; « Réessayer » pendant que l'agent envoie : ignoré (le serveur reprend seul après 45 min)
      or exists (select 1 from d where l is not null and (r is null or r < l))
     and (not exists (select 1 from d where r is not null and (l is null or r > l)) or local->'envoi'->>'statut' = 'en_cours'));
$$;
revoke all on function synchro.envoi_date(jsonb, text), synchro.envoi_recule(jsonb, jsonb) from public, anon, authenticated;
drop function if exists synchro.envoi_repere(jsonb);

create or replace function synchro.appliquer(p_changes jsonb)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  c jsonb; n integer := 0;
  tullio constant uuid := '36cd7f8d-6cb5-4dcc-8a44-b915f98212f2';
  suppr_ok boolean;
begin
  if jsonb_typeof(p_changes) <> 'array' then return 0; end if;
  suppr_ok := (select count(*) from jsonb_array_elements(p_changes) x where coalesce((x->>'supprime')::boolean, false)) <= 5;
  perform set_config('synchro.en_cours', '1', true);
  for c in select x from jsonb_array_elements(p_changes) x loop
    continue when coalesce(c->>'path', '') = '';
    continue when coalesce(c->>'col', '') ~ '^(mijonote|goodfood|repz|qg|rc|rl|gf|mj|mach1|reparloc|cozyspots)(/|$)';
    continue when exists (select 1 from synchro.journal j where j.path = c->>'path' and j.le > (c->>'le')::timestamptz);
    if coalesce((c->>'supprime')::boolean, false) then
      continue when not suppr_ok;
      delete from public.docs x where x.owner = tullio and x.path = c->>'path';
    else
      continue when coalesce(c->>'col', '') = '' or c->'data' is null or jsonb_typeof(c->'data') = 'null';
      insert into public.docs as d (owner, path, col, data, updated_at)
      values (tullio, c->>'path', c->>'col', c->'data', coalesce((c->>'updated_at')::timestamptz, now()))
      on conflict (owner, path) do update
        set col = excluded.col,
            -- garde Coach+ (24/12/2026) : une vieille copie venue de l'autre base ne fait jamais reculer l'envoi d'une
            -- candidature confiée à l'agent Coach+ (sinon elle repasserait « valide » et repartirait une 2e fois)
            data = case when synchro.envoi_recule(d.data, excluded.data)
                        then excluded.data || coalesce((select jsonb_object_agg(key, value) from jsonb_each(jsonb_build_object('envoi', d.data->'envoi', 'statut', d.data->'statut',
                               'dateEnvoi', d.data->'dateEnvoi', 'prochaineRelance', d.data->'prochaineRelance', 'historique', d.data->'historique')) where value is not null and value <> 'null'::jsonb), '{}'::jsonb)
                        else excluded.data end,
            updated_at = excluded.updated_at
        where d.data is distinct from excluded.data or d.col is distinct from excluded.col;
      -- la copie a été fusionnée (garde Coach+) : on note le document pour qu'il reparte vers l'autre base, sinon elle resterait en retard
      if exists (select 1 from public.docs y where y.owner = tullio and y.path = c->>'path' and y.data is distinct from c->'data') then
        insert into synchro.journal (path) values (c->>'path');
      end if;
    end if;
    n := n + 1;
  end loop;
  perform set_config('synchro.en_cours', '', true);
  return n;
end $function$;
revoke all on function synchro.appliquer(jsonb) from public, anon, authenticated;
