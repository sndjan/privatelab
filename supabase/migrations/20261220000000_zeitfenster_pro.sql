-- TimeYourTube Pro: rules you bind yourself to, presets, statistics and
-- sessions shared by all your devices.
--
-- zeitfenster_settings: one row per user.
--   pro: the Pro features are on (for now a switch at the top of the page).
--   rules: { lockMode: off|pin|delay, dailyLimitMin, days (bit 0 = Monday),
--     from/to (minutes after midnight, the allowed time of day), cooldownMin }.
--   pending/pending_at: with lockMode delay, a change that loosens the rules
--     waits here until pending_at (24 hours later), then applies.
--   pin_hash: with lockMode pin, rules change only with this PIN.
-- zeitfenster_sessions: every countdown, from any device. ended_at is set
--   when it is ended early; else it ran its total_s. group_ids: the groups of
--   a preset (null: all). device: a short label such as "Android · Chrome".
-- zeitfenster_watches: watched videos, for the statistics (seconds actually
--   played, group and channel as they were then).
-- zeitfenster_presets: saved starts such as "Mittagspause, 20 Min, Wissen".
-- zeitfenster_channels.min_duration_s: shorter videos of the channel are left out.
-- zeitfenster_groups.days: the weekdays the group is shown (bit 0 = Monday).

create table public.zeitfenster_settings (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  pro boolean not null default false,
  rules jsonb not null default '{}'::jsonb,
  pending jsonb,
  pending_at timestamptz,
  pin_hash text check (char_length(pin_hash) = 64),
  updated_at timestamptz not null default now()
);

create table public.zeitfenster_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  total_s integer not null check (total_s between 60 and 3600),
  ended_at timestamptz,
  group_ids uuid[],
  device text not null default '' check (char_length(device) <= 60),
  created_at timestamptz not null default now()
);

create index zeitfenster_sessions_started_idx on public.zeitfenster_sessions (user_id, started_at desc);

create table public.zeitfenster_watches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  channel_id uuid,
  channel_title text not null default '' check (char_length(channel_title) <= 200),
  group_name text check (char_length(group_name) <= 40),
  seconds integer not null check (seconds between 1 and 43200),
  watched_at timestamptz not null default now(),
  foreign key (user_id, channel_id) references public.zeitfenster_channels (user_id, id) on delete set null (channel_id)
);

create index zeitfenster_watches_watched_idx on public.zeitfenster_watches (user_id, watched_at desc);

create table public.zeitfenster_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  minutes integer not null check (minutes between 1 and 60),
  group_ids uuid[] not null default '{}',
  position integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.zeitfenster_channels
  add column min_duration_s integer not null default 0 check (min_duration_s between 0 and 7200);

alter table public.zeitfenster_groups
  add column days smallint not null default 127 check (days between 0 and 127);

alter table public.zeitfenster_settings enable row level security;
alter table public.zeitfenster_sessions enable row level security;
alter table public.zeitfenster_watches enable row level security;
alter table public.zeitfenster_presets enable row level security;

grant select, insert, update, delete on public.zeitfenster_settings, public.zeitfenster_sessions, public.zeitfenster_watches,
  public.zeitfenster_presets to authenticated;

create policy "zeitfenster_settings: own rows" on public.zeitfenster_settings
  for all to authenticated
  using ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')))
  with check ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')));

create policy "zeitfenster_sessions: own rows" on public.zeitfenster_sessions
  for all to authenticated
  using ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')))
  with check ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')));

create policy "zeitfenster_watches: own rows" on public.zeitfenster_watches
  for all to authenticated
  using ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')))
  with check ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')));

create policy "zeitfenster_presets: own rows" on public.zeitfenster_presets
  for all to authenticated
  using ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')))
  with check ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')));
