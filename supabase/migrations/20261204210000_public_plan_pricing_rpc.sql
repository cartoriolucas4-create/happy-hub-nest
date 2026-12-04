-- Admin-managed promotional prices and referral program controls.
CREATE OR REPLACE FUNCTION public.get_public_subscription_plans()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'key',p->>'key','name',p->>'name','price_cents',(p->>'price_cents')::int,
    'original_price_cents',COALESCE((p->>'original_price_cents')::int,(p->>'price_cents')::int),
    'period_months',COALESCE((p->>'period_months')::int,1),'active',COALESCE((p->>'active')::boolean,true),
    'description',p->>'description','benefits',COALESCE(p->'benefits','[]'::jsonb)
  ) ORDER BY CASE p->>'key' WHEN 'mensal' THEN 1 WHEN 'semestral' THEN 2 WHEN 'anual' THEN 3 ELSE 4 END),'[]'::jsonb)
  FROM public.platform_control_settings s CROSS JOIN LATERAL jsonb_array_elements(s.subscription_plans) p
  WHERE s.id='default'
$$;
REVOKE ALL ON FUNCTION public.get_public_subscription_plans() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_subscription_plans() TO anon,authenticated;

