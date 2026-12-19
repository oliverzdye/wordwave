-- WordSlash 云端同步表
-- 在 Supabase 项目 SQL Editor 中整段执行

-- gen_random_uuid() 依赖 pgcrypto，Supabase 默认已启用，保险起见加上
create extension if not exists pgcrypto;

-- 每用户一行快照，content 存完整 Snapshot JSON（jsonb 单行上限 1GB）
create table if not exists public.sync_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  content jsonb not null default '{}'::jsonb,
  revision integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 每个用户只保留一份快照
create unique index if not exists sync_documents_user_unique
  on public.sync_documents (user_id);

-- 行级安全：用户只能读写自己的快照
alter table public.sync_documents enable row level security;

-- 仅登录用户可访问；撤销默认的匿名访问及不需要的表级权限。
revoke all on table public.sync_documents from public, anon, authenticated;
grant select, insert, update, delete on table public.sync_documents to authenticated;

drop policy if exists "select own sync document" on public.sync_documents;
create policy "select own sync document" on public.sync_documents
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "upsert own sync document" on public.sync_documents;
create policy "upsert own sync document" on public.sync_documents
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "update own sync document" on public.sync_documents;
create policy "update own sync document" on public.sync_documents
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "delete own sync document" on public.sync_documents;
create policy "delete own sync document" on public.sync_documents
  for delete to authenticated using (auth.uid() = user_id);
