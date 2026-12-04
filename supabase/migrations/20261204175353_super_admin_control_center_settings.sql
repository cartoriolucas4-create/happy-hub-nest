CREATE TABLE IF NOT EXISTS public.platform_control_settings (
  id text PRIMARY KEY DEFAULT 'default',
  subscription_plans jsonb NOT NULL DEFAULT '[]'::jsonb,
  notification_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  maintenance jsonb NOT NULL DEFAULT '{}'::jsonb,
  backup_enabled boolean NOT NULL DEFAULT true,
  backup_frequency text NOT NULL DEFAULT 'daily' CHECK (backup_frequency IN ('daily', 'weekly')),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.platform_control_settings (
  id, subscription_plans, notification_rules, maintenance, backup_enabled, backup_frequency
)
VALUES (
  'default',
  '[
    {"key":"mensal","name":"Mensal","price_cents":5999,"period_months":1,"active":true,"description":"Plano mensal","benefits":[]},
    {"key":"semestral","name":"Semestral","price_cents":23994,"period_months":6,"active":true,"description":"Plano semestral","benefits":[]},
    {"key":"anual","name":"Anual","price_cents":29999,"period_months":12,"active":true,"description":"Plano anual","benefits":[]}
  ]'::jsonb,
  '{
    "trial_welcome":{"enabled":true,"title":"Boas-vindas ao teste","message":"Olá, {{nome}}! Seu teste gratuito da Minha Barbearia já começou. Aproveite!"},
    "trial_3_days":{"enabled":true,"title":"Teste perto do fim","message":"Olá, {{nome}}! Seu período de teste termina em breve. Entre no painel para conhecer os recursos."},
    "trial_1_day":{"enabled":true,"title":"Último dia de teste","message":"Olá, {{nome}}! Seu teste termina amanhã. Não perca o acesso à sua barbearia."},
    "trial_expired":{"enabled":true,"title":"Teste encerrado","message":"Olá, {{nome}}! Seu período de teste terminou. Acesse sua conta para conhecer as opções de assinatura."}
  }'::jsonb,
  '{
    "notice_enabled":false,
    "notice_title":"Manutenção programada",
    "notice_message":"Teremos uma manutenção programada para melhorar a plataforma.",
    "scheduled_start":null,
    "scheduled_end":null
  }'::jsonb,
  true,
  'daily'
)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.platform_control_backups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot jsonb NOT NULL,
  backup_type text NOT NULL DEFAULT 'manual' CHECK (backup_type IN ('manual', 'scheduled')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.platform_control_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section text NOT NULL,
  action text NOT NULL,
  previous_value jsonb,
  new_value jsonb,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_control_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_control_backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_control_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.platform_control_settings FROM PUBLIC, anon;
REVOKE ALL ON public.platform_control_backups FROM PUBLIC, anon;
REVOKE ALL ON public.platform_control_audit FROM PUBLIC, anon;
GRANT SELECT ON public.platform_control_settings TO authenticated;
GRANT SELECT ON public.platform_control_backups TO authenticated;
GRANT SELECT ON public.platform_control_audit TO authenticated;

DROP POLICY IF EXISTS "Super admins read platform control settings" ON public.platform_control_settings;
CREATE POLICY "Super admins read platform control settings"
  ON public.platform_control_settings FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Super admins read platform config backups" ON public.platform_control_backups;
CREATE POLICY "Super admins read platform config backups"
  ON public.platform_control_backups FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Super admins read platform control audit" ON public.platform_control_audit;
CREATE POLICY "Super admins read platform control audit"
  ON public.platform_control_audit FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

CREATE OR REPLACE FUNCTION public.audit_platform_control_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF OLD.subscription_plans IS DISTINCT FROM NEW.subscription_plans THEN
    INSERT INTO public.platform_control_audit(section, action, previous_value, new_value, changed_by)
    VALUES ('plans', 'updated', OLD.subscription_plans, NEW.subscription_plans, NEW.updated_by);
  END IF;
  IF OLD.notification_rules IS DISTINCT FROM NEW.notification_rules THEN
    INSERT INTO public.platform_control_audit(section, action, previous_value, new_value, changed_by)
    VALUES ('notifications', 'updated', OLD.notification_rules, NEW.notification_rules, NEW.updated_by);
  END IF;
  IF OLD.maintenance IS DISTINCT FROM NEW.maintenance THEN
    INSERT INTO public.platform_control_audit(section, action, previous_value, new_value, changed_by)
    VALUES ('maintenance', 'updated', OLD.maintenance, NEW.maintenance, NEW.updated_by);
  END IF;
  IF OLD.backup_enabled IS DISTINCT FROM NEW.backup_enabled
     OR OLD.backup_frequency IS DISTINCT FROM NEW.backup_frequency THEN
    INSERT INTO public.platform_control_audit(section, action, previous_value, new_value, changed_by)
    VALUES (
      'backup',
      'schedule_updated',
      jsonb_build_object('enabled', OLD.backup_enabled, 'frequency', OLD.backup_frequency),
      jsonb_build_object('enabled', NEW.backup_enabled, 'frequency', NEW.backup_frequency),
      NEW.updated_by
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_platform_control_settings() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS audit_platform_control_settings ON public.platform_control_settings;
CREATE TRIGGER audit_platform_control_settings
  AFTER UPDATE ON public.platform_control_settings
  FOR EACH ROW EXECUTE FUNCTION public.audit_platform_control_settings();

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
    'manual',
    auth.uid()
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_create_config_backup() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sa_create_config_backup()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public.sa_require();
  RETURN public.platform_create_config_backup();
END;
$$;
REVOKE ALL ON FUNCTION public.sa_create_config_backup() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sa_create_config_backup() TO authenticated;

CREATE OR REPLACE FUNCTION public.sa_save_platform_control_settings(
  p_subscription_plans jsonb,
  p_notification_rules jsonb,
  p_maintenance jsonb,
  p_backup_enabled boolean,
  p_backup_frequency text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_me uuid := public.sa_require();
BEGIN
  IF jsonb_typeof(p_subscription_plans) <> 'array' OR jsonb_array_length(p_subscription_plans) <> 3 THEN
    RAISE EXCEPTION 'O catálogo precisa conter os três planos existentes';
  END IF;
  IF jsonb_typeof(p_notification_rules) <> 'object' OR jsonb_typeof(p_maintenance) <> 'object' THEN
    RAISE EXCEPTION 'Configuração inválida';
  END IF;
  IF p_backup_frequency NOT IN ('daily', 'weekly') THEN
    RAISE EXCEPTION 'Frequência de backup inválida';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_subscription_plans) p
     WHERE COALESCE(p->>'key','') NOT IN ('mensal','semestral','anual')
        OR COALESCE((p->>'price_cents')::integer,0) < 1
        OR COALESCE((p->>'period_months')::integer,0) < 1
        OR jsonb_typeof(p->'benefits') <> 'array'
  ) THEN
    RAISE EXCEPTION 'Um dos planos contém dados inválidos';
  END IF;

  UPDATE public.platform_control_settings
     SET subscription_plans = p_subscription_plans,
         notification_rules = p_notification_rules,
         maintenance = p_maintenance,
         backup_enabled = p_backup_enabled,
         backup_frequency = p_backup_frequency,
         updated_by = v_me,
         updated_at = now()
   WHERE id = 'default';
  IF NOT FOUND THEN RAISE EXCEPTION 'Configurações da plataforma não encontradas'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.sa_save_platform_control_settings(jsonb,jsonb,jsonb,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sa_save_platform_control_settings(jsonb,jsonb,jsonb,boolean,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.sa_restore_config_backup(p_backup_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_me uuid := public.sa_require();
  v_snapshot jsonb;
  v_control jsonb;
BEGIN
  SELECT snapshot INTO v_snapshot FROM public.platform_control_backups WHERE id = p_backup_id;
  IF v_snapshot IS NULL THEN RAISE EXCEPTION 'Backup não encontrado'; END IF;
  v_control := v_snapshot->'control_settings';
  IF v_control IS NULL OR jsonb_typeof(v_control) <> 'object' THEN
    RAISE EXCEPTION 'Este backup não contém configurações restauráveis';
  END IF;

  UPDATE public.platform_settings
     SET trial_duration_hours = GREATEST(1, LEAST(8760, COALESCE((v_snapshot->>'trial_duration_hours')::integer, 24))),
         updated_at = now()
   WHERE id = 'default';

  UPDATE public.platform_control_settings
     SET subscription_plans = COALESCE(v_control->'subscription_plans', subscription_plans),
         notification_rules = COALESCE(v_control->'notification_rules', notification_rules),
         maintenance = COALESCE(v_control->'maintenance', maintenance),
         backup_enabled = COALESCE((v_control->>'backup_enabled')::boolean, backup_enabled),
         backup_frequency = COALESCE(v_control->>'backup_frequency', backup_frequency),
         updated_by = v_me,
         updated_at = now()
   WHERE id = 'default';

  INSERT INTO public.platform_control_audit(section, action, previous_value, new_value, changed_by)
  VALUES ('backup', 'restored', jsonb_build_object('backup_id', p_backup_id), v_snapshot, v_me);
END;
$$;
REVOKE ALL ON FUNCTION public.sa_restore_config_backup(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sa_restore_config_backup(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.sync_platform_config_backup_schedule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'cron'
AS $$
BEGIN
  PERFORM cron.unschedule('platform-config-backup');
  IF NEW.backup_enabled THEN
    PERFORM cron.schedule(
      'platform-config-backup',
      CASE WHEN NEW.backup_frequency = 'weekly' THEN '0 6 * * 1' ELSE '0 6 * * *' END,
      'SELECT public.platform_create_config_backup();'
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_platform_config_backup_schedule() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sync_platform_config_backup_schedule ON public.platform_control_settings;
CREATE TRIGGER sync_platform_config_backup_schedule
  AFTER INSERT OR UPDATE OF backup_enabled, backup_frequency ON public.platform_control_settings
  FOR EACH ROW EXECUTE FUNCTION public.sync_platform_config_backup_schedule();

DO $$
BEGIN
  PERFORM cron.schedule('platform-config-backup', '0 6 * * *', 'SELECT public.platform_create_config_backup();');
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Não foi possível registrar o backup agendado: %', SQLERRM;
END;
$$;
