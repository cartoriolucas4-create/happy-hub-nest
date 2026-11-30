-- Reconcile historical confirmed appointments that were created before a barber's
-- commission rule was configured. Existing entries are never changed or deleted.
CREATE OR REPLACE FUNCTION public.sync_missing_appointment_commissions(p_barber_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted integer := 0;
BEGIN
  WITH eligible AS (
    SELECT
      a.id AS appointment_id,
      a.barbershop_id,
      a.barber_id,
      s.id AS service_id,
      a.data AS competencia,
      COALESCE(s.nome, 'Serviço') AS descricao,
      COALESCE(s.preco, a.valor, 0)::numeric(10,2) AS base_amount,
      rule.commission_type,
      rule.commission_value
    FROM public.appointments a
    JOIN public.services s
      ON s.id = a.service_id
     AND s.barbershop_id = a.barbershop_id
    JOIN LATERAL (
      SELECT r.commission_type, r.commission_value
      FROM public.barber_commission_rules r
      WHERE r.barber_id = a.barber_id
        AND r.barbershop_id = a.barbershop_id
        AND r.active = true
        AND (r.service_id = a.service_id OR r.service_id IS NULL)
      ORDER BY CASE WHEN r.service_id = a.service_id THEN 0 ELSE 1 END
      LIMIT 1
    ) rule ON true
    WHERE a.status IN ('confirmado', 'concluido')
      AND a.barber_id IS NOT NULL
      AND a.service_id IS NOT NULL
      AND (p_barber_id IS NULL OR a.barber_id = p_barber_id)
  ),
  inserted AS (
    INSERT INTO public.commission_entries (
      barbershop_id, barber_id, service_id, appointment_id, source_type,
      competencia, descricao, base_amount, commission_type, commission_value,
      commission_amount, status
    )
    SELECT
      e.barbershop_id,
      e.barber_id,
      e.service_id,
      e.appointment_id,
      'agendamento',
      e.competencia,
      e.descricao,
      e.base_amount,
      e.commission_type,
      e.commission_value,
      GREATEST(
        CASE
          WHEN e.commission_type = 'percentual'
            THEN ROUND(e.base_amount * e.commission_value / 100, 2)
          ELSE e.commission_value
        END,
        0
      ),
      'pendente'
    FROM eligible e
    ON CONFLICT (appointment_id, service_id) WHERE source_type = 'agendamento'
    DO NOTHING
    RETURNING id
  )
  SELECT COUNT(*)::integer INTO v_inserted FROM inserted;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_missing_appointment_commissions(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_commissions_after_rule_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.active = true THEN
    PERFORM public.sync_missing_appointment_commissions(NEW.barber_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_commissions_after_rule_change ON public.barber_commission_rules;
CREATE TRIGGER trg_sync_commissions_after_rule_change
AFTER INSERT OR UPDATE OF barber_id, service_id, commission_type, commission_value, active
ON public.barber_commission_rules
FOR EACH ROW
EXECUTE FUNCTION public.sync_commissions_after_rule_change();

-- One-time, idempotent reconciliation for appointments already in the system.
SELECT public.sync_missing_appointment_commissions(NULL);

NOTIFY pgrst, 'reload schema';
