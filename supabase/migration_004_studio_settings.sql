-- ============================================================================
-- Trevea — Migration 004: Studio Settings, Theme Preferences & Workspace Profile
-- Safe / idempotent: can be run multiple times in Supabase SQL Editor.
-- ============================================================================

alter table public.profiles
  add column if not exists studio_name text,
  add column if not exists studio_settings jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
