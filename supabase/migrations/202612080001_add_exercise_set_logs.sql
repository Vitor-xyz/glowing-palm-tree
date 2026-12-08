alter table public.training_entries
  add column if not exists exercise_logs jsonb not null default '[]'::jsonb;

alter table public.training_entries
  drop constraint if exists training_entries_exercise_logs_array_check;

alter table public.training_entries
  add constraint training_entries_exercise_logs_array_check
  check (jsonb_typeof(exercise_logs) = 'array');
