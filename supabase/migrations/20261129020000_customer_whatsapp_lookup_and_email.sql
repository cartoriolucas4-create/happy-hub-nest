CREATE OR REPLACE FUNCTION public.criar_agendamento_publico_multiplos(
  p_slug text, p_service_ids uuid[], p_barber_id uuid, p_data date,
  p_hora time without time zone, p_nome text, p_telefone text,
  p_observacao text DEFAULT NULL::text,
  p_payment_method_id uuid DEFAULT NULL::uuid,
  p_email text DEFAULT NULL::text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_shop UUID; v_barber UUID; v_customer UUID; v_id UUID;
  v_dur INT; v_valor NUMERIC(10,2); v_end TIME;
  v_pm_id UUID; v_pm_nome TEXT; v_service_id UUID; v_ordem INT := 1;
BEGIN
  IF COALESCE(array_length(p_service_ids, 1), 0) < 1 THEN RAISE EXCEPTION 'Selecione pelo menos um serviço.'; END IF;
  IF COALESCE(trim(p_nome), '') = '' OR COALESCE(trim(p_telefone), '') = '' THEN RAISE EXCEPTION 'Nome e telefone são obrigatórios.'; END IF;
  SELECT id INTO v_shop FROM public.barbershops WHERE lower(trim(slug)) = lower(trim(p_slug));
  IF v_shop IS NULL THEN RAISE EXCEPTION 'Barbearia não encontrada.'; END IF;
  IF NOT public.barbearia_operacional(v_shop) THEN RAISE EXCEPTION 'Esta barbearia ainda está em configuração e não recebe agendamentos no momento.'; END IF;
  SELECT COALESCE(SUM(s.duracao_minutos), 0)::INT, COALESCE(SUM(s.preco), 0)::NUMERIC(10,2) INTO v_dur, v_valor
  FROM public.services s WHERE s.id = ANY(p_service_ids) AND s.barbershop_id = v_shop AND s.ativo = true;
  IF v_dur <= 0 OR (SELECT COUNT(*) FROM public.services s WHERE s.id = ANY(p_service_ids) AND s.barbershop_id = v_shop AND s.ativo = true) <> array_length(p_service_ids, 1) THEN RAISE EXCEPTION 'Um ou mais serviços selecionados estão indisponíveis.'; END IF;
  IF p_payment_method_id IS NOT NULL THEN
    SELECT id, name INTO v_pm_id, v_pm_nome FROM public.payment_methods WHERE id = p_payment_method_id AND barbershop_id = v_shop AND active;
    IF v_pm_id IS NULL THEN RAISE EXCEPTION 'Método de pagamento inválido para esta barbearia.'; END IF;
  END IF;
  v_end := p_hora + make_interval(mins => v_dur);
  SELECT h.barber_id INTO v_barber FROM public.horarios_disponiveis_multiplos(p_slug, p_service_ids, p_barber_id, p_data) h WHERE h.hora = p_hora LIMIT 1;
  IF v_barber IS NULL THEN RAISE EXCEPTION 'Esse horário acabou de ser reservado. Escolha outro horário.'; END IF;
  INSERT INTO public.customers (barbershop_id, nome, telefone, email)
  VALUES (v_shop, trim(p_nome), trim(p_telefone), nullif(trim(COALESCE(p_email,'')), ''))
  ON CONFLICT (barbershop_id, telefone) DO UPDATE SET nome = EXCLUDED.nome, email = COALESCE(EXCLUDED.email, customers.email)
  RETURNING id INTO v_customer;
  INSERT INTO public.appointments (barbershop_id, customer_id, barber_id, service_id, cliente_nome, cliente_telefone, data, hora_inicio, hora_fim, valor, status, observacao, payment_method_id, payment_method_nome)
  VALUES (v_shop, v_customer, v_barber, p_service_ids[1], trim(p_nome), trim(p_telefone), p_data, p_hora, v_end, v_valor, 'pendente', nullif(trim(COALESCE(p_observacao, '')), ''), v_pm_id, v_pm_nome)
  RETURNING id INTO v_id;
  FOREACH v_service_id IN ARRAY p_service_ids LOOP
    INSERT INTO public.appointment_services (appointment_id, service_id, ordem) VALUES (v_id, v_service_id, v_ordem);
    v_ordem := v_ordem + 1;
  END LOOP;
  RETURN v_id;
EXCEPTION WHEN exclusion_violation THEN RAISE EXCEPTION 'Esse horário acabou de ser reservado. Escolha outro horário.';
END;
$function$;

CREATE OR REPLACE FUNCTION public.buscar_cliente_agendamento(p_slug text, p_telefone text)
RETURNS TABLE(nome text, email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $function$
  SELECT c.nome, c.email FROM public.customers c
  JOIN public.barbershops b ON b.id = c.barbershop_id
  WHERE lower(trim(b.slug)) = lower(trim(p_slug))
    AND regexp_replace(c.telefone, E'[^0-9]', '', 'g') = regexp_replace(p_telefone, E'[^0-9]', '', 'g')
  LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION public.buscar_cliente_agendamento(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.buscar_cliente_agendamento(text,text) TO anon, authenticated;
