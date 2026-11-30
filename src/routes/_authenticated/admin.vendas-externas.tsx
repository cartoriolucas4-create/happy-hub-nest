import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { ArrowUpRight, Banknote, Barcode, Check, ChevronDown, Minus, Package, Pencil, Plus, Receipt, Search, Scissors, ShoppingCart, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell, Empty, btnGhost, input } from "@/components/admin/AdminShell";
import { useShop } from "@/lib/shop";
import { brl, formatBrlInput } from "@/lib/barber";


export const Route = createFileRoute("/_authenticated/admin/vendas-externas")({ head: () => ({ meta: [{ title: "Vendas Externas | BarberFlow" }, { name: "robots", content: "noindex" }] }), component: VendasExternas });
type CatalogItem = { id: string; name: string; price: number; kind: "service" | "product"; service_id?: string; product_id?: string; duration?: number; barcode?: string | null };
type CartItem = CatalogItem & { quantity: number };
type ProductForm = { id?: string; name: string; description: string; price: string; costPrice: string; barcode: string; active: boolean };
type ServiceForm = { name: string; description: string; price: string; duration: string; active: boolean };
const emptyProduct: ProductForm = { name: "", description: "", price: "", costPrice: "", barcode: "", active: true };
const emptyService: ServiceForm = { name: "", description: "", price: "", duration: "30", active: true };
const fallbackPayments = ["Dinheiro", "Pix", "Cartão de débito", "Cartão de crédito", "Outro"];
function money(value: string) { const number = Number(value.replace(/\./g, "").replace(",", ".")); return Number.isFinite(number) ? number : NaN; }
function playBarcodeBeep() {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "square";
    oscillator.frequency.setValueAtTime(1850, context.currentTime);
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.16, context.currentTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.12);
    oscillator.connect(gain); gain.connect(context.destination);
    oscillator.start(); oscillator.stop(context.currentTime + 0.13);
    oscillator.onended = () => { void context.close(); };
  } catch { /* áudio indisponível */ }
}


