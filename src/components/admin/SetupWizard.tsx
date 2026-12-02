import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { DIAS, brl, formatBrlInput, hhmm } from "@/lib/barber";
import { useSetupStatus } from "@/lib/setup";
import { btn, btnGhost, input } from "./AdminShell";

type ServiceForm = { nome: string; descricao: string; preco: string; duracao_minutos: string };
type CommissionType = "percentual" | "fixo";
type CommissionRule = { id?: string; barber_id: string; service_id: string | null; commission_type: CommissionType; commission_value: number; active: boolean };
type BarberForm = { nome: string; telefone: string; descricao: string; foto_url: string; commission_type: CommissionType; commission_value: string };
type PaymentForm = { name: string; description: string; icon: string };
type HourRow = { dia_semana: number; hora_inicio: string; hora_fim: string; possui_intervalo: boolean; intervalo_inicio: string; intervalo_fim: string };
type Payment = { id: string; name: string; description: string | null; icon: string | null; active: boolean; display_order: number; pix_key: string | null; pix_beneficiary: string | null };

const emptyService: ServiceForm = { nome: "", descricao: "", preco: "", duracao_minutos: "" };
const emptyBarber: BarberForm = { nome: "", telefone: "", descricao: "", foto_url: "", commission_type: "percentual", commission_value: "" };
const emptyPayment: PaymentForm = { name: "", description: "", icon: "" };
const keys = ["servicos", "barbeiros", "dias", "horarios", "pagamentos"] as const;
const DEFAULT_PAYMENTS = [
  { name: "DINHEIRO", icon: "💵" },
  { name: "CARTÃO CRÉDITO", icon: "💳" },
  { name: "CARTÃO DÉBITO", icon: "💳" },
  { name: "PIX", icon: "PIX" },
];

function parseMoney(value: string) { return Number(value.replace(/\./g, "").replace(",", ".")); }
function isPix(name: string) { return name.trim().toLowerCase() === "pix"; }
function validHourRow(row: HourRow) {
  if (!row.hora_inicio || !row.hora_fim || row.hora_fim <= row.hora_inicio) return false;
  const hasStart = Boolean(row.intervalo_inicio);
  const hasEnd = Boolean(row.intervalo_fim);
  if (!row.possui_intervalo) return !hasStart && !hasEnd;
  if (!hasStart || !hasEnd) return false;
  if (row.intervalo_fim <= row.intervalo_inicio) return false;
  if (row.intervalo_inicio < row.hora_inicio || row.intervalo_fim > row.hora_fim) return false;
  return true;
}

async function ensureDefaultPayments(shopId: string) {
  const { data, error } = await supabase.from("payment_methods").select("id,name").eq("barbershop_id", shopId).order("display_order");
  if (error) throw error;
  if ((data ?? []).length > 0) return;
  const { error: insertError } = await supabase.from("payment_methods").insert(DEFAULT_PAYMENTS.map((item, index) => ({ barbershop_id: shopId, name: item.name, description: null, icon: item.icon, active: true, display_order: index })));
  if (insertError) throw insertError;
}

