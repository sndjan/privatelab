-- Kegelkasse: Stammspieler.
--
-- kegel_settings.regulars: the names of the team's regular players. Anyone
-- else on a Spielbericht helps out from another team (Aushilfe) and pays
-- nothing. Empty (the default) means everyone pays, as before.
--
-- Each player in kegel_games.lines may now also carry "guest" (Aushilfe) and
-- "wurfschein" (the throws as read, with the pin pictures); both live in the
-- existing jsonb column.

alter table public.kegel_settings
  add column if not exists regulars jsonb not null default '[]'
  check (jsonb_typeof(regulars) = 'array');