function CommissionPanel() {
  const { data: shop } = useShop();
  const db = supabase as any;
  const qc = useQueryClient();
  const hoje = new Date();
  const hojeIso = new Date(hoje.getTime() - hoje.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const [de, setDe] = useState(`${hojeIso.slice(0, 8)}01`);
  const dataLimitePadrao = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 30);
  const atePadraoIso = `${dataLimitePadrao.getFullYear()}-${String(dataLimitePadrao.getMonth() + 1).padStart(2, "0")}-${String(dataLimitePadrao.getDate()).padStart(2, "0")}`;
  const [ate, setAte] = useState(atePadraoIso);
  const [barberId, setBarberId] = useState("");
  const [status, setStatus] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["commission-entries", shop?.id, de, ate, barberId, status],
    enabled: Boolean(shop?.id),
    queryFn: async () => {
      const { data: rawEntries, error } = await db.from("commission_entries")
        .select("id,barber_id,service_id,source_type,competencia,descricao,base_amount,commission_type,commission_value,commission_amount,status,paid_at,payment_method,payment_note,created_at")
        .eq("barbershop_id", shop!.id).gte("competencia", de).lte("competencia", ate)
        .order("competencia", { ascending: false }).order("created_at", { ascending: false });
      if (error) throw error;
      let result = rawEntries ?? [];
      if (barberId) result = result.filter((item: any) => item.barber_id === barberId);
      if (status) result = result.filter((item: any) => item.status === status);
      const barberIds = [...new Set(result.map((item: any) => item.barber_id).filter(Boolean))];
      const serviceIds = [...new Set(result.map((item: any) => item.service_id).filter(Boolean))];
      const [{ data: barberRows }, { data: serviceRows }] = await Promise.all([
        barberIds.length ? db.from("barbers").select("id,nome").in("id", barberIds).eq("barbershop_id", shop!.id) : Promise.resolve({ data: [] }),
        serviceIds.length ? db.from("services").select("id,nome").in("id", serviceIds).eq("barbershop_id", shop!.id) : Promise.resolve({ data: [] }),
      ]);
      const barberMap = new Map((barberRows ?? []).map((x: any) => [x.id, x]));
      const serviceMap = new Map((serviceRows ?? []).map((x: any) => [x.id, x]));
      return result.map((item: any) => ({ ...item, barbers: barberMap.get(item.barber_id) ?? null, services: serviceMap.get(item.service_id) ?? null }));
    },
    // Mantém o painel sincronizado mesmo quando a comissão é gerada em outra aba/dispositivo.
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  });
  const { data: barbers = [] } = useQuery({ queryKey: ["commission-barbers", shop?.id], enabled: Boolean(shop?.id), queryFn: async () => { const { data, error } = await db.from("barbers").select("id,nome").eq("barbershop_id", shop!.id).eq("ativo", true).order("nome"); if (error) throw error; return data ?? []; } });
  const { data: commissionRules = [] } = useQuery({ queryKey: ["commission-rules-active", shop?.id], enabled: Boolean(shop?.id), queryFn: async () => { const { data, error } = await db.from("barber_commission_rules").select("barber_id").eq("barbershop_id", shop!.id).eq("active", true); if (error) throw error; return data ?? []; } });
  const barbersWithoutRule = (barbers as any[]).filter((barber) => !(commissionRules as any[]).some((rule) => rule.barber_id === barber.id));
  const { data: paymentMethods = [] } = useQuery({ queryKey: ["commission-payment-methods", shop?.id], enabled: Boolean(shop?.id), queryFn: async () => { const { data, error } = await db.from("payment_methods").select("id,name").eq("barbershop_id", shop!.id).eq("active", true).order("display_order"); if (error) throw error; return data ?? []; } });
  const summary = useMemo(() => {
    const map = new Map<string, any>();
    for (const item of entries as any[]) {
      const current = map.get(item.barber_id) ?? { barber_id: item.barber_id, nome: item.barbers?.nome ?? "Profissional", pendente: 0, pago: 0, total: 0 };
      const value = Number(item.commission_amount ?? 0); current.total += value;
      if (item.status === "pendente") current.pendente += value;
      if (item.status === "pago") current.pago += value;
      map.set(item.barber_id, current);
    }
    return Array.from(map.values()).sort((a, b) => b.pendente - a.pendente || a.nome.localeCompare(b.nome));
  }, [entries]);
  const totalPendente = summary.reduce((s, x) => s + x.pendente, 0);
  const totalPago = summary.reduce((s, x) => s + x.pago, 0);
  const totalGerado = summary.reduce((s, x) => s + x.total, 0);
  async function pagar(targetBarberId: string) {
    if (!paymentMethod) { toast.error("Selecione a forma de pagamento."); return; }
    try {
      const { data, error } = await db.rpc("pagar_comissoes", { p_barber_id: targetBarberId, p_from: de, p_to: ate, p_payment_method: paymentMethod, p_notes: paymentNote.trim() || null });
      if (error) throw error;
      toast.success(`Pagamento registrado: ${brl(Number(data ?? 0))}.`);
      await qc.invalidateQueries({ queryKey: ["commission-entries"] });
    } catch (e: any) { toast.error(e.message); }
  }
  return <section className="space-y-6">
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between"><div><p className="text-xs uppercase tracking-[0.18em] text-primary">Gestão de comissões</p><h2 className="mt-1 text-2xl font-semibold">Quanto cada profissional tem a receber</h2><p className="mt-1 max-w-2xl text-sm text-muted-foreground">As comissões são congeladas quando o atendimento ou venda é confirmado. Alterações futuras não mudam o histórico.</p></div><div className="grid grid-cols-3 gap-2"><Metric label="Gerado" value={brl(totalGerado)} hint="Período" icon={Banknote} /><Metric label="Pendente" value={brl(totalPendente)} hint="A pagar" icon={Receipt} /><Metric label="Pago" value={brl(totalPago)} hint="Registrado" icon={Check} /></div></div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="text-xs uppercase tracking-wider text-muted-foreground">De<input type="date" className={`${input} mt-1`} value={de} onChange={(e) => setDe(e.target.value)} /></label><label className="text-xs uppercase tracking-wider text-muted-foreground">Até<input type="date" className={`${input} mt-1`} value={ate} onChange={(e) => setAte(e.target.value)} /></label><label className="text-xs uppercase tracking-wider text-muted-foreground">Profissional<select className={`${input} mt-1`} value={barberId} onChange={(e) => setBarberId(e.target.value)}><option value="">Todos</option>{(barbers as any[]).map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}</select></label><label className="text-xs uppercase tracking-wider text-muted-foreground">Status<select className={`${input} mt-1`} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos</option><option value="pendente">Pendentes</option><option value="pago">Pagas</option><option value="cancelado">Canceladas</option></select></label></div>
    </div>
    {barbersWithoutRule.length > 0 && <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4"><p className="text-sm font-semibold text-amber-400">Profissionais sem comissão configurada</p><p className="mt-1 text-sm text-muted-foreground">Estes profissionais não geram valores a pagar até que uma regra de comissão seja definida em Barbeiros. Depois de salvar a regra, os atendimentos confirmados do período serão incluídos automaticamente, sem alterar pagamentos já registrados.</p><p className="mt-2 text-sm text-amber-300">{barbersWithoutRule.map((barber: any) => barber.nome).join(" · ")}</p></div>}
    <div className="rounded-2xl border border-primary/20 bg-primary/5 p-5"><div className="flex flex-col gap-3 lg:flex-row lg:items-end"><div className="flex-1"><p className="text-xs uppercase tracking-wider text-primary">Registrar pagamento</p><p className="mt-1 text-sm text-muted-foreground">Escolha a forma de pagamento e depois pague cada profissional no cartão correspondente.</p></div><label className="w-full lg:max-w-xs text-xs uppercase tracking-wider text-muted-foreground">Forma<select className={`${input} mt-1`} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}><option value="">Selecione...</option>{(paymentMethods as any[]).map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}<option value="Outro">Outro</option></select></label><label className="w-full lg:max-w-xs text-xs uppercase tracking-wider text-muted-foreground">Observação<input className={`${input} mt-1`} value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} placeholder="Ex.: pagamento de setembro" /></label></div></div>
    <div className="grid gap-3 md:grid-cols-2">{summary.map((item) => <div key={item.barber_id} className="rounded-xl border border-border bg-card p-5"><div className="flex items-start justify-between"><div><p className="text-lg font-semibold">{item.nome}</p><p className="text-xs text-muted-foreground">Período selecionado</p></div><span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs text-primary">{item.pendente > 0 ? "Pendente" : "Em dia"}</span></div><div className="mt-5 grid grid-cols-3 gap-3"><div><p className="text-xs text-muted-foreground">Gerado</p><p className="font-semibold">{brl(item.total)}</p></div><div><p className="text-xs text-muted-foreground">Pago</p><p className="font-semibold">{brl(item.pago)}</p></div><div><p className="text-xs text-muted-foreground">A pagar</p><p className="font-semibold text-primary">{brl(item.pendente)}</p></div></div><button type="button" disabled={!item.pendente || !paymentMethod} onClick={() => pagar(item.barber_id)} className="mt-5 w-full rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40">{item.pendente ? "REGISTRAR PAGAMENTO" : "SEM PENDÊNCIAS"}</button></div>)}{!summary.length && !isLoading && <Empty>Nenhuma comissão encontrada no período.</Empty>}{isLoading && <Empty>Carregando comissões...</Empty>}</div>
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6"><h3 className="text-xl font-semibold">Detalhamento das comissões</h3><p className="mt-1 text-sm text-muted-foreground">Veja exatamente qual atendimento ou venda gerou cada valor.</p><div className="mt-5 overflow-x-auto rounded-xl border border-border"><table className="w-full min-w-[900px] text-left text-sm"><thead className="border-b border-border bg-secondary/30 text-[11px] uppercase tracking-wider text-muted-foreground"><tr><th className="px-4 py-3">Data</th><th className="px-4 py-3">Profissional</th><th className="px-4 py-3">Origem</th><th className="px-4 py-3">Serviço</th><th className="px-4 py-3">Base</th><th className="px-4 py-3">Regra</th><th className="px-4 py-3">Comissão</th><th className="px-4 py-3">Status</th></tr></thead><tbody>{(entries as any[]).map((item) => <tr key={item.id} className="border-b border-border/70 last:border-0"><td className="px-4 py-3 whitespace-nowrap">{new Date(`${item.competencia}T12:00:00`).toLocaleDateString("pt-BR")}</td><td className="px-4 py-3">{item.barbers?.nome ?? "—"}</td><td className="px-4 py-3">{item.source_type === "agendamento" ? "Agendamento" : "Venda"}</td><td className="px-4 py-3">{item.services?.nome ?? item.descricao}</td><td className="px-4 py-3">{brl(item.base_amount)}</td><td className="px-4 py-3">{item.commission_type === "percentual" ? `${Number(item.commission_value).toLocaleString("pt-BR")}%` : brl(item.commission_value)}</td><td className="px-4 py-3 font-semibold text-primary">{brl(item.commission_amount)}</td><td className="px-4 py-3">{item.status === "pago" ? `Pago · ${item.paid_at ? new Date(item.paid_at).toLocaleDateString("pt-BR") : ""}` : item.status === "cancelado" ? "Cancelado" : "Pendente"}</td></tr>)}</tbody></table></div></div>
  </section>;
}

function VendasExternas() {
  const { data: shop } = useShop();
  const qc = useQueryClient();
  const db = supabase as any;
  const [saleOpen, setSaleOpen] = useState(false);
  const [salesTab, setSalesTab] = useState<"vendas" | "comissoes">("vendas");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discount, setDiscount] = useState("");
  const [barberId, setBarberId] = useState("");
  const [clientId, setClientId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [productForm, setProductForm] = useState<ProductForm | null>(null);
  const [serviceForm, setServiceForm] = useState<ServiceForm | null>(null);
  const enabled = Boolean(shop?.id);

  const { data: services = [], isLoading: loadingServices } = useQuery({ queryKey: ["external-services", shop?.id], enabled, queryFn: async () => { const { data, error } = await db.from("services").select("id,nome,descricao,preco,duracao_minutos,ativo").eq("barbershop_id", shop!.id).order("nome"); if (error) throw error; return data ?? []; } });
  const { data: products = [], isLoading: loadingProducts } = useQuery({ queryKey: ["external-products", shop?.id], enabled, queryFn: async () => { const { data, error } = await db.from("external_products").select("id,barbershop_id,name,description,price,cost_price,active,barcode").eq("barbershop_id", shop!.id).order("name"); if (error) throw error; return data ?? []; } });
  const { data: barbers = [] } = useQuery({ queryKey: ["external-barbers", shop?.id], enabled, queryFn: async () => { const { data, error } = await db.from("barbers").select("id,nome").eq("barbershop_id", shop!.id).eq("ativo", true).order("nome"); if (error) throw error; return data ?? []; } });
  const { data: clients = [] } = useQuery({ queryKey: ["external-clients", shop?.id], enabled, queryFn: async () => { const { data, error } = await db.from("customers").select("id,nome,telefone").eq("barbershop_id", shop!.id).order("nome").limit(500); if (error) throw error; return data ?? []; } });
  const { data: paymentMethods = [] } = useQuery({ queryKey: ["external-payment-methods", shop?.id], enabled, queryFn: async () => { const { data, error } = await db.from("payment_methods").select("id,name").eq("barbershop_id", shop!.id).eq("active", true).order("name"); if (error) throw error; return data ?? []; } });
  const { data: sales = [], isLoading: loadingSales } = useQuery({ queryKey: ["external-sales", shop?.id], enabled, queryFn: async () => { const { data, error } = await db.from("external_sales").select("id,total,subtotal,discount,status,sold_at,payment_method,barbers(nome),customers(nome)").eq("barbershop_id", shop!.id).order("sold_at", { ascending: false }).limit(100); if (error) throw error; return data ?? []; } });
  const { data: todaySummary = [] } = useQuery({ queryKey: ["external-sales-today", shop?.id], enabled, queryFn: async () => { const start = new Date(); start.setHours(0, 0, 0, 0); const { data, error } = await db.from("external_sales").select("total").eq("barbershop_id", shop!.id).eq("status", "finalizada").gte("sold_at", start.toISOString()); if (error) throw error; return data ?? []; } });

  const catalog = useMemo<CatalogItem[]>(() => [
    ...services.filter((s: any) => s.ativo).map((s: any) => ({ id: s.id, name: s.nome, price: Number(s.preco), kind: "service" as const, service_id: s.id, duration: Number(s.duracao_minutos ?? 0) })),
    ...products.filter((p: any) => p.active).map((p: any) => ({ id: p.id, name: p.name, price: Number(p.price), kind: "product" as const, product_id: p.id, barcode: p.barcode ?? null })),
  ], [services, products]);
  const normalizedSearch = search.toLowerCase().trim();
  const filtered = catalog.filter((item) => item.name.toLowerCase().includes(normalizedSearch) || (item.barcode ?? "").toLowerCase().includes(normalizedSearch));
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discountValue = Math.max(0, money(discount) || 0);
  const total = Math.max(0, subtotal - discountValue);
  const todayTotal = (todaySummary as any[]).reduce((sum, item) => sum + Number(item.total), 0);
  const history = (sales as any[]).filter((sale) => `${sale.customers?.nome ?? ""} ${sale.barbers?.nome ?? ""} ${sale.payment_method ?? ""}`.toLowerCase().includes(historySearch.toLowerCase().trim()));

  function addItem(item: CatalogItem) { setCart((current) => { const found = current.find((x) => x.id === item.id && x.kind === item.kind); return found ? current.map((x) => x === found ? { ...x, quantity: x.quantity + 1 } : x) : [...current, { ...item, quantity: 1 }]; }); }
  function changeQuantity(id: string, kind: CatalogItem["kind"], delta: number) { setCart((current) => current.map((item) => item.id === id && item.kind === kind ? { ...item, quantity: item.quantity + delta } : item).filter((item) => item.quantity > 0)); }
  function openSale(item?: CatalogItem) { setSearch(""); setSaleOpen(true); if (item) addItem(item); }
  function closeSale() { setSaleOpen(false); setCart([]); setDiscount(""); setBarberId(""); setClientId(""); setPaymentMethod(""); setSearch(""); }

  const createSale = useMutation({ mutationFn: async () => { if (!cart.length) throw new Error("Adicione pelo menos um item."); if (!paymentMethod) throw new Error("Selecione a forma de pagamento."); if (discountValue > subtotal) throw new Error("O desconto não pode superar o subtotal."); const selected = paymentMethods.find((p: any) => p.name === paymentMethod); const { error } = await db.rpc("create_external_sale", { p_barber_id: barberId || null, p_client_id: clientId || null, p_payment_method: paymentMethod, p_payment_method_id: selected?.id ?? null, p_discount: discountValue, p_items: cart.map((item) => ({ service_id: item.service_id ?? null, product_id: item.product_id ?? null, quantity: item.quantity })) }); if (error) throw error; }, onSuccess: () => { toast.success("Venda realizada com sucesso."); closeSale(); qc.invalidateQueries({ queryKey: ["external-sales"] }); qc.invalidateQueries({ queryKey: ["external-sales-today"] }); qc.invalidateQueries({ queryKey: ["financial-summary"] }); qc.invalidateQueries({ queryKey: ["financial-summary-direct"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); }, onError: (e: Error) => toast.error(e.message) });
  const saveProduct = useMutation({ mutationFn: async (f: ProductForm) => { if (!shop) throw new Error("Barbearia não identificada."); const price = money(f.price); const costPrice = money(f.costPrice); if (!f.name.trim() || !Number.isFinite(price) || price < 0 || !Number.isFinite(costPrice) || costPrice < 0) throw new Error("Informe nome, preço e preço de custo válidos."); const barcode = f.barcode.trim().replace(/\\s+/g, "") || null; const payload = { barbershop_id: shop.id, name: f.name.trim(), description: f.description.trim() || null, price, cost_price: costPrice, active: f.active, barcode, updated_at: new Date().toISOString() }; const res = f.id ? await db.from("external_products").update(payload).eq("id", f.id).eq("barbershop_id", shop.id) : await db.from("external_products").insert(payload); if (res.error) throw res.error; }, onSuccess: (_data: unknown, variables: ProductForm) => { if (variables.barcode.trim()) playBarcodeBeep(); toast.success("Produto salvo!"); setProductForm(null); qc.invalidateQueries({ queryKey: ["external-products", shop?.id] }); }, onError: (e: Error) => toast.error(e.message) });
  const deleteProduct = useMutation({ mutationFn: async (id: string) => { const { error } = await db.from("external_products").delete().eq("id", id).eq("barbershop_id", shop!.id); if (error) throw error; }, onSuccess: () => { toast.success("Produto excluído."); qc.invalidateQueries({ queryKey: ["external-products", shop?.id] }); }, onError: (e: Error) => toast.error(e.message) });
  const saveService = useMutation({ mutationFn: async (f: ServiceForm) => { if (!shop) throw new Error("Barbearia não identificada."); const price = money(f.price); const duration = Number(f.duration); if (!f.name.trim() || !Number.isFinite(price) || price < 0 || !Number.isInteger(duration) || duration < 5 || duration > 480) throw new Error("Informe nome, preço e duração válidos."); const { error } = await db.from("services").insert({ barbershop_id: shop.id, nome: f.name.trim(), descricao: f.description.trim() || null, preco: price, duracao_minutos: duration, ativo: f.active }); if (error) throw error; }, onSuccess: () => { toast.success("Serviço criado e disponível em Serviços e Vendas Externas."); setServiceForm(null); qc.invalidateQueries({ queryKey: ["external-services", shop?.id] }); qc.invalidateQueries({ queryKey: ["servicos", shop?.id] }); qc.invalidateQueries({ queryKey: ["agendar-base"] }); }, onError: (e: Error) => toast.error(e.message) });
  const cancelSale = useMutation({ mutationFn: async (id: string) => { const { error } = await db.rpc("cancel_external_sale", { p_sale_id: id }); if (error) throw error; }, onSuccess: () => { toast.success("Venda cancelada."); qc.invalidateQueries({ queryKey: ["external-sales"] }); qc.invalidateQueries({ queryKey: ["external-sales-today"] }); qc.invalidateQueries({ queryKey: ["financial-summary"] }); qc.invalidateQueries({ queryKey: ["financial-summary-direct"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); }, onError: (e: Error) => toast.error(e.message) });

  const newSaleButton = <button type="button" onClick={() => openSale()} className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold tracking-wide text-primary-foreground shadow-lg shadow-primary/10 transition hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0"><Plus className="h-5 w-5" /> Nova venda <ArrowUpRight className="h-4 w-4 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /></button>;

  return <AdminShell title="Vendas" subtitle={salesTab === "vendas" ? "Registre vendas presenciais e acompanhe o caixa." : "Acompanhe e pague as comissões dos profissionais."} actions={salesTab === "vendas" ? newSaleButton : undefined}>
     <div className="mb-6 flex w-fit rounded-lg border border-border bg-card p-1"><button type="button" onClick={() => setSalesTab("vendas")} className={`rounded-md px-4 py-2 text-sm font-medium ${salesTab === "vendas" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>Vendas</button><button type="button" onClick={() => setSalesTab("comissoes")} className={`rounded-md px-4 py-2 text-sm font-medium ${salesTab === "comissoes" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>Comissões</button></div>
     <div className={salesTab === "vendas" ? "" : "hidden"}>
    <section className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7"><div className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-primary/10 blur-3xl" /><div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between"><div className="max-w-2xl"><div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary"><Receipt className="h-3.5 w-3.5" /> Caixa presencial</div><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Registre uma venda em poucos segundos.</h1><p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">Use esta área para vendas feitas no balcão. Agendamentos e pagamentos feitos pelo seu link entram automaticamente no fluxo online.</p></div><div className="shrink-0">{newSaleButton}</div></div></section>
    <div className="mt-5 grid gap-3 sm:grid-cols-3"><Metric label="Faturamento hoje" value={brl(todayTotal)} hint="Vendas presenciais finalizadas" icon={Banknote} /><Metric label="Vendas hoje" value={String(todaySummary.length)} hint="Operações registradas no caixa" icon={Receipt} /><Metric label="Itens disponíveis" value={String(catalog.length)} hint="Serviços e produtos ativos" icon={ShoppingCart} /></div>
    <section className="mt-8 rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><div className="flex items-center gap-2"><ShoppingCart className="h-5 w-5 text-primary" /><h2 className="text-xl font-semibold">Catálogo para venda</h2></div><p className="mt-1 text-sm text-muted-foreground">Escolha um item para abrir uma nova venda já com ele no carrinho.</p></div><div className="flex flex-wrap gap-2"><button className="group inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-md shadow-primary/10 transition hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0" onClick={() => setServiceForm(emptyService)}><Scissors className="h-4 w-4" /> Cadastrar serviço <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /></button><button className="group inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-md shadow-primary/10 transition hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0" onClick={() => setProductForm(emptyProduct)}><Package className="h-4 w-4" /> Cadastrar produto <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /></button></div></div><div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{catalog.map((item) => <button key={`${item.kind}-${item.id}`} type="button" onClick={() => openSale(item)} className="group flex items-center gap-3 rounded-xl border border-border bg-background p-4 text-left transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">{item.kind === "service" ? <Scissors className="h-5 w-5" /> : <Package className="h-5 w-5" />}</span><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{item.name}</span><span className="mt-1 block text-xs text-muted-foreground">{item.kind === "service" ? `Serviço${item.duration ? ` · ${item.duration} min` : ""}` : "Produto"}</span></span><span className="shrink-0 text-right"><span className="block font-semibold text-primary">{brl(item.price)}</span><span className="mt-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground opacity-0 transition group-hover:opacity-100">Vender</span></span></button>)}{!catalog.length && !loadingServices && !loadingProducts && <Empty>Nenhum item ativo disponível para venda.</Empty>}</div></section>
    <section className="mt-8 rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-xl font-semibold">Produtos cadastrados</h2><p className="mt-1 text-sm text-muted-foreground">Gerencie preço, custo e disponibilidade dos produtos vendidos presencialmente.</p></div></div><div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{products.map((p: any) => <div key={p.id} className="overflow-hidden rounded-xl border border-border bg-background"><div className="flex h-24 items-center justify-center bg-secondary/20 text-primary"><Package className="h-10 w-10" /></div><div className="p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{p.name}</p><p className="mt-1 text-xs text-muted-foreground">{brl(p.price)} · Custo {brl(p.cost_price)} · {p.active ? "Ativo" : "Inativo"}</p>{p.barcode && <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Barcode className="h-3.5 w-3.5" /> {p.barcode}</p>}</div><span className="rounded-lg bg-primary/10 p-2 text-primary"><Package className="h-4 w-4" /></span></div><div className="mt-4 flex gap-2"><button className={`${btnGhost} rounded-lg px-3 py-2`} onClick={() => setProductForm({ id: p.id, name: p.name, description: p.description ?? "", price: formatBrlInput(String(Math.round(Number(p.price) * 100))), costPrice: formatBrlInput(String(Math.round(Number(p.cost_price) * 100))), active: Boolean(p.active), barcode: p.barcode ?? "" })}><Pencil className="h-3.5 w-3.5" /> Editar</button><button className="inline-flex items-center gap-1 rounded-lg border border-destructive/20 px-3 py-2 text-xs text-destructive hover:bg-destructive/10" onClick={() => { if (confirm("Excluir este produto?")) deleteProduct.mutate(p.id); }}><Trash2 className="h-3.5 w-3.5" /> Excluir</button></div></div></div>)}{!products.length && !loadingProducts && <Empty>Nenhum produto cadastrado.</Empty>}</div></section>
    <section className="mt-8 rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-xl font-semibold">Histórico de vendas</h2><p className="mt-1 text-sm text-muted-foreground">Acompanhe tudo que foi lançado no caixa presencial.</p></div><div className="relative w-full sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} placeholder="Buscar cliente, barbeiro..." className={`${input} pl-9`} /></div></div><div className="mt-5 overflow-x-auto rounded-xl border border-border"><table className="w-full min-w-[780px] text-left text-sm"><thead className="border-b border-border bg-secondary/30 text-[11px] uppercase tracking-wider text-muted-foreground"><tr><th className="px-4 py-3">Data</th><th className="px-4 py-3">Barbeiro</th><th className="px-4 py-3">Cliente</th><th className="px-4 py-3">Pagamento</th><th className="px-4 py-3">Total</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Ações</th></tr></thead><tbody>{loadingSales && <tr><td colSpan={7} className="p-6"><Empty>Carregando...</Empty></td></tr>}{!loadingSales && !history.length && <tr><td colSpan={7} className="p-8"><Empty>Nenhuma venda encontrada.</Empty></td></tr>}{history.map((sale: any) => <tr key={sale.id} className="border-b border-border/70 last:border-0 hover:bg-secondary/20"><td className="whitespace-nowrap px-4 py-3.5 text-muted-foreground">{new Date(sale.sold_at).toLocaleString("pt-BR")}</td><td className="px-4 py-3.5">{sale.barbers?.nome ?? "—"}</td><td className="px-4 py-3.5">{sale.customers?.nome ?? "Sem cliente"}</td><td className="px-4 py-3.5">{sale.payment_method}</td><td className="px-4 py-3.5 font-semibold">{brl(sale.total)}</td><td className="px-4 py-3.5"><span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${sale.status === "finalizada" ? "bg-emerald-500/10 text-emerald-500" : "bg-destructive/10 text-destructive"}`}>{sale.status === "finalizada" && <Check className="h-3 w-3" />}{sale.status === "finalizada" ? "Finalizada" : "Cancelada"}</span></td><td className="px-4 py-3.5 text-right">{sale.status === "finalizada" && <button className="text-xs font-medium text-destructive hover:underline" onClick={() => { if (confirm("Cancelar esta venda? Ela deixará de entrar no faturamento.")) cancelSale.mutate(sale.id); }}>Cancelar</button>}</td></tr>)}</tbody></table></div></section>
    {saleOpen && <SaleDialog search={search} setSearch={setSearch} filtered={filtered} catalog={catalog} addItem={addItem} cart={cart} changeQuantity={changeQuantity} barberId={barberId} setBarberId={setBarberId} clientId={clientId} setClientId={setClientId} paymentMethod={paymentMethod} setPaymentMethod={setPaymentMethod} paymentMethods={paymentMethods as any[]} barbers={barbers as any[]} clients={clients as any[]} discount={discount} setDiscount={setDiscount} subtotal={subtotal} discountValue={discountValue} total={total} saving={createSale.isPending} onSubmit={() => createSale.mutate()} onClose={closeSale} />}
    {productForm && <ProductDialog form={productForm} setForm={setProductForm} onSave={() => saveProduct.mutate(productForm)} saving={saveProduct.isPending} />}
    {serviceForm && <ServiceDialog form={serviceForm} setForm={setServiceForm} onSave={() => saveService.mutate(serviceForm)} saving={saveService.isPending} />}
     </div>
     <div className={salesTab === "comissoes" ? "" : "hidden"}><CommissionPanel /></div>
  </AdminShell>;
}

function Metric({ icon: Icon, label, value, hint }: { icon: React.ElementType; label: string; value: string; hint: string }) { return <div className="rounded-xl border border-border bg-card p-4 sm:p-5"><div className="flex items-center justify-between"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span><ArrowUpRight className="h-4 w-4 text-muted-foreground/50" /></div><p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold tracking-tight">{value}</p><p className="mt-1 text-xs text-muted-foreground">{hint}</p></div>; }

function SaleDialog({ search, setSearch, filtered, catalog, addItem, cart, changeQuantity, barberId, setBarberId, clientId, setClientId, paymentMethod, setPaymentMethod, paymentMethods, barbers, clients, discount, setDiscount, subtotal, discountValue, total, saving, onSubmit, onClose }: any) { const [scannerOpen, setScannerOpen] = useState(false); const handleBarcode = (code: string) => { const normalizedCode = code.trim().replace(/\\s+/g, ""); const product = catalog.find((item: CatalogItem) => item.kind === "product" && item.barcode?.trim() === normalizedCode) ?? null; if (product) { addItem(product); toast.success(`${product.name} · ${brl(product.price)} adicionado ao carrinho.`); return true; } toast.error("Nenhum produto com esse código foi encontrado."); return false; }; return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5" role="dialog" aria-modal="true"><div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl"><div className="flex items-center justify-between border-b border-border bg-card px-5 py-4 sm:px-6"><div><div className="flex items-center gap-2"><Receipt className="h-5 w-5 text-primary" /><h2 className="text-xl font-semibold">Nova venda</h2></div><p className="mt-1 text-xs text-muted-foreground">Venda presencial · nenhum agendamento será criado.</p></div><button className="rounded-lg border border-border p-2 text-muted-foreground hover:text-foreground" onClick={onClose} aria-label="Fechar"><X className="h-5 w-5" /></button></div><div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[1fr_360px]"><div className="min-w-0 p-5 sm:p-6"><div className="flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar serviço ou produto..." className={`${input} pl-9`} /></div><button type="button" onClick={() => setScannerOpen(true)} className={`${btnGhost} rounded-lg`}><Barcode className="h-4 w-4" /> Ler código</button><button type="button" onClick={() => setSearch("")} className={`${btnGhost} rounded-lg`}><ChevronDown className="h-4 w-4" /> Ver catálogo</button></div><div className="mt-5 grid gap-3 sm:grid-cols-2">{filtered.map((item: CatalogItem) => <button key={`${item.kind}-${item.id}`} type="button" onClick={() => addItem(item)} className="flex items-center gap-3 rounded-xl border border-border p-4 text-left transition hover:border-primary/50 hover:bg-primary/5"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">{item.kind === "service" ? <Scissors className="h-5 w-5" /> : <Package className="h-5 w-5" />}</span><span className="min-w-0 flex-1"><span className="block truncate font-medium">{item.name}</span><span className="block text-xs text-muted-foreground">{item.kind === "service" ? "Serviço" : "Produto"}</span></span><span className="font-semibold text-primary">{brl(item.price)}</span></button>)}{!filtered.length && <Empty>Nenhum item encontrado.</Empty>}</div></div><aside className="border-t border-border bg-card/50 p-5 sm:p-6 lg:border-l lg:border-t-0"><div className="flex items-center justify-between"><div><h3 className="font-semibold">Resumo da venda</h3><p className="text-xs text-muted-foreground">Confira antes de finalizar.</p></div><span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">{cart.reduce((n: number, i: CartItem) => n + i.quantity, 0)} item(ns)</span></div><div className="mt-4 space-y-2">{cart.length ? cart.map((item: CartItem) => <div key={`${item.kind}-${item.id}`} className="rounded-lg border border-border bg-background p-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{item.name}</p><p className="mt-0.5 text-xs text-muted-foreground">{brl(item.price)} cada</p></div><p className="font-semibold">{brl(item.price * item.quantity)}</p></div><div className="mt-2 flex items-center justify-end gap-2"><button type="button" onClick={() => changeQuantity(item.id, item.kind, -1)} className="rounded-md border border-border p-1.5 hover:border-primary"><Minus className="h-3.5 w-3.5" /></button><span className="w-5 text-center text-sm">{item.quantity}</span><button type="button" onClick={() => changeQuantity(item.id, item.kind, 1)} className="rounded-md border border-border p-1.5 hover:border-primary"><Plus className="h-3.5 w-3.5" /></button></div></div>) : <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground"><ShoppingCart className="mx-auto mb-2 h-6 w-6" />Adicione itens ao carrinho.</div>}</div><div className="mt-5 space-y-3"><label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Barbeiro<select value={barberId} onChange={(e) => setBarberId(e.target.value)} className={`${input} mt-1`}><option value="">Selecionar (opcional)</option>{barbers.map((b: any) => <option key={b.id} value={b.id}>{b.nome}</option>)}</select></label><label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Cliente<select value={clientId} onChange={(e) => setClientId(e.target.value)} className={`${input} mt-1`}><option value="">Sem cliente</option>{clients.map((c: any) => <option key={c.id} value={c.id}>{c.nome}{c.telefone ? ` · ${c.telefone}` : ""}</option>)}</select></label><label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Forma de pagamento<select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className={`${input} mt-1`}><option value="">Selecionar forma</option>{(paymentMethods.length ? paymentMethods.map((p: any) => p.name) : fallbackPayments).map((p: string) => <option key={p} value={p}>{p}</option>)}</select></label><label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Desconto<input value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^0-9,.]/g, ""))} placeholder="R$ 0,00" inputMode="decimal" className={`${input} mt-1`} /></label></div><div className="mt-5 border-t border-border pt-4 text-sm"><div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span>{brl(subtotal)}</span></div><div className="mt-2 flex justify-between text-muted-foreground"><span>Desconto</span><span>- {brl(discountValue)}</span></div><div className="mt-3 flex items-end justify-between"><span className="font-semibold">Total</span><span className="text-2xl font-bold text-primary">{brl(total)}</span></div></div><button disabled={saving || !cart.length} onClick={onSubmit} className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-3.5 text-sm font-semibold tracking-wide text-primary-foreground shadow-lg shadow-primary/10 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"><Check className="h-4 w-4" />{saving ? "FINALIZANDO..." : "FINALIZAR VENDA"}</button></aside></div></div>{scannerOpen && <BarcodeScanner onDetected={handleBarcode} onClose={() => setScannerOpen(false)} />}</div>; }

function ProductDialog({ form, setForm, onSave, saving }: { form: ProductForm; setForm: (v: ProductForm | null) => void; onSave: () => void; saving: boolean }) {
  const unitProfit = (money(form.price) || 0) - (money(form.costPrice) || 0);
  const [scannerOpen, setScannerOpen] = useState(false);
  return <Dialog title={form.id ? "Editar produto" : "Novo produto"} onClose={() => setForm(null)}>
    <label className="block text-sm">Nome<input className={input + " mt-1"} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
    <label className="mt-4 block text-sm">Preço de venda<input className={input + " mt-1"} value={form.price ? "R$ " + form.price : ""} onChange={(e) => setForm({ ...form, price: formatBrlInput(e.target.value) })} inputMode="numeric" placeholder="R$ 0,00" /></label>
    <label className="mt-4 block text-sm">Preço de custo<input className={input + " mt-1"} value={form.costPrice ? "R$ " + form.costPrice : ""} onChange={(e) => setForm({ ...form, costPrice: formatBrlInput(e.target.value) })} inputMode="numeric" placeholder="R$ 0,00" /></label>
    <div className="mt-3 rounded-md border border-border bg-secondary/30 p-3 text-sm"><div className="flex justify-between"><span>Lucro unitário</span><strong>{brl(unitProfit)}</strong></div></div>
    <label className="mt-4 block text-sm">Descrição<input className={input + " mt-1"} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
    <div className="mt-4">
      <label className="block text-sm">Código de barras (opcional)</label>
      <div className="mt-1 flex gap-2">
        <input className={input + " min-w-0 flex-1"} value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value.replace(/\\s+/g, "") })} placeholder="Digite ou leia o código" />
        <button type="button" className={btnGhost + " shrink-0"} onClick={() => setScannerOpen(true)}><Barcode className="h-4 w-4" /><span className="hidden sm:inline">Ativar leitor</span></button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Abra a câmera e aponte para o código. A leitura é automática e o código será preenchido.</p>
    </div>
    <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Ativo</label>
    <div className="mt-6 flex justify-end gap-2"><button className={btnGhost} onClick={() => setForm(null)}>Cancelar</button><button className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground" disabled={saving} onClick={onSave}>{saving ? "SALVANDO..." : "SALVAR"}</button></div>
    {scannerOpen && <BarcodeScanner onDetected={(barcode) => { setForm({ ...form, barcode }); setScannerOpen(false); toast.success("Código de barras preenchido."); return true; }} onClose={() => setScannerOpen(false)} />}
  </Dialog>;
}
function BarcodeScanner({ onDetected, onClose }: { onDetected: (code: string) => boolean | void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<any>(null);
  const lastCodeRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const onDetectedRef = useRef(onDetected);
  const [cameraState, setCameraState] = useState<"starting" | "ready" | "error">("starting");
  const [cameraError, setCameraError] = useState("");
  const [manual, setManual] = useState("");
  onDetectedRef.current = onDetected;

  useEffect(() => {
    let active = true;
    const reader = new BrowserMultiFormatReader();
    const video = videoRef.current;
    if (!video) return;
    reader.decodeFromConstraints(
      { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } },
      video,
      (result, _error, controls) => {
        if (!active) { controls.stop(); return; }
        controlsRef.current = controls;
        if (result) {
          const code = result.getText().trim().replace(/\\s+/g, "");
          const now = Date.now();
          if (code && (lastCodeRef.current.code !== code || now - lastCodeRef.current.at > 1400)) {
            lastCodeRef.current = { code, at: now };
            const accepted = onDetectedRef.current(code);
            if (accepted !== false) playBarcodeBeep();
          }
          setCameraState("ready");
        }
      },
    ).then((controls) => {
      if (!active) { controls.stop(); return; }
      controlsRef.current = controls;
      setCameraState("ready");
    }).catch((error: any) => {
      if (!active) return;
      setCameraState("error");
      const message = String(error?.name ?? "");
      setCameraError(message === "NotAllowedError" || message === "PermissionDeniedError"
        ? "Permita o acesso à câmera no navegador para ler o código de barras."
        : message === "NotFoundError" || message === "DevicesNotFoundError"
          ? "Nenhuma câmera foi encontrada neste aparelho."
          : "Não foi possível iniciar a câmera. Verifique a permissão e tente novamente.");
    });
    return () => {
      active = false;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, []);

  const submitManual = (value: string) => {
    const code = value.trim().replace(/\\s+/g, "");
    if (!code) return;
    const accepted = onDetectedRef.current(code);
    if (accepted !== false) playBarcodeBeep();
    setManual("");
  };

  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/90 p-2 sm:p-4" role="dialog" aria-modal="true">
    <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-background shadow-2xl">
      <div className="flex items-center justify-between border-b border-border px-4 py-3"><div><h3 className="text-lg font-semibold">Leitor de código de barras</h3><p className="text-xs text-muted-foreground">Aponte a câmera traseira para o código</p></div><button type="button" className={btnGhost} onClick={onClose}><X className="h-4 w-4" /></button></div>
      <div className="p-3 sm:p-4">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-black">
          <video ref={videoRef} className="h-full w-full object-cover" autoPlay muted playsInline />
          <div className="pointer-events-none absolute inset-x-[8%] top-1/2 -translate-y-1/2">
            <div className="relative h-24 rounded-lg border border-white/60 bg-transparent shadow-[0_0_0_999px_rgba(0,0,0,.28)]">
              <div className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-red-500 shadow-[0_0_10px_3px_rgba(239,68,68,.75)] animate-pulse" />
              <span className="absolute -top-6 left-0 right-0 text-center text-[11px] font-semibold text-white drop-shadow">CENTRALIZE O CÓDIGO NESTA LINHA</span>
            </div>
          </div>
          <div className="absolute bottom-3 left-3 rounded-full bg-black/65 px-3 py-1.5 text-xs font-medium text-white">
            {cameraState === "starting" ? "Iniciando câmera..." : cameraState === "ready" ? "Câmera ativa · procurando código" : "Câmera indisponível"}
          </div>
          {cameraState === "error" && <div className="absolute inset-0 flex items-center justify-center bg-black/75 p-6 text-center"><p className="max-w-sm text-sm text-white">{cameraError}</p></div>}
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5">
          <div className="flex items-center gap-2"><Barcode className="h-5 w-5 text-primary" /><div><p className="text-sm font-semibold">Leitura automática</p><p className="text-xs text-muted-foreground">Ao reconhecer, emite um bipe.</p></div></div>
          <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-500">AO VIVO</span>
        </div>
        <form className="mt-4" onSubmit={(e) => { e.preventDefault(); submitManual(manual); }}>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">Se preferir, digite o código manualmente</label>
          <div className="flex gap-2"><input autoComplete="off" inputMode="numeric" className={input + " min-w-0 flex-1"} value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Código de barras" /><button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" type="submit" disabled={!manual.trim()}>Usar</button></div>
        </form>
        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">A câmera precisa estar autorizada no navegador e o site aberto em HTTPS. No celular, será usada preferencialmente a câmera traseira.</p>
      </div>
    </div>
  </div>;
}

function ServiceDialog({ form, setForm, onSave, saving }: { form: ServiceForm; setForm: (v: ServiceForm | null) => void; onSave: () => void; saving: boolean }) { return <Dialog title="Novo serviço" onClose={() => setForm(null)}><label className="block text-sm">Nome<input className={`${input} mt-1`} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label><label className="mt-4 block text-sm">Preço<input className={`${input} mt-1`} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} inputMode="decimal" /></label><label className="mt-4 block text-sm">Duração (minutos)<input className={`${input} mt-1`} type="number" min={5} max={480} step={5} value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} /></label><label className="mt-4 block text-sm">Descrição<input className={`${input} mt-1`} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label><label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Ativo</label><div className="mt-6 flex justify-end gap-2"><button className={btnGhost} onClick={() => setForm(null)}>Cancelar</button><button className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground" disabled={saving} onClick={onSave}>{saving ? "SALVANDO..." : "SALVAR"}</button></div></Dialog>; }
function Dialog({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) { return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true"><div className="w-full max-w-lg rounded-xl border border-border bg-background p-6 shadow-2xl"><div className="flex items-center justify-between gap-3"><h2 className="text-xl">{title}</h2><button className={btnGhost} onClick={onClose}><X className="h-4 w-4" /></button></div><div className="mt-5">{children}</div></div></div>; }
