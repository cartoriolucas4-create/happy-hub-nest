ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS trial_duration_hours integer NOT NULL DEFAULT 24;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'platform_settings_trial_duration_hours_check'
       AND conrelid = 'public.platform_settings'::regclass
  ) THEN
    ALTER TABLE public.platform_settings
      ADD CONSTRAINT platform_settings_trial_duration_hours_check
      CHECK (trial_duration_hours BETWEEN 1 AND 8760);
  END IF;
END;
$$;

UPDATE public.platform_settings
   SET trial_duration_hours = 24
 WHERE id = 'default'
   AND trial_duration_hours IS NULL;

CREATE TABLE IF NOT EXISTS public.platform_settings_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key text NOT NULL,
  previous_value integer NOT NULL,
  new_value integer NOT NULL,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_settings_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_settings_history FROM PUBLIC, anon;
GRANT SELECT ON public.platform_settings_history TO authenticated;

DROP POLICY IF EXISTS "Super admins can read trial settings history" ON public.platform_settings_history;
CREATE POLICY "Super admins can read trial settings history"
  ON public.platform_settings_history
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

CREATE OR REPLACE FUNCTION public.log_trial_duration_setting_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.trial_duration_hours IS DISTINCT FROM OLD.trial_duration_hours THEN
    INSERT INTO public.platform_settings_history (
      setting_key, previous_value, new_value, changed_by
    ) VALUES (
      'trial_duration_hours',
      OLD.trial_duration_hours,
      NEW.trial_duration_hours,
      auth.uid()
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_trial_duration_setting_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS log_trial_duration_setting_change ON public.platform_settings;
CREATE TRIGGER log_trial_duration_setting_change
  AFTER UPDATE OF trial_duration_hours ON public.platform_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.log_trial_duration_setting_change();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_trial_hours integer;
  v_trial_label text;
  v_trial_expires timestamptz;
BEGIN
  SELECT s.trial_duration_hours
    INTO v_trial_hours
    FROM public.platform_settings s
   WHERE s.id = 'default';

  v_trial_hours := LEAST(GREATEST(COALESCE(v_trial_hours, 24), 1), 8760);
  v_trial_expires := now() + make_interval(hours => v_trial_hours);
  v_trial_label := CASE
    WHEN v_trial_hours % 24 = 0 THEN (v_trial_hours / 24)::text || ' dias'
    ELSE v_trial_hours::text || ' horas'
  END;

  INSERT INTO public.profiles (id, nome, email, telefone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nome', ''),
    NEW.email,
    NEW.raw_user_meta_data->>'telefone'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'barbershop_admin')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.access_licenses (user_id, status, access_type, trial_started_at, trial_expires_at)
  VALUES (NEW.id, 'trial', 'trial', now(), v_trial_expires)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.access_history (user_id, acao, novo_prazo, novo_vencimento, observacao)
  VALUES (NEW.id, 'TRIAL_STARTED', v_trial_label, v_trial_expires, 'Teste gratuito automatico');

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sa_configurar_teste_cliente(
  p_user_id uuid,
  p_quantidade integer,
  p_unidade text,
  p_observacao text DEFAULT NULL
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_me uuid := public.sa_require();
  v_lic public.access_licenses;
  v_interval interval;
  v_novo timestamptz;
  v_label text;
BEGIN
  PERFORM public.sa_assert_not_super_admin(p_user_id);

  IF p_quantidade IS NULL OR p_quantidade <= 0 THEN
    RAISE EXCEPTION 'Informe uma duração maior que zero';
  END IF;

  v_interval := CASE lower(trim(p_unidade))
    WHEN 'horas' THEN make_interval(hours => p_quantidade)
    WHEN 'dias' THEN make_interval(days => p_quantidade)
    ELSE NULL
  END;

  IF v_interval IS NULL THEN
    RAISE EXCEPTION 'Unidade inválida. Use horas ou dias';
  END IF;

  SELECT *
    INTO v_lic
    FROM public.access_licenses
   WHERE user_id = p_user_id
   FOR UPDATE;

  IF v_lic.user_id IS NULL THEN
    RAISE EXCEPTION 'Cliente não encontrado';
  END IF;

  IF v_lic.access_type <> 'trial' OR v_lic.access_expires_at IS NOT NULL THEN
    RAISE EXCEPTION 'A configuração individual só está disponível para clientes em período de teste';
  END IF;

  v_novo := now() + v_interval;
  v_label := p_quantidade::text || ' ' || lower(trim(p_unidade));

  UPDATE public.access_licenses
     SET trial_started_at = now(),
         trial_expires_at = v_novo,
         status = CASE
           WHEN status IN ('blocked', 'suspended') THEN status
           ELSE 'trial'::public.license_status
         END,
         observacao = COALESCE(p_observacao, observacao)
   WHERE user_id = p_user_id;

  INSERT INTO public.access_history (
    user_id, barbershop_id, super_admin_id, acao,
    prazo_anterior, novo_prazo, vencimento_anterior, novo_vencimento, observacao
  ) VALUES (
    p_user_id, v_lic.barbershop_id, v_me, 'TRIAL_DURATION_CHANGED',
    'Prazo anterior', v_label, v_lic.trial_expires_at, v_novo, p_observacao
  );

  RETURN v_novo;
END;
$$;

REVOKE ALL ON FUNCTION public.sa_configurar_teste_cliente(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sa_configurar_teste_cliente(uuid, integer, text, text) TO authenticated;
