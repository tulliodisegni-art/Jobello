-- Garde Coach+ dans la synchro du compte de Tullio (24/12/2026, PR Jobello #219).
-- Pourquoi : la synchro remplace le document entier (le plus récent gagne). Si le serveur Coach+ a pris une candidature
-- (en_cours, puis envoyee) dans la base Jobolino et qu'une écriture arrive dans la base Jobello avant la recopie, la vieille
-- version (« valide ») revenait des deux côtés et le serveur la renvoyait. Maintenant, pour une candidature dont
-- envoi.agent = 'coachplus', l'envoi ne recule jamais : on garde l'envoi le plus récent (repère = la plus récente des dates
-- debut, fin, valideLe, relanceLe, annuleLe). « Réessayer », « Envoyer » et « Ne pas l'envoyer » posent une date neuve et passent.
-- À lancer dans LES DEUX bases (Jobello vvxkkq… et Jobolino plfxbkyx…), avant d'activer Coach+ sur le compte de Tullio.
-- Rejouable. Pour revenir en arrière : relancer la partie 00 de supabase/synchro-tullio.sql.

create or replace function synchro.envoi_repere(e jsonb) returns timestamptz language sql stable set search_path to '' as $$
  select max(t) from (select (e->>k)::timestamptz as t from unnest(array['debut', 'fin', 'valideLe', 'relanceLe', 'annuleLe']) k
                      where coalesce(e->>k, '') ~ '^\d{4}-\d{2}-\d{2}') x;
$$;
create or replace function synchro.envoi_recule(local jsonb, recu jsonb) returns boolean language sql stable set search_path to '' as $$
  select coalesce(local->'envoi'->>'agent', '') = 'coachplus'
     and synchro.envoi_repere(local->'envoi') is not null
     and (synchro.envoi_repere(recu->'envoi') is null or synchro.envoi_repere(recu->'envoi') < synchro.envoi_repere(local->'envoi'));
$$;
revoke all on function synchro.envoi_repere(jsonb), synchro.envoi_recule(jsonb, jsonb) from public, anon, authenticated;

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
                        then excluded.data || jsonb_strip_nulls(jsonb_build_object('envoi', d.data->'envoi', 'statut', d.data->'statut',
                               'dateEnvoi', d.data->'dateEnvoi', 'prochaineRelance', d.data->'prochaineRelance', 'historique', d.data->'historique'))
                        else excluded.data end,
            updated_at = excluded.updated_at
        where d.data is distinct from excluded.data or d.col is distinct from excluded.col;
    end if;
    n := n + 1;
  end loop;
  perform set_config('synchro.en_cours', '', true);
  return n;
end $function$;
revoke all on function synchro.appliquer(jsonb) from public, anon, authenticated;
