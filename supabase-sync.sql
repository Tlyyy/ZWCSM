-- 先执行 supabase-schema.sql，再运行 scripts/setup-sync.mjs 输出的 SQL。
-- 修改 SYNC_ROOM_ID 时同步修改 room_id 条件。此脚本不需要任何明文密钥。
begin;

alter table public.lunch_states enable row level security;
revoke all on table public.lunch_states from public, anon, authenticated;
drop policy if exists "lunch_states_sync" on public.lunch_states;

-- PostgreSQL 的 ALL 策略在省略 WITH CHECK 时对新行使用相同的 USING 条件。
create policy "lunch_states_sync" on public.lunch_states for all to anon
using (
  room_id = 'zwcsm'
  and (select encode(sha256(convert_to(
    nullif(current_setting('request.headers', true), '')::json ->> 'x-zwcsm-key',
    'UTF8'
  )), 'hex')) = 'REPLACE_WITH_SHA256_HEX'
);

-- 旧的宽松策略可以绕过上述限制，发现其他策略就中止并回滚。
do $$
begin
  if exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'lunch_states'
      and policyname <> 'lunch_states_sync' and permissive = 'PERMISSIVE'
      and roles && array['public', 'anon']::name[]
  ) then
    raise exception '请先检查并移除 lunch_states 的旧匿名策略';
  end if;
end $$;

grant select, insert, update on public.lunch_states to anon;
commit;
