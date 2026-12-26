-- The database behind sync. Run this once in the SQL editor of a new Supabase project.
-- Rebuilt on 2026-12-26 from the rules in the live project.

-- One row per class, due date, expense or setting. `j` is the item as JSON; empty means deleted.
create table public.planner_items (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 64),
  j text not null check (char_length(j) <= 20000),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Row-level security: signed-in people can reach only their own rows. Nobody else reaches any.
alter table public.planner_items enable row level security;
revoke all on public.planner_items from anon, authenticated;
grant select, insert, update on public.planner_items to authenticated;

create policy "read own" on public.planner_items
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own" on public.planner_items
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "change own" on public.planner_items
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Deletes the account of whoever calls it, and only theirs. Their rows go with it.
create function public.delete_my_account() returns void
  language sql security definer set search_path to ''
  as $$ delete from auth.users where id = (select auth.uid()); $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
