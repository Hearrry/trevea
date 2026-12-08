-- ============================================================================
-- Trevea — Migration 003: Queue Controls, Multi-Image Picker, Viewer Studio,
--                        Publish Toggle, Analytics & Store Webhooks
-- Safe / idempotent: can be run multiple times in Supabase SQL Editor.
-- ============================================================================

alter table public.profiles
  add column if not exists queue_paused boolean default false,
  add column if not exists concurrency_limit int default 2;

alter table public.stores
  add column if not exists webhook_secret text default encode(gen_random_bytes(16), 'hex');

update public.stores
  set webhook_secret = encode(gen_random_bytes(16), 'hex')
  where webhook_secret is null;

alter table public.products
  add column if not exists images jsonb default '[]'::jsonb,
  add column if not exists progress int default 0,
  add column if not exists published boolean default true,
  add column if not exists viewer_config jsonb default '{}'::jsonb,
  add column if not exists embed_views int default 0,
  add column if not exists ar_clicks int default 0;

-- Atomic counter increment for public storefront embed analytics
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
