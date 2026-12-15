-- Intelligent UI online: each person's settings, connected apps and memory notes, one row each.
-- Run in Neon's SQL Editor after turning on Auth and then the Data API with "Use Neon Auth" (that makes
-- auth.uid() and the authenticated role). The server reads and writes these rows with the person's own
-- sign-in token, so these rules are what keep people apart.

create table public.user_state (
  user_id    uuid not null default auth.uid(),
  name       text not null check (name in ('settings', 'connectors', 'memory')),
  body       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, name)
);

alter table public.user_state enable row level security;

create policy "owner full access" on public.user_state for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- The Data API grants more than this by itself, so start from nothing.
revoke all on public.user_state from public, anonymous, authenticated;
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.user_state to authenticated;
