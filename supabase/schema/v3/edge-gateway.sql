-- Dedicated Edge gateway for Supabase installations that use the existing
-- PostgREST client instead of adding a direct PostgreSQL driver.
-- Apply only after role provisioning and backend-role.sql.
BEGIN;
-- The service role exists in Supabase; the isolated test provisions a fake one.
-- Invoker: browser roles never gain access to the private data schema.
GRANT todo_v3_backend TO service_role;
CREATE FUNCTION public.todo_v3_sync(p_actor uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE w uuid;d uuid;g bigint;
BEGIN
 IF p_actor IS NULL OR p_payload IS NULL THEN RAISE EXCEPTION 'invalid gateway request' USING ERRCODE='22023';END IF;
 IF p_action='connect-account' THEN RETURN todo_v3.connect_account(p_actor,(p_payload->>'deviceId')::uuid);END IF;
 IF p_action='push' THEN RETURN todo_v3.push(p_actor,p_payload);END IF;
 w:=(p_payload->>'workspaceId')::uuid;d:=(p_payload->>'deviceId')::uuid;g:=(p_payload->>'generation')::bigint;
 CASE p_action
 WHEN 'handshake' THEN RETURN todo_v3.handshake(p_actor,w,d,(p_payload->>'createWorkspace')::boolean);
 WHEN 'devices' THEN RETURN todo_v3.device_page(p_actor,w,d,g,(p_payload->>'afterId')::uuid,(p_payload->>'limit')::integer);
 WHEN 'revoke' THEN PERFORM todo_v3.revoke_device(p_actor,w,d,g,(p_payload->>'targetDeviceId')::uuid);RETURN '{"ok":true}'::jsonb;
 WHEN 'attachment-upload-begin' THEN RETURN todo_v3.begin_attachment_upload(p_actor,w,d,g,(p_payload->>'attachmentId')::uuid,(p_payload->>'reservation')::uuid);
 WHEN 'attachment-upload-finish' THEN PERFORM todo_v3.finish_attachment_upload(p_actor,w,d,g,(p_payload->>'attachmentId')::uuid,(p_payload->>'reservation')::uuid);RETURN '{"ok":true}'::jsonb;
 WHEN 'attachment-authorize' THEN RETURN todo_v3.attachment_authorize(p_actor,w,d,g,(p_payload->>'attachmentId')::uuid,(p_payload->>'writing')::boolean);
 WHEN 'bootstrap-page' THEN RETURN todo_v3.bootstrap_page(p_actor,w,d,g,(p_payload->>'expected')::bigint,(p_payload->>'afterId')::uuid,(p_payload->>'limit')::integer);
 WHEN 'bootstrap' THEN RETURN todo_v3.bootstrap(p_actor,w,d,g);
 WHEN 'schedule' THEN RETURN todo_v3.schedule_due(p_actor,w,d,g);
 WHEN 'pull' THEN RETURN todo_v3.pull(p_actor,w,d,g,(p_payload->>'cursor')::bigint,(p_payload->>'limit')::integer);
 WHEN 'ack' THEN PERFORM todo_v3.ack(p_actor,w,d,g,(p_payload->>'cursor')::bigint);RETURN '{"ok":true}'::jsonb;
 ELSE RAISE EXCEPTION 'unsupported gateway action' USING ERRCODE='22023';
 END CASE;
END $$;
REVOKE EXECUTE ON FUNCTION public.todo_v3_sync(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.todo_v3_sync(uuid,text,jsonb) TO service_role;
COMMIT;
