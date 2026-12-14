-- Users who opt into TOTP must complete a second factor before using personal data.
-- Users without a verified factor keep the existing sign-in flow.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'training_entries',
    'training_routines',
    'body_metrics',
    'community_moderators',
    'community_suspensions',
    'community_posts',
    'community_comments',
    'community_reactions',
    'community_reports',
    'community_blocks',
    'community_bans'
  ] loop
    execute format('drop policy if exists "Require MFA for opted in users" on public.%I', table_name);
    execute format(
      'create policy "Require MFA for opted in users" on public.%I as restrictive for all to authenticated
       using (
         not exists (
           select 1 from auth.mfa_factors
           where user_id = (select auth.uid()) and status = ''verified''
         )
         or (select auth.jwt() ->> ''aal'') = ''aal2''
       )
       with check (
         not exists (
           select 1 from auth.mfa_factors
           where user_id = (select auth.uid()) and status = ''verified''
         )
         or (select auth.jwt() ->> ''aal'') = ''aal2''
       )',
      table_name
    );
  end loop;
end
$$;

drop policy if exists "Require MFA for opted in avatar storage" on storage.objects;
create policy "Require MFA for opted in avatar storage"
  on storage.objects as restrictive for all to authenticated
  using (
    bucket_id <> 'avatars'
    or not exists (
      select 1 from auth.mfa_factors
      where user_id = (select auth.uid()) and status = 'verified'
    )
    or (select auth.jwt() ->> 'aal') = 'aal2'
  )
  with check (
    bucket_id <> 'avatars'
    or not exists (
      select 1 from auth.mfa_factors
      where user_id = (select auth.uid()) and status = 'verified'
    )
    or (select auth.jwt() ->> 'aal') = 'aal2'
  );
