-- Zeitfenster: a YouTube player for a set amount of time. You pick how many
-- minutes you want to spend, and only the videos that still fit into the
-- time left are shown.
--
-- zeitfenster_channels: YouTube channels whose videos are loaded
--   automatically (uploads_playlist is the channel's list of long videos,
--   synced_at the last time new videos were looked up). enabled = false
--   hides the channel's videos without deleting them.
-- zeitfenster_videos: every video of the list, from a channel or added by
--   link (channel_id null). duration_s comes from the YouTube Data API.
--   seen_at: watched; seen videos are no longer suggested.
--
-- Every user has their own list.

insert into public.modules (id, name) values ('zeitfenster', 'Zeitfenster')
on conflict (id) do nothing;

create table public.zeitfenster_channels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  youtube_id text not null check (youtube_id ~ '^UC[A-Za-z0-9_-]{22}$'),
  handle text check (char_length(handle) <= 100),
  title text not null check (char_length(title) between 1 and 200),
  uploads_playlist text not null check (uploads_playlist ~ '^UU[A-Za-z0-9_-]{22,24}$'),
  enabled boolean not null default true,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, youtube_id),
  -- For the composite foreign key below.
  unique (user_id, id)
);

create table public.zeitfenster_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  channel_id uuid,
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null check (char_length(title) between 1 and 300),
  channel_title text not null default '' check (char_length(channel_title) <= 200),
  duration_s integer not null check (duration_s > 0),
  published_at timestamptz,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, youtube_id),
  -- A video's channel is one of the same user's channels.
  foreign key (user_id, channel_id) references public.zeitfenster_channels (user_id, id) on delete cascade
);

create index zeitfenster_videos_channel_id_idx on public.zeitfenster_videos (user_id, channel_id);

alter table public.zeitfenster_channels enable row level security;
alter table public.zeitfenster_videos enable row level security;

grant select, insert, update, delete on public.zeitfenster_channels, public.zeitfenster_videos to authenticated;

create policy "zeitfenster_channels: own rows" on public.zeitfenster_channels
  for all to authenticated
  using ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')))
  with check ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')));

create policy "zeitfenster_videos: own rows" on public.zeitfenster_videos
  for all to authenticated
  using ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')))
  with check ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')));
