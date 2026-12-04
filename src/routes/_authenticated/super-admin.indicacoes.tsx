import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Gift, Users, Store, BadgeCheck, RotateCcw, Search, TrendingUp, Wallet, CalendarClock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SuperShell, sInput } from "@/components/superadmin/SuperShell";
import { dataHoraBr } from "@/lib/license";

export const Route = createFileRoute("/_authenticated/super-admin/indicacoes")({
  head: () => ({ meta: [{ title: "Controle de indicações | Super Admin" }, { name: "robots", content: "noindex" }] }),
  component: Indicacoes,
});

type Ranking = { id: string; referral_code: string; active: boolean; barbershop_name: string | null; referrer_name: string; referrals_total: number; confirmed_count: number; reversed_count: number; available_reward_cents: number };
type Recent = { id: string; order_nsu: string; order_kind: string; status: string; reward_cents: number; paid_at: string; created_at: string; consumed_at: string | null; referral_code: string; referrer_name: string; referrer_barbershop: string | null; referred_name: string; referred_barbershop: string | null };
type Reward = { id: string; referrals_used: number; annual_price_cents: number; granted_at: string; access_expires_at: string; referral_code: string; referrer_name: string; barbershop_name: string | null };
type Dashboard = { settings: { enabled: boolean; eligible_plan: string; reward_cents: number } | null; summary: { affiliates_total: number; affiliates_active: number; referrals_total: number; referrals_confirmed: number; referrals_reversed: number; rewards_total: number; reward_value_cents: number }; ranking: Ranking[]; recent: Recent[]; rewards: Reward[] };

