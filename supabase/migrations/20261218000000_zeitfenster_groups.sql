-- Zeitfenster: channels sorted into groups (for example Wissen and
-- Entertainment), which the overview shows as separate grids.
--
-- zeitfenster_groups: a user's groups, in the order of position.
-- zeitfenster_channels.group_id: the channel's group; null means no group
--   (shown last). Deleting a group leaves its channels without one.
-- zeitfenster_channels.position: the channel's place within its group.

create table public.zeitfenster_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, name),
  -- For the composite foreign key below.
  unique (user_id, id)
);

alter table public.zeitfenster_channels
  add column group_id uuid,
  add column position integer not null default 0,
  -- A channel's group is one of the same user's groups.
  add constraint zeitfenster_channels_group_fkey foreign key (user_id, group_id)
    references public.zeitfenster_groups (user_id, id) on delete set null (group_id);

create index zeitfenster_channels_group_id_idx on public.zeitfenster_channels (user_id, group_id);

alter table public.zeitfenster_groups enable row level security;

grant select, insert, update, delete on public.zeitfenster_groups to authenticated;

create policy "zeitfenster_groups: own rows" on public.zeitfenster_groups
  for all to authenticated
  using ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')))
  with check ((select auth.uid()) = user_id and (select private.has_module_access('zeitfenster')));
