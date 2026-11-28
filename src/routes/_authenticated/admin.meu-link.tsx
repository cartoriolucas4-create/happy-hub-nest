import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, ExternalLink, Check, AlertTriangle, Share2, CreditCard, Save } from "lucide-react";
import { AdminShell, btn, btnGhost } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import { useShop } from "@/lib/shop";
import { useSetupStatus } from "@/lib/setup";
import { publicShopUrl } from "@/lib/public-links";

export const Route = createFileRoute("/_authenticated/admin/meu-link")({
  head: () => ({
    meta: [
      { title: "Meu link | BarberFlow" },
      { name: "description", content: "Configure o checkout e compartilhe o link de agendamento da sua barbearia." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MeuLink,
});

type CheckoutSettings = { checkout_mode?: string | null; infinitepay_handle?: string | null };

function MeuLink() {
  const { data: shop } = useShop();
  const { data: status } = useSetupStatus(shop?.id);
  const qc = useQueryClient();
  const url = shop ? publicShopUrl("", shop.slug) : "";
  const [checkoutMode, setCheckoutMode] = useState<"whatsapp" | "infinitepay">("whatsapp");
  const [infinitePayTag, setInfinitePayTag] = useState("");
  const [savingCheckout, setSavingCheckout] = useState(false);

  useEffect(() => {
    if (!shop) return;
    const settings = shop as unknown as CheckoutSettings;
    setCheckoutMode(settings.checkout_mode === "infinitepay" ? "infinitepay" : "whatsapp");
    setInfinitePayTag(settings.infinitepay_handle ?? "");
  }, [shop]);

  async function salvarCheckout() {
    if (!shop) return;
    const handle = infinitePayTag.trim().replace(/^\$/, "").replace(/\s/g, "");
    if (checkoutMode === "infinitepay" && !handle) {
      toast.error("Informe sua InfiniteTag para ativar o checkout automático.");
      return;
    }
    if (checkoutMode === "infinitepay" && !/^[a-zA-Z0-9._-]{2,60}$/.test(handle)) {
      toast.error("Confira sua InfiniteTag. Use o identificador da conta, sem o símbolo $.");
      return;
    }
    setSavingCheckout(true);
    try {
      const { data: saved, error } = await supabase.from("barbershops")
        .update({
          checkout_mode: checkoutMode,
          // Preserve the saved tag when the owner temporarily switches to WhatsApp.
          infinitepay_handle: handle || (shop as unknown as CheckoutSettings).infinitepay_handle || null,
        } as never)
        .eq("id", shop.id)
        .select("checkout_mode,infinitepay_handle")
        .maybeSingle();
      if (error) throw error;
      if (!saved) {
        throw new Error("A configuração não foi confirmada pelo banco. Atualize a página e tente novamente.");
      }
      qc.setQueryData(["shop"], { ...shop, ...saved });
      await qc.invalidateQueries({ queryKey: ["shop"] });
      toast.success("InfinitePay salva com sucesso. Falta apenas manter o Checkout Integrado ativado na sua conta InfinitePay.");
    } catch (error) {
      const details = error as { message?: string; details?: string; hint?: string; code?: string };
      const message = [details?.message, details?.details, details?.hint]
        .filter(Boolean).join(" — ");
      toast.error(message || "Não foi possível salvar. Confira sua conexão e tente novamente.");
    } finally {
      setSavingCheckout(false);
    }
  }

  async function copiar() {
    if (!shop || !url) return;
    await navigator.clipboard.writeText(url);
    toast.success("Link copiado!");
  }

  async function compartilhar() {
    if (!shop || !url) return;
    if (navigator.share) {
      await navigator.share({ title: shop.nome, text: `Agende seu horário na ${shop.nome}.`, url });
      return;
    }
    await copiar();
  }

  if (!shop) {
    return (
      <AdminShell title="Meu link" subtitle="Divulgue no Instagram, WhatsApp e Google">
        <p>Carregando...</p>
      </AdminShell>
    );
  }

  return (
    <AdminShell title="Meu link" subtitle="Divulgue no Instagram, WhatsApp e Google">
      <div className="max-w-2xl space-y-6">
        <section className="rounded-lg border border-border bg-card p-6">
          <div className="flex items-center gap-3">
            <CreditCard className="h-5 w-5 text-primary" />
            <div>
              <h2 className="font-display text-lg tracking-widest">CHECKOUT</h2>
              <p className="mt-1 text-sm text-muted-foreground">Escolha como o cliente finaliza o atendimento.</p>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className={`flex cursor-pointer gap-3 rounded-lg border p-4 transition ${checkoutMode === "whatsapp" ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"}`}>
              <input type="radio" name="checkout-mode" value="whatsapp" checked={checkoutMode === "whatsapp"} onChange={() => setCheckoutMode("whatsapp")} className="mt-1 accent-current" />
              <span>
                <span className="block font-medium text-foreground">WhatsApp manual</span>
                <span className="mt-1 block text-xs text-muted-foreground">Mantém o fluxo atual. O cliente envia o pedido pelo WhatsApp e você confirma manualmente.</span>
              </span>
            </label>
            <label className={`flex cursor-pointer gap-3 rounded-lg border p-4 transition ${checkoutMode === "infinitepay" ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"}`}>
              <input type="radio" name="checkout-mode" value="infinitepay" checked={checkoutMode === "infinitepay"} onChange={() => setCheckoutMode("infinitepay")} className="mt-1 accent-current" />
              <span>
                <span className="block font-medium text-foreground">Automático – InfinitePay</span>
                <span className="mt-1 block text-xs text-muted-foreground">O cliente é direcionado ao checkout para pagar online. O sistema reconhece o pagamento automaticamente.</span>
              </span>
            </label>
          </div>

          {checkoutMode === "infinitepay" && (
            <div className="mt-5 space-y-4 rounded-lg border border-border bg-background/60 p-4">
              <div>
                <label htmlFor="infinitepay-tag" className="text-sm font-medium text-foreground">Sua InfiniteTag</label>
                <div className="mt-2 flex items-center rounded-md border border-input bg-card focus-within:border-primary">
                  <span className="px-3 text-muted-foreground">$</span>
                  <input
                    id="infinitepay-tag"
                    value={infinitePayTag}
                    onChange={(event) => setInfinitePayTag(event.target.value.replace(/^\$/, "").replace(/\s/g, ""))}
                    placeholder="sua-infinite-tag"
                    autoComplete="off"
                    className="w-full bg-transparent px-2 py-3 text-sm outline-none"
                  />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Digite exatamente sua InfiniteTag, sem o símbolo $. Exemplo: se aparece $minhaloja no aplicativo, informe minhaloja.</p>
              </div>

              <div className="rounded-md border border-primary/20 bg-primary/5 p-4">
                <p className="text-sm font-medium text-foreground">Antes de receber pagamentos, ative o Checkout Integrado</p>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
                  <li>Abra o aplicativo InfinitePay e toque em <strong className="text-foreground">Vendas</strong>.</li>
                  <li>Entre em <strong className="text-foreground">Checkout</strong> e abra a aba <strong className="text-foreground">Configurações</strong>.</li>
                  <li>Ative <strong className="text-foreground">Habilitar Checkout Integrado</strong>. A ativação é imediata na conta.</li>
                  <li>Copie sua InfiniteTag exatamente como aparece na conta, retirando apenas o símbolo <strong className="text-foreground">$</strong>.</li>
                  <li>Cole a tag aqui e clique em <strong className="text-foreground">SALVAR CHECKOUT</strong>.</li>
                </ol>
                <p className="mt-3 text-xs text-muted-foreground">A integração básica usa sua InfiniteTag e não precisa de senha nem chave de API. Nunca informe senha ou código de segurança neste campo.</p>
                <a href="https://app.infinitepay.io/external-checkout#configuracoes?enabled=true" target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-primary underline underline-offset-4">
                  Abrir configurações da InfinitePay <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <p className="mt-3 text-xs text-muted-foreground">A tag pode ficar salva aqui mesmo antes da ativação. A geração de cobranças só funciona depois que o Checkout Integrado estiver ativo na mesma conta da InfiniteTag.</p>
              </div>
            </div>
          )}

          <div className="mt-5 flex justify-end">
            <button className={btn} onClick={salvarCheckout} disabled={savingCheckout}>
              <span className="flex items-center gap-2"><Save className="h-4 w-4" />{savingCheckout ? "SALVANDO..." : "SALVAR CHECKOUT"}</span>
            </button>
          </div>
        </section>

        <div className="rounded-lg border border-border bg-card p-6">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Seu link público</p>
          <p className="mt-2 break-all font-display text-2xl text-primary">{url}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button className={btn} onClick={copiar}><span className="flex items-center gap-2"><Copy className="h-4 w-4" />COPIAR LINK</span></button>
            <button className={btnGhost} onClick={compartilhar}><span className="flex items-center gap-2"><Share2 className="h-4 w-4" />COMPARTILHAR</span></button>
            <Link to="/$slug" params={{ slug: shop.slug }} target="_blank" className={btnGhost}><span className="flex items-center gap-2"><ExternalLink className="h-4 w-4" />ABRIR SITE</span></Link>
          </div>
        </div>

        {status && !status.completo && (
          <div className="rounded-lg border border-primary/40 bg-primary/5 p-6">
            <div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 h-5 w-5 text-primary" /><div><h2 className="font-display text-sm tracking-widest">CONFIGURAÇÃO AINDA NÃO CONCLUÍDA</h2><p className="mt-2 text-sm text-muted-foreground">O Meu Link continua disponível. Complete os itens abaixo para liberar o agendamento público.</p></div></div>
            <ul className="mt-5 space-y-2">{status.itens.map((item) => <li key={item.key} className="flex items-center gap-2 text-sm">{item.ok ? <Check className="h-4 w-4 text-emerald-400" /> : <AlertTriangle className="h-4 w-4 text-primary" />}<span>{item.label}</span></li>)}</ul>
            <Link to="/admin/configurar" className="mt-6 inline-flex rounded-md bg-primary px-5 py-2.5 font-display text-xs tracking-widest text-primary-foreground">CONTINUAR CONFIGURAÇÃO</Link>
          </div>
        )}

        <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground"><p className="text-foreground">Sugestão de mensagem para clientes:</p><p className="mt-3">“Agende seu horário na {shop.nome} pelo link: {url} — rápido, online e 24 horas.”</p></div>
      </div>
    </AdminShell>
  );
}
