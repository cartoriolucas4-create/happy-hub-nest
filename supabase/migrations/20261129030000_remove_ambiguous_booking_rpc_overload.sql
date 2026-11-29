-- Remove the legacy 9-argument overload so PostgREST can resolve
-- public booking calls consistently to the email-aware function.
DROP FUNCTION IF EXISTS public.criar_agendamento_publico_multiplos(
  text, uuid[], uuid, date, time without time zone, text, text, text, uuid
);
NOTIFY pgrst, 'reload schema';
