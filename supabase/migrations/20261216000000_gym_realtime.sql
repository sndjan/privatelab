-- Gym Challenge: new check-ins, messages and reactions reach open pages at
-- once through Supabase Realtime (RLS applies, so only people with access to
-- the module get them). The page still polls once a minute as a fallback.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end;
$$;

alter publication supabase_realtime add table public.gym_checkins, public.gym_messages, public.gym_reactions;
