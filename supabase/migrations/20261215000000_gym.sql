-- Gym Challenge: who keeps going to the gym 3 times a week for a year.
-- Shared by everyone with access to the 'gym' module, like the
-- Gewicht-Challenge: everyone sees every member, their check-ins (with a
-- photo as proof), the chat and the reactions.
--
-- gym_settings: the one challenge (dates, trainings per week, jokers, the
--   donation per missed week, the prizes of places 2 and 3). tracked_from:
--   the week the app took over; weeks before count as done (they were
--   tracked in WhatsApp). app_url: where the app runs, for the hourly
--   reminders (set when someone switches on notifications).
-- gym_members: who takes part, optionally linked to an account. left_on:
--   the day someone dropped out. jokers_before: jokers used before the app.
-- gym_prefs: per member the planned weekdays (0 = Monday) and which
--   notifications they want; gym_plan_weeks overrides the plan for one week.
-- gym_checkins: one per member and day: 'gym' (with a photo in the private
--   'gym-photos' bucket), 'sick' (the week isn't missed) or 'joker' (counts
--   as one training).
-- gym_messages, gym_reactions: the chat and the emoji reactions on check-ins
--   and messages.
-- gym_push_subscriptions: browsers that get notifications; gym_notify_log:
--   which reminders went out, so each goes out once.
--
-- Members write only their own check-ins, messages, reactions and plan;
-- admins write the setup (and may fix anything).

insert into public.modules (id, name) values ('gym', 'Gym Challenge')
on conflict (id) do nothing;

create table public.gym_settings (
  id smallint primary key default 1 check (id = 1),
  title text not null default 'Gym Challenge' check (char_length(title) between 1 and 60),
  start_date date not null check (extract(isodow from start_date) = 1),
  end_date date not null,
  per_week smallint not null default 3 check (per_week between 1 and 7),
  jokers smallint not null default 10 check (jokers between 0 and 100),
  penalty_eur numeric(7, 2) not null default 25 check (penalty_eur between 0 and 10000),
  prize_second numeric(7, 2) not null default 150 check (prize_second between 0 and 100000),
  prize_third numeric(7, 2) not null default 300 check (prize_third between 0 and 100000),
  tracked_from date not null check (extract(isodow from tracked_from) = 1),
  app_url text check (app_url ~ '^https://[a-z0-9.-]+(:[0-9]+)?$'),
  constraint gym_settings_dates check (end_date > start_date)
);

insert into public.gym_settings (id, start_date, end_date, tracked_from)
values (1, '2026-01-05', '2026-12-27', greatest('2026-01-05'::date, date_trunc('week', current_date)::date))
on conflict (id) do nothing;

