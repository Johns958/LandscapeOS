-- Migration 054: Relax plant sync audit foreign keys
-- The sync audit table must accept before-insert trigger logs and service-role repairs
-- without requiring matching plants or employees rows to exist first.

begin;

alter table public.plant_pricing_library_sync_events
  drop constraint if exists plant_pricing_library_sync_events_actor_fkey,
  drop constraint if exists plant_pricing_library_sync_events_plant_id_fkey,
  drop constraint if exists plant_pricing_library_sync_events_pricing_library_item_id_fkey;

alter table public.plant_pricing_library_sync_events
  alter column actor drop not null,
  alter column plant_id drop not null,
  alter column pricing_library_item_id drop not null;

commit;
