-- ============================================================================
-- Migration 006: 3D Model Compression Telemetry & Live Realtime Publication
-- ============================================================================

alter table public.products
  add column if not exists model_size_bytes bigint,
  add column if not exists original_size_bytes bigint;

do $$
begin
  alter publication supabase_realtime add table public.products;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.stores;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;

notify pgrst, 'reload schema';