export function SetupWizard({ shopId }: { shopId: string }) {
  const { data: status } = useSetupStatus(shopId);
  const [step, setStep] = useState(1);
  const [service, setService] = useState<ServiceForm>(emptyService);
  const servicePriceInputRef = useRef<HTMLInputElement>(null);
  const pendingPriceCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const caret = pendingPriceCaret.current;
    const element = servicePriceInputRef.current;
    if (caret !== null && element) element.setSelectionRange(caret, caret);
    pendingPriceCaret.current = null;
  }, [service.preco]);
  const handleServicePriceChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const raw = event.currentTarget.value;
    const cursor = event.currentTarget.selectionStart ?? raw.length;
    const digitsBeforeCursor = raw.slice(0, cursor).replace(/\D/g, "").length;
    const formatted = formatBrlInput(raw);
    let caret = 0;
    let digitsFound = 0;
    while (caret < formatted.length && digitsFound < digitsBeforeCursor) {
      if (/\d/.test(formatted.charAt(caret))) digitsFound += 1;
      caret += 1;
    }
    pendingPriceCaret.current = caret;
    setService((old) => ({ ...old, preco: formatted }));
  };
  const [barber, setBarber] = useState<BarberForm>(emptyBarber);
  const [payment, setPayment] = useState<PaymentForm>(emptyPayment);
  const [days, setDays] = useState<number[]>([]);
  const [hours, setHours] = useState<HourRow[]>([]);
  const [pixKey, setPixKey] = useState("");
  const [pixBeneficiary, setPixBeneficiary] = useState("");
  const [checkoutMode, setCheckoutMode] = useState<"whatsapp" | "infinitepay">("whatsapp");
  const [infinitePayTag, setInfinitePayTag] = useState("");
  const [savingCheckout, setSavingCheckout] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [editingBarberId, setEditingBarberId] = useState<string | null>(null);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [commissionRules, setCommissionRules] = useState<CommissionRule[]>([]);
  const [serviceCommissionOverrides, setServiceCommissionOverrides] = useState<Record<string, { type: CommissionType; value: string }>>({});

  const { data: current, refetch } = useQuery({
    queryKey: ["setup-wizard-data", shopId],
    enabled: Boolean(shopId),
    queryFn: async () => {
      await ensureDefaultPayments(shopId);
      const [services, barbers, bh, payments, commissionRules, shopSettings] = await Promise.all([
        supabase.from("services").select("id,nome,descricao,preco,duracao_minutos,ativo").eq("barbershop_id", shopId).order("nome"),
        supabase.from("barbers").select("id,nome,telefone,descricao,foto_url,ativo").eq("barbershop_id", shopId).order("nome"),
        supabase.from("business_hours").select("*").eq("barbershop_id", shopId).order("dia_semana"),
        supabase.from("payment_methods").select("*").eq("barbershop_id", shopId).order("display_order"),
        (supabase as any).from("barber_commission_rules").select("*").eq("barbershop_id", shopId).order("service_id"),
        supabase.from("barbershops").select("*").eq("id", shopId).single(),
      ]);
      if (services.error) throw services.error;
      if (barbers.error) throw barbers.error;
      if (bh.error) throw bh.error;
      if (payments.error) throw payments.error;
      if (shopSettings.error) throw shopSettings.error;
      return { services: services.data ?? [], barbers: barbers.data ?? [], bh: bh.data ?? [], payments: (payments.data ?? []) as unknown as Payment[], commissionRules: commissionRules.error ? [] : ((commissionRules.data ?? []) as CommissionRule[]), shopSettings: shopSettings.data };
    },
  });

  useEffect(() => {
    if (!status || status.completo) return;
    const firstPending = keys.findIndex((key) => !status.itens.find((item) => item.key === key)?.ok);
    if (firstPending >= 0) setStep(firstPending + 1);
  }, [status]);

  useEffect(() => {
    if (!current) return;
    setDays(current.bh.filter((row) => row.aberto).map((row) => row.dia_semana));
    setHours(current.bh.filter((row) => row.aberto).map((row) => {
      const intervaloInicio = hhmm(row.intervalo_inicio);
      const intervaloFim = hhmm(row.intervalo_fim);
      return { dia_semana: row.dia_semana, hora_inicio: hhmm(row.hora_inicio), hora_fim: hhmm(row.hora_fim), possui_intervalo: Boolean(intervaloInicio && intervaloFim), intervalo_inicio: intervaloInicio, intervalo_fim: intervaloFim };
    }));
    setCommissionRules(current.commissionRules ?? []);
    const settings = current.shopSettings as typeof current.shopSettings & { checkout_mode?: string | null; infinitepay_handle?: string | null };
    setCheckoutMode(settings.checkout_mode === "infinitepay" ? "infinitepay" : "whatsapp");
    setInfinitePayTag(settings.infinitepay_handle ?? "");
    const pix = current.payments.find((item) => isPix(item.name));
    setPixKey(pix?.pix_key ?? "");
    setPixBeneficiary(pix?.pix_beneficiary ?? "");
  }, [current]);

  const done = status?.itens ?? [];
  const completed = done.filter((item) => item.ok).length;
  const currentRows = useMemo(() => days.map((day) => hours.find((row) => row.dia_semana === day) ?? ({ dia_semana: day, hora_inicio: "", hora_fim: "", possui_intervalo: false, intervalo_inicio: "", intervalo_fim: "" })), [days, hours]);

  async function saveDaysAndHours() {
    if (!days.length) { toast.error("Selecione pelo menos um dia."); return false; }
    if (currentRows.some((row) => !validHourRow(row))) { toast.error("Revise abertura e fechamento. Se houver intervalo, informe início e fim válidos dentro do expediente."); return false; }
    const existing = current?.bh ?? [];
    for (const oldRow of existing) {
      const selected = days.includes(oldRow.dia_semana);
      const edited = currentRows.find((item) => item.dia_semana === oldRow.dia_semana);
      const payload = selected && edited ? { aberto: true, hora_inicio: edited.hora_inicio, hora_fim: edited.hora_fim, intervalo_inicio: edited.possui_intervalo ? edited.intervalo_inicio : null, intervalo_fim: edited.possui_intervalo ? edited.intervalo_fim : null } : { aberto: false, intervalo_inicio: null, intervalo_fim: null };
      const { error } = await supabase.from("business_hours").update(payload).eq("id", oldRow.id).eq("barbershop_id", shopId);
      if (error) { toast.error(`Erro ao salvar ${DIAS[oldRow.dia_semana]}: ${error.message}`); return false; }
    }
    for (const row of currentRows.filter((item) => !existing.some((old) => old.dia_semana === item.dia_semana))) {
      const { error } = await supabase.from("business_hours").insert({ barbershop_id: shopId, dia_semana: row.dia_semana, aberto: true, hora_inicio: row.hora_inicio, hora_fim: row.hora_fim, intervalo_inicio: row.possui_intervalo ? row.intervalo_inicio : null, intervalo_fim: row.possui_intervalo ? row.intervalo_fim : null });
      if (error) { toast.error(`Erro ao cadastrar ${DIAS[row.dia_semana]}: ${error.message}`); return false; }
    }
    await refetch();
    toast.success("Dias, horários e intervalos salvos.");
    return true;
  }

  async function saveService() {
    if (!editingServiceId) return;
    const preco = parseMoney(service.preco);
    const duracao = Number(service.duracao_minutos);
    if (service.nome.trim().length < 2 || !Number.isFinite(preco) || preco < 0 || !Number.isInteger(duracao) || duracao < 5 || duracao > 480) { toast.error("Informe nome, valor e duração válidos."); return; }
    const { error } = await supabase.from("services").update({ nome: service.nome.trim(), descricao: service.descricao.trim() || null, preco, duracao_minutos: duracao }).eq("id", editingServiceId).eq("barbershop_id", shopId);
    if (error) { toast.error(error.message); return; }
    setEditingServiceId(null); setService(emptyService); await refetch(); toast.success("Serviço atualizado.");
  }

  async function deleteService(id: string) {
    if (!window.confirm("Excluir este serviço?")) return;
    const { error } = await supabase.from("services").delete().eq("id", id).eq("barbershop_id", shopId);
    if (error) { toast.error(error.message); return; }
    await refetch(); toast.success("Serviço excluído.");
  }

  async function addService() {
    const preco = parseMoney(service.preco);
    const duracao = Number(service.duracao_minutos);
    if (service.nome.trim().length < 2 || !Number.isFinite(preco) || preco < 0 || !Number.isInteger(duracao) || duracao < 5 || duracao > 480) { toast.error("Informe nome, valor e duração válidos."); return; }
    const { error } = await supabase.from("services").insert({ barbershop_id: shopId, nome: service.nome.trim(), descricao: service.descricao.trim() || null, preco, duracao_minutos: duracao, ativo: true });
    if (error) { toast.error(error.message); return; }
    setService(emptyService); await refetch(); toast.success("Serviço cadastrado.");
  }

  async function saveCommissionRules(barberId: string) {
    const db = supabase as any;
    const defaultValueText = barber.commission_value.trim();
    const overrides = Object.entries(serviceCommissionOverrides).filter(([, rule]) => rule.value.trim());

    // Comissão é um recurso opcional: sem valores preenchidos, não toca na tabela de comissões.
    if (!defaultValueText && overrides.length === 0) return;

    const value = defaultValueText ? Number(defaultValueText.replace(",", ".")) : null;
    if (defaultValueText && (!Number.isFinite(value) || value! < 0 || (barber.commission_type === "percentual" && value! > 100))) {
      throw new Error(barber.commission_type === "percentual" ? "Informe uma comissão entre 0% e 100%." : "Informe um valor fixo válido.");
    }

    const rows: any[] = [];
    if (value !== null) {
      rows.push({ barbershop_id: shopId, barber_id: barberId, service_id: null, commission_type: barber.commission_type, commission_value: value, active: true });
    }
    for (const [serviceId, rule] of overrides) {
      const serviceValue = Number(rule.value.replace(",", "."));
      if (!Number.isFinite(serviceValue) || serviceValue < 0 || (rule.type === "percentual" && serviceValue > 100)) {
        throw new Error("Revise as comissões personalizadas por serviço.");
      }
      rows.push({ barbershop_id: shopId, barber_id: barberId, service_id: serviceId, commission_type: rule.type, commission_value: serviceValue, active: true });
    }

    const { error: deleteError } = await db.from("barber_commission_rules").delete().eq("barber_id", barberId).eq("barbershop_id", shopId);
    if (deleteError) {
      if (deleteError.code === "PGRST205" || /barber_commission_rules|schema cache|does not exist/i.test(deleteError.message ?? "")) {
        toast.info("Profissional salvo. A comissão será configurada quando o módulo estiver disponível.");
        return;
      }
      throw deleteError;
    }

    const { error } = await db.from("barber_commission_rules").insert(rows);
    if (error) {
      if (error.code === "PGRST205" || /barber_commission_rules|schema cache|does not exist/i.test(error.message ?? "")) {
        toast.info("Profissional salvo. A comissão será configurada quando o módulo estiver disponível.");
        return;
      }
      throw error;
    }
  }

  async function saveBarber() {
    if (!editingBarberId) return;
    if (barber.nome.trim().length < 2) { toast.error("Informe o nome do profissional."); return; }
    try {
      const { error } = await supabase.from("barbers").update({ nome: barber.nome.trim(), telefone: barber.telefone.trim() || null, descricao: barber.descricao.trim() || null, foto_url: barber.foto_url.trim() || null }).eq("id", editingBarberId).eq("barbershop_id", shopId);
      if (error) throw error;
      await saveCommissionRules(editingBarberId);
      setEditingBarberId(null); setBarber(emptyBarber); setServiceCommissionOverrides({}); await refetch(); toast.success("Profissional atualizado.");
    } catch (e: any) { toast.error(e.message); }
  }

  async function deleteBarber(id: string) {
    if (!window.confirm("Excluir este profissional?")) return;
    const { error } = await supabase.from("barbers").delete().eq("id", id).eq("barbershop_id", shopId);
    if (error) { toast.error(error.message); return; }
    await refetch(); toast.success("Profissional excluído.");
  }

  async function addBarber() {
    if (barber.nome.trim().length < 2) { toast.error("Informe o nome do profissional."); return; }
    try {
      const { data, error } = await supabase.from("barbers").insert({ barbershop_id: shopId, nome: barber.nome.trim(), telefone: barber.telefone.trim() || null, descricao: barber.descricao.trim() || null, foto_url: barber.foto_url.trim() || null, ativo: true }).select("id").single();
      if (error) throw error;
      await saveCommissionRules(data.id);
      setBarber(emptyBarber); setServiceCommissionOverrides({}); await refetch(); toast.success("Profissional cadastrado.");
    } catch (e: any) { toast.error(e.message); }
  }

  async function savePayment() {
    if (!editingPaymentId) return;
    if (payment.name.trim().length < 2) { toast.error("Informe o meio de pagamento."); return; }
    const { error } = await supabase.from("payment_methods").update({ name: payment.name.trim(), description: payment.description.trim() || null, icon: payment.icon.trim() || null }).eq("id", editingPaymentId).eq("barbershop_id", shopId);
    if (error) { toast.error(error.message); return; }
    setEditingPaymentId(null); setPayment(emptyPayment); await refetch(); toast.success("Meio de pagamento atualizado.");
  }

  async function deletePayment(id: string) {
    if (!window.confirm("Excluir este meio de pagamento?")) return;
    const { error } = await supabase.from("payment_methods").delete().eq("id", id).eq("barbershop_id", shopId);
    if (error) { toast.error(error.message); return; }
    await refetch(); toast.success("Meio de pagamento excluído.");
  }

  async function addPayment() {
    if (payment.name.trim().length < 2) { toast.error("Informe o meio de pagamento."); return; }
    const ordem = current?.payments.length ? Math.max(...current.payments.map((item) => item.display_order)) + 1 : 0;
    const { error } = await supabase.from("payment_methods").insert({ barbershop_id: shopId, name: payment.name.trim(), description: payment.description.trim() || null, icon: payment.icon.trim() || null, active: true, display_order: ordem });
    if (error) { toast.error(error.message); return; }
    setPayment(emptyPayment); await refetch(); toast.success("Meio de pagamento cadastrado.");
  }

  async function saveCheckout() {
    const handle = infinitePayTag.trim().replace(/^\\$/, "").replace(/\\s/g, "");
    if (checkoutMode === "infinitepay" && !handle) { toast.error("Informe sua InfiniteTag para ativar o checkout automático."); return; }
    if (checkoutMode === "infinitepay" && !/^[a-zA-Z0-9._-]{2,60}$/.test(handle)) { toast.error("Confira sua InfiniteTag. Use o identificador da conta, sem o símbolo $."); return; }
    setSavingCheckout(true);
    try {
      const values = { checkout_mode: checkoutMode, infinitepay_handle: handle || (current?.shopSettings as any)?.infinitepay_handle || null };
      const { error } = await supabase.from("barbershops").update(values as never).eq("id", shopId);
      if (error) throw error;
      await refetch();
      toast.success(checkoutMode === "infinitepay" ? "Checkout InfinitePay salvo com sucesso." : "Checkout WhatsApp salvo com sucesso.");
    } catch (error) {
      const details = error as { message?: string; details?: string; hint?: string };
      toast.error([details?.message, details?.details, details?.hint].filter(Boolean).join(" — ") || "Não foi possível salvar a configuração.");
    } finally { setSavingCheckout(false); }
  }

  async function savePix() {
    const pix = current?.payments.find((item) => isPix(item.name));
    if (!pix) return;
    if (pixKey.trim() && pixBeneficiary.trim().length < 2) { toast.error("Informe o nome do beneficiário do Pix."); return; }
    const { error } = await supabase.from("payment_methods").update({ pix_key: pixKey.trim() || null, pix_beneficiary: pixBeneficiary.trim() || null } as any).eq("id", pix.id).eq("barbershop_id", shopId);
    if (error) { toast.error(error.message); return; }
    await refetch();
    toast.success("Dados do Pix salvos.");
  }

  async function copyPix() {
    if (!pixKey) return;
    try { await navigator.clipboard.writeText(pixKey); toast.success("Chave Pix copiada!"); }
    catch { toast.error("Não foi possível copiar automaticamente."); }
  }

  function toggleDay(day: number) { setDays((old) => old.includes(day) ? old.filter((item) => item !== day) : [...old, day].sort((a, b) => a - b)); }
  function updateHour(day: number, field: keyof Omit<HourRow, "dia_semana">, value: string | boolean) {
    setHours((old) => {
      const found = old.find((row) => row.dia_semana === day);
      if (found) return old.map((row) => row.dia_semana === day ? { ...row, [field]: value } : row);
      return [...old, { dia_semana: day, hora_inicio: "", hora_fim: "", possui_intervalo: false, intervalo_inicio: "", intervalo_fim: "", [field]: value }];
    });
  }

  const ok = (key: string) => Boolean(done.find((item) => item.key === key)?.ok);
  const labels = ["Serviços", "Profissionais", "Dias", "Horários", "Pagamentos", "Finalização"];

  return <div className="max-w-4xl rounded-xl border border-primary/30 bg-card p-5 sm:p-7">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs uppercase tracking-[0.25em] text-primary">Configuração inicial</p><h2 className="mt-2 text-2xl sm:text-3xl">Configure sua barbearia</h2><p className="mt-2 text-sm text-muted-foreground">Complete as informações da sua barbearia para começar a receber agendamentos.</p></div><div className="shrink-0 text-right text-xs text-muted-foreground">{completed} de 5 etapas concluídas</div></div>
    <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-border"><div className="h-full bg-primary transition-all duration-300" style={{ width: `${completed * 20}%` }} /></div>
    <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-6">{labels.map((label, index) => { const complete = index === 5 ? completed === 5 : ok(keys[index]!); return <button key={label} type="button" onClick={() => setStep(index + 1)} className={`rounded-md border px-2 py-2 text-[11px] transition-colors ${step === index + 1 ? "border-primary text-primary" : complete ? "border-emerald-500/30 text-emerald-400" : "border-border text-muted-foreground"}`}>{complete ? "✓ " : ""}{label}</button>; })}</div>

    {step === 1 && <section className="mt-8"><h3 className="text-xl">Serviços</h3><p className="mt-1 text-sm text-muted-foreground">Cadastre pelo menos um serviço real. O valor é o preço cobrado do cliente e a duração é o tempo necessário para realizar o serviço.</p><div className="mt-5 grid gap-3 sm:grid-cols-2"><label className="text-sm">Nome do serviço<input className={input + " mt-1"} value={service.nome} onChange={(e) => setService({ ...service, nome: e.target.value })} placeholder="Ex.: Corte" /></label><label className="text-sm">Valor (R$)<input ref={servicePriceInputRef} className={input + " mt-1"} type="text" inputMode="numeric" autoComplete="off" value={service.preco} onChange={handleServicePriceChange} placeholder="0,00" /></label><label className="text-sm">Duração (minutos)<input className={input + " mt-1"} type="number" min={5} max={480} value={service.duracao_minutos} onChange={(e) => setService({ ...service, duracao_minutos: e.target.value })} placeholder="30" /></label><label className="text-sm">Descrição (opcional)<input className={input + " mt-1"} value={service.descricao} onChange={(e) => setService({ ...service, descricao: e.target.value })} /></label></div><div className="mt-5 flex flex-wrap gap-2"><button className={btn} onClick={editingServiceId ? saveService : addService}><Plus className="mr-2 inline h-4 w-4" />{editingServiceId ? "Salvar serviço" : "Cadastrar serviço"}</button>{editingServiceId && <button className={btnGhost} onClick={() => { setEditingServiceId(null); setService(emptyService); }}>Cancelar</button>}<button className={btnGhost} onClick={() => setStep(2)}>Continuar <ChevronRight className="ml-1 inline h-4 w-4" /></button></div><div className="mt-8"><p className="text-xs uppercase tracking-widest text-muted-foreground">Serviços cadastrados</p><div className="mt-2 space-y-2">{(current?.services ?? []).map((item) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm"><span>{item.nome} · {brl(item.preco)} · {item.duracao_minutos} min</span><span className="flex gap-1"><button type="button" className="rounded p-1.5 text-muted-foreground hover:text-primary" onClick={() => { setEditingServiceId(item.id); setService({ nome: item.nome, descricao: item.descricao ?? "", preco: formatBrlInput(String(Math.round(Number(item.preco) * 100))), duracao_minutos: String(item.duracao_minutos) }); }} aria-label="Editar serviço"><Pencil className="h-4 w-4" /></button><button type="button" className="rounded p-1.5 text-muted-foreground hover:text-destructive" onClick={() => deleteService(item.id)} aria-label="Excluir serviço"><Trash2 className="h-4 w-4" /></button></span></div>)}</div></div></section>}

    {step === 2 && <section className="mt-8"><h3 className="text-xl">Profissionais / Barbeiros</h3><p className="mt-1 text-sm text-muted-foreground">Cadastre os profissionais reais da sua barbearia e defina como a comissão será calculada.</p><div className="mt-5 grid gap-3 sm:grid-cols-2"><label className="text-sm">Nome<input className={input + " mt-1"} value={barber.nome} onChange={(e) => setBarber({ ...barber, nome: e.target.value })} /></label><label className="text-sm">Telefone (opcional)<input className={input + " mt-1"} value={barber.telefone} onChange={(e) => setBarber({ ...barber, telefone: e.target.value })} /></label><label className="text-sm">Especialidade (opcional)<input className={input + " mt-1"} value={barber.descricao} onChange={(e) => setBarber({ ...barber, descricao: e.target.value })} /></label><label className="text-sm">URL da foto (opcional)<input className={input + " mt-1"} value={barber.foto_url} onChange={(e) => setBarber({ ...barber, foto_url: e.target.value })} /></label><div className="sm:col-span-2 rounded-lg border border-primary/30 bg-primary/5 p-4"><p className="mb-3 text-sm font-medium text-primary">Comissão (opcional)</p><div className="grid gap-3 sm:grid-cols-[1fr_1fr]"><label className="text-sm">Tipo de comissão<select className={input + " mt-1"} value={barber.commission_type} onChange={(e) => setBarber({ ...barber, commission_type: e.target.value as CommissionType })}><option value="percentual">Percentual (%)</option><option value="fixo">Valor fixo por serviço</option></select></label><label className="text-sm">{barber.commission_type === "percentual" ? "Percentual" : "Valor por serviço"}<input className={input + " mt-1"} inputMode="decimal" value={barber.commission_value} onChange={(e) => setBarber({ ...barber, commission_value: e.target.value })} placeholder={barber.commission_type === "percentual" ? "Opcional · Ex.: 40" : "Opcional · Ex.: 15,00"} /></label></div><p className="mt-2 text-xs text-muted-foreground">A regra fica registrada no atendimento/venda quando a comissão é gerada. Alterações futuras não mudam comissões já lançadas.</p><div className="mt-4"><p className="text-sm font-medium">Comissão personalizada por serviço (opcional)</p><p className="mt-1 text-xs text-muted-foreground">Preencha somente os serviços que devem fugir da regra padrão. Deixe tudo em branco se não houver comissão.</p><div className="mt-3 space-y-2">{(current?.services ?? []).map((s) => { const rule = serviceCommissionOverrides[s.id] ?? { type: barber.commission_type, value: "" }; return <div key={s.id} className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-[1fr_160px_160px]"><span className="self-center text-sm">{s.nome} · {brl(s.preco)}</span><select className={input} value={rule.type} onChange={(e) => setServiceCommissionOverrides((old) => ({ ...old, [s.id]: { ...rule, type: e.target.value as CommissionType } }))}><option value="percentual">Percentual</option><option value="fixo">Valor fixo</option></select><input className={input} inputMode="decimal" value={rule.value} onChange={(e) => setServiceCommissionOverrides((old) => ({ ...old, [s.id]: { ...rule, value: e.target.value } }))} placeholder={rule.type === "percentual" ? "%" : "R$"} /></div>; })}</div></div></div></div><div className="mt-5 flex flex-wrap gap-2"><button className={btn} onClick={editingBarberId ? saveBarber : addBarber}><Plus className="mr-2 inline h-4 w-4" />{editingBarberId ? "Salvar profissional" : "Cadastrar profissional"}</button>{editingBarberId && <button className={btnGhost} onClick={() => { setEditingBarberId(null); setBarber(emptyBarber); setServiceCommissionOverrides({}); }}>Cancelar</button>}<button className={btnGhost} onClick={() => setStep(3)}>Continuar <ChevronRight className="ml-1 inline h-4 w-4" /></button></div><div className="mt-8"><p className="text-xs uppercase tracking-widest text-muted-foreground">Profissionais cadastrados</p><div className="mt-2 space-y-2">{(current?.barbers ?? []).map((item) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm"><span>{item.nome}</span><span className="flex gap-1"><button type="button" className="rounded p-1.5 text-muted-foreground hover:text-primary" onClick={() => {
  const rules = (current?.commissionRules ?? []).filter((r: CommissionRule) => r.barber_id === item.id && r.active);
  const defaultRule = rules.find((r) => r.service_id === null);
  const overrides: Record<string, { type: CommissionType; value: string }> = {};
  rules.filter((r) => r.service_id).forEach((r) => { overrides[r.service_id!] = { type: r.commission_type, value: String(r.commission_value).replace(".", ",") }; });
  setEditingBarberId(item.id);
  setBarber({ nome: item.nome, telefone: item.telefone ?? "", descricao: item.descricao ?? "", foto_url: item.foto_url ?? "", commission_type: defaultRule?.commission_type ?? "percentual", commission_value: defaultRule ? String(defaultRule.commission_value).replace(".", ",") : "" });
  setServiceCommissionOverrides(overrides);
}} aria-label="Editar profissional"><Pencil className="h-4 w-4" /></button><button type="button" className="rounded p-1.5 text-muted-foreground hover:text-destructive" onClick={() => deleteBarber(item.id)} aria-label="Excluir profissional"><Trash2 className="h-4 w-4" /></button></span></div>)}</div></div></section>}

    {step === 3 && <section className="mt-8"><h3 className="text-xl">Dias de atendimento</h3><p className="mt-1 text-sm text-muted-foreground">Selecione somente os dias em que a barbearia realmente atende. Nenhum dia é selecionado automaticamente.</p><div className="mt-5 grid gap-2 sm:grid-cols-2">{DIAS.map((day, index) => <button key={day} type="button" onClick={() => toggleDay(index)} className={`flex items-center gap-3 rounded-md border p-3 text-left transition-colors ${days.includes(index) ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50"}`}><span>{days.includes(index) ? "☑" : "☐"}</span>{day}</button>)}</div><div className="mt-5 flex gap-2"><button className={btnGhost} onClick={() => setStep(2)}><ChevronLeft className="mr-1 inline h-4 w-4" />Voltar</button><button className={btn} onClick={() => days.length ? setStep(4) : toast.error("Selecione pelo menos um dia.")}>Continuar <ChevronRight className="ml-1 inline h-4 w-4" /></button></div></section>}

    {step === 4 && <section className="mt-8"><h3 className="text-xl">DIAS E HORÁRIOS DE ATENDIMENTO</h3><p className="mt-1 text-sm text-muted-foreground">Configure abertura e fechamento. O intervalo é opcional.</p><div className="mt-5 space-y-4">{days.map((day) => { const row = currentRows.find((item) => item.dia_semana === day)!; return <div key={day} className="rounded-lg border border-border bg-background/40 p-4"><div className="flex items-center justify-between"><h4 className="font-display text-sm tracking-widest">{DIAS[day]?.toUpperCase()}</h4><span className="text-xs text-primary">☑ Atende</span></div><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-sm">Abre<input className={input + " mt-1"} type="time" value={row.hora_inicio} onChange={(e) => updateHour(day, "hora_inicio", e.target.value)} /></label><label className="text-sm">Fecha<input className={input + " mt-1"} type="time" value={row.hora_fim} onChange={(e) => updateHour(day, "hora_fim", e.target.value)} /></label></div><label className="mt-4 flex items-center gap-3 rounded-md border border-border p-3 text-sm"><input type="checkbox" checked={row.possui_intervalo} onChange={(e) => updateHour(day, "possui_intervalo", e.target.checked)} /> Possui intervalo</label>{row.possui_intervalo && <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm">Intervalo início<input className={input + " mt-1"} type="time" value={row.intervalo_inicio} onChange={(e) => updateHour(day, "intervalo_inicio", e.target.value)} /></label><label className="text-sm">Intervalo fim<input className={input + " mt-1"} type="time" value={row.intervalo_fim} onChange={(e) => updateHour(day, "intervalo_fim", e.target.value)} /></label></div>}{!validHourRow(row) && <p className="mt-3 flex items-center gap-2 text-xs text-primary"><AlertTriangle className="h-4 w-4" />Informe abertura e fechamento válidos.</p>}</div>; })}</div><div className="mt-5 flex gap-2"><button className={btnGhost} onClick={() => setStep(3)}><ChevronLeft className="mr-1 inline h-4 w-4" />Voltar</button><button className={btn} onClick={async () => { if (await saveDaysAndHours()) setStep(5); }}>Salvar e continuar <ChevronRight className="ml-1 inline h-4 w-4" /></button></div></section>}

    {step === 5 && <section className="mt-8"><h3 className="text-xl">Meios de pagamento</h3><p className="mt-1 text-sm text-muted-foreground">Dinheiro, cartão de crédito, cartão de débito e Pix já vêm cadastrados como padrão. Você pode manter, desativar ou personalizar cada um.</p><div className="mt-4 rounded-lg border border-border bg-background/40 p-3">  <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-sm font-semibold">Checkout dos agendamentos</h4><p className="text-xs text-muted-foreground">Escolha como o cliente concluirá o pagamento.</p></div><button type="button" className={btn} onClick={saveCheckout} disabled={savingCheckout}>{savingCheckout ? "SALVANDO..." : "SALVAR CHECKOUT"}</button></div>  <div className="mt-3 grid gap-2 sm:grid-cols-2">    <label className={"flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm " + (checkoutMode === "whatsapp" ? "border-primary bg-primary/5" : "border-border")}><input type="radio" name="setup-checkout-mode" checked={checkoutMode === "whatsapp"} onChange={() => setCheckoutMode("whatsapp")} /> <span><strong>WhatsApp</strong><span className="ml-1 text-xs text-muted-foreground">· confirmação manual</span></span></label>    <label className={"flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm " + (checkoutMode === "infinitepay" ? "border-primary bg-primary/5" : "border-border")}><input type="radio" name="setup-checkout-mode" checked={checkoutMode === "infinitepay"} onChange={() => setCheckoutMode("infinitepay")} /> <span><strong>InfinitePay</strong><span className="ml-1 text-xs text-muted-foreground">· automático</span></span></label>  </div>  {checkoutMode === "infinitepay" && <label className="mt-3 block text-sm">Sua InfiniteTag<div className="mt-1 flex items-center rounded-md border border-input bg-card"><span className="px-3 text-muted-foreground">$</span><input className="w-full bg-transparent px-2 py-2 text-sm outline-none" value={infinitePayTag} onChange={(e) => setInfinitePayTag(e.target.value.replace("$", "").replace(/\\s/g, ""))} placeholder="sua-infinite-tag" autoComplete="off" /></div></label>}{checkoutMode === "infinitepay" && <div className="mt-3 rounded-md border border-primary/30 bg-primary/5 p-3 text-xs text-muted-foreground"><p className="font-semibold text-primary">Como configurar a InfinitePay</p><ol className="mt-2 list-decimal space-y-1 pl-4"><li>Abra sua conta no aplicativo ou site da InfinitePay e conclua o cadastro e a validação solicitada.</li><li>No perfil ou na área da sua conta, localize e copie sua InfiniteTag.</li><li>Cole a InfiniteTag no campo acima, sem digitar o símbolo $.</li><li>Salve o checkout e faça um agendamento de teste para conferir o redirecionamento e a confirmação do pagamento.</li></ol><p className="mt-2">Use a InfiniteTag da própria conta que receberá os pagamentos. Não informe senha, código de acesso ou dados do cartão.</p></div>}</div><div className="mt-4 border-t border-border pt-5"><h4 className="text-sm font-semibold">Cadastro manual de formas de pagamento</h4><p className="mt-1 text-xs text-muted-foreground">Cadastre opções adicionais para os atendimentos com confirmação manual pelo WhatsApp.</p></div><div className="mt-4 grid gap-3 sm:grid-cols-3"><label className="text-sm">Nome<input className={input + " mt-1"} value={payment.name} onChange={(e) => setPayment({ ...payment, name: e.target.value })} placeholder="Ex.: Vale alimentação" /></label><label className="text-sm">Descrição (opcional)<input className={input + " mt-1"} value={payment.description} onChange={(e) => setPayment({ ...payment, description: e.target.value })} /></label><label className="text-sm">Ícone (opcional)<input className={input + " mt-1"} value={payment.icon} onChange={(e) => setPayment({ ...payment, icon: e.target.value })} placeholder="Ex.: 💳" /></label></div><div className="mt-4 flex flex-wrap gap-2"><button className={btn} onClick={editingPaymentId ? savePayment : addPayment}><Plus className="mr-2 inline h-4 w-4" />{editingPaymentId ? "Salvar pagamento" : "Cadastrar outro pagamento"}</button>{editingPaymentId && <button className={btnGhost} onClick={() => { setEditingPaymentId(null); setPayment(emptyPayment); }}>Cancelar</button>}<button className={btnGhost} onClick={() => setStep(4)}><ChevronLeft className="mr-1 inline h-4 w-4" />Voltar</button></div>
      {current?.payments.find((item) => isPix(item.name)) && <div className="mt-6 rounded-lg border border-primary/30 bg-primary/5 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="text-base font-semibold text-primary">Configurar chave Pix</h4><p className="mt-1 text-xs text-muted-foreground">Opcional. Se você preencher, o cliente poderá copiar a chave diretamente no seu Meu Link.</p></div><span className="rounded-full border border-primary/30 px-2 py-1 text-[10px] uppercase tracking-widest text-primary">PIX</span></div><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-sm">Nome do beneficiário<input className={input + " mt-1"} placeholder="Ex.: João da Silva" value={pixBeneficiary} onChange={(e) => setPixBeneficiary(e.target.value)} /></label><label className="text-sm">Chave Pix<input className={input + " mt-1"} placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória" value={pixKey} onChange={(e) => setPixKey(e.target.value)} /></label></div><div className="mt-4 flex flex-wrap items-center gap-2"><button className={btn} onClick={savePix}>Salvar dados do Pix</button>{pixKey && <button type="button" className={btnGhost} onClick={copyPix}><Copy className="mr-1 inline h-4 w-4" />Copiar chave</button>}</div></div>}
      <div className="mt-8"><p className="text-xs uppercase tracking-widest text-muted-foreground">Meios cadastrados</p><div className="mt-2 space-y-2">{(current?.payments ?? []).map((item) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm"><span>{item.name}{isPix(item.name) && item.pix_beneficiary ? ` · Beneficiário: ${item.pix_beneficiary}` : ""}</span><span className="flex gap-1"><button type="button" className="rounded p-1.5 text-muted-foreground hover:text-primary" onClick={() => { setEditingPaymentId(item.id); setPayment({ name: item.name, description: item.description ?? "", icon: item.icon ?? "" }); }} aria-label="Editar meio de pagamento"><Pencil className="h-4 w-4" /></button><button type="button" className="rounded p-1.5 text-muted-foreground hover:text-destructive" onClick={() => deletePayment(item.id)} aria-label="Excluir meio de pagamento"><Trash2 className="h-4 w-4" /></button></span></div>)}</div></div>
      <div className="mt-6 flex justify-end"><button className={btn} onClick={async () => { if (await saveDaysAndHours()) toast.success("Configuração salva."); }}>Finalizar <Check className="ml-1 inline h-4 w-4" /></button></div>
    </section>}

    {step === 6 && <section className="mt-10 text-center"><Check className="mx-auto h-12 w-12 text-emerald-400" /><h3 className="mt-5 text-3xl">Configuração concluída!</h3><p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">Sua barbearia está pronta para usar o Meu Link, disponibilidade e agendamentos com os dados reais cadastrados.</p></section>}
  </div>;
}

function ExistingList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return <div className="mt-8"><p className="text-xs uppercase tracking-widest text-muted-foreground">{title}</p><div className="mt-2 space-y-2">{items.map((item, index) => <div key={`${item}-${index}`} className="rounded-md border border-border px-3 py-2 text-sm">{item}</div>)}</div></div>;
}
