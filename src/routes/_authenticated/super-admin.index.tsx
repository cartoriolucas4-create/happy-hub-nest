import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Users, Clock, ShieldCheck, AlertTriangle, Lock, Store, Target, ArrowUpRight, Wallet, TrendingUp, TrendingDown, Plus, Pencil, CheckCircle2, CalendarDays, CreditCard, CircleDollarSign } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SuperShell } from "@/components/superadmin/SuperShell";
import { STATUS_LICENCA, dataHoraBr, statusLicencaClass, type LicenseStatus } from "@/lib/license";

export const Route = createFileRoute("/_authenticated/super-admin/")({
  head: () => ({ meta: [
    { title: "Super Admin | Minha Barbearia" },
    { name: "description", content: "Painel geral da plataforma: clientes, licenças, acessos e financeiro." },
    { name: "robots", content: "noindex" },
  ] }),
  component: SuperDashboard,
});

type FinanceEntry = {
  id: string; entry_type: "income" | "expense"; description: string; category: string;
  amount: number; entry_date: string; due_date: string | null; status: "received" | "pending" | "paid" | "cancelled";
  payment_method: string | null; notes: string | null; created_at: string;
};
type SubscriptionOrder = { id: string; plan: string; amount_cents: number; status: string; paid_at: string | null; created_at: string; order_nsu: string | null };
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const monthStart = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-01`;
function periodRange(period: string) {
  const now = new Date(), today = todayLocal();
  if (period === "today") return { from: today, to: today };
  if (period === "7d") { const d = new Date(now); d.setDate(d.getDate()-6); return { from: `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`, to: today }; }
  if (period === "year") return { from: `${now.getFullYear()}-01-01`, to: today };
  if (period === "previous") { const d = new Date(now.getFullYear(),now.getMonth()-1,1); const end = new Date(now.getFullYear(),now.getMonth(),0); return { from: monthStart(d), to: `${end.getFullYear()}-${String(end.getMonth()+1).padStart(2,"0")}-${String(end.getDate()).padStart(2,"0")}` }; }
  return { from: monthStart(now), to: today };
}
const money = (v: number) => (Number(v)||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const dateBr = (v: string) => v ? new Date(v+"T12:00:00").toLocaleDateString("pt-BR") : "—";

function SuperDashboard() {
  const queryClient = useQueryClient();
  const { data: stats } = useQuery({
    queryKey: ["sa-stats"],
    queryFn: async () => { const { data, error } = await supabase.rpc("sa_stats"); if (error) throw error; return data?.[0] ?? null; },
  });
  const { data: recentes } = useQuery({
    queryKey: ["sa-recentes"],
    queryFn: async () => { const { data, error } = await supabase.rpc("sa_clientes", { p_busca: "", p_status: "todos" }); if (error) throw error; return (data ?? []).slice(0, 8); },
  });
  const { data: expirando } = useQuery({
    queryKey: ["sa-expirando", 7],
    queryFn: async () => { const { data, error } = await supabase.rpc("sa_expirando", { p_dias: 7 }); if (error) throw error; return data ?? []; },
  });

  const initialRange = periodRange("month");
  const [period, setPeriod] = useState("month");
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [entryType, setEntryType] = useState<"income"|"expense">("income");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Assinaturas");
  const [amount, setAmount] = useState("");
  const [entryDate, setEntryDate] = useState(todayLocal());
  const [dueDate, setDueDate] = useState("");
  const [entryStatus, setEntryStatus] = useState<"received"|"pending"|"paid">("received");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [notes, setNotes] = useState("");
  const [editingId, setEditingId] = useState<string|null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [financeError, setFinanceError] = useState("");

  const { data: financeData, isLoading: financeLoading, error: financeQueryError } = useQuery({
    queryKey: ["sa-finance", from, to],
    queryFn: async () => {
      const [entriesRes, ordersRes] = await Promise.all([
        supabase.from("platform_finance_entries" as any).select("*").gte("entry_date",from).lte("entry_date",to).order("entry_date",{ascending:false}),
        supabase.from("subscription_orders" as any).select("id,plan,amount_cents,status,paid_at,created_at,order_nsu").in("status",["paid","pending"]).or(`and(status.eq.paid,paid_at.gte.${from}T00:00:00,paid_at.lte.${to}T23:59:59),and(status.eq.pending,created_at.gte.${from}T00:00:00,created_at.lte.${to}T23:59:59)`).order("created_at",{ascending:false}),
      ]);
      if (entriesRes.error) throw entriesRes.error;
      if (ordersRes.error) throw ordersRes.error;
      return { entries: (entriesRes.data ?? []) as FinanceEntry[], orders: (ordersRes.data ?? []) as SubscriptionOrder[] };
    },
  });
  const entries = financeData?.entries ?? [];
  const orders = financeData?.orders ?? [];
  const receivedIncome = entries.filter(e=>e.entry_type==="income"&&e.status==="received").reduce((s,e)=>s+Number(e.amount),0);
  const subscriptionIncome = orders.filter(o=>o.status==="paid").reduce((s,o)=>s+Number(o.amount_cents||0)/100,0);\n  const pendingSubscriptionIncome = orders.filter(o=>o.status==="pending").reduce((s,o)=>s+Number(o.amount_cents||0)/100,0);
  const paidExpenses = entries.filter(e=>e.entry_type==="expense"&&e.status==="paid").reduce((s,e)=>s+Number(e.amount),0);
  const pendingIncome = entries.filter(e=>e.entry_type==="income"&&e.status==="pending").reduce((s,e)=>s+Number(e.amount),0)+pendingSubscriptionIncome;
  const pendingExpenses = entries.filter(e=>e.entry_type==="expense"&&e.status==="pending").reduce((s,e)=>s+Number(e.amount),0);
  const overdue = entries.filter(e=>e.status==="pending"&&e.due_date&&e.due_date<todayLocal());
  const totalIncome = receivedIncome+subscriptionIncome;
  const profit = totalIncome-paidExpenses;

  function changePeriod(value: string) {
    setPeriod(value);
    if (value!=="custom") { const range=periodRange(value); setFrom(range.from); setTo(range.to); }
  }
  function resetForm() {
    setEditingId(null); setEntryType("income"); setDescription(""); setCategory("Assinaturas"); setAmount("");
    setEntryDate(todayLocal()); setDueDate(""); setEntryStatus("received"); setPaymentMethod(""); setNotes(""); setFinanceError(""); setShowForm(false);
  }
  function editEntry(e: FinanceEntry) {
    setEditingId(e.id); setEntryType(e.entry_type); setDescription(e.description); setCategory(e.category);
    setAmount(String(e.amount)); setEntryDate(e.entry_date); setDueDate(e.due_date??"");
    setEntryStatus(e.status as "received"|"pending"|"paid"); setPaymentMethod(e.payment_method??""); setNotes(e.notes??"");
    setFinanceError(""); setShowForm(true);
  }
  async function saveEntry() {
    setFinanceError("");
    if (!description.trim()||!category.trim()||!(Number(amount)>0)||!entryDate) { setFinanceError("Preencha descrição, categoria, valor maior que zero e data."); return; }
    if (entryType==="income"&&entryStatus==="paid") { setFinanceError("Para receitas, selecione Recebido ou Pendente."); return; }
    if (entryType==="expense"&&entryStatus==="received") { setFinanceError("Para despesas, selecione Pago ou Pendente."); return; }
    setSaving(true);
    const { data: userData } = await supabase.auth.getUser();
    const payload = { entry_type:entryType, description:description.trim(), category:category.trim(), amount:Number(amount), entry_date:entryDate, due_date:dueDate||null, status:entryStatus, payment_method:paymentMethod||null, notes:notes||null };
    const result = editingId
      ? await supabase.from("platform_finance_entries").update(payload).eq("id",editingId)
      : await supabase.from("platform_finance_entries").insert({...payload,created_by:userData.user?.id??null});
    setSaving(false);
    if (result.error) { setFinanceError(result.error.message); return; }
    await queryClient.invalidateQueries({queryKey:["sa-finance"]});
    resetForm();
  }
  async function settleEntry(e: FinanceEntry) {
    const status = e.entry_type==="income" ? "received" : "paid";
    const { error } = await supabase.from("platform_finance_entries").update({status}).eq("id",e.id);
    if (error) { setFinanceError(error.message); return; }
    await queryClient.invalidateQueries({queryKey:["sa-finance"]});
  }

  return (
    <SuperShell title="Painel da Plataforma" subtitle="Administração geral da Minha Barbearia">
      <Link to="/admin/prospeccao" className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/40 bg-primary/10 p-5 transition hover:border-primary hover:bg-primary/15">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/15 text-primary"><Target className="h-6 w-6" /></div>
          <div><h2 className="text-lg font-semibold">Prospecção Geral</h2><p className="mt-1 text-sm text-muted-foreground">Gerencie leads, chips comerciais, contatos e oportunidades da Minha Barbearia.</p></div>
        </div>
        <span className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Abrir prospecção <ArrowUpRight className="h-4 w-4" /></span>
      </Link>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card icon={Users} label="Clientes totais" value={stats?.total_clientes ?? 0} />
        <Card icon={Clock} label="Testes ativos" value={stats?.em_teste ?? 0} />
        <Card icon={ShieldCheck} label="Acessos ativos" value={stats?.ativos ?? 0} />
        <Card icon={AlertTriangle} label="Expirados" value={stats?.expirados ?? 0} />
        <Card icon={AlertTriangle} label="Expirando (7 dias)" value={stats?.expirando ?? 0} />
        <Card icon={Lock} label="Bloqueados" value={stats?.bloqueados ?? 0} />
        <Card icon={Lock} label="Suspensos" value={stats?.suspensos ?? 0} />
        <Card icon={Store} label="Barbearias" value={stats?.total_barbearias ?? 0} />
      </div>

      <section className="mt-10 rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><div className="flex items-center gap-2"><Wallet className="h-5 w-5 text-sky-300"/><h2 className="text-xl font-semibold">Financeiro da plataforma</h2></div><p className="mt-1 text-sm text-slate-400">Receitas e despesas da empresa Minha Barbearia — sem misturar valores das barbearias clientes.</p></div>
          <button onClick={()=>{resetForm();setShowForm(true);}} className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"><Plus className="h-4 w-4"/>Novo lançamento</button>
        </div>
        <div className="mt-5 flex flex-wrap items-end gap-3 rounded-lg border border-slate-700 bg-slate-950/40 p-3">
          <label className="min-w-48 flex-1 text-xs text-slate-400">Período
            <select value={period} onChange={e=>changePeriod(e.target.value)} className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100">
              <option value="today">Hoje</option><option value="7d">Últimos 7 dias</option><option value="month">Este mês</option><option value="previous">Mês anterior</option><option value="year">Este ano</option><option value="custom">Personalizado</option>
            </select>
          </label>
          <label className="text-xs text-slate-400">De<input type="date" value={from} onChange={e=>{setPeriod("custom");setFrom(e.target.value);}} className="mt-1 block rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"/></label>
          <label className="text-xs text-slate-400">Até<input type="date" min={from} value={to} onChange={e=>{setPeriod("custom");setTo(e.target.value);}} className="mt-1 block rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"/></label>
          <span className="pb-2 text-xs text-slate-500"><CalendarDays className="mr-1 inline h-3.5 w-3.5"/>{dateBr(from)} — {dateBr(to)}</span>
        </div>

        {financeQueryError&&<p className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">Erro ao carregar financeiro: {(financeQueryError as Error).message}</p>}
        {financeError&&<p className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{financeError}</p>}
        {financeLoading?<p className="py-8 text-center text-sm text-slate-400">Carregando movimentações financeiras...</p>:<>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <FinanceCard icon={TrendingUp} label="Receita recebida" value={money(totalIncome)} detail={`Assinaturas: ${money(subscriptionIncome)} · Outros: ${money(receivedIncome)}`} tone="green"/>
            <FinanceCard icon={TrendingDown} label="Despesas pagas" value={money(paidExpenses)} detail="Custos efetivamente pagos" tone="red"/>
            <FinanceCard icon={CircleDollarSign} label="Lucro operacional" value={money(profit)} detail="Receitas recebidas − despesas pagas" tone={profit>=0?"gold":"red"}/>
            <FinanceCard icon={CreditCard} label="A receber" value={money(pendingIncome)} detail={`${overdue.length} lançamento(s) vencido(s)`} tone="blue"/>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-700 bg-slate-950/30 p-4"><p className="text-xs uppercase tracking-wider text-slate-400">Despesas a pagar</p><p className="mt-1 text-2xl font-semibold">{money(pendingExpenses)}</p></div>
            <div className="rounded-lg border border-slate-700 bg-slate-950/30 p-4"><p className="text-xs uppercase tracking-wider text-slate-400">Inadimplência vencida</p><p className="mt-1 text-2xl font-semibold text-rose-300">{money(overdue.filter(e=>e.entry_type==="income").reduce((s,e)=>s+Number(e.amount),0))}</p></div>
          </div>
          <div className="mt-5 grid gap-4 xl:grid-cols-2">
            <div className="rounded-lg border border-slate-700 bg-slate-950/30 p-4">
              <h3 className="font-semibold">Composição das receitas</h3>
              <div className="mt-4 space-y-3">
                <FinanceBar label="Assinaturas confirmadas" value={subscriptionIncome} total={Math.max(1,totalIncome)}/>
                <FinanceBar label="Outras receitas recebidas" value={receivedIncome} total={Math.max(1,totalIncome)}/>
              </div>
              <p className="mt-3 text-xs text-slate-500">Somente pedidos de assinatura com status pago entram automaticamente. Pedidos pendentes não são tratados como faturamento recebido.</p>
            </div>
            <div className="rounded-lg border border-slate-700 bg-slate-950/30 p-4">
              <h3 className="font-semibold">Resumo de despesas por categoria</h3>
              {entries.filter(e=>e.entry_type==="expense"&&e.status==="paid").length===0?<p className="mt-4 text-sm text-slate-500">Nenhuma despesa paga no período.</p>:<div className="mt-4 space-y-3">{Object.entries(entries.filter(e=>e.entry_type==="expense"&&e.status==="paid").reduce((acc,e)=>({...acc,[e.category]:(acc[e.category]??0)+Number(e.amount)}),{} as Record<string,number>)).sort((a,b)=>b[1]-a[1]).map(([name,value])=><FinanceBar key={name} label={name} value={value} total={Math.max(1,paidExpenses)}/>)}</div>}
            </div>
          </div>
          <div className="mt-5 overflow-hidden rounded-lg border border-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 bg-slate-950/40 p-4"><div><h3 className="font-semibold">Movimentações do período</h3><p className="text-xs text-slate-500">Assinaturas confirmadas e lançamentos manuais.</p></div><span className="text-xs text-slate-400">{entries.length+orders.length} registro(s)</span></div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-950/50 text-xs uppercase text-slate-400"><tr><th className="p-3">Data</th><th className="p-3">Descrição</th><th className="p-3">Categoria</th><th className="p-3">Status</th><th className="p-3 text-right">Valor</th><th className="p-3 text-right">Ação</th></tr></thead><tbody>
                {orders.map(o=><tr key={"order-"+o.id} className="border-t border-slate-800"><td className="p-3">{new Date(o.paid_at||o.created_at).toLocaleDateString("pt-BR")}</td><td className="p-3">Assinatura {o.plan||"plataforma"}<p className="text-xs text-slate-500">{o.order_nsu||"Pedido de assinatura"}</p></td><td className="p-3">Assinaturas</td><td className="p-3"><span className={o.status==="paid"?"rounded-full bg-emerald-500/10 px-2 py-1 text-xs text-emerald-300":"rounded-full bg-amber-500/10 px-2 py-1 text-xs text-amber-300"}>{o.status==="paid"?"Recebido":"Pendente"}</span></td><td className={o.status==="paid"?"p-3 text-right font-medium text-emerald-300":"p-3 text-right font-medium text-amber-300"}>{money(Number(o.amount_cents)/100)}</td><td className="p-3 text-right text-xs text-slate-500">Automático</td></tr>)}
                {entries.map(e=><tr key={e.id} className="border-t border-slate-800"><td className="p-3">{dateBr(e.entry_date)}</td><td className="p-3">{e.description}{e.notes&&<p className="text-xs text-slate-500">{e.notes}</p>}</td><td className="p-3">{e.category}</td><td className="p-3"><span className={`rounded-full px-2 py-1 text-xs ${e.status==="pending"?"bg-amber-500/10 text-amber-300":e.status==="cancelled"?"bg-slate-700 text-slate-300": "bg-emerald-500/10 text-emerald-300"}`}>{e.status==="pending"?"Pendente":e.status==="cancelled"?"Cancelado":e.entry_type==="income"?"Recebido":"Pago"}</span></td><td className={`p-3 text-right font-medium ${e.entry_type==="income"?"text-emerald-300":"text-rose-300"}`}>{e.entry_type==="income"?"+":"−"} {money(Number(e.amount))}</td><td className="p-3 text-right"><div className="flex justify-end gap-2">{e.status==="pending"&&<button title={e.entry_type==="income"?"Marcar como recebido":"Marcar como pago"} onClick={()=>void settleEntry(e)} className="rounded p-1.5 text-emerald-300 hover:bg-emerald-500/10"><CheckCircle2 className="h-4 w-4"/></button>}<button title="Editar lançamento" onClick={()=>editEntry(e)} className="rounded p-1.5 text-sky-300 hover:bg-sky-500/10"><Pencil className="h-4 w-4"/></button></div></td></tr>)}
                {entries.length+orders.length===0&&<tr><td colSpan={6} className="p-8 text-center text-slate-500">Nenhuma movimentação encontrada neste período. Cadastre uma receita ou despesa para começar.</td></tr>}
              </tbody></table>
            </div>
          </div>
        </>}
        <p className="mt-3 text-xs text-slate-500">Atenção: lançamentos manuais de receitas devem ser usados para valores que ainda não aparecem nas assinaturas automáticas, evitando duplicidade. O sistema não importa pagamentos pendentes como receita recebida.</p>
      </section>

      {showForm&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true"><div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-700 bg-[#14202b] p-5 shadow-2xl">
        <div className="flex items-center justify-between"><div><h2 className="text-xl font-semibold">{editingId?"Editar lançamento":"Novo lançamento financeiro"}</h2><p className="text-xs text-slate-400">Movimentação exclusiva da administração da plataforma.</p></div><button onClick={resetForm} className="rounded-md px-3 py-2 text-slate-400 hover:bg-slate-800">Fechar</button></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-slate-400">Tipo<select value={entryType} onChange={e=>{const t=e.target.value as "income"|"expense";setEntryType(t);setEntryStatus(t==="income"?"received":"paid");setCategory(t==="income"?"Outras receitas":"Infraestrutura");}} className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100"><option value="income">Receita</option><option value="expense">Despesa</option></select></label>
          <label className="text-xs text-slate-400">Status<select value={entryStatus} onChange={e=>setEntryStatus(e.target.value as any)} className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100">{entryType==="income"?<><option value="received">Recebido</option><option value="pending">A receber</option></>:<><option value="paid">Pago</option><option value="pending">A pagar</option></>}</select></label>
          <label className="text-xs text-slate-400 sm:col-span-2">Descrição<input value={description} onChange={e=>setDescription(e.target.value)} placeholder="Ex.: Hospedagem mensal, campanha..." className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100"/></label>
          <label className="text-xs text-slate-400">Categoria<input value={category} onChange={e=>setCategory(e.target.value)} placeholder="Ex.: Marketing" className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100"/></label>
          <label className="text-xs text-slate-400">Valor (R$)<input type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0,00" className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100"/></label>
          <label className="text-xs text-slate-400">Data da movimentação<input type="date" value={entryDate} onChange={e=>setEntryDate(e.target.value)} className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100"/></label>
          <label className="text-xs text-slate-400">Vencimento (opcional)<input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)} className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100"/></label>
          <label className="text-xs text-slate-400">Forma de pagamento<input value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)} placeholder="Pix, cartão, boleto..." className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100"/></label>
          <label className="text-xs text-slate-400 sm:col-span-2">Observações<textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={2} className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100"/></label>
        </div>
        {financeError&&<p className="mt-3 text-sm text-red-300">{financeError}</p>}
        <div className="mt-5 flex justify-end gap-2"><button onClick={resetForm} className="rounded-md border border-slate-700 px-4 py-2 text-sm">Cancelar</button><button disabled={saving} onClick={()=>void saveEntry()} className="rounded-md bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{saving?"Salvando...":"Salvar lançamento"}</button></div>
      </div></div>}

      <h2 className="mt-12 text-2xl">Clientes recentes</h2>
      <div className="mt-4 space-y-3">
        {(recentes ?? []).length === 0 && <p className="text-sm text-muted-foreground">Nenhum cliente cadastrado ainda.</p>}
        {(recentes ?? []).map((c) => <Link key={c.user_id} to="/super-admin/clientes/$id" params={{ id: c.user_id }} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 hover:border-primary"><div><p className="text-sm">{c.nome || "Sem nome"} · <span className="text-muted-foreground">{c.barbearia ?? "sem barbearia"}</span></p><p className="mt-1 text-xs text-muted-foreground">{c.email} · vence em {dataHoraBr(c.vencimento)}</p></div><span className={`rounded-full border px-3 py-1 text-xs ${statusLicencaClass(c.status as LicenseStatus)}`}>{STATUS_LICENCA[c.status as LicenseStatus]}</span></Link>)}
      </div>
      <h2 className="mt-12 text-2xl">Acessos expirando</h2>
      <div className="mt-4 space-y-3">
        {(expirando ?? []).length === 0 && <p className="text-sm text-muted-foreground">Nenhum acesso vencendo nos próximos 7 dias.</p>}
        {(expirando ?? []).map((c) => <Link key={c.user_id} to="/super-admin/clientes/$id" params={{ id: c.user_id }} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 hover:border-primary"><div><p className="text-sm">{c.nome || c.email} · {c.barbearia ?? "sem barbearia"}</p><p className="mt-1 text-xs text-muted-foreground">{c.telefone ?? "sem telefone"}</p></div><span className="text-xs text-muted-foreground">{dataHoraBr(c.vencimento)}</span></Link>)}
      </div>
    </SuperShell>
  );
}

function FinanceCard({icon:Icon,label,value,detail,tone}:{icon:any;label:string;value:string;detail:string;tone:"green"|"red"|"gold"|"blue"}) {
  const color = tone==="green"?"text-emerald-300":tone==="red"?"text-rose-300":tone==="gold"?"text-amber-200":"text-sky-300";
  return <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-4"><Icon className={`h-5 w-5 ${color}`}/><p className="mt-3 text-xs uppercase tracking-wider text-slate-400">{label}</p><p className={`mt-1 text-2xl font-semibold ${color}`}>{value}</p><p className="mt-1 text-[11px] text-slate-500">{detail}</p></div>;
}
function FinanceBar({label,value,total}:{label:string;value:number;total:number}) {
  return <div><div className="mb-1 flex justify-between gap-3 text-xs"><span className="truncate text-slate-300">{label}</span><strong className="shrink-0 text-slate-200">{money(value)}</strong></div><div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-sky-300" style={{width:`${Math.max(1,Math.min(100,value/total*100))}%`}}/></div></div>;
}
function Card({icon: Icon,label,value}:{icon:React.ElementType;label:string;value:number}) {
  return <div className="rounded-lg border border-slate-700 bg-slate-900/70 p-5"><Icon className="h-5 w-5 text-sky-300" aria-hidden="true"/><p className="mt-3 text-xs uppercase tracking-widest text-slate-400">{label}</p><p className="mt-1 font-display text-3xl">{value}</p></div>;
}
