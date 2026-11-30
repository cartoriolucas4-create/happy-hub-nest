import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, CreditCard, Loader2, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/comprar")({
  head: () => ({
    meta: [
      { title: "Escolha seu plano | Minha Barbearia" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ComprarPage,
});

const PLANS = {
  mensal: {
    label: "Mensal",
    price: "R$ 59,99",
    total: "R$ 59,99",
    pixTotal: "R$ 53,99",
    pix: "R$ 53,99",
    normal: "R$ 79,90/mês",
    discount: "25% OFF",
    detail: "30 dias de acesso",
    saving: "R$ 19,91",
  },
  semestral: {
    label: "Semestral",
    price: "R$ 39,99",
    total: "R$ 239,94",
    pixTotal: "R$ 215,95",
    pix: "R$ 35,99/mês",
    normal: "R$ 79,90/mês",
    discount: "50% OFF",
    detail: "6 meses de acesso",
    saving: "R$ 239,46",
  },
  anual: {
    label: "Anual",
    price: "R$ 25,00",
    total: "R$ 299,99",
    pixTotal: "R$ 269,99",
    pix: "R$ 22,50/mês",
    normal: "R$ 79,90/mês",
    discount: "69% OFF",
    detail: "12 meses de acesso",
    saving: "R$ 658,81",
  },
} as const;

type Plan = keyof typeof PLANS;

function ComprarPage() {
  const [plan, setPlan] = useState<Plan>("anual");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [affiliateCode, setAffiliateCode] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("plano");
    const referral = params.get("indicacao")?.trim().toUpperCase();
    let storedReferral = "";
    try {
      const raw = window.localStorage.getItem("minha-barbearia:affiliate-attribution");
      if (raw) {
        const attribution = JSON.parse(raw) as { code?: unknown; expiresAt?: unknown };
        if (typeof attribution.code === "string" &&
            /^[A-Z0-9]{6,32}$/.test(attribution.code) &&
            typeof attribution.expiresAt === "number" &&
            attribution.expiresAt > Date.now()) {
          storedReferral = attribution.code;
        } else {
          window.localStorage.removeItem("minha-barbearia:affiliate-attribution");
        }
      }
    } catch {
      // Storage can be disabled by browser privacy settings; the URL fallback
      // still supports a direct referral link.
    }
    const validUrlReferral = referral && /^[A-Z0-9]{6,32}$/.test(referral) ? referral : "";
    setAffiliateCode(storedReferral || validUrlReferral);
    if (requested && Object.prototype.hasOwnProperty.call(PLANS, requested)) {
      setPlan(requested as Plan);
    }
  }, []);

  async function checkout() {
    if (loading) return;

    setLoading(true);
    setError("");

    // Open synchronously from the click so Chrome does not block the payment tab.
    const checkoutWindow = window.open("about:blank", "_blank");
    if (!checkoutWindow) {
      setError(
        "O navegador bloqueou a nova aba. Permita pop-ups para este site e tente novamente.",
      );
      setLoading(false);
      return;
    }

    checkoutWindow.opener = null;

    try {
      const { data, error: invokeError } = await supabase.functions.invoke(
        "infinitepay-public-checkout",
        { body: { plan, affiliate_code: affiliateCode || null } },
      );

      if (invokeError) throw invokeError;
      if (typeof data?.checkout_url !== "string" || !data.checkout_url.startsWith("https://")) {
        throw new Error(data?.details || data?.error || "Não foi possível gerar o pagamento.");
      }

      checkoutWindow.location.replace(data.checkout_url);
      setLoading(false);
    } catch (checkoutError) {
      console.error("[Compra pública] erro ao iniciar checkout", checkoutError);
      checkoutWindow.close();
      const detail = checkoutError instanceof Error ? checkoutError.message : String(checkoutError);
      setError("A InfinitePay não conseguiu gerar o checkout. " + detail);
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-6 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Voltar ao site
        </Link>

        <header className="mt-7">
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-primary">Minha Barbearia</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Escolha sua assinatura</h1>
          {affiliateCode && <div className="mt-3 rounded-lg border border-primary/25 bg-primary/5 p-3 text-sm"><p className="font-semibold text-primary">Código de indicação aplicado: {affiliateCode}</p><p className="mt-1 text-xs text-muted-foreground">{plan === "anual" ? "Este plano é elegível ao benefício do programa de afiliados após a confirmação do pagamento." : "Este plano não participa do programa de afiliados. O código de indicação só é aplicado em compras do plano anual."}</p></div>}
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Selecione o período. Pague com segurança pela InfinitePay e escolha Pix ou cartão no checkout.
          </p>
        </header>

        <div className="mt-7 grid gap-3 sm:grid-cols-3">
          {(Object.keys(PLANS) as Plan[]).map((key) => (
            <button key={key} type="button" onClick={() => setPlan(key)} aria-pressed={plan === key}
              className={`rounded-xl border p-4 text-left transition ${plan === key ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-border bg-card hover:border-primary/50"}`}>
              <span className="flex items-center justify-between gap-2">
                <strong className="text-sm">{PLANS[key].label}</strong>
                {key === "anual" && <span className="text-[10px] font-bold text-primary">MAIOR ECONOMIA</span>}
              </span>
              <strong className="mt-3 block text-2xl">{PLANS[key].price}<span className="ml-1 text-xs font-normal text-muted-foreground">/mês</span></strong>
              <span className="mt-1 block text-xs text-muted-foreground">{PLANS[key].total} · {PLANS[key].detail}</span>
              <span className="mt-2 block text-xs font-semibold text-primary">{PLANS[key].discount} na assinatura</span>
              {plan === key && <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary"><CheckCircle2 className="h-3.5 w-3.5"/> Selecionado</span>}
            </button>
          ))}
        </div>

        <section className="mt-5 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Resumo da assinatura</p>
              <h2 className="mt-1 text-lg font-semibold">{PLANS[plan].label} · {PLANS[plan].detail}</h2>
              <p className="mt-1 text-xs text-muted-foreground">De {PLANS[plan].normal} · {PLANS[plan].discount}</p>
              <p className="mt-2 text-sm text-muted-foreground">Economia em relação ao preço normal: <strong className="text-primary">{PLANS[plan].saving}</strong></p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-muted-foreground">Total no cartão</p>
              <strong className="text-2xl">{PLANS[plan].total}</strong>
              <p className="mt-1 text-xs text-muted-foreground">Equivalente a {PLANS[plan].price}/mês</p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-500/8 p-3">
            <div><p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Pix · 10% de desconto adicional</p><p className="mt-1 text-xs text-muted-foreground">Equivalente a {PLANS[plan].pix}</p></div>
            <strong className="text-lg text-emerald-700 dark:text-emerald-400">{PLANS[plan].pixTotal}</strong>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">No cartão de crédito, o checkout permite parcelamento em até 12x sem juros, conforme condições exibidas pela InfinitePay.</p>

          <button type="button" onClick={checkout} disabled={loading}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
            {loading ? <><Loader2 className="h-4 w-4 animate-spin"/> GERANDO PAGAMENTO...</> : <>CONTINUAR PARA PAGAMENTO <CreditCard className="h-4 w-4"/></>}
          </button>

          <div className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary"/>
            O acesso será liberado após a confirmação do pagamento e a conclusão do cadastro.
          </div>
          {error && <p role="alert" className="mt-4 rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
        </section>

        <p className="mt-6 text-center text-xs leading-5 text-muted-foreground">
          A assinatura não é renovada automaticamente nesta integração. Para continuar usando a plataforma após o período contratado, será necessário realizar uma nova compra.
        </p>
      </div>
    </main>
  );
}
