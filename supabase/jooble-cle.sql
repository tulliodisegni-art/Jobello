-- Base « Jobolino » (plfxbkyxgjeovxlahasg) : la clé API Jooble lue par le serveur des agents (veille-sources.mjs, creerJooble).
-- À lancer APRÈS coachplus-paiements.sql. Relançable. La clé elle-même n'est JAMAIS dans le dépôt :
-- elle se range dans le coffre à part, une seule fois, depuis l'éditeur SQL :
--   select vault.create_secret('<la clé reçue par mail>', 'coachplus_jooble');
-- Puis redéployer le serveur (Actions > « Agents Coach+ sur Fly.io ») : il lit le coffre au démarrage.
create or replace function coachplus.cles_serveur() returns jsonb language sql stable security definer set search_path = public, vault as $$
  select jsonb_build_object(
    'coachplus', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_cle'),
    'sessions', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_sessions'),
    'google_id', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_google_id'),
    'google_secret', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_google_secret'),
    'jooble', (select decrypted_secret from vault.decrypted_secrets where name = 'coachplus_jooble'));
$$;
revoke all on function coachplus.cles_serveur() from public, anon, authenticated;
grant execute on function coachplus.cles_serveur() to service_role;
