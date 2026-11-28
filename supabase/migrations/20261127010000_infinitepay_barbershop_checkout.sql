-- Checkout automático por barbearia com InfinitePay.
ALTER TABLE public.barbershops
  ADD COLUMN IF NOT EXISTS checkout_mode text NOT NULL DEFAULT 'whatsapp',
  ADD COLUMN IF NOT EXISTS infinitepay_handle text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'barbershops_checkout_mode_check'
      AND conrelid = 'public.barbershops'::regclass
  ) THEN
    ALTER TABLE public.barbershops
      ADD CONSTRAINT barbershops_checkout_mode_check
      CHECK (checkout_mode IN ('whatsapp', 'infinitepay'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.infinitepay_booking_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_nsu text NOT NULL UNIQUE,
  appointment_id uuid NOT NULL UNIQUE REFERENCES public.appointments(id) ON DELETE CASCADE,
  barbershop_id uuid NOT NULL REFERENCES public.barbershops(id) ON DELETE CASCADE,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 100),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'failed', 'canceled', 'refunded')),
  checkout_url text,
  invoice_slug text,
  transaction_nsu text,
  receipt_url text,
  provider_payload jsonb,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS infinitepay_booking_orders_shop_idx
  ON public.infinitepay_booking_orders(barbershop_id, created_at DESC);

ALTER TABLE public.infinitepay_booking_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.infinitepay_booking_orders FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.infinitepay_booking_orders TO service_role;

CREATE OR REPLACE FUNCTION public.financial_summary(p_from date, p_to date)
RETURNS TABLE(
  online_revenue numeric,
  external_revenue numeric,
  expenses numeric,
  product_cost numeric,
  costs numeric,
  total_revenue numeric,
  net_profit numeric
)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH shop AS (SELECT public.current_barbershop_id() AS id),
  online AS (
    SELECT COALESCE(SUM(a.valor),0) AS total
    FROM public.appointments a, shop
    WHERE a.barbershop_id = shop.id
      AND a.status IN ('pendente','confirmado','concluido')
      AND a.payment_received_at IS NOT NULL
      AND (a.payment_received_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_from AND p_to
  ),
  external AS (
    SELECT COALESCE(SUM(s.total),0) AS total
    FROM public.external_sales s, shop
    WHERE s.barbershop_id = shop.id
      AND s.status = 'finalizada'
      AND (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_from AND p_to
  ),
  expense AS (
    SELECT COALESCE(SUM(c.amount),0) AS total
    FROM public.business_costs c, shop
    WHERE c.barbershop_id = shop.id
      AND c.cost_date BETWEEN p_from AND p_to
  ),
  cogs AS (
    SELECT COALESCE(SUM(i.unit_cost_snapshot * i.quantity),0) AS total
    FROM public.external_sale_items i
    JOIN public.external_sales s ON s.id = i.sale_id
    CROSS JOIN shop
    WHERE s.barbershop_id = shop.id
      AND s.status = 'finalizada'
      AND i.product_id IS NOT NULL
      AND (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_from AND p_to
  )
  SELECT online.total, external.total, expense.total, cogs.total,
         expense.total + cogs.total,
         online.total + external.total,
         online.total + external.total - expense.total - cogs.total
  FROM online, external, expense, cogs;
$$;

REVOKE ALL ON FUNCTION public.financial_summary(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.financial_summary(date, date) TO authenticated;

NOTIFY pgrst, 'reload schema';
