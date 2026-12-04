CREATE OR REPLACE FUNCTION public.platform_create_config_backup()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_id uuid;
  v_control jsonb;
  v_trial_hours integer;
BEGIN
  SELECT to_jsonb(s) - 'updated_by' INTO v_control
    FROM public.platform_control_settings s WHERE s.id = 'default';
  SELECT trial_duration_hours INTO v_trial_hours
    FROM public.platform_settings WHERE id = 'default';

  INSERT INTO public.platform_control_backups(snapshot, backup_type, created_by)
  VALUES (
    jsonb_build_object(
      'schema_version', 1,
      'created_at', now(),
      'trial_duration_hours', COALESCE(v_trial_hours, 24),
      'control_settings', COALESCE(v_control, '{}'::jsonb)
    ),
    CASE WHEN auth.uid() IS NULL THEN 'scheduled' ELSE 'manual' END,
    auth.uid()
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_create_config_backup() FROM PUBLIC, anon, authenticated;
