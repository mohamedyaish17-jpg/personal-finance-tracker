-- ONE-SHOT SETUP for a NEW Supabase project: creates transactions + savings_goals, budgets, user_settings with Row Level Security. Safe to re-run.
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

-- =====================================================================
--  Personal Finance Tracker — ADDITIONAL SCHEMA (migration)
-- ---------------------------------------------------------------------
--  Run this ONCE in the Supabase SQL editor (Dashboard → SQL Editor →
--  New query → paste → Run). It is idempotent: running it again is safe.
--
--  It DOES NOT touch the existing `public.transactions` table or its
--  Row Level Security policies. It only adds new tables:
--
--    1. public.user_settings  – profile, display name, currency, theme
--    2. public.savings_goals  – personal savings goals
--    3. public.budgets        – monthly total + per-category budgets
--
--  Every table has: UUID primary key, user_id → auth.users (cascade),
--  created_at, constraints, RLS enabled, owner-only policies.
-- =====================================================================

create extension if not exists "pgcrypto";   -- gen_random_uuid()

-- ---------------------------------------------------------------------
-- Shared helper: keep updated_at current on UPDATE
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- =====================================================================
-- 1. USER SETTINGS / PROFILE
-- =====================================================================
create table if not exists public.user_settings (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique references auth.users(id) on delete cascade,
  display_name  text,
  currency      text not null default 'MVR',
  theme         text not null default 'light',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint user_settings_display_name_len check (display_name is null or char_length(display_name) <= 80),
  constraint user_settings_currency_fmt     check (currency ~ '^[A-Z]{3}$'),
  constraint user_settings_theme_valid      check (theme in ('light', 'dark', 'system'))
);

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

alter table public.user_settings enable row level security;

drop policy if exists "user_settings_select_own" on public.user_settings;
drop policy if exists "user_settings_insert_own" on public.user_settings;
drop policy if exists "user_settings_update_own" on public.user_settings;
drop policy if exists "user_settings_delete_own" on public.user_settings;

create policy "user_settings_select_own" on public.user_settings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "user_settings_insert_own" on public.user_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "user_settings_update_own" on public.user_settings
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "user_settings_delete_own" on public.user_settings
  for delete to authenticated using ((select auth.uid()) = user_id);

-- =====================================================================
-- 2. SAVINGS GOALS
-- =====================================================================
create table if not exists public.savings_goals (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  name            text not null,
  target_amount   numeric(14,2) not null,
  current_amount  numeric(14,2) not null default 0,
  target_date     date,
  description     text,
  color           text not null default '#10b981',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint savings_goals_name_len        check (char_length(btrim(name)) between 1 and 80),
  constraint savings_goals_target_positive check (target_amount > 0),
  constraint savings_goals_current_nonneg  check (current_amount >= 0),
  constraint savings_goals_desc_len        check (description is null or char_length(description) <= 500),
  constraint savings_goals_color_fmt       check (color ~ '^#[0-9a-fA-F]{6}$')
);

create index if not exists savings_goals_user_idx on public.savings_goals (user_id);

drop trigger if exists trg_savings_goals_updated_at on public.savings_goals;
create trigger trg_savings_goals_updated_at
  before update on public.savings_goals
  for each row execute function public.set_updated_at();

alter table public.savings_goals enable row level security;

drop policy if exists "savings_goals_select_own" on public.savings_goals;
drop policy if exists "savings_goals_insert_own" on public.savings_goals;
drop policy if exists "savings_goals_update_own" on public.savings_goals;
drop policy if exists "savings_goals_delete_own" on public.savings_goals;

create policy "savings_goals_select_own" on public.savings_goals
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "savings_goals_insert_own" on public.savings_goals
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "savings_goals_update_own" on public.savings_goals
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "savings_goals_delete_own" on public.savings_goals
  for delete to authenticated using ((select auth.uid()) = user_id);

-- =====================================================================
-- 3. BUDGETS
--    One row per (user, month, category).
--    category = '__total__' is the overall monthly spending budget;
--    any other value is one of the expense categories.
-- =====================================================================
create table if not exists public.budgets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  month       text not null,
  category    text not null,
  amount      numeric(14,2) not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint budgets_month_fmt       check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  constraint budgets_amount_positive check (amount > 0),
  constraint budgets_category_valid  check (category in (
    '__total__', 'Food', 'Transportation', 'Shopping', 'Bills', 'Rent',
    'Entertainment', 'Health', 'Education', 'Family', 'Personal', 'Other'
  )),
  constraint budgets_unique_user_month_category unique (user_id, month, category)
);

create index if not exists budgets_user_month_idx on public.budgets (user_id, month);

drop trigger if exists trg_budgets_updated_at on public.budgets;
create trigger trg_budgets_updated_at
  before update on public.budgets
  for each row execute function public.set_updated_at();

alter table public.budgets enable row level security;

drop policy if exists "budgets_select_own" on public.budgets;
drop policy if exists "budgets_insert_own" on public.budgets;
drop policy if exists "budgets_update_own" on public.budgets;
drop policy if exists "budgets_delete_own" on public.budgets;

create policy "budgets_select_own" on public.budgets
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "budgets_insert_own" on public.budgets
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "budgets_update_own" on public.budgets
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "budgets_delete_own" on public.budgets
  for delete to authenticated using ((select auth.uid()) = user_id);

-- =====================================================================
-- Privileges: only signed-in users (role "authenticated") may use these
-- tables, and RLS limits them to their own rows. Anonymous visitors get
-- nothing.
-- =====================================================================
revoke all on public.user_settings, public.savings_goals, public.budgets from anon;
grant select, insert, update, delete on public.user_settings, public.savings_goals, public.budgets to authenticated;

-- =====================================================================
-- OPTIONAL performance index for the EXISTING transactions table.
-- Adds an index only (no column/policy changes). Safe to run.
-- =====================================================================
do $$
begin
  if to_regclass('public.transactions') is not null then
    execute 'create index if not exists transactions_user_occurred_idx on public.transactions (user_id, occurred_at desc)';
  end if;
end;
$$;

-- Done. Verify with:
--   select tablename, rowsecurity from pg_tables where schemaname = 'public';
--   select tablename, policyname, cmd from pg_policies where schemaname = 'public' order by 1, 2;
