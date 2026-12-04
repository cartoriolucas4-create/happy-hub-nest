import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Copy, Gift, Link2, MessageCircle, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell } from "@/components/admin/AdminShell";

export const Route = createFileRoute("/_authenticated/admin/afiliados")({
  head: () => ({ meta: [{ title: "Programa de Afiliados | Minha Barbearia" }, { name: "robots", content: "noindex" }] }),
  component: AfiliadosPage,
});

type Profile = { id: string; referral_code: string; active: boolean };
type Referral = { id: string; order_nsu: string; status: string; reward_cents: number; paid_at: string; consumed_at: string | null };
type Reward = { id: string; referrals_used: number; annual_price_cents: number; granted_at: string; access_expires_at: string };

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function AfiliadosPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [annualPrice, setAnnualPrice] = useState(29999);
  const shareUrl = useMemo(() => profile ? "https://agendocorte.com/?indicacao=" + encodeURIComponent(profile.referral_code) : "", [profile]);

  useEffect(() => {
    let active = true;
    let firstLoad = true;
    let refresh: number | undefined;
    let redirecting = false;

    function requireLogin() {
      if (refresh !== undefined) {
        window.clearInterval(refresh);
        refresh = undefined;
      }
      if (!active) return;
      setProfile(null);
      setReferrals([]);
      setRewards([]);
      setLoading(false);
      setLoadError("Sua sessão expirou. Entre novamente para acessar o programa.");
      if (!redirecting) {
        redirecting = true;
        window.location.replace("/login");
      }
    }

    async function load() {
      if (firstLoad) setLoading(true);
      try {
        // Never call the protected RPC with the anonymous role. A tab left open
        // after sign-out/session expiry must stop polling instead of generating
        // repeated PostgREST 401/42501 errors.
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !session) {
          requireLogin();
          return false;
        }

        setLoadError(null);
        const { data: publicPlans, error: plansError } = await (supabase as any).rpc("get_public_subscription_plans");
        if (!plansError && Array.isArray(publicPlans)) {
          const annual = publicPlans.find((item: { key?: string; price_cents?: number }) => item.key === "anual");
          if (annual?.price_cents) setAnnualPrice(Number(annual.price_cents));
        }
        const { data: p, error: pe } = await supabase.rpc("my_affiliate_profile");
        if (pe) {
          const status = Number((pe as { status?: number }).status ?? 0);
          if (pe.code === "42501" || pe.code === "28000" || status === 401) {
            requireLogin();
            return false;
          }
          throw pe;
        }
        if (!p || !(p as Profile).id || !(p as Profile).referral_code) throw new Error("Não foi possível gerar seu link de indicação. Tente novamente.");
        if (!active) return false;
        setProfile(p as Profile);
        const [{ data: r, error: re }, { data: rw, error: rwe }] = await Promise.all([
          supabase.from("affiliate_referrals").select("id,order_nsu,status,reward_cents,paid_at,consumed_at").eq("affiliate_profile_id", (p as Profile).id).order("paid_at", { ascending: false }),
          supabase.from("affiliate_rewards").select("id,referrals_used,annual_price_cents,granted_at,access_expires_at").eq("affiliate_profile_id", (p as Profile).id).order("granted_at", { ascending: false }),
        ]);
        if (re) throw re;
        if (rwe) throw rwe;
        if (active) { setReferrals((r ?? []) as Referral[]); setRewards((rw ?? []) as Reward[]); setLastUpdated(new Date()); }
        return true;
      } catch (e) {
        if (active) {
          const message = e instanceof Error ? e.message : "Não foi possível carregar o programa.";
          setLoadError(message);
          if (firstLoad) toast.error(message);
        }
        return true;
      } finally {
        if (active) setLoading(false);
        firstLoad = false;
      }
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") requireLogin();
    });

    void load().then((shouldContinue) => {
      if (shouldContinue && active) refresh = window.setInterval(() => { void load(); }, 30_000);
    });

    return () => {
      active = false;
      if (refresh !== undefined) window.clearInterval(refresh);
      subscription.unsubscribe();
    };
  }, []);

  const confirmed = referrals.filter(r => r.status === "confirmed");
  const availableReferrals = confirmed.filter(r => !r.consumed_at);
  const totalCents = availableReferrals.reduce((sum, r) => sum + r.reward_cents, 0);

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

  return <AdminShell title="Programa de Afiliados" subtitle="Indique novos assinantes do plano anual e acompanhe seus benefícios de renovação.">
    <div className="max-w-4xl space-y-6">
      <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-3"><span className="rounded-lg bg-primary/10 p-3 text-primary"><Gift className="h-6 w-6"/></span><div><p className="text-xs uppercase tracking-widest text-primary">Benefício por indicação</p><h2 className="text-2xl font-semibold">R$ 100 por indicação confirmada</h2></div></div>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Cada pessoa indicada que contratar e tiver o pagamento do plano anual confirmado gera R$ 100 em benefício. Assinaturas mensal e semestral não geram recompensa. Quando seu plano atual vencer, se o total acumulado cobrir o valor anual vigente, você recebe 1 ano grátis. O benefício cobre o plano anual; qualquer excedente é descartado e não vira saldo.</p>
      </section>
      <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-2"><Link2 className="h-5 w-5 text-primary"/><h2 className="font-semibold">Seu link exclusivo</h2></div>
        {loading ? <p className="mt-3 text-sm text-muted-foreground">Gerando seu link exclusivo...</p> : profile?.active ? <>
          <p className="mt-2 text-sm text-muted-foreground">Envie este endereço para outro barbeiro. Quando ele contratar o plano anual e o pagamento for confirmado, sua indicação será contabilizada.</p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row"><input aria-label="Seu link exclusivo de indicação" readOnly value={shareUrl} className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-3 text-sm"/><button type="button" onClick={() => void copy()} className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground"><Copy className="h-4 w-4"/>Copiar link</button><button type="button" onClick={whatsapp} className="inline-flex items-center justify-center gap-2 rounded-md border border-border px-4 py-3 text-sm"><MessageCircle className="h-4 w-4"/>WhatsApp</button></div>
          <p className="mt-2 text-xs text-muted-foreground">Código de indicação: <strong className="text-foreground">{profile.referral_code}</strong> · Link individual da sua barbearia.</p>
        </> : profile && !profile.active ? <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4"><p className="text-sm text-muted-foreground">Seu cadastro de afiliado está temporariamente inativo. O link não pode gerar novas indicações. Entre em contato com o suporte para verificar o acesso.</p></div> : <div className="mt-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4"><p className="text-sm text-muted-foreground">{loadError || "Não foi possível carregar seu link de indicação."}</p><button type="button" onClick={() => window.location.reload()} className="mt-3 rounded-md border border-border px-4 py-2 text-sm font-medium">Tentar novamente</button></div>}
      </section>
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4"><Users className="h-5 w-5 text-primary"/><p className="mt-3 text-xs text-muted-foreground">Indicações anuais confirmadas</p><strong className="text-2xl">{confirmed.length}</strong></div>
        <div className="rounded-xl border border-border bg-card p-4"><Wallet className="h-5 w-5 text-primary"/><p className="mt-3 text-xs text-muted-foreground">Benefício disponível para resgate</p><strong className="text-2xl">{money(totalCents)}</strong></div>
        <div className="rounded-xl border border-border bg-card p-4"><Gift className="h-5 w-5 text-primary"/><p className="mt-3 text-xs text-muted-foreground">Falta para 1 ano grátis*</p><strong className="text-2xl">{money(pendingToReward)}</strong></div>
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Como funciona</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          <li>Compartilhe seu link exclusivo com outros barbeiros.</li>
          <li>Quando uma indicação pagar o plano anual, você recebe R$ 100 de benefício. Planos mensal e semestral não contam.</li>
          <li>O benefício não reduz nem altera sua assinatura atual.</li>
          <li>Somente quando seu plano vencer, se o acumulado cobrir o preço anual vigente, será concedido 1 ano grátis.</li>
          <li>O valor usado cobre o plano anual vigente. Excedentes são descartados, sem saldo ou saque.</li>
        </ol>
        <div className="mt-5 rounded-lg border border-primary/30 bg-primary/5 p-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold text-foreground">Resgate sua renovação anual</p><p className="mt-1 text-xs text-muted-foreground">Disponível quando sua assinatura vencer e houver pelo menos {money(annualPrice)} em benefícios confirmados.</p></div><button type="button" disabled={claiming || totalCents < annualPrice} onClick={() => void claimReward()} className="shrink-0 rounded-md bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">{claiming ? "PROCESSANDO..." : "RESGATAR 1 ANO GRÁTIS"}</button></div></div>
        <p className="mt-3 text-xs text-muted-foreground">O resgate só fica disponível após o vencimento da assinatura e quando o benefício acumulado cobrir o valor anual vigente.</p>
        <p className="mt-3 text-xs text-muted-foreground">*Referência de cálculo: preço anual atual de {money(annualPrice)} (aproximadamente {referralsNeeded} indicações). O valor é recalculado conforme o preço anual vigente na data da renovação.</p>
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Histórico de indicações</h2><span className="text-[11px] text-muted-foreground">{lastUpdated ? `Atualizado às ${lastUpdated.toLocaleTimeString("pt-BR", {hour:"2-digit",minute:"2-digit"})}` : ""}</span></div>
        {referrals.length ? <div className="mt-3 divide-y divide-border">{referrals.map(r => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><div><strong>{r.status === "confirmed" ? "Plano anual confirmado" : r.status === "reversed" ? (r.consumed_at ? "Pagamento estornado após resgate" : "Pagamento estornado") : "Indicação pendente"}</strong><p className="text-xs text-muted-foreground">{new Date(r.paid_at).toLocaleDateString("pt-BR")} · Pedido {r.order_nsu.slice(-8)}</p></div><div className="text-right"><strong>{money(r.reward_cents)}</strong><p className={`text-xs ${r.status !== "confirmed" ? "text-amber-500" : r.consumed_at ? "text-muted-foreground" : "text-emerald-500"}`}>{r.status === "reversed" && r.consumed_at ? "Estornado após uso · revisão necessária" : r.status === "reversed" ? "Estornado · benefício removido" : r.status !== "confirmed" ? "Não contabilizado" : r.consumed_at ? "Benefício utilizado" : "Disponível"}</p></div></div>)}</div> : <p className="mt-3 text-sm text-muted-foreground">Suas indicações anuais pagas aparecerão aqui.</p>}
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Anos gratuitos concedidos</h2>
        {rewards.length ? rewards.map(r => <div key={r.id} className="mt-3 rounded-lg bg-primary/5 p-3 text-sm">1 ano concedido em {new Date(r.granted_at).toLocaleDateString("pt-BR")} · válido até {new Date(r.access_expires_at).toLocaleDateString("pt-BR")}</div>) : <p className="mt-3 text-sm text-muted-foreground">Nenhum benefício de renovação utilizado até o momento.</p>}
      </section>
    </div>
  </AdminShell>;
}
