import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, Pencil, Copy, CreditCard, CheckCircle2, ExternalLink, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell, Empty, btn, btnGhost, input } from "@/components/admin/AdminShell";
import { useShop } from "@/lib/shop";
import { conectarMercadoPago, mercadoPagoStatus } from "@/lib/mercado-pago";

export const Route = createFileRoute("/_authenticated/admin/pagamentos")({
  head: () => ({ meta: [
    { title: "Meios de pagamento | BarberFlow" },
    { name: "description", content: "Configure os meios de pagamento aceitos pela sua barbearia." },
    { name: "robots", content: "noindex" },
  ] }),
  component: Pagamentos,
});

type Metodo = { id: string; name: string; description: string | null; icon: string | null; active: boolean; display_order: number; pix_key: string | null; pix_beneficiary: string | null };
type Form = { id: string | null; name: string; description: string; icon: string; active: boolean; pix_key: string; pix_beneficiary: string };
type CheckoutSettings = { checkout_mode?: string | null; infinitepay_handle?: string | null };
const vazio: Form = { id: null, name: "", description: "", icon: "", active: true, pix_key: "", pix_beneficiary: "" };
const DEFAULT_PAYMENTS = [
  { name: "DINHEIRO", icon: "💵" },
  { name: "CARTÃO CRÉDITO", icon: "💳" },
  { name: "CARTÃO DÉBITO", icon: "💳" },
  { name: "PIX", icon: "PIX" },
];
function isPix(name: string) { return name.trim().toLowerCase() === "pix"; }

async function ensureDefaultPayments(shopId: string) {
  const { data, error } = await supabase.from("payment_methods").select("id,name").eq("barbershop_id", shopId).order("display_order");
  if (error) throw error;
  if ((data ?? []).length > 0) return;
  const { error: insertError } = await supabase.from("payment_methods").insert(DEFAULT_PAYMENTS.map((item, index) => ({ barbershop_id: shopId, name: item.name, icon: item.icon, description: null, active: true, display_order: index })));
  if (insertError) throw insertError;
}