const money = (cents: number) => (Number(cents || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const statusLabel = (status: string) => status === "confirmed" ? "Confirmada" : status === "reversed" ? "Estornada" : status;

function Indicacoes() {
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"recent" | "rewards">("recent");
  const { data, isLoading, error } = useQuery<Dashboard>({
    queryKey: ["sa-affiliate-dashboard"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("sa_affiliate_dashboard");
      if (error) throw error;
      return data as Dashboard;
    },
    refetchInterval: 60_000,
  });
  const ranking = data?.ranking ?? [];
  const recent = data?.recent ?? [];
  const filteredRanking = useMemo(() => ranking.filter((r) => [r.referrer_name, r.barbershop_name ?? "", r.referral_code].join(" ").toLowerCase().includes(search.toLowerCase())), [ranking, search]);
  const s = data?.summary;
  const cards = [
    { label: "Indicadores cadastrados", value: s?.affiliates_total ?? 0, detail: (s?.affiliates_active ?? 0) + " ativos", icon: Users },
    { label: "Indicações registradas", value: s?.referrals_total ?? 0, detail: (s?.referrals_confirmed ?? 0) + " confirmadas", icon: Gift },
    { label: "Benefícios disponíveis", value: money(s?.reward_value_cents ?? 0), detail: "Ainda não resgatados", icon: Wallet },
    { label: "Renovações concedidas", value: s?.rewards_total ?? 0, detail: (s?.referrals_reversed ?? 0) + " indicações estornadas", icon: BadgeCheck },
  ];
  return <SuperShell title="Controle de indicações" subtitle="Acompanhe o desempenho do programa de indicação de barbearias.">
    <div className="space-y-6">
      {error && <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{(error as Error).message}</div>}
      <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><div className="flex items-center gap-2"><Gift className="h-5 w-5 text-sky-300"/><h2 className="font-semibold">Status do programa</h2></div><p className="mt-1 text-sm text-slate-400">Regras aplicadas às novas indicações.</p></div><span className={"rounded-full px-3 py-1.5 text-xs font-semibold " + (data?.settings?.enabled ? "bg-emerald-400/10 text-emerald-300" : "bg-red-400/10 text-red-300")}>{data?.settings?.enabled ? "ATIVO" : "DESATIVADO"}</span></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3"><p className="text-xs text-slate-400">Plano elegível</p><p className="mt-1 font-semibold">Anual</p></div><div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3"><p className="text-xs text-slate-400">Benefício por conversão paga</p><p className="mt-1 font-semibold">{money(data?.settings?.reward_cents ?? 10000)}</p></div><div className="rounded-lg border border-slate-700 bg-slate-950/40 p-3"><p className="text-xs text-slate-400">Origem monitorada</p><p className="mt-1 font-semibold">Responsáveis por barbearias</p></div></div>
      </section>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => <div key={card.label} className="rounded-xl border border-slate-700 bg-slate-900/60 p-4"><div className="flex items-center justify-between"><p className="text-xs text-slate-400">{card.label}</p><card.icon className="h-4 w-4 text-sky-300"/></div><p className="mt-3 text-2xl font-bold tabular-nums">{card.value}</p><p className="mt-1 text-xs text-slate-500">{card.detail}</p></div>)}
      </section>
      <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Ranking de indicadores</h2><p className="mt-1 text-xs text-slate-400">Barbearias que mais geraram indicações e benefícios.</p></div><div className="relative w-full sm:w-72"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-500"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar barbeiro, barbearia ou código" className={sInput + " pl-9"}/></div></div>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-slate-700 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3">Indicador</th><th className="px-3 py-3">Barbearia</th><th className="px-3 py-3">Código</th><th className="px-3 py-3">Total</th><th className="px-3 py-3">Confirmadas</th><th className="px-3 py-3">Estornadas</th><th className="px-3 py-3">Benefício disponível</th><th className="px-3 py-3">Status</th></tr></thead><tbody>{isLoading && <tr><td colSpan={8} className="p-4 text-slate-400">Carregando indicadores...</td></tr>}{!isLoading && filteredRanking.length===0 && <tr><td colSpan={8} className="p-4 text-slate-400">Nenhum indicador encontrado.</td></tr>}{filteredRanking.map((r,i)=><tr key={r.id} className="border-b border-slate-800 last:border-0"><td className="px-3 py-3"><span className="mr-2 text-xs text-slate-500">#{i+1}</span><strong>{r.referrer_name}</strong></td><td className="px-3 py-3 text-slate-300">{r.barbershop_name || "—"}</td><td className="px-3 py-3 font-mono text-xs">{r.referral_code}</td><td className="px-3 py-3">{r.referrals_total}</td><td className="px-3 py-3 text-emerald-300">{r.confirmed_count}</td><td className="px-3 py-3 text-amber-300">{r.reversed_count}</td><td className="px-3 py-3">{money(r.available_reward_cents)}</td><td className="px-3 py-3"><span className={r.active ? "text-emerald-300" : "text-slate-500"}>{r.active ? "Ativo" : "Inativo"}</span></td></tr>)}</tbody></table></div>
      </section>
      <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2"><button onClick={()=>setView("recent")} className={"rounded-md px-3 py-2 text-sm "+(view==="recent"?"bg-sky-400/15 text-sky-200":"text-slate-400 hover:bg-slate-800")}>Indicações recentes</button><button onClick={()=>setView("rewards")} className={"rounded-md px-3 py-2 text-sm "+(view==="rewards"?"bg-sky-400/15 text-sky-200":"text-slate-400 hover:bg-slate-800")}>Benefícios concedidos</button></div>
        {view==="recent" ? <div className="mt-4 space-y-2">{recent.length===0 && <p className="text-sm text-slate-400">Ainda não há indicações registradas.</p>}{recent.map((r)=><div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-950/40 p-3"><div className="min-w-0"><p className="font-medium">{r.referrer_name} <span className="text-slate-500">indicou</span> {r.referred_name}</p><p className="mt-1 text-xs text-slate-500">{r.referrer_barbershop || "Barbearia não informada"} → {r.referred_barbershop || "Cadastro indicado"} · Pedido {r.order_nsu.slice(-8)}</p><p className="mt-1 text-xs text-slate-500">{dataHoraBr(r.paid_at || r.created_at)}</p></div><div className="text-right"><p className="font-semibold">{money(r.reward_cents)}</p><p className={"text-xs "+(r.status==="confirmed"?"text-emerald-300":"text-amber-300")}>{statusLabel(r.status)}{r.consumed_at ? " · resgatada" : ""}</p></div></div>)}</div>
        : <div className="mt-4 space-y-2">{(data?.rewards ?? []).length===0 && <p className="text-sm text-slate-400">Nenhum benefício anual concedido ainda.</p>}{(data?.rewards ?? []).map((r)=><div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-950/40 p-3"><div><p className="font-medium">{r.referrer_name} · {r.barbershop_name || "Barbearia"}</p><p className="mt-1 text-xs text-slate-500">{r.referrals_used} indicações utilizadas · {dataHoraBr(r.granted_at)}</p></div><div className="text-right"><p className="font-semibold">{money(r.annual_price_cents)}</p><p className="text-xs text-emerald-300">Acesso até {dataHoraBr(r.access_expires_at)}</p></div></div>)}</div>}
      </section>
      <p className="text-xs text-slate-500">Os dados deste painel refletem o programa já existente, que registra responsáveis por barbearias que indicam novos assinantes anuais. Indicações de clientes finais não são contabilizadas neste relatório.</p>
    </div>
  </SuperShell>;
}
