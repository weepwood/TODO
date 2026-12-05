-- Optional deployment step, NOT included in fresh production schema; tested on a synthetic storage table.
-- First provision a PRIVATE bucket todo-v3-attachments via the Storage API,
-- with max object size 10 MiB. Review actual storage policies and grants.
-- Do not enable TODO_V3_ATTACHMENTS_ENABLED until these checks pass.
BEGIN;
CREATE POLICY todo_v3_attachment_gateway_only
 ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING(bucket_id<>'todo-v3-attachments')
 WITH CHECK(bucket_id<>'todo-v3-attachments');
COMMIT;
