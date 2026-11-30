-- Final affiliate attribution safeguards and public checkout claim integration.
create unique index if not exists affiliate_referrals_one_per_referred_user
on public.affiliate_referrals(referred_user_id)
where referred_user_id is not null;

create or replace function public.register_paid_affiliate_referral(
 p_order_nsu text, p_order_kind text,
 p_referred_user_id uuid default null, p_referred_barbershop_id uuid default null
)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_code text; v_profile public.affiliate_profiles%rowtype;
 v_status text; v_user uuid; v_shop uuid; v_plan text;
begin
 if p_order_kind='subscription' then
   select affiliate_code,status,user_id,barbershop_id,plan into v_code,v_status,v_user,v_shop,v_plan
   from public.subscription_orders where order_nsu=p_order_nsu;
 elsif p_order_kind='public' then
   select affiliate_code,status,claimed_by,barbershop_id,plan into v_code,v_status,v_user,v_shop,v_plan
   from public.public_subscription_checkouts where order_nsu=p_order_nsu;
 else return jsonb_build_object('ok',false,'reason','invalid_order_kind'); end if;
 if v_status not in ('paid','claimed') then return jsonb_build_object('ok',false,'reason','payment_not_confirmed'); end if;
 if v_plan is distinct from 'anual' then return jsonb_build_object('ok',true,'ignored',true,'reason','plan_not_eligible'); end if;
 if coalesce(v_code,'')='' then return jsonb_build_object('ok',true,'ignored',true); end if;
 select * into v_profile from public.affiliate_profiles where referral_code=upper(v_code) and active=true;
 if not found then return jsonb_build_object('ok',true,'ignored',true,'reason','invalid_affiliate_code'); end if;
 if v_profile.owner_id=coalesce(p_referred_user_id,v_user) then return jsonb_build_object('ok',true,'ignored',true,'reason','self_referral'); end if;
 insert into public.affiliate_referrals(affiliate_profile_id,referred_user_id,referred_barbershop_id,order_nsu,order_kind)
 values(v_profile.id,coalesce(p_referred_user_id,v_user),coalesce(p_referred_barbershop_id,v_shop),p_order_nsu,p_order_kind)
 on conflict do nothing;
 return jsonb_build_object('ok',true);
end; $$;
revoke all on function public.register_paid_affiliate_referral(text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.register_paid_affiliate_referral(text,text,uuid,uuid) to service_role;

create or replace function public.claim_paid_public_checkout(p_order_nsu text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_user uuid:=auth.uid(); v_order public.public_subscription_checkouts%rowtype; v_shop public.barbershops%rowtype;
 v_start timestamptz; v_end timestamptz;
begin
 if v_user is null then raise exception 'Autenticação necessária'; end if;
 select * into v_order from public.public_subscription_checkouts
  where order_nsu=p_order_nsu and status in ('paid','claimed') for update;
 if not found then return jsonb_build_object('ok',false,'reason','payment_not_confirmed'); end if;
 if v_order.claimed_by is not null and v_order.claimed_by<>v_user then
  return jsonb_build_object('ok',false,'reason','order_already_claimed');
 end if;
 select * into v_shop from public.barbershops where owner_id=v_user order by created_at desc limit 1;
 if not found then return jsonb_build_object('ok',false,'reason','barbershop_not_created'); end if;
 if v_order.status='claimed' and v_order.barbershop_id=v_shop.id then
  perform public.register_paid_affiliate_referral(p_order_nsu,'public',v_user,v_shop.id);
  return jsonb_build_object('ok',true,'status','claimed');
 end if;
 select greatest(now(),coalesce(access_expires_at,now())) into v_start
  from public.access_licenses where user_id=v_user for update;
 if v_start is null then return jsonb_build_object('ok',false,'reason','license_not_found'); end if;
 if v_order.plan='mensal' then v_end:=v_start+interval '30 days';
 elsif v_order.plan='semestral' then v_end:=v_start+interval '6 months';
 else v_end:=v_start+interval '12 months'; end if;
 update public.access_licenses set status='active',access_type='paid_access',
  access_started_at=v_start,access_expires_at=v_end,barbershop_id=v_shop.id,
  observacao='Assinatura InfinitePay pré-cadastro: '||v_order.plan,updated_at=now()
  where user_id=v_user;
 update public.barbershops set plano=v_order.plan,assinatura_status='active',
  assinatura_vencimento=v_end::date where id=v_shop.id;
 update public.public_subscription_checkouts set status='claimed',claimed_by=v_user,
  barbershop_id=v_shop.id,updated_at=now() where id=v_order.id;
 insert into public.access_history(user_id,barbershop_id,acao,prazo_anterior,novo_prazo,
  vencimento_anterior,novo_vencimento,observacao)
 values(v_user,v_shop.id,'assinatura_infinitepay',null,v_order.plan,null,v_end,
  'Pagamento pré-cadastro confirmado pela InfinitePay. Pedido '||v_order.order_nsu);
 perform public.register_paid_affiliate_referral(p_order_nsu,'public',v_user,v_shop.id);
 return jsonb_build_object('ok',true,'status','claimed','expires_at',v_end);
end; $$;
