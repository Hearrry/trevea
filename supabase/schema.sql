-- ============================================================================
-- Trevea — Full Supabase Schema (v3: Auth, Stores, Queue Controls, Viewer Studio,
--                                  Analytics & Webhooks)
-- Safe / idempotent: can be re-run on an existing database.
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  studio_name text,
  queue_paused boolean default false,
  concurrency_limit int default 2,
  studio_settings jsonb not null default '{}'::jsonb,
  created_at timestamptz default now()
);

alter table public.profiles
  add column if not exists studio_name text,
  add column if not exists queue_paused boolean default false,
  add column if not exists concurrency_limit int default 2,
  add column if not exists studio_settings jsonb not null default '{}'::jsonb;

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid (),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  platform text not null default 'shopify',
  store_url text not null,
  credentials jsonb default '{}'::jsonb,
  auto_generate boolean default false,
  auto_generate_limit int default 5,
  default_options jsonb,
  webhook_secret text default encode(gen_random_bytes(16), 'hex'),
  last_synced_at timestamptz,
  product_count int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.stores
  add column if not exists webhook_secret text default encode(gen_random_bytes(16), 'hex');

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

create table if not exists public.products (
  id uuid primary key default gen_random_uuid (),
  user_id uuid not null references auth.users (id) on delete cascade,
  store_id uuid references public.stores (id) on delete set null,
  name text,
  original_image text,
  images jsonb default '[]'::jsonb,
  task_id text,
  status text not null default 'processing',
  progress int default 0,
  published boolean default true,
  viewer_config jsonb default '{}'::jsonb,
  embed_views int default 0,
  ar_clicks int default 0,
  cart_adds int default 0,
  model_url text,
  preview_url text,
  model_size_bytes bigint,
  original_size_bytes bigint,
  options jsonb,
  credits_used int default 0,
  external_id text,
  external_handle text,
  sku text,
  product_url text,
  price text,
  source_platform text default 'manual',
  error_message text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.products
  add column if not exists store_id uuid references public.stores (id) on delete set null,
  add column if not exists images jsonb default '[]'::jsonb,
  add column if not exists progress int default 0,
  add column if not exists published boolean default true,
  add column if not exists viewer_config jsonb default '{}'::jsonb,
  add column if not exists embed_views int default 0,
  add column if not exists ar_clicks int default 0,
  add column if not exists cart_adds int default 0,
  add column if not exists model_size_bytes bigint,
  add column if not exists original_size_bytes bigint,
  add column if not exists external_id text,
  add column if not exists external_handle text,
  add column if not exists sku text,
  add column if not exists product_url text,
  add column if not exists price text,
  add column if not exists source_platform text default 'manual',
  add column if not exists error_message text;

create index if not exists products_user_idx on public.products (user_id);
create index if not exists products_status_idx on public.products (status);
create index if not exists products_store_idx on public.products (store_id);
create index if not exists products_external_lookup_idx
  on public.products (store_id, external_id, external_handle, sku);

create unique index if not exists products_store_external_uidx
  on public.products (user_id, store_id, external_id)
  where store_id is not null and external_id is not null;

alter table public.products enable row level security;

drop policy if exists "Users can view own products" on public.products;
create policy "Users can view own products" on public.products
  for select using (auth.uid () = user_id);

drop policy if exists "Users can insert own products" on public.products;
create policy "Users can insert own products" on public.products
  for insert with check (auth.uid () = user_id);

drop policy if exists "Users can update own products" on public.products;
create policy "Users can update own products" on public.products
  for update using (auth.uid () = user_id);

drop policy if exists "Users can delete own products" on public.products;
create policy "Users can delete own products" on public.products
  for delete using (auth.uid () = user_id);

create or replace function public.increment_product_metric(
  p_id uuid,
  p_metric text
)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if p_metric = 'view' then
    update public.products
      set embed_views = coalesce(embed_views, 0) + 1
      where id = p_id;
  elsif p_metric = 'ar' then
    update public.products
      set ar_clicks = coalesce(ar_clicks, 0) + 1
      where id = p_id;
  end if;
end;
$$;

create or replace function public.handle_new_user ()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user ();
