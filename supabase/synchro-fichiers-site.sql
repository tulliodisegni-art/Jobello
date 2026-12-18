-- Synchro des FICHIERS du compte de Tullio (CV, pièces jointes, PDF envoyés) entre la base du site (Jobello,
-- vvxkkqcmjrwytagbxdfg) et celle de l'appli des stores (Jobolino, plfxbkyxgjeovxlahasg). Les fiches, elles,
-- passent par supabase/synchro-tullio.sql. Fonction : supabase/functions/synchro-fichiers, déployée dans les 2 bases
-- sans « Verify JWT ». Toutes les 5 minutes, la base Jobello compare les 2 listes et copie ce qui manque d'un côté.
-- Jamais de suppression. Arrêter : select cron.unschedule('jobolino-fichiers'); (base Jobello)
-- CE FICHIER : base Jobello (site), à passer APRÈS synchro-fichiers-appli.sql et le déploiement de la fonction
-- dans les 2 bases. La base Jobello garde la clé elle-même (la base Jobolino n'en a que l'empreinte).

create or replace function public.synchro_fichiers_cle_ok(p_cle text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from synchro.cle c where c.id = 1 and length(c.cle) >= 32 and c.cle = coalesce(p_cle, ''));
$$;
create or replace function public.synchro_fichiers_liste() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('n', o.name, 't', coalesce((o.metadata->>'size')::bigint, 0),
    'm', coalesce(o.metadata->>'mimetype', ''), 'u', o.updated_at) order by o.name), '[]'::jsonb)
  from storage.objects o
  where o.bucket_id = 'fichiers' and o.name like '36cd7f8d-6cb5-4dcc-8a44-b915f98212f2/%'
    and o.name not like '%/.emptyFolderPlaceholder'
    -- seulement Jobolino : pas les photos de Mijonote ni les fichiers des autres applis
    and substr(o.name, 38) !~ '^(mijonote|goodfood|repz|qg|rc|rl|gf|mj|mach1|reparloc|cozyspots)(/|$)';
$$;
revoke all on function public.synchro_fichiers_cle_ok(text), public.synchro_fichiers_liste() from public, anon, authenticated;
grant execute on function public.synchro_fichiers_cle_ok(text), public.synchro_fichiers_liste() to service_role;

do $$ begin perform cron.unschedule('jobolino-fichiers'); exception when others then null; end $$;
select cron.schedule('jobolino-fichiers', '*/5 * * * *', $cron$
  select net.http_post(
    url := 'https://vvxkkqcmjrwytagbxdfg.supabase.co/functions/v1/synchro-fichiers',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cle', (select cle from synchro.cle where id = 1)),
    body := '{}'::jsonb, timeout_milliseconds := 120000)
  where coalesce((select actif from synchro.etat where id = 1), false);
$cron$);
