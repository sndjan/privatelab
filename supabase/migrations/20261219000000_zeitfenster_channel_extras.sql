-- Zeitfenster: more about each channel.
--
-- thumbnail: the channel's profile picture (a YouTube image URL), shown in
--   the overview and the settings. Filled when a channel is added, and for
--   older channels on the next sync.
-- favorite: a favourite channel, shown first and highlighted in the overview.

alter table public.zeitfenster_channels
  add column thumbnail text check (thumbnail ~ '^https://[A-Za-z0-9.-]+\.(ggpht|googleusercontent|ytimg)\.com/' and char_length(thumbnail) <= 500),
  add column favorite boolean not null default false;

-- The module is now called TimeYourTube (its id stays zeitfenster).
update public.modules set name = 'TimeYourTube' where id = 'zeitfenster';
