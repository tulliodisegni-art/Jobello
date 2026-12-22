-- Base « Jobolino » (plfxbkyxgjeovxlahasg) : recherche d'offres 5 fois par jour (22/12/2026, demande de Tullio)
-- 6, 9, 12, 15, 18 h UTC = 7 h, 10 h, 13 h, 16 h, 19 h à Paris en hiver (une heure plus tard en été).
-- Chaque passage commence par les personnes qui attendent depuis le plus longtemps et s'arrête avant 100 s :
-- le passage suivant reprend la suite (fonction « offres », 22/12/2026).
do $$ begin perform cron.unschedule('offres-auto'); exception when others then null; end $$;
select cron.schedule('offres-auto', '5 6,9,12,15,18 * * *', $cron$
  select net.http_post(
    url := 'https://plfxbkyxgjeovxlahasg.supabase.co/functions/v1/offres',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron', (select cron_secret from public.push_config where id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000);
$cron$);
create or replace function public.offres_etat() returns jsonb language sql security definer set search_path to 'public' as $$
  select jsonb_build_object('cle', true, 'source', 'LinkedIn, France Travail, HelloWork, Jobijoba, Talent.com, sites carrières', 'maj', '2026-12-22'::text)
$$;
