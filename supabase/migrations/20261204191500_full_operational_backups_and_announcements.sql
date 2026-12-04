-- Complete snapshot of all operational data in the public schema.
CREATE TABLE IF NOT EXISTS public.platform_full_backups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot jsonb NOT NULL,
  table_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  backup_type text NOT NULL DEFAULT 'manual' CHECK (backup_type IN ('manual','scheduled')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_full_backups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_full_backups FROM PUBLIC, anon;
GRANT SELECT ON public.platform_full_backups TO authenticated;
DROP POLICY IF EXISTS "Super admins read full backups" ON public.platform_full_backups;
CREATE POLICY "Super admins read full backups" ON public.platform_full_backups
  FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));

CREATE OR REPLACE FUNCTION public.platform_create_full_backup_internal(p_type text DEFAULT 'scheduled')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_id uuid; v_snapshot jsonb := '{}'::jsonb; v_counts jsonb := '{}'::jsonb; r record; v_rows jsonb; v_count bigint;
BEGIN
  IF p_type NOT IN ('manual','scheduled') THEN RAISE EXCEPTION 'Tipo de backup inválido'; END IF;
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname <> 'platform_full_backups' ORDER BY c.relname
  LOOP
    EXECUTE format('SELECT COALESCE(jsonb_agg(to_jsonb(t)), ''[]''::jsonb), count(*) FROM public.%I t',r.relname) INTO v_rows,v_count;
    v_snapshot := v_snapshot || jsonb_build_object(r.relname,COALESCE(v_rows,'[]'::jsonb));
    v_counts := v_counts || jsonb_build_object(r.relname,v_count);
  END LOOP;
  v_snapshot := jsonb_build_object('format','minha-barbearia-full-backup','version',2,'created_at',now(),
    'includes','all public schema tables except the full-backup archive table','tables',v_snapshot);
  INSERT INTO public.platform_full_backups(snapshot,table_counts,backup_type,created_by)
  VALUES(v_snapshot,v_counts,p_type,CASE WHEN p_type='manual' THEN auth.uid() ELSE NULL END) RETURNING id INTO v_id;
  DELETE FROM public.platform_full_backups WHERE id IN
    (SELECT id FROM public.platform_full_backups ORDER BY created_at DESC OFFSET 30);
  RETURN v_id;
END; $$;
REVOKE ALL ON FUNCTION public.platform_create_full_backup_internal(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sa_create_full_backup()
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN PERFORM public.sa_require(); RETURN public.platform_create_full_backup_internal('manual'); END; $$;
REVOKE ALL ON FUNCTION public.sa_create_full_backup() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sa_create_full_backup() TO authenticated;

CREATE OR REPLACE FUNCTION public.sync_platform_config_backup_schedule()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','cron' AS $$
BEGIN
  PERFORM cron.unschedule('platform-config-backup');
  IF NEW.backup_enabled THEN
    PERFORM cron.schedule('platform-config-backup',
      CASE WHEN NEW.backup_frequency='weekly' THEN '0 6 * * 1' ELSE '0 6 * * *' END,
      'SELECT public.platform_create_full_backup_internal(''scheduled'');');
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.sync_platform_config_backup_schedule() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  PERFORM cron.unschedule('platform-config-backup');
  IF EXISTS(SELECT 1 FROM public.platform_control_settings WHERE id='default' AND backup_enabled) THEN
    PERFORM cron.schedule('platform-config-backup',
      CASE WHEN (SELECT backup_frequency FROM public.platform_control_settings WHERE id='default')='weekly' THEN '0 6 * * 1' ELSE '0 6 * * *' END,
      'SELECT public.platform_create_full_backup_internal(''scheduled'');');
  END IF;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Não foi possível atualizar o agendamento: %',SQLERRM; END $$;
