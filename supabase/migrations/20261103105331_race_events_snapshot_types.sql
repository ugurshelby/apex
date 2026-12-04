-- Add 'race_control' and 'lap_positions' to the f1_snapshots canonical type set (Faz 21.1).
-- Both are round-level rows written by sync-f1 from OpenF1 after a race
-- (lib/f1/raceEventsSync.ts): race control messages, and each driver's
-- running order per lap. Same single-table model as 'pitstops'; no new table,
-- grants or policies (f1_snapshots RLS already covers every type).
-- Re-runnable: the constraint is dropped if present and re-created.
-- Rollback: re-create the constraint without the two types after deleting
-- rows of those types (OpenF1 keeps the source data; sync-f1 refetches within 3 days of a race).

alter table public.f1_snapshots
  drop constraint if exists f1_snapshots_type_check;

alter table public.f1_snapshots
  add constraint f1_snapshots_type_check check (
    type in (
      'calendar',
      'standings_drivers',
      'standings_constructors',
      'results',
      'qualifying',
      'sprint',
      'circuit',
      'pitstops',
      'race_control',
      'lap_positions'
    )
  );