function Pagamentos() {
  const { data: shop } = useShop();
  const qc = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const [conectando, setConectando] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState<"whatsapp" | "infinitepay">("whatsapp");
  const [infinitePayTag, setInfinitePayTag] = useState("");
  const [savingCheckout, setSavingCheckout] = useState(false);
  const mp = useQuery({ queryKey: ["mercado-pago-status", shop?.id], enabled: Boolean(shop?.id), queryFn: mercadoPagoStatus });

  useEffect(() => {
    if (!shop) return;
    const settings = shop as typeof shop & CheckoutSettings;
    setCheckoutMode(settings.checkout_mode === "infinitepay" ? "infinitepay" : "whatsapp");
    setInfinitePayTag(settings.infinitepay_handle ?? "");
  }, [shop]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mercado_pago") === "connected") {
      toast.success("Mercado Pago conectado com sucesso!");
      qc.invalidateQueries({ queryKey: ["mercado-pago-status"] });
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [qc]);

  const { data: metodos = [], isLoading } = useQuery({
    queryKey: ["payment-methods-admin", shop?.id], enabled: Boolean(shop?.id) && checkoutMode === "whatsapp",
    queryFn: async () => {
      await ensureDefaultPayments(shop!.id);
      const { data, error } = await supabase.from("payment_methods").select("*").eq("barbershop_id", shop!.id).order("display_order").order("created_at");
      if (error) throw error;
      return (data ?? []) as unknown as Metodo[];
    },
  });

  const invalidar = () => { qc.invalidateQueries({ queryKey: ["payment-methods-admin"] }); qc.invalidateQueries({ queryKey: ["payment-methods"] }); qc.invalidateQueries({ queryKey: ["base-agendamentos"] }); };
  const salvar = useMutation({
    mutationFn: async (f: Form) => {
      if (f.name.trim().length < 2) throw new Error("Informe o nome do meio de pagamento.");
      if (isPix(f.name) && f.pix_key.trim() && f.pix_beneficiary.trim().length < 2) throw new Error("Informe o nome do beneficiário do Pix.");
      const campos = { name: f.name.trim(), description: f.description.trim() || null, icon: f.icon.trim() || null, active: f.active, pix_key: isPix(f.name) ? f.pix_key.trim() || null : null, pix_beneficiary: isPix(f.name) ? f.pix_beneficiary.trim() || null : null };
      if (f.id) { const { error } = await supabase.from("payment_methods").update(campos as any).eq("id", f.id); if (error) throw error; }
      else { const ordem = metodos.length ? Math.max(...metodos.map((m) => m.display_order)) + 1 : 0; const { error } = await supabase.from("payment_methods").insert({ ...campos, barbershop_id: shop!.id, display_order: ordem } as any); if (error) throw error; }
    },
    onSuccess: () => { toast.success("Meio de pagamento salvo!"); setForm(null); invalidar(); }, onError: (e: Error) => toast.error(e.message),
  });
  const atualizar = useMutation({ mutationFn: async (v: { id: string; active?: boolean; display_order?: number }) => { const { id, ...campos } = v; const { error } = await supabase.from("payment_methods").update(campos).eq("id", id); if (error) throw error; }, onSuccess: invalidar, onError: (e: Error) => toast.error(e.message) });
  const excluir = useMutation({ mutationFn: async (id: string) => { const { error } = await supabase.from("payment_methods").delete().eq("id", id); if (error) throw error; }, onSuccess: () => { toast.success("Meio de pagamento excluído."); invalidar(); }, onError: (e: Error) => toast.error(e.message) });
  function mover(i: number, dir: -1 | 1) { const a = metodos[i], b = metodos[i + dir]; if (!a || !b) return; atualizar.mutate({ id: a.id, display_order: b.display_order }); atualizar.mutate({ id: b.id, display_order: a.display_order }); }
  async function copiar(texto: string) { try { await navigator.clipboard.writeText(texto); toast.success("Chave Pix copiada!"); } catch { toast.error("Não foi possível copiar automaticamente."); } }
  async function conectar() { try { setConectando(true); await conectarMercadoPago(); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível conectar o Mercado Pago."); setConectando(false); } }

  async function salvarCheckout() {
    if (!shop) return;
    const handle = infinitePayTag.trim().replace(/^\$/, "").replace(/\s/g, "");
    if (checkoutMode === "infinitepay" && !handle) { toast.error("Informe sua InfiniteTag para ativar o checkout automático."); return; }
    if (checkoutMode === "infinitepay" && !/^[a-zA-Z0-9._-]{2,60}$/.test(handle)) { toast.error("Confira sua InfiniteTag. Use o identificador da conta, sem o símbolo $."); return; }
    setSavingCheckout(true);
    try {
      const settings = shop as typeof shop & CheckoutSettings;
      const values = { checkout_mode: checkoutMode, infinitepay_handle: handle || settings.infinitepay_handle || null };
      const { error } = await supabase.from("barbershops").update(values as never).eq("id", shop.id);
      if (error) throw error;
      qc.setQueryData(["shop"], { ...shop, ...values });
      await qc.invalidateQueries({ queryKey: ["shop"] });
      toast.success(checkoutMode === "infinitepay" ? "Checkout InfinitePay salvo com sucesso." : "Checkout WhatsApp salvo com sucesso.");
    } catch (error) {
      const details = error as { message?: string; details?: string; hint?: string };
      toast.error([details?.message, details?.details, details?.hint].filter(Boolean).join(" — ") || "Não foi possível salvar a configuração.");
    } finally { setSavingCheckout(false); }
  }

  return (
    <AdminShell title="Meios de pagamento" subtitle="Configure o checkout dos agendamentos e os meios de recebimento manuais." actions={checkoutMode === "whatsapp" ? <button className={btn} onClick={() => setForm(vazio)}><span className="flex items-center gap-2"><Plus className="h-4 w-4" /> ADICIONAR MEIO DE PAGAMENTO</span></button> : undefined}>
      <section className="mb-8 rounded-lg border border-border bg-card p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/5 text-primary"><CreditCard className="h-5 w-5" /></div>
          <div><h2 className="text-lg font-semibold">Checkout dos agendamentos</h2><p className="mt-1 text-sm text-muted-foreground">Escolha como seus clientes vão concluir o agendamento.</p></div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className={`flex cursor-pointer gap-3 rounded-lg border p-3 transition ${checkoutMode === "whatsapp" ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"}`}>
            <input type="radio" name="checkout-mode" value="whatsapp" checked={checkoutMode === "whatsapp"} onChange={() => setCheckoutMode("whatsapp")} className="mt-1 accent-current" />
            <span><span className="block text-sm font-medium">WhatsApp manual</span><span className="mt-1 block text-xs text-muted-foreground">Você combina e confirma o pagamento manualmente.</span></span>
          </label>
          <label className={`flex cursor-pointer gap-3 rounded-lg border p-3 transition ${checkoutMode === "infinitepay" ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"}`}>
            <input type="radio" name="checkout-mode" value="infinitepay" checked={checkoutMode === "infinitepay"} onChange={() => setCheckoutMode("infinitepay")} className="mt-1 accent-current" />
            <span><span className="block text-sm font-medium">InfinitePay automático</span><span className="mt-1 block text-xs text-muted-foreground">Pagamento online com confirmação automática.</span></span>
          </label>
        </div>
        {checkoutMode === "infinitepay" && <div className="mt-4 rounded-lg border border-border bg-background/50 p-4">
          <label className="block text-sm font-medium" htmlFor="payments-infinitepay-tag">Sua InfiniteTag</label>
          <div className="mt-2 flex items-center rounded-md border border-input bg-card focus-within:border-primary"><span className="px-3 text-muted-foreground">$</span><input id="payments-infinitepay-tag" value={infinitePayTag} onChange={(event) => setInfinitePayTag(event.target.value.replace("$", "").replace(/\s/g, ""))} placeholder="sua-infinite-tag" autoComplete="off" className="w-full bg-transparent px-2 py-2.5 text-sm outline-none" /></div>
          <details className="mt-3 text-xs text-muted-foreground"><summary className="cursor-pointer font-medium text-primary">Como ativar o Checkout Integrado?</summary><ol className="mt-2 list-decimal space-y-1 pl-5"><li>Abra o aplicativo InfinitePay e acesse Vendas.</li><li>Entre em Checkout e depois em Configurações.</li><li>Ative Habilitar Checkout Integrado.</li><li>Informe sua InfiniteTag aqui, sem o símbolo $.</li></ol><a href="https://app.infinitepay.io/external-checkout#configuracoes?enabled=true" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 font-semibold text-primary underline">Abrir configurações da InfinitePay <ExternalLink className="h-3 w-3" /></a></details>
          <p className="mt-2 text-xs text-muted-foreground">Pix, crédito e débito serão processados pela InfinitePay. Não é necessário cadastrar chave Pix nesta modalidade.</p>
        </div>}
        <div className="mt-4 flex justify-end"><button className={btn} onClick={salvarCheckout} disabled={savingCheckout}><span className="flex items-center gap-2"><Save className="h-4 w-4" />{savingCheckout ? "SALVANDO..." : "SALVAR CHECKOUT"}</span></button></div>
      </section>

      <section className="mb-8 rounded-lg border border-border bg-card p-5">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/5 text-primary"><CreditCard className="h-6 w-6" /></div>
            <div><h2 className="text-xl">Mercado Pago</h2><p className="mt-1 text-sm text-muted-foreground">Receba online e deixe o Mercado Pago dividir automaticamente R$ 0,49 para a plataforma em cada transação.</p>{mp.data?.connected ? <p className="mt-3 inline-flex items-center gap-2 text-sm text-primary"><CheckCircle2 className="h-4 w-4" /> Conta conectada {mp.data.liveMode ? "(produção)" : "(teste)"}</p> : <p className="mt-3 text-sm text-muted-foreground">Conta ainda não conectada.</p>}</div>
          </div>
          {mp.data?.connected ? <button className={btnGhost} onClick={conectar}><ExternalLink className="mr-2 h-4 w-4" /> RECONECTAR</button> : <button className={btn} disabled={conectando || mp.isLoading} onClick={conectar}>{conectando ? "ABRINDO MERCADO PAGO..." : "CONECTAR MERCADO PAGO"}</button>}
        </div>
        <div className="mt-4 rounded-md border border-border/60 bg-background/50 p-3 text-xs text-muted-foreground">Taxa da plataforma: <strong className="text-foreground">R$ 0,49 por transação</strong>. A tarifa própria do Mercado Pago continua sendo aplicada conforme as condições da conta do vendedor.</div>
      </section>

      {checkoutMode === "whatsapp" ? <>
      {form && <form className="mb-8 grid gap-4 rounded-lg border border-border bg-card p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); salvar.mutate(form); }}>
        <label className="sm:col-span-2"><span className="text-xs uppercase tracking-widest text-muted-foreground">Nome do meio de pagamento *</span><input className={input} placeholder="Ex.: Pix, Vale, Link de pagamento..." maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
        <label className="sm:col-span-2"><span className="text-xs uppercase tracking-widest text-muted-foreground">Descrição (opcional)</span><input className={input} maxLength={160} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <label><span className="text-xs uppercase tracking-widest text-muted-foreground">Ícone (opcional)</span><input className={input} placeholder="Ex.: 💳 ou PIX" maxLength={40} value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} /></label>
        <label className="flex items-center gap-3 pt-6 text-sm"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Ativo (aparece para o cliente)</label>
        {isPix(form.name) && <div className="sm:col-span-2 rounded-lg border border-primary/30 bg-primary/5 p-4"><p className="text-sm font-semibold text-primary">Configuração do Pix</p><p className="mt-1 text-xs text-muted-foreground">Opcional. Se preenchida, o cliente poderá copiar a chave em um clique.</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><label><span className="text-xs uppercase tracking-widest text-muted-foreground">Nome do beneficiário</span><input className={input + " mt-1"} placeholder="Ex.: João da Silva" value={form.pix_beneficiary} onChange={(e) => setForm({ ...form, pix_beneficiary: e.target.value })} /></label><label><span className="text-xs uppercase tracking-widest text-muted-foreground">Chave Pix</span><input className={input + " mt-1"} placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória" value={form.pix_key} onChange={(e) => setForm({ ...form, pix_key: e.target.value })} /></label></div></div>}
        <div className="flex gap-2 sm:col-span-2"><button className={btn} disabled={salvar.isPending}>{salvar.isPending ? "SALVANDO..." : "SALVAR"}</button><button type="button" className={btnGhost} onClick={() => setForm(null)}>Cancelar</button></div>
      </form>}

      {isLoading ? <Empty>Carregando...</Empty> : metodos.length === 0 ? <Empty>Nenhum meio de pagamento cadastrado.</Empty> : <div className="space-y-3">{metodos.map((m, i) => <div key={m.id} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-4"><div className="min-w-0"><p className="font-display text-lg">{m.icon ? `${m.icon} ` : ""}{m.name} <span className={`ml-2 rounded-full border px-2 py-0.5 text-[0.6rem] uppercase tracking-widest ${m.active ? "border-primary/50 text-primary" : "border-border text-muted-foreground"}`}>{m.active ? "Ativo" : "Inativo"}</span></p>{m.description && <p className="text-sm text-muted-foreground">{m.description}</p>}{isPix(m.name) && (m.pix_key || m.pix_beneficiary) && <div className="mt-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-xs"><p><span className="text-muted-foreground">Beneficiário:</span> {m.pix_beneficiary || "Não informado"}</p>{m.pix_key && <p className="mt-1 flex flex-wrap items-center gap-2"><span><span className="text-muted-foreground">Chave:</span> {m.pix_key}</span><button type="button" className="inline-flex items-center gap-1 text-primary hover:underline" onClick={() => copiar(m.pix_key!)}><Copy className="h-3 w-3" />Copiar</button></p>}</div>}</div><div className="flex flex-wrap items-center gap-2"><button className={btnGhost} onClick={() => mover(i, -1)} aria-label="Subir"><ArrowUp className="h-4 w-4" /></button><button className={btnGhost} onClick={() => mover(i, 1)} aria-label="Descer"><ArrowDown className="h-4 w-4" /></button><button className={btnGhost} onClick={() => atualizar.mutate({ id: m.id, active: !m.active })}>{m.active ? "Desativar" : "Ativar"}</button><button className={btnGhost} aria-label={`Editar ${m.name}`} onClick={() => setForm({ id: m.id, name: m.name, description: m.description ?? "", icon: m.icon ?? "", active: m.active, pix_key: m.pix_key ?? "", pix_beneficiary: m.pix_beneficiary ?? "" })}><Pencil className="h-4 w-4" /></button><button className={`${btnGhost} hover:border-destructive hover:text-destructive`} aria-label={`Excluir ${m.name}`} onClick={() => excluir.mutate(m.id)}><Trash2 className="h-4 w-4" /></button></div></div>)}</div>}
      </> : <div className="rounded-lg border border-border bg-background/40 p-4 text-sm text-muted-foreground">Os meios de pagamento manuais e a chave Pix cadastrada ficam preservados, mas não são solicitados no agendamento enquanto o Checkout InfinitePay estiver ativo. Pix, crédito e débito são processados diretamente pela InfinitePay.</div>}

    </AdminShell>
  );
}
