-- Retire les stages et alternances des offres PROPOSÉES (26/12/2026). Base JOBOLINO, éditeur SQL. Rejouable.
--
-- Pour qui : les profils sans aucun type de contrat choisi (pas de fiche, ou fiche.contrats vide) et pas étudiants
--   (fiche.objectif ni « stage » ni « alternance » ; sans objectif : aucune période cherchée, aucun poste visé « stage / alternance… »).
--   Même règle que l'appli (bloc « stages » de exclusions.mjs).
-- Quoi : seulement le tableau data.offres des documents alertes/jour et alertes/sites (les propositions).
--   Les candidatures (col = 'candidatures') et tous les autres documents ne sont pas touchés ; « vus » non plus.
-- Aucune notification : le déclencheur ne signale que des offres nouvelles.

begin;

with mots as (
  select '\y(stages?|stagiaires?|interns?|internships?|alternances?|alternante?s?|apprentie?s?|apprentissage(?! automatique| profond| par renforcement)|apprenticeship)\y'::text as re
), concernes as (
  select p.owner
  from public.docs p, mots
  where p.path = 'profil/main'
    and case when jsonb_typeof(p.data->'fiche'->'contrats') = 'array' then jsonb_array_length(p.data->'fiche'->'contrats') = 0 else true end
    and case
      when coalesce(p.data->'fiche'->>'objectif', '') <> '' then p.data->'fiche'->>'objectif' not in ('stage', 'alternance')
      else (case when jsonb_typeof(p.data->'periodes') = 'array' then jsonb_array_length(p.data->'periodes') = 0 else true end)
        and not exists (
          select 1 from jsonb_array_elements_text(case when jsonb_typeof(p.data->'postes') = 'array' then p.data->'postes' else '[]'::jsonb end) q
          where regexp_replace(translate(lower(q), 'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaeeeeiioouuucaaaeeeeiioouuuc'), '[^a-z0-9]+', ' ', 'g') ~ mots.re)
    end
), triees as (
  select d.owner, d.path,
    coalesce(jsonb_agg(x.offre order by x.rang) filter (where
      regexp_replace(translate(lower(coalesce(x.offre->>'titre', '') || ' | ' || coalesce(x.offre->>'type', '')),
        'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaeeeeiioouuucaaaeeeeiioouuuc'), '[^a-z0-9]+', ' ', 'g') !~ mots.re), '[]'::jsonb) as offres
  from public.docs d
  join concernes c on c.owner = d.owner
  cross join mots
  cross join lateral jsonb_array_elements(case when jsonb_typeof(d.data->'offres') = 'array' then d.data->'offres' else '[]'::jsonb end)
    with ordinality as x(offre, rang)
  where d.path in ('alertes/jour', 'alertes/sites') and d.col <> 'candidatures'
  group by d.owner, d.path
)
update public.docs d
set data = jsonb_set(d.data, '{offres}', t.offres), updated_at = now()
from triees t
where d.owner = t.owner and d.path = t.path and d.col <> 'candidatures'
  and d.data->'offres' is distinct from t.offres;

commit;
