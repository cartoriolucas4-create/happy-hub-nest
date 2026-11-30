import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Copy, Gift, Link2, MessageCircle, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell } from "@/components/admin/AdminShell";
import { useShop } from "@/lib/shop";

export const Route = createFileRoute("/_authenticated/admin/afiliados")({
  head: () => ({ meta: [{ title: "Programa de Afiliados | Minha Barbearia" }, { name: "robots", content: "noindex" }] }),
  component: AfiliadosPage,
});

type Profile = { id: string; referral_code: string; active: boolean };
type Referral = { id: string; order_nsu: string; status: string; reward_cents: number; paid_at: string; consumed_at: string | null };
type Reward = { id: string; referrals_used: number; annual_price_cents: number; granted_at: string; access_expires_at: string };

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function AfiliadosPage() {
  const { data: shop } = useShop();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const shareUrl = useMemo(() => profile ? "https://agendocorte.com/comprar?indicacao=" + encodeURIComponent(profile.referral_code) : "", [profile]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!shop?.id) return;
      setLoading(true);
      try {
        const { data: p, error: pe } = await supabase.rpc("my_affiliate_profile");
        if (pe) throw pe;
        if (!active) return;
        setProfile(p as Profile);
        const [{ data: r, error: re }, { data: rw, error: rwe }] = await Promise.all([
          supabase.from("affiliate_referrals").select("id,order_nsu,status,reward_cents,paid_at,consumed_at").eq("affiliate_profile_id", (p as Profile).id).order("paid_at", { ascending: false }),
          supabase.from("affiliate_rewards").select("id,referrals_used,annual_price_cents,granted_at,access_expires_at").eq("affiliate_profile_id", (p as Profile).id).order("granted_at", { ascending: false }),
        ]);
        if (re) throw re;
        if (rwe) throw rwe;
        if (active) { setReferrals((r ?? []) as Referral[]); setRewards((rw ?? []) as Reward[]); }
      } catch (e) { if (active) toast.error(e instanceof Error ? e.message : "Não foi possível carregar o programa."); }
      finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [shop?.id]);

  const confirmed = referrals.filter(r => r.status === "confirmed");
  const availableReferrals = confirmed.filter(r => !r.consumed_at);\n  const totalCents = availableReferrals.reduce((sum, r) => sum + r.reward_cents, 0);
  const annualPrice = 29999;
  const referralsNeeded = Math.ceil(annualPrice / 10000);
  const pendingToReward = Math.max(0, annualPrice - totalCents);
  const message = `Olá! Conheça a Minha Barbearia, uma plataforma completa para organizar agendamentos, clientes, barbeiros, serviços, comissões e vendas, além de ter seu próprio site profissional. Conheça por aqui: ${shareUrl}`;

  async function claimReward() {
    if (claiming) return;
    setClaiming(true);
    try {
      const { data, error } = await supabase.rpc("claim_affiliate_annual_reward");
      if (error) throw error;
      if (data?.ok) {
        toast.success("Parabéns! Seu acesso anual foi renovado gratuitamente.");
        window.location.reload();
      } else {
        const messages: Record<string,string> = { plan_not_expired: "O benefício poderá ser resgatado quando sua assinatura vencer.", insufficient_referrals: "Você ainda não acumulou o valor necessário para a renovação anual.", affiliate_not_found: "Não encontramos seu cadastro de afiliado.", license_not_found: "Não encontramos sua licença." };
        toast.info(messages[String(data?.reason)] || "Não foi possível resgatar o benefício agora.");
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao resgatar benefício."); }
    finally { setClaiming(false); }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(shareUrl); toast.success("Link de indicação copiado!"); }
    catch { toast.error("Não foi possível copiar automaticamente."); }
  }
  function whatsapp() { window.open("https://wa.me/?text=" + encodeURIComponent(message), "_blank", "noopener,noreferrer"); }

  return <AdminShell title="Programa de Afiliados" subtitle="Indique a Minha Barbearia e acumule benefícios para sua renovação anual.">
    <div className="max-w-4xl space-y-6">
      <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-3"><span className="rounded-lg bg-primary/10 p-3 text-primary"><Gift className="h-6 w-6"/></span><div><p className="text-xs uppercase tracking-widest text-primary">Benefício por indicação</p><h2 className="text-2xl font-semibold">R$ 100 por indicação confirmada</h2></div></div>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Cada pessoa indicada que concluir o pagamento de uma assinatura gera R$ 100 em benefício. Quando seu plano atual vencer, se o total acumulado cobrir o valor anual vigente, você recebe 1 ano grátis. O benefício cobre o plano anual; qualquer excedente é descartado e não vira saldo.</p>
      </section>
      <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-2"><Link2 className="h-5 w-5 text-primary"/><h2 className="font-semibold">Seu link exclusivo</h2></div>
        {loading ? <p className="mt-3 text-sm text-muted-foreground">Gerando seu link...</p> : profile && <>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row"><input readOnly value={shareUrl} className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-3 text-sm"/><button onClick={() => void copy()} className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground"><Copy className="h-4 w-4"/>Copiar link</button><button onClick={whatsapp} className="inline-flex items-center justify-center gap-2 rounded-md border border-border px-4 py-3 text-sm"><MessageCircle className="h-4 w-4"/>Compartilhar</button></div>
          <p className="mt-2 text-xs text-muted-foreground">Código: <strong>{profile.referral_code}</strong> · Compartilhe este link para identificar suas indicações.</p>
        </>}
      </section>
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4"><Users className="h-5 w-5 text-primary"/><p className="mt-3 text-xs text-muted-foreground">Indicações confirmadas</p><strong className="text-2xl">{confirmed.length}</strong></div>
        <div className="rounded-xl border border-border bg-card p-4"><Wallet className="h-5 w-5 text-primary"/><p className="mt-3 text-xs text-muted-foreground">Benefício acumulado</p><strong className="text-2xl">{money(totalCents)}</strong></div>
        <div className="rounded-xl border border-border bg-card p-4"><Gift className="h-5 w-5 text-primary"/><p className="mt-3 text-xs text-muted-foreground">Falta para 1 ano grátis*</p><strong className="text-2xl">{money(pendingToReward)}</strong></div>
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Como funciona</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          <li>Compartilhe seu link exclusivo com outros barbeiros.</li>
          <li>Quando uma indicação pagar uma assinatura, você recebe R$ 100 de benefício.</li>
          <li>O benefício não reduz nem altera sua assinatura atual.</li>
          <li>Somente quando seu plano vencer, se o acumulado cobrir o preço anual vigente, será concedido 1 ano grátis.</li>
          <li>O valor usado cobre o plano anual vigente. Excedentes são descartados, sem saldo ou saque.</li>
        </ol>
        <button type="button" disabled={claiming || totalCents < annualPrice} onClick={() => void claimReward()} className="mt-4 rounded-md bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">{claiming ? "PROCESSANDO..." : "RESGATAR 1 ANO GRÁTIS"}</button>
        <p className="mt-3 text-xs text-muted-foreground">O resgate só fica disponível após o vencimento da assinatura e quando o benefício acumulado cobrir o valor anual vigente.</p>
        <p className="mt-3 text-xs text-muted-foreground">*Referência de cálculo: preço anual atual de {money(annualPrice)} (aproximadamente {referralsNeeded} indicações). O valor é recalculado conforme o preço anual vigente na data da renovação.</p>
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Histórico de indicações</h2>
        {referrals.length ? <div className="mt-3 divide-y divide-border">{referrals.map(r => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><div><strong>Indicação confirmada</strong><p className="text-xs text-muted-foreground">{new Date(r.paid_at).toLocaleDateString("pt-BR")} · Pedido {r.order_nsu.slice(-8)}</p></div><div className="text-right"><strong>{money(r.reward_cents)}</strong><p className={`text-xs ${r.consumed_at ? "text-muted-foreground" : "text-emerald-500"}`}>{r.consumed_at ? "Benefício utilizado" : "Disponível"}</p></div></div>)}</div> : <p className="mt-3 text-sm text-muted-foreground">Suas indicações pagas aparecerão aqui.</p>}
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Anos gratuitos concedidos</h2>
        {rewards.length ? rewards.map(r => <div key={r.id} className="mt-3 rounded-lg bg-primary/5 p-3 text-sm">1 ano concedido em {new Date(r.granted_at).toLocaleDateString("pt-BR")} · válido até {new Date(r.access_expires_at).toLocaleDateString("pt-BR")}</div>) : <p className="mt-3 text-sm text-muted-foreground">Nenhum benefício de renovação utilizado até o momento.</p>}
      </section>
    </div>
  </AdminShell>;
}
