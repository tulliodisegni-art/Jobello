-- Jobello : réglages serveur avant le lancement public.
-- RIEN N'EST APPLIQUÉ TOUT SEUL : à passer dans l'éditeur SQL de Supabase, bloc par bloc, après relecture.
-- Attention : la base est partagée avec les autres applis (Mijonote, Repz, Good Food, Répar'Loc, QG).

-- 1. Fonctions « security definer » : plus appelables sans être connecté, sauf celles dont l'écran
--    d'invitation, la liste d'attente et les notifications ont besoin avant la connexion.
--    Les fonctions protégées par un secret (push_server_*, jb_piece_put) restent appelables : le secret les protège.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and p.proname in ('agents_reveil','agents_set_token','agents_status','agents_unlink',
                        'app_invite_create','app_invite_list','app_invite_revoke','app_is_admin',
                        'mj_lien','mj_lien_invite','push_jobello_offres','rl_notif_push','rl_pp_guard')
  loop
    execute format('revoke execute on function %s from anon, public', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
-- push_jobello_offres, rl_notif_push et rl_pp_guard sont des fonctions de déclencheur : le revoke ne les gêne pas.

-- 2. search_path figé (avertissement Supabase)
alter function public.jobello_relance_due set search_path = public;

-- 3. Règle d'accès à la table docs : même règle, plus rapide (auth.uid() lu une fois par requête).
--    Remplacer <nom_de_la_regle> par le nom affiché dans Authentication > Policies.
-- alter policy "<nom_de_la_regle>" on public.docs
--   using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- 4. Durées de conservation annoncées dans la politique de confidentialité (tous les jours à 3 h 15 UTC).
--    À appliquer (lien SQL Editor donné à Tullio le 13/12/2026). La purge des notifications ne touche que Jobello.
create extension if not exists pg_cron;

create or replace function public.jobello_conservation() returns void
language plpgsql security definer set search_path = public as $$
begin
  -- notifications envoyées depuis plus de 30 jours
  delete from push_queue where app = 'jobello' and sent_at is not null and sent_at < now() - interval '30 days';
  -- liste d'attente : 12 mois au plus
  delete from jobello_attente where created_at < now() - interval '12 months';
  -- comptes sans connexion depuis 3 ans : seules les données Jobello sont effacées (pas celles des autres applis)
  delete from docs d
  using auth.users u
  where d.owner = u.id
    and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '3 years'
    and d.col !~ '^(mijonote|goodfood|repz|qg|rc|rl|gf|mj|mach1|reparloc|cozyspots)/';
end $$;
revoke execute on function public.jobello_conservation() from anon, authenticated, public;

select cron.schedule('jobello-conservation', '15 3 * * *', 'select public.jobello_conservation()');

-- 5. Inscription réservée aux invités (aujourd'hui l'écran d'invitation n'est vérifié que dans le navigateur).
--    Option simple et sûre : dans Authentication > Sign In / Providers, couper « Allow new users to sign up »
--    et créer les comptes par invitation (Authentication > Users > Invite).
--    Attention : cela vaut pour TOUTES les applis de cette base. Sinon, séparer Jobello dans son propre projet Supabase.

-- 6. pg_net est installé dans le schéma public (avertissement Supabase) : le laisser tant que les
--    tâches de notification l'appellent sous ce nom ; à déplacer seulement avec elles.

-- 7. Dans le tableau de bord (pas en SQL) :
--    - Authentication > Policies (mots de passe) : activer « Leaked password protection ».
--    - Jobello > Réglages (propriétaire) : coller la clé Adzuna, sinon les autres comptes n'ont pas d'offres auto.
