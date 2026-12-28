-- =========================================================
-- expotist 雲端同步與最高等級安全代理：Supabase 資料庫初始化
-- 使用方式：Supabase 後台 → SQL Editor → New query → 貼上全部 → Run
-- （重複執行皆為安全冪等，不會刪除既有資料）
-- =========================================================

-- 1) 同步資料表：每筆聯絡人 / 待辦 / 偏好設定為一列
create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users on delete cascade,
  id         text        not null,
  kind       text        not null,              -- contact | task | prefs
  data       jsonb,
  deleted    boolean     not null default false,
  updated_at timestamptz not null,
  server_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
create index if not exists records_user_server_idx on public.records (user_id, server_at);

-- server_at 由伺服器維護，用來做增量同步
create or replace function public.records_touch() returns trigger
language plpgsql as $$
begin
  new.server_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
for each row execute function public.records_touch();

-- 2) 最小權限原則 + RLS：撤銷 anon 權限，僅 authenticated 可存取自己的資料列
revoke all on table public.records from public, anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.records to authenticated;

alter table public.records enable row level security;
drop policy if exists "records_own" on public.records;
create policy "records_own" on public.records
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3) 照片 / 錄音儲存空間（私有 bucket，僅本人資料夾可讀寫）
insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;

drop policy if exists "media_select_own" on storage.objects;
drop policy if exists "media_insert_own" on storage.objects;
drop policy if exists "media_update_own" on storage.objects;
drop policy if exists "media_delete_own" on storage.objects;
create policy "media_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

-- 4) 伺服器端 AI 每日額度控管（僅 Edge Function / service_role 可讀寫）
create table if not exists public.api_usage (
  user_id uuid not null references auth.users on delete cascade,
  day     date not null default current_date,
  count   int  not null default 0,
  primary key (user_id, day)
);
alter table public.api_usage enable row level security;
revoke all on table public.api_usage from public, anon, authenticated;

-- 原子性額度扣減函式（單一 CTE 避免併發繞過，且精準允許用到第 p_limit 次）
create or replace function public.consume_ai_quota(p_user_id uuid, p_limit int default 120)
returns table (allowed boolean, remaining int)
language sql
security definer
set search_path = public
as $$
  with ins as (
    insert into public.api_usage (user_id, day, count)
    values (p_user_id, current_date, 0)
    on conflict (user_id, day) do nothing
  ),
  upd as (
    update public.api_usage
    set count = count + 1
    where user_id = p_user_id
      and day = current_date
      and count < p_limit
    returning count
  )
  select
    exists(select 1 from upd) as allowed,
    coalesce((select greatest(0, p_limit - count) from upd), 0) as remaining;
$$;

revoke all on function public.consume_ai_quota(uuid, int) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, int) to service_role;

notify pgrst, 'reload schema';
