-- Empty private bucket provisioning only (no storage.objects changes).
INSERT INTO storage.buckets(id,name,public,file_size_limit) VALUES('todo-v3-attachments','todo-v3-attachments',false,10485760);
CREATE POLICY todo_v3_attachment_gateway_only ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated USING(bucket_id<>'todo-v3-attachments') WITH CHECK(bucket_id<>'todo-v3-attachments');