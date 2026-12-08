create table if not exists public.training_routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  split text not null default 'Custom',
  exercises jsonb not null default '[]'::jsonb check (jsonb_typeof(exercises) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.training_routines enable row level security;

create policy "Users can read their own routines"
  on public.training_routines for select
  using (auth.uid() = user_id);

create policy "Users can create their own routines"
  on public.training_routines for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own routines"
  on public.training_routines for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own routines"
  on public.training_routines for delete
  using (auth.uid() = user_id);

create index if not exists training_routines_user_updated_idx
  on public.training_routines (user_id, updated_at desc);