create table public.gym_members (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 30),
  color text not null default 'green'
    check (color in ('green', 'orange', 'blue', 'violet', 'pink', 'teal', 'yellow', 'gray')),
  user_id uuid unique references public.profiles (id) on delete set null,
  left_on date,
  jokers_before smallint not null default 0 check (jokers_before between 0 and 100),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.gym_prefs (
  member_id uuid primary key references public.gym_members (id) on delete cascade,
  plan_days smallint[] not null default '{}' check (plan_days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  notify_checkin boolean not null default true,
  notify_chat boolean not null default true,
  notify_remind boolean not null default true,
  remind_hour smallint not null default 22 check (remind_hour between 17 and 23),
  updated_at timestamptz not null default now()
);

create table public.gym_plan_weeks (
  member_id uuid not null references public.gym_members (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  days smallint[] not null default '{}' check (days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  primary key (member_id, week_start)
);

create table public.gym_checkins (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.gym_members (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('gym', 'sick', 'joker')),
  photo_path text check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$'),
  note text check (char_length(note) <= 200),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (member_id, day),
  constraint gym_checkins_photo check (kind <> 'gym' or photo_path is not null)
);

create table public.gym_messages (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.gym_members (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table public.gym_reactions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.gym_members (id) on delete cascade,
  checkin_id uuid references public.gym_checkins (id) on delete cascade,
  message_id uuid references public.gym_messages (id) on delete cascade,
  emoji text not null check (emoji in ('💪', '🔥', '👏', '😂', '😳', '👀')),
  created_at timestamptz not null default now(),
  constraint gym_reactions_target check (num_nonnulls(checkin_id, message_id) = 1)
);

create unique index gym_reactions_checkin_key on public.gym_reactions (checkin_id, member_id, emoji) where checkin_id is not null;
create unique index gym_reactions_message_key on public.gym_reactions (message_id, member_id, emoji) where message_id is not null;
create index gym_reactions_member_idx on public.gym_reactions (member_id);
create index gym_reactions_message_idx on public.gym_reactions (message_id);
create index gym_checkins_day_idx on public.gym_checkins (day desc);
create index gym_checkins_created_by_idx on public.gym_checkins (created_by);
create index gym_messages_member_idx on public.gym_messages (member_id);
create index gym_messages_created_idx on public.gym_messages (created_at desc);

create table public.gym_push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index gym_push_subscriptions_user_idx on public.gym_push_subscriptions (user_id);

create table public.gym_notify_log (
  member_id uuid not null references public.gym_members (id) on delete cascade,
  day date not null,
  kind text not null,
  sent_at timestamptz not null default now(),
  primary key (member_id, day, kind)
);

alter table public.gym_settings enable row level security;
alter table public.gym_members enable row level security;
alter table public.gym_prefs enable row level security;
alter table public.gym_plan_weeks enable row level security;
alter table public.gym_checkins enable row level security;
alter table public.gym_messages enable row level security;
alter table public.gym_reactions enable row level security;
alter table public.gym_push_subscriptions enable row level security;
alter table public.gym_notify_log enable row level security;

grant select, insert, update, delete on public.gym_settings to authenticated;
grant select, insert, update, delete on public.gym_members to authenticated;
grant select, insert, update, delete on public.gym_prefs to authenticated;
grant select, insert, update, delete on public.gym_plan_weeks to authenticated;
grant select, insert, update, delete on public.gym_checkins to authenticated;
grant select, insert, update, delete on public.gym_messages to authenticated;
grant select, insert, update, delete on public.gym_reactions to authenticated;
grant select, delete on public.gym_push_subscriptions to authenticated;
-- gym_notify_log: no grants, only the service role (the reminder route).

-- The member linked to the signed-in account.
create or replace function private.gym_member_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.gym_members where user_id = (select auth.uid());
$$;

revoke all on function private.gym_member_id() from public, anon;
grant execute on function private.gym_member_id() to authenticated;

-- Setup: everyone with access reads it, only admins change it.
create policy "gym_settings: read with access" on public.gym_settings
  for select to authenticated using ((select private.has_module_access('gym')));
create policy "gym_settings: admins write" on public.gym_settings
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "gym_members: read with access" on public.gym_members
  for select to authenticated using ((select private.has_module_access('gym')));
create policy "gym_members: admins write" on public.gym_members
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- Own rows: the member linked to the account (admins: anyone's).
create policy "gym_prefs: read with access" on public.gym_prefs
  for select to authenticated using ((select private.has_module_access('gym')));
create policy "gym_prefs: write own" on public.gym_prefs
  for all to authenticated
  using ((select private.has_module_access('gym')) and (member_id = (select private.gym_member_id()) or (select private.is_admin())))
  with check ((select private.has_module_access('gym')) and (member_id = (select private.gym_member_id()) or (select private.is_admin())));

create policy "gym_plan_weeks: read with access" on public.gym_plan_weeks
  for select to authenticated using ((select private.has_module_access('gym')));
create policy "gym_plan_weeks: write own" on public.gym_plan_weeks
  for all to authenticated
  using ((select private.has_module_access('gym')) and (member_id = (select private.gym_member_id()) or (select private.is_admin())))
  with check ((select private.has_module_access('gym')) and (member_id = (select private.gym_member_id()) or (select private.is_admin())));

create policy "gym_checkins: read with access" on public.gym_checkins
  for select to authenticated using ((select private.has_module_access('gym')));
create policy "gym_checkins: write own" on public.gym_checkins
  for all to authenticated
  using ((select private.has_module_access('gym')) and (member_id = (select private.gym_member_id()) or (select private.is_admin())))
  with check ((select private.has_module_access('gym')) and (member_id = (select private.gym_member_id()) or (select private.is_admin())));

create policy "gym_messages: read with access" on public.gym_messages
  for select to authenticated using ((select private.has_module_access('gym')));
create policy "gym_messages: write own" on public.gym_messages
  for all to authenticated
  using ((select private.has_module_access('gym')) and (member_id = (select private.gym_member_id()) or (select private.is_admin())))
  with check ((select private.has_module_access('gym')) and (member_id = (select private.gym_member_id()) or (select private.is_admin())));

create policy "gym_reactions: read with access" on public.gym_reactions
  for select to authenticated using ((select private.has_module_access('gym')));
create policy "gym_reactions: write own" on public.gym_reactions
  for all to authenticated
  using ((select private.has_module_access('gym')) and member_id = (select private.gym_member_id()))
  with check ((select private.has_module_access('gym')) and member_id = (select private.gym_member_id()));

create policy "gym_push_subscriptions: read own" on public.gym_push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "gym_push_subscriptions: delete own" on public.gym_push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

-- Who created a check-in is set by the database, not the browser.
create or replace function private.gym_touch_checkin()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  else
    new.created_by := auth.uid();
    new.created_at := now();
  end if;
  return new;
end;
$$;

create trigger gym_checkins_touch before insert or update on public.gym_checkins
  for each row execute function private.gym_touch_checkin();

-- Stores this browser's push subscription (moving it to this account if the
-- device was used by someone else) and where the app runs.
create or replace function public.gym_save_push(p_endpoint text, p_p256dh text, p_auth text, p_app_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.has_module_access('gym')) then
    raise exception 'no access' using errcode = '42501';
  end if;
  insert into public.gym_push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, (select auth.uid()), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
  update public.gym_settings set app_url = p_app_url where id = 1;
end;
$$;

revoke all on function public.gym_save_push(text, text, text, text) from public, anon;
grant execute on function public.gym_save_push(text, text, text, text) to authenticated;

-- The reminder route (/api/gym/notify) is called with this secret by the
-- cron job below; it checks it through gym_check_secret (service role only).
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'gym_notify_secret') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
      'gym_notify_secret',
      'Shared secret for /api/gym/notify'
    );
  end if;
end;
$$;

create or replace function public.gym_check_secret(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_secret is not null
    and p_secret = (select decrypted_secret from vault.decrypted_secrets where name = 'gym_notify_secret');
$$;

revoke all on function public.gym_check_secret(text) from public, anon, authenticated;
grant execute on function public.gym_check_secret(text) to service_role;

-- Photos: private bucket, one folder per user; everyone with access to the
-- module sees them (through short-lived signed URLs).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gym-photos', 'gym-photos', false, 3145728, '{image/jpeg,image/webp}')
on conflict (id) do nothing;

create policy "gym-photos: read with access" on storage.objects
  for select to authenticated
  using (bucket_id = 'gym-photos' and (select private.has_module_access('gym')));

create policy "gym-photos: upload own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'gym-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.has_module_access('gym'))
  );

create policy "gym-photos: delete own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'gym-photos'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );

-- Hourly: the app decides (Berlin time) which reminders are due.
select cron.schedule('gym-notify-hourly', '3 * * * *', $$
  select net.http_post(
    url := s.app_url || '/api/gym/notify',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-gym-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'gym_notify_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 30000)
  from public.gym_settings s
  where s.app_url is not null
    and exists (select 1 from public.gym_push_subscriptions);
$$);
