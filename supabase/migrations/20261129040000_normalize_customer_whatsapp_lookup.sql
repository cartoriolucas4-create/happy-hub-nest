CREATE OR REPLACE FUNCTION public.buscar_cliente_agendamento(p_slug text, p_telefone text)
RETURNS TABLE(nome text, email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $function$
  WITH input_phone AS (
    SELECT CASE
      WHEN length(regexp_replace(p_telefone, '[^0-9]', '', 'g')) IN (12, 13)
       AND left(regexp_replace(p_telefone, '[^0-9]', '', 'g'), 2) = '55'
      THEN substring(regexp_replace(p_telefone, '[^0-9]', '', 'g') FROM 3)
      ELSE regexp_replace(p_telefone, '[^0-9]', '', 'g')
    END AS digits
  )
  SELECT c.nome, c.email
  FROM public.customers c
  JOIN public.barbershops b ON b.id = c.barbershop_id
  CROSS JOIN input_phone p
  WHERE lower(trim(b.slug)) = lower(trim(p_slug))
    AND CASE
      WHEN length(regexp_replace(c.telefone, '[^0-9]', '', 'g')) IN (12, 13)
       AND left(regexp_replace(c.telefone, '[^0-9]', '', 'g'), 2) = '55'
      THEN substring(regexp_replace(c.telefone, '[^0-9]', '', 'g') FROM 3)
      ELSE regexp_replace(c.telefone, '[^0-9]', '', 'g')
    END = p.digits
  LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION public.buscar_cliente_agendamento(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.buscar_cliente_agendamento(text,text) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';