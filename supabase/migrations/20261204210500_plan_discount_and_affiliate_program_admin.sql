-- Managed promotional prices and a Super Admin view of the existing barber affiliate program.
UPDATE public.platform_control_settings
SET subscription_plans = (
 SELECT jsonb_agg(
  CASE WHEN p->>'key'='mensal' THEN p || jsonb_build_object('original_price_cents',COALESCE((p->>'original_price_cents')::int,7990))
       WHEN p->>'key'='semestral' THEN p || jsonb_build_object('original_price_cents',COALESCE((p->>'original_price_cents')::int,47940))
       WHEN p->>'key'='anual' THEN p || jsonb_build_object('original_price_cents',COALESCE((p->>'original_price_cents')::int,95880))
       ELSE p || jsonb_build_object('original_price_cents',COALESCE((p->>'original_price_cents')::int,(p->>'price_cents')::int)) END
  ORDER BY ord)
 FROM jsonb_array_elements(subscription_plans) WITH ORDINALITY x(p,ord)
) WHERE id='default';

CREATE TABLE IF NOT EXISTS public.affiliate_program_settings (
 id text PRIMARY KEY DEFAULT 'default' CHECK(id='default'),
 enabled boolean NOT NULL DEFAULT true,
 eligible_plan text NOT NULL DEFAULT 'anual' CHECK(eligible_plan='anual'),
 reward_cents integer NOT NULL DEFAULT 10000 CHECK(reward_cents=10000),
 updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.affiliate_program_settings(id,enabled,eligible_plan,reward_cents)
VALUES('default',true,'anual',10000) ON CONFLICT(id) DO NOTHING;
ALTER TABLE public.affiliate_program_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.affiliate_program_settings FROM PUBLIC,anon;
GRANT SELECT ON public.affiliate_program_settings TO authenticated;
DROP POLICY IF EXISTS "Super admins manage affiliate program settings" ON public.affiliate_program_settings;
CREATE POLICY "Super admins manage affiliate program settings" ON public.affiliate_program_settings
 FOR ALL TO authenticated USING(public.has_role((select auth.uid()),'super_admin'))
 WITH CHECK(public.has_role((select auth.uid()),'super_admin'));

CREATE OR REPLACE FUNCTION public.sa_save_affiliate_program_settings(p_enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_me uuid:=public.sa_require(); v_old jsonb;
BEGIN
 SELECT to_jsonb(s) INTO v_old FROM public.affiliate_program_settings s WHERE id='default' FOR UPDATE;
 INSERT INTO public.affiliate_program_settings(id,enabled,eligible_plan,reward_cents,updated_by,updated_at)
 VALUES('default',p_enabled,'anual',10000,v_me,now())
 ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled,updated_by=v_me,updated_at=now();
 INSERT INTO public.platform_control_audit(section,action,previous_value,new_value,changed_by)
 VALUES('indications','program_settings_updated',COALESCE(v_old,'{}'::jsonb),
 jsonb_build_object('enabled',p_enabled,'eligible_plan','anual','reward_cents',10000),v_me);
END; $$;
REVOKE ALL ON FUNCTION public.sa_save_affiliate_program_settings(boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sa_save_affiliate_program_settings(boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.sa_affiliate_dashboard()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_me uuid:=public.sa_require(); v_result jsonb;
BEGIN
 SELECT jsonb_build_object(
 'settings',(SELECT jsonb_build_object('enabled',enabled,'eligible_plan',eligible_plan,'reward_cents',reward_cents) FROM public.affiliate_program_settings WHERE id='default'),
 'summary',jsonb_build_object(
  'affiliates_total',(SELECT count(*) FROM public.affiliate_profiles),
  'affiliates_active',(SELECT count(*) FROM public.affiliate_profiles WHERE active),
  'referrals_total',(SELECT count(*) FROM public.affiliate_referrals),
  'referrals_confirmed',(SELECT count(*) FROM public.affiliate_referrals WHERE status='confirmed'),
  'referrals_reversed',(SELECT count(*) FROM public.affiliate_referrals WHERE status='reversed'),
  'rewards_total',(SELECT count(*) FROM public.affiliate_rewards),
  'reward_value_cents',(SELECT COALESCE(sum(reward_cents),0) FROM public.affiliate_referrals WHERE status='confirmed' AND consumed_at IS NULL)),
 'ranking',COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.confirmed_count DESC,q.referrer_name) FROM (
  SELECT ap.id,ap.referral_code,ap.active,ap.created_at,bs.nome AS barbershop_name,
   COALESCE(pr.nome,bs.responsavel,bs.nome,'Responsável') AS referrer_name,
   count(ar.id)::int AS referrals_total,count(ar.id) FILTER(WHERE ar.status='confirmed')::int AS confirmed_count,
   count(ar.id) FILTER(WHERE ar.status='reversed')::int AS reversed_count,
   COALESCE(sum(ar.reward_cents) FILTER(WHERE ar.status='confirmed' AND ar.consumed_at IS NULL),0)::bigint AS available_reward_cents
  FROM public.affiliate_profiles ap LEFT JOIN public.barbershops bs ON bs.id=ap.barbershop_id
  LEFT JOIN public.profiles pr ON pr.id=ap.owner_id LEFT JOIN public.affiliate_referrals ar ON ar.affiliate_profile_id=ap.id
  GROUP BY ap.id,ap.referral_code,ap.active,ap.created_at,bs.nome,bs.responsavel,pr.nome
 ) q),'[]'::jsonb),
 'recent',COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC) FROM (
  SELECT ar.id,ar.order_nsu,ar.order_kind,ar.status,ar.reward_cents,ar.paid_at,ar.created_at,ar.consumed_at,
   ap.referral_code,COALESCE(refp.nome,refshop.responsavel,refshop.nome,'Responsável indicador') AS referrer_name,
   refshop.nome AS referrer_barbershop,
   COALESCE(indp.nome,indshop.responsavel,indshop.nome,'Cadastro indicado') AS referred_name,indshop.nome AS referred_barbershop
  FROM public.affiliate_referrals ar JOIN public.affiliate_profiles ap ON ap.id=ar.affiliate_profile_id
  LEFT JOIN public.barbershops refshop ON refshop.id=ap.barbershop_id LEFT JOIN public.profiles refp ON refp.id=ap.owner_id
  LEFT JOIN public.profiles indp ON indp.id=ar.referred_user_id LEFT JOIN public.barbershops indshop ON indshop.id=ar.referred_barbershop_id
  ORDER BY ar.created_at DESC LIMIT 200
 ) q),'[]'::jsonb),
 'rewards',COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.granted_at DESC) FROM (
  SELECT r.id,r.referrals_used,r.annual_price_cents,r.granted_at,r.access_expires_at,ap.referral_code,
   COALESCE(pr.nome,bs.responsavel,bs.nome,'Responsável') AS referrer_name,bs.nome AS barbershop_name
  FROM public.affiliate_rewards r JOIN public.affiliate_profiles ap ON ap.id=r.affiliate_profile_id
  LEFT JOIN public.profiles pr ON pr.id=ap.owner_id LEFT JOIN public.barbershops bs ON bs.id=ap.barbershop_id
  ORDER BY r.granted_at DESC LIMIT 100
 ) q),'[]'::jsonb)
 ) INTO v_result;
 RETURN v_result;
END; $$;
REVOKE ALL ON FUNCTION public.sa_affiliate_dashboard() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sa_affiliate_dashboard() TO authenticated;

CREATE OR REPLACE FUNCTION public.register_paid_affiliate_referral(p_order_nsu text,p_order_kind text,p_referred_user_id uuid DEFAULT NULL,p_referred_barbershop_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_code text;v_status text;v_user uuid;v_shop uuid;v_plan text;v_profile public.affiliate_profiles%rowtype;v_reward integer;
BEGIN
 SELECT reward_cents INTO v_reward FROM public.affiliate_program_settings WHERE id='default' AND enabled=true;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',true,'ignored',true,'reason','program_disabled'); END IF;
 IF p_order_kind='subscription' THEN
  SELECT affiliate_code,status,user_id,barbershop_id,plan INTO v_code,v_status,v_user,v_shop,v_plan FROM public.subscription_orders WHERE order_nsu=p_order_nsu;
 ELSIF p_order_kind='public' THEN
  SELECT affiliate_code,status,claimed_by,barbershop_id,plan INTO v_code,v_status,v_user,v_shop,v_plan FROM public.public_subscription_checkouts WHERE order_nsu=p_order_nsu;
 ELSE RETURN jsonb_build_object('ok',false,'reason','invalid_order_kind'); END IF;
 IF v_status IS DISTINCT FROM 'paid' AND v_status IS DISTINCT FROM 'claimed' THEN RETURN jsonb_build_object('ok',false,'reason','payment_not_confirmed'); END IF;
 IF v_plan IS DISTINCT FROM 'anual' THEN RETURN jsonb_build_object('ok',true,'ignored',true,'reason','plan_not_eligible'); END IF;
 IF COALESCE(v_code,'')='' THEN RETURN jsonb_build_object('ok',true,'ignored',true); END IF;
 SELECT * INTO v_profile FROM public.affiliate_profiles WHERE referral_code=upper(v_code) AND active=true;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',true,'ignored',true,'reason','invalid_affiliate_code'); END IF;
 IF v_profile.owner_id=COALESCE(p_referred_user_id,v_user) THEN RETURN jsonb_build_object('ok',true,'ignored',true,'reason','self_referral'); END IF;
 INSERT INTO public.affiliate_referrals(affiliate_profile_id,referred_user_id,referred_barbershop_id,order_nsu,order_kind,status,reward_cents)
 VALUES(v_profile.id,COALESCE(p_referred_user_id,v_user),COALESCE(p_referred_barbershop_id,v_shop),p_order_nsu,p_order_kind,'confirmed',v_reward)
 ON CONFLICT(order_nsu) DO NOTHING;
 RETURN jsonb_build_object('ok',true);
END; $$;
REVOKE ALL ON FUNCTION public.register_paid_affiliate_referral(text,text,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.register_paid_affiliate_referral(text,text,uuid,uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.claim_affiliate_annual_reward()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_profile public.affiliate_profiles%rowtype;v_license public.access_licenses%rowtype;v_shop public.barbershops%rowtype;
 v_total integer;v_used integer;v_price integer;v_start timestamptz;v_end timestamptz;v_order text:='AFF-'||replace(gen_random_uuid()::text,'-','');
BEGIN
 IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','not_authenticated'); END IF;
 SELECT * INTO v_profile FROM public.affiliate_profiles WHERE owner_id=auth.uid() AND active=true FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','affiliate_not_found'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.affiliate_program_settings WHERE id='default' AND enabled=true) THEN RETURN jsonb_build_object('ok',false,'reason','program_disabled'); END IF;
 SELECT COALESCE((p->>'price_cents')::int,29999) INTO v_price FROM public.platform_control_settings s
 CROSS JOIN LATERAL jsonb_array_elements(s.subscription_plans) p WHERE s.id='default' AND p->>'key'='anual';
 v_price:=COALESCE(v_price,29999);
 SELECT * INTO v_license FROM public.access_licenses WHERE user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','license_not_found'); END IF;
 IF COALESCE(v_license.access_expires_at,v_license.trial_expires_at,now())>now() THEN RETURN jsonb_build_object('ok',false,'reason','plan_not_expired'); END IF;
 SELECT COALESCE(sum(reward_cents),0),count(*) INTO v_total,v_used FROM public.affiliate_referrals
 WHERE affiliate_profile_id=v_profile.id AND status='confirmed' AND consumed_at IS NULL;
 IF v_total<v_price THEN RETURN jsonb_build_object('ok',false,'reason','insufficient_referrals','available_cents',v_total,'required_cents',v_price); END IF;
 SELECT * INTO v_shop FROM public.barbershops WHERE owner_id=auth.uid() ORDER BY created_at DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','barbershop_not_found'); END IF;
 v_start:=now();v_end:=v_start+interval '12 months';
 UPDATE public.access_licenses SET status='active',access_type='paid_access',access_started_at=v_start,access_expires_at=v_end,
  observacao='Renovação anual gratuita pelo Programa de Afiliados',updated_at=now() WHERE user_id=auth.uid();
 UPDATE public.barbershops SET plano='anual',assinatura_status='active',assinatura_vencimento=(v_end at time zone 'America/Sao_Paulo')::date WHERE id=v_shop.id;
 UPDATE public.affiliate_referrals SET consumed_at=now() WHERE affiliate_profile_id=v_profile.id AND status='confirmed' AND consumed_at IS NULL;
 INSERT INTO public.affiliate_rewards(affiliate_profile_id,renewal_order_nsu,referrals_used,annual_price_cents,access_expires_at)
 VALUES(v_profile.id,v_order,v_used,v_price,v_end);
 INSERT INTO public.access_history(user_id,barbershop_id,acao,prazo_anterior,novo_prazo,vencimento_anterior,novo_vencimento,observacao)
 VALUES(auth.uid(),v_shop.id,'renovacao_afiliados',null,'anual',v_license.access_expires_at,v_end,
 'Ano gratuito concedido pelo Programa de Afiliados. Valor anual coberto: '||to_char(v_price/100.0,'FM999G999G990D00')||'. Excedente descartado.');
 RETURN jsonb_build_object('ok',true,'expires_at',v_end,'annual_price_cents',v_price,'referrals_used',v_used);
END; $$;
REVOKE ALL ON FUNCTION public.claim_affiliate_annual_reward() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.claim_affiliate_annual_reward() TO authenticated;
