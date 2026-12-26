begin;

-- 沿用已有房间和时间戳，保留旧版菜单。仅服务端可以访问。
create table if not exists public.lunch_states (
  room_id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.lunch_states enable row level security;
revoke all on table public.lunch_states from public, anon, authenticated;
grant select, insert, update on table public.lunch_states to service_role;

drop policy if exists "lunch_states_public_select" on public.lunch_states;
drop policy if exists "lunch_states_public_insert" on public.lunch_states;
drop policy if exists "lunch_states_public_update" on public.lunch_states;
drop policy if exists "public read lunch states" on public.lunch_states;
drop policy if exists "public write lunch states" on public.lunch_states;
drop policy if exists "public update lunch states" on public.lunch_states;
drop policy if exists "lunch_states_sync" on public.lunch_states;

commit;
