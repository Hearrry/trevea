-- ============================================================================
-- Migration 005: Advanced Store Connections, Multi-Scenario Sync & 1-Click Deploy
-- ============================================================================

alter table public.stores
  drop constraint if exists stores_platform_check;

alter table public.stores
  add column if not exists embed_config jsonb not null default '{}'::jsonb,
  add column if not exists sync_config jsonb not null default '{}'::jsonb;

alter table public.products
  add column if not exists cart_adds int default 0;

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
  elsif p_metric = 'cart' then
    update public.products
      set cart_adds = coalesce(cart_adds, 0) + 1
      where id = p_id;
  end if;
end;
$$;

notify pgrst, 'reload schema';
