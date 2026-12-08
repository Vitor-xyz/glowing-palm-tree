-- Community profile photos remain in the private avatars bucket.
-- Authenticated members can create short-lived signed URLs for visible member photos.
drop policy if exists "Signed-in members can read community avatars" on storage.objects;
create policy "Signed-in members can read community avatars"
on storage.objects for select to authenticated
using (bucket_id = 'avatars');
