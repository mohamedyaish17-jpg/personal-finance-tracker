-- =====================================================================
--  REFERENCE ONLY — existing `public.transactions` table
-- ---------------------------------------------------------------------
--  ⚠  DO NOT RUN THIS if your Supabase project already has the
--     `transactions` table (Mohamed's existing project already does).
--     The app is built against that existing table and its existing
--     RLS policies, which must be preserved as they are.
--
--  This file documents the expected structure, and lets you create the
--  table in a BRAND-NEW, EMPTY Supabase project. Even then it is
--  defensive: the table is only created if missing, and each policy is
--  only created if no policy with that name already exists.
--
--  Fresh project order:  1) this file   2) additional_schema.sql
-- =====================================================================

create table if not exists public.transactions (
  id           text primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  category     text not null,
  amount       numeric(14,2) not null check (amount >= 0),
  note         text,
  kind         text not null check (kind in ('expense', 'saving', 'income')),
  occurred_at  timestamptz not null default now(),
  month        text not null,
  created_at   timestamptz not null default now()
);

create index if not exists transactions_user_occurred_idx
  on public.transactions (user_id, occurred_at desc);

alter table public.transactions enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'transactions' and policyname = 'transactions_select_own') then
    create policy "transactions_select_own" on public.transactions
      for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'transactions' and policyname = 'transactions_insert_own') then
    create policy "transactions_insert_own" on public.transactions
      for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'transactions' and policyname = 'transactions_update_own') then
    create policy "transactions_update_own" on public.transactions
      for update to authenticated using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'transactions' and policyname = 'transactions_delete_own') then
    create policy "transactions_delete_own" on public.transactions
      for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end;
$$;

grant select, insert, update, delete on public.transactions to authenticated;

-- How the app writes a row (for reference):
--   id          crypto.randomUUID()                 (text)
--   user_id     from supabase.auth.getUser()        (never from a form)
--   category    one of the categories for its kind
--   amount      positive number, 2 decimals
--   note        free text (optional, ≤ 500 chars)
--   kind        'expense' | 'income' | 'saving'
--   occurred_at ISO timestamp from the date/time picker
--   month       'YYYY-MM' of occurred_at in the user's local time
