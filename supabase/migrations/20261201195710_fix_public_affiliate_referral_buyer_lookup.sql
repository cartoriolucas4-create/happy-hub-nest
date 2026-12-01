CREATE OR REPLACE FUNCTION public.register_paid_affiliate_referral(
  p_order_nsu text,
  p_order_kind text,
  p_referred_user_id uuid DEFAULT NULL::uuid,
  p_referred_barbershop_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_code text;
  v_profile public.affiliate_profiles%rowtype;
  v_status text;
  v_user uuid;
  v_shop uuid;
  v_plan text;
begin
  if p_order_kind = 'subscription' then
    select affiliate_code, status, user_id, barbershop_id, plan
      into v_code, v_status, v_user, v_shop, v_plan
      from public.subscription_orders
     where order_nsu = p_order_nsu;
  elsif p_order_kind = 'public' then
    select affiliate_code, status, claimed_by, barbershop_id, plan
      into v_code, v_status, v_user, v_shop, v_plan
      from public.public_subscription_checkouts
     where order_nsu = p_order_nsu;
  else
    return jsonb_build_object('ok', false, 'reason', 'invalid_order_kind');
  end if;

  if v_status is distinct from 'paid' and v_status is distinct from 'claimed' then
    return jsonb_build_object('ok', false, 'reason', 'payment_not_confirmed');
  end if;

  if v_plan is distinct from 'anual' then
    return jsonb_build_object('ok', true, 'ignored', true, 'reason', 'plan_not_eligible');
  end if;

  if coalesce(v_code, '') = '' then
    return jsonb_build_object('ok', true, 'ignored', true);
  end if;

  select *
    into v_profile
    from public.affiliate_profiles
   where referral_code = upper(v_code)
     and active = true;

  if not found then
    return jsonb_build_object('ok', true, 'ignored', true, 'reason', 'invalid_affiliate_code');
  end if;

  if v_profile.owner_id = coalesce(p_referred_user_id, v_user) then
    return jsonb_build_object('ok', true, 'ignored', true, 'reason', 'self_referral');
  end if;

  insert into public.affiliate_referrals (
    affiliate_profile_id,
    referred_user_id,
    referred_barbershop_id,
    order_nsu,
    order_kind
  )
  values (
    v_profile.id,
    coalesce(p_referred_user_id, v_user),
    coalesce(p_referred_barbershop_id, v_shop),
    p_order_nsu,
    p_order_kind
  )
  on conflict do nothing;

  return jsonb_build_object('ok', true);
end;
$function$;
