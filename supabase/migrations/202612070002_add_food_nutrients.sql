alter table public.training_entries
  add column if not exists nutrient_data jsonb not null default '{}'::jsonb,
  add column if not exists food_source text,
  add column if not exists food_fdc_id bigint;

comment on column public.training_entries.nutrient_data is
  'Nutrient totals for the logged serving from the cited food source.';
