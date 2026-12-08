-- RLS controls which routine rows each account may access.
-- Grant the authenticated role the table operations used by the app; anonymous
-- users remain unable to access saved routines.
revoke all on table public.training_routines from anon, authenticated;

grant select, insert, update, delete
  on table public.training_routines
  to authenticated;
