revoke all on function public.my_affiliate_profile() from anon, public;
grant execute on function public.my_affiliate_profile() to authenticated;
revoke all on function public.register_paid_affiliate_referral(text,text,uuid,uuid) from anon, authenticated, public;
grant execute on function public.register_paid_affiliate_referral(text,text,uuid,uuid) to service_role;
revoke all on function public.claim_affiliate_annual_reward() from anon, public;
grant execute on function public.claim_affiliate_annual_reward() to authenticated;
