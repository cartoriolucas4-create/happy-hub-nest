-- Allow barbershop owners to read only the InfinitePay identifiers needed
-- to display payment transaction IDs beside their own appointments.
-- The row policy scopes access to the active barbershop owned by auth.uid()
-- through current_barbershop_id(); sensitive checkout/provider columns remain private.

GRANT SELECT (appointment_id, transaction_nsu, status)
ON TABLE public.infinitepay_booking_orders
TO authenticated;

DROP POLICY IF EXISTS "tenant read own InfinitePay booking identifiers"
ON public.infinitepay_booking_orders;

CREATE POLICY "tenant read own InfinitePay booking identifiers"
ON public.infinitepay_booking_orders
FOR SELECT
TO authenticated
USING (barbershop_id = public.current_barbershop_id());

NOTIFY pgrst, 'reload schema';
