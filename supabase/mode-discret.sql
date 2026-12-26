-- « Mode discret » (Réglages de Jobolino) : les notifications fabriquées par le serveur ne nomment aucune société.
-- À coller une fois dans Supabase : SQL Editor > New query > coller tout ce fichier > Run. On peut le relancer sans risque.
-- Les rappels préparés par l'appli sont déjà discrets (notifs.js) ; ici on traite ceux du serveur (nouvelles offres,
-- mails, agent Coach+…), au moment où ils entrent dans la file. Un seul appareil en mode discret suffit.
create or replace function public.push_discret() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- rappels de l'appli (et essai) : le texte est déjà le bon
  -- « relance: » sert aux deux : le rappel de l'appli (kind relance) et « J'ai relancé <société> » du serveur (kind mails)
  if new.key ~ '^(lancee:|envoi:|dossier:|relance:|ent-|apres:|merci:|bilan:|reseau:|limite:|cp-|test:)' and not (new.key like 'relance:%' and new.kind = 'mails') then return new; end if;
  if not exists (select 1 from push_subs s where s.user_id = new.user_id and s.app = new.app and s.prefs->>'discret' = 'true') then return new; end if;
  new.title := case new.kind when 'offres' then 'De nouvelles offres pour toi' when 'mails' then 'Du nouveau côté mails' when 'agents' then 'Ton agent a du nouveau' else 'Du nouveau dans Jobolino' end;
  new.body := 'Ouvre Jobolino pour voir.';
  return new;
end $$;
drop trigger if exists push_discret on public.push_queue;
create trigger push_discret before insert or update of title, body on public.push_queue for each row execute function public.push_discret();
