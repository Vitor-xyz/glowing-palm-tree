begin;

create table if not exists public.saved_food_shortcuts (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (char_length(id) between 1 and 200),
  name text not null check (char_length(trim(name)) between 1 and 160),
  calories numeric(10,2) not null default 0 check (calories between 0 and 100000),
  protein numeric(10,2) not null default 0 check (protein between 0 and 10000),
  carbs numeric(10,2) not null default 0 check (carbs between 0 and 10000),
  fat numeric(10,2) not null default 0 check (fat between 0 and 10000),
  favorite boolean not null default false,
  source text not null default 'custom' check (source in ('usda','custom')),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists saved_food_shortcuts_owner_updated_idx
  on public.saved_food_shortcuts (user_id, updated_at desc);

alter table public.saved_food_shortcuts enable row level security;
revoke all on table public.saved_food_shortcuts from anon, authenticated;
grant select, insert, update, delete on table public.saved_food_shortcuts to authenticated;

-- Safe to rerun if a previous attempt already created some policies.
drop policy if exists "Members read their saved food shortcuts" on public.saved_food_shortcuts;
drop policy if exists "Members add their saved food shortcuts" on public.saved_food_shortcuts;
drop policy if exists "Members update their saved food shortcuts" on public.saved_food_shortcuts;
drop policy if exists "Members delete their saved food shortcuts" on public.saved_food_shortcuts;
drop policy if exists "Require MFA for opted in saved food shortcuts" on public.saved_food_shortcuts;

create policy "Members read their saved food shortcuts"
  on public.saved_food_shortcuts for select to authenticated using ((select auth.uid()) = user_id);
create policy "Members add their saved food shortcuts"
  on public.saved_food_shortcuts for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Members update their saved food shortcuts"
  on public.saved_food_shortcuts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Members delete their saved food shortcuts"
  on public.saved_food_shortcuts for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Require MFA for opted in saved food shortcuts"
  on public.saved_food_shortcuts as restrictive for all to authenticated
  using (
    not exists (
      select 1 from auth.mfa_factors
      where user_id = (select auth.uid()) and status = 'verified'
    )
    or (select auth.jwt() ->> 'aal') = 'aal2'
  )
  with check (
    not exists (
      select 1 from auth.mfa_factors
      where user_id = (select auth.uid()) and status = 'verified'
    )
    or (select auth.jwt() ->> 'aal') = 'aal2'
  );

commit;
