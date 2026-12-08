-- ============================================================================
-- Trevea — Migration 002: Connected Stores, Catalog Sync & Generation Queue
-- Safe / idempotent: can be run multiple times in Supabase SQL Editor.
-- ============================================================================

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid (),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  platform text not null default 'shopify', -- shopify | woocommerce | custom
  store_url text not null,
  credentials jsonb default '{}'::jsonb,
  auto_generate boolean default false,
  auto_generate_limit int default 5,
  default_options jsonb,
  last_synced_at timestamptz,
  product_count int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists stores_user_idx on public.stores (user_id);

alter table public.stores enable row level security;

drop policy if exists "Users can view own stores" on public.stores;
create policy "Users can view own stores" on public.stores
  for select using (auth.uid () = user_id);

drop policy if exists "Users can insert own stores" on public.stores;
create policy "Users can insert own stores" on public.stores
  for insert with check (auth.uid () = user_id);

drop policy if exists "Users can update own stores" on public.stores;
create policy "Users can update own stores" on public.stores
  for update using (auth.uid () = user_id);

drop policy if exists "Users can delete own stores" on public.stores;
create policy "Users can delete own stores" on public.stores
  for delete using (auth.uid () = user_id);

-- Extend products table with store identity & queue metadata
alter table public.products
  add column if not exists store_id uuid references public.stores (id) on delete set null,
  add column if not exists external_id text,
  add column if not exists external_handle text,
  add column if not exists sku text,
  add column if not exists product_url text,
  add column if not exists price text,
  add column if not exists source_platform text default 'manual',
  add column if not exists error_message text;

create index if not exists products_store_idx on public.products (store_id);
create index if not exists products_external_lookup_idx
  on public.products (store_id, external_id, external_handle, sku);

create unique index if not exists products_store_external_uidx
  on public.products (user_id, store_id, external_id)
  where store_id is not null and external_id is not null;
