-- Que peut faire un compte ordinaire (ou le Claude d'une personne, qui n'a que sa session) dans la base Jobolino ?
-- À coller dans l'éditeur SQL et à lancer quand on veut, surtout après un changement de règles. RIEN N'EST GARDÉ : tout se passe dans
-- une seule transaction, et la dernière ligne (raise exception) l'annule toujours. Le résultat s'affiche donc comme une erreur :
-- « RESULTAT { … } ». Il ne doit contenir ni OUVERT, ni CASSE, ni ACCEPTE, et les lectures chez les autres doivent rester à 0.
-- Le compte ordinaire est celui de la relecture des stores.
do $essai$
declare moi uuid; autre uuid; r jsonb := '{}'; n bigint; t text; j jsonb; s text;
begin
  select id into moi from auth.users where lower(email) = 'revue@officinadisegni.fr';
  select owner into autre from docs where owner <> moi limit 1;
  select cron_secret into s from push_config where id = 1;
  if moi is null or autre is null then raise exception 'il faut le compte de relecture et un autre compte'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', moi, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', moi::text, true);
  execute 'set local role authenticated';
  select count(*) into n from docs where owner <> moi; r := r || jsonb_build_object('01 fiches des autres lues', n);
  update docs set updated_at = updated_at where owner <> moi; get diagnostics n = row_count; r := r || jsonb_build_object('02 fiches des autres modifiées', n);
  select count(*) into n from storage.objects where (storage.foldername(name))[1] <> moi::text; r := r || jsonb_build_object('03 fichiers des autres lus', n);
  select count(*) into n from push_subs where user_id <> moi; r := r || jsonb_build_object('04 appareils des autres lus', n);
  begin insert into docs (owner, path, col, data) values (moi, 'essai/x', 'essai', '{}'); update docs set owner = autre where owner = moi and path = 'essai/x'; r := r || '{"05 donner une fiche à un autre":"OUVERT"}';
  exception when others then r := r || jsonb_build_object('05 donner une fiche à un autre', 'refus ' || sqlstate); end;
  foreach t in array array[
    format('insert into docs (owner, path, col, data) values (%L, ''candidatures/essai'', ''candidatures'', ''{}'')', autre),
    format('insert into storage.objects (bucket_id, name) values (''fichiers'', %L)', autre || '/essai.pdf'),
    format('insert into storage.objects (bucket_id, name) values (''captures'', %L)', moi || '/essai.jpg'),
    'select count(*) from coachplus.abonnes', 'update coachplus.config set actif = false', 'select count(*) from push_config', 'select count(*) from offres_config',
    'select count(*) from synchro.cle', 'select count(*) from vault.decrypted_secrets', 'select count(*) from auth.users',
    'insert into push_queue (user_id, app, key, kind, send_at, title) select auth.uid(), ''jobello'', ''x'', ''x'', now(), ''x''',
    'select coachplus_admin()', 'select coachplus_reglages(''{"actif":false}'')', 'select coachplus_offrir(''revue@officinadisegni.fr'', 12)', 'select coachplus_webhook_entete()',
    'select coachplus_retractations()', 'select offres_set_cle(''a'', ''b'')', 'select agents_set_token(''x'')', 'select coachplus.prendre()', 'select coachplus.finir(1, ''{}'', ''[]'', ''{}'')',
    'select jobolino_synchro_lire(''x'')', 'create table essai_x (a int)'] loop
    begin execute t; r := r || jsonb_build_object('06 ' || left(replace(t, autre::text, 'autre'), 60), 'OUVERT');
    exception when others then r := r || jsonb_build_object('06 ' || left(replace(t, autre::text, 'autre'), 60), 'refus ' || sqlstate); end;
  end loop;
  r := r || jsonb_build_object('07 droit de vider docs', case when has_table_privilege('authenticated', 'public.docs', 'truncate') then 'OUVERT' else 'refus' end);
  -- fiches piégées : elles sont à lui, mais ne doivent rien arrêter chez les autres
  foreach j in array array['{"statut":"a_envoyer","envoi":"x"}'::jsonb, '{"statut":"a_envoyer","envoi":{"statut":"valide","fichiers":{"a":1},"consigne":"x"}}',
    '{"statut":"a_envoyer","historique":"x","envoi":{"statut":"en_cours","agent":"coachplus","debut":"hier","clic":"abc","fichiers":[1],"consigne":{"a":1},"valideLe":{"a":2}}}', '[1,2]', '"texte"', 'null',
    '{"statut":"a_envoyer","coachplus":{"auto":"peut-etre"},"contactTrouve":"x","envoi":{"statut":"valide","fichiers":[1],"consigne":"x","valideLe":"0"}}'] loop
    insert into docs (owner, path, col, data) values (moi, 'candidatures/essai-' || md5(j::text), 'candidatures', j);
  end loop;
  begin insert into docs (owner, path, col, data) values (moi, 'essai/gros', 'essai', jsonb_build_object('a', repeat('x', 6000000))); r := r || '{"08 fiche de 6 Mo":"ACCEPTE"}';
  exception when others then r := r || jsonb_build_object('08 fiche de 6 Mo', 'refus ' || sqlerrm); end;
  begin insert into docs (owner, path, col, data) select moi, 'essai/n' || g, 'essai', '{}' from generate_series(1, 11000) g; r := r || '{"09 11 000 fiches":"ACCEPTE"}';
  exception when others then r := r || jsonb_build_object('09 11 000 fiches', 'refus ' || sqlerrm); end;
  begin
    perform push_register('jobello', 'https://fcm.googleapis.com/essai', '{"endpoint":"https://fcm.googleapis.com/essai"}', '{"agents":"nimporte quoi","offres":false,"x":3}', null);
    perform push_sync('jobello', array['agents'], (select jsonb_agg(jsonb_build_object('key', 'essai:' || g, 'kind', 'agents', 'send_at', now(), 'title', 'x', 'body', 'y', 'url', './')) from generate_series(1, 700) g));
  exception when others then r := r || jsonb_build_object('10 rappels', 'refus ' || sqlerrm); end;
  execute 'reset role';
  r := r || jsonb_build_object('10 préférences gardées', (select prefs from push_subs where endpoint = 'https://fcm.googleapis.com/essai'), '10 rappels en attente (500 au plus)', (select count(*) from push_queue where user_id = moi and sent_at is null));
  begin select jsonb_array_length(push_server_due(s)) into n; r := r || jsonb_build_object('11 notifications de tous (20 au plus pour lui)', n);
  exception when others then r := r || jsonb_build_object('11 notifications de tous', 'CASSE ' || sqlerrm); end;
  foreach t in array array['select coachplus.en_attente()', 'select count(*) from coachplus.a_chercher()', 'select coachplus.prendre()'] loop
    begin execute t; r := r || jsonb_build_object('12 ' || t, 'ok'); exception when others then r := r || jsonb_build_object('12 ' || t, 'CASSE ' || sqlerrm); end;
  end loop;
  raise exception 'RESULTAT % FIN', r::text;   -- annule tout ce qui précède
end $essai$;
