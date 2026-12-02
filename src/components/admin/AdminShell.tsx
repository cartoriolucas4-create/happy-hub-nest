import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { LayoutDashboard, CalendarDays, ClipboardList, Users, Ban, Settings, Link2, LogOut, Menu, X, ChevronDown, ShoppingCart, ReceiptText, Shield, Gift, Target, CreditCard } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AccessGate } from "@/components/admin/AccessGate";
import { LicenseBannerWithAds } from "@/components/admin/LicenseBannerWithAds";
import { useShop } from "@/lib/shop";
import { useIsSuperAdmin } from "@/lib/license";
import { isoDate } from "@/lib/barber";

export const MENU = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { to: "/admin/agenda", label: "Minha agenda", icon: CalendarDays },
  { to: "/admin/agendamentos", label: "Agendamentos", icon: ClipboardList },
  { to: "/admin/clientes", label: "Clientes", icon: Users },
  { to: "/admin/bloqueios", label: "Bloqueios", icon: Ban },
  { to: "/admin/configuracoes", label: "Visual", icon: Settings },
  { to: "/admin/meu-link", label: "Meu link", icon: Link2 },
] as const;

export const SIDEBAR_GROUPS = [
  { key: "agenda", label: "Agenda", icon: CalendarDays, items: MENU.filter((m) => ["/admin/agenda", "/admin/agendamentos", "/admin/clientes", "/admin/bloqueios"].includes(m.to)) },
  { key: "configuracoes", label: "Configurações", icon: Settings, items: [...MENU.filter((m) => m.to === "/admin/configuracoes"), { to: "/admin/configurar", label: "Meu negócio", icon: Settings }, { to: "/admin/pagamentos", label: "Meios de pagamento", icon: CreditCard }, { to: "/admin/afiliados", label: "Programa de Afiliados", icon: Gift }] },
  { key: "negocio", label: "Meu negócio", icon: Link2, items: MENU.filter((m) => m.to === "/admin/meu-link") },
] as const;

type SidebarGroupKey = (typeof SIDEBAR_GROUPS)[number]["key"];
function isActive(pathname: string, to: string) { return to === "/admin" ? pathname === to : pathname === to || pathname.startsWith(`${to}/`); }
function groupForPath(pathname: string): SidebarGroupKey | null { const group = SIDEBAR_GROUPS.find((g) => g.items.some((item) => isActive(pathname, item.to))); return group?.key ?? null; }
function readSavedGroups(): Partial<Record<SidebarGroupKey, boolean>> { if (typeof window === "undefined") return {}; try { const raw = window.localStorage.getItem("barberflow:admin-sidebar-groups"); return raw ? (JSON.parse(raw) as Partial<Record<SidebarGroupKey, boolean>>) : {}; } catch { return {}; } }
function saveGroups(groups: Record<SidebarGroupKey, boolean>) { try { window.localStorage.setItem("barberflow:admin-sidebar-groups", JSON.stringify(groups)); } catch {} }

export function AdminShell({ title, subtitle, actions, children }: { title: string; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<Record<SidebarGroupKey, boolean>>(() => ({ agenda: false, configuracoes: false, negocio: false, ...readSavedGroups() }));
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { data: shop } = useShop();
  const { data: isSuperAdmin } = useIsSuperAdmin();

  const { data: pendingAgendamentos = 0, isError: pendingAgendamentosError } = useQuery({
    queryKey: ["pending-agendamentos", shop?.id],
    enabled: Boolean(shop?.id),
    refetchInterval: 10000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    staleTime: 0,
    queryFn: async () => {
      // A bolinha representa somente pendências do próximo mês-calendário.
      // As datas são montadas no fuso local do navegador e serializadas como
      // YYYY-MM-DD, sem conversão UTC que possa deslocar o dia.
      const now = new Date();
      const firstDayNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      const lastDayNextMonth = new Date(now.getFullYear(), now.getMonth() + 2, 0);
      const dataInicio = isoDate(firstDayNextMonth);
      const dataFim = isoDate(lastDayNextMonth);

      const { count, error } = await supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("barbershop_id", shop!.id)
        .eq("status", "pendente")
        .gte("data", dataInicio)
        .lte("data", dataFim);
      if (error) throw error;
      return count ?? 0;
    },
  });

  useEffect(() => {
    if (!shop?.id) return;
    // Realtime events mark cached data as stale without triggering a
    // burst of refetches across every active screen.
    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: ["pending-agendamentos", shop.id] });
    };
    const channel = supabase
      .channel("admin-pending-sync-" + shop.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "appointments", filter: "barbershop_id=eq." + shop.id }, invalidate)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [shop?.id, queryClient]);

  useEffect(() => { const activeGroup = groupForPath(pathname); if (!activeGroup) return; setGroups((current) => { if (current[activeGroup]) return current; const next = { ...current, [activeGroup]: true }; saveGroups(next); return next; }); }, [pathname]);
  function toggleGroup(key: SidebarGroupKey) { setGroups((current) => { const next = { ...current, [key]: !current[key] }; saveGroups(next); return next; }); }
  async function sair() { await queryClient.cancelQueries(); queryClient.clear(); await supabase.auth.signOut(); navigate({ to: "/login", replace: true }); }

  const nav = (
    <nav className="flex flex-col gap-1" aria-label="Navegação da barbearia">
      <Link to="/admin" onClick={() => setOpen(false)} className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${isActive(pathname, "/admin") ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><LayoutDashboard className="h-4 w-4" aria-hidden="true" />Dashboard</Link>
      <Link to="/admin/vendas-externas" onClick={() => setOpen(false)} className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${isActive(pathname, "/admin/vendas-externas") ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><ShoppingCart className="h-4 w-4" aria-hidden="true" />Vendas no balcão</Link>
      <Link to="/admin/custos" onClick={() => setOpen(false)} className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${isActive(pathname, "/admin/custos") ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><ReceiptText className="h-4 w-4" aria-hidden="true" />Despesas</Link>
      {isSuperAdmin && <Link to="/super-admin" onClick={() => setOpen(false)} className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${isActive(pathname, "/super-admin") ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><Shield className="h-4 w-4" aria-hidden="true" />Admin Geral</Link>}
      {isSuperAdmin && <Link to="/admin/prospeccao" onClick={() => setOpen(false)} className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${isActive(pathname, "/admin/prospeccao") ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><Target className="h-4 w-4" aria-hidden="true" />Prospecção Geral</Link>}
      {SIDEBAR_GROUPS.map((group) => { const active = group.items.some((item) => isActive(pathname, item.to)); const expanded = groups[group.key]; return (
        <div key={group.key}>
          <button type="button" aria-expanded={expanded} onClick={() => toggleGroup(group.key)} className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><group.icon className="h-4 w-4" aria-hidden="true" /><span className="flex-1 text-left">{group.label}</span>{group.key === "agenda" && !pendingAgendamentosError && pendingAgendamentos > 0 && <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-label="Há agendamentos pendentes" title="Há agendamentos pendentes" />}<ChevronDown className={`h-4 w-4 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} aria-hidden="true" /></button>
          <div className={`grid transition-all duration-200 ease-out ${expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}><div className="min-h-0 overflow-hidden"><div className="ml-7 mt-1 flex flex-col gap-0.5 border-l border-border pl-2">{group.items.map((item) => { const itemActive = isActive(pathname, item.to); const showPending = item.to === "/admin/agendamentos" && !pendingAgendamentosError && pendingAgendamentos > 0; return <Link key={item.to} to={item.to} onClick={() => setOpen(false)} className={`flex items-center gap-2 rounded-md px-2.5 py-2 text-[13px] transition-colors ${itemActive ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><item.icon className="h-3.5 w-3.5" aria-hidden="true" /><span className="flex-1">{item.label}</span>{showPending && <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-label="Há agendamentos pendentes" title="Há agendamentos pendentes" />}</Link>; })}</div></div></div>
        </div>
      ); })}
      <button onClick={sair} className="mt-2 flex items-center gap-3 rounded-md px-3 py-2.5 text-sm text-muted-foreground hover:bg-secondary hover:text-destructive"><LogOut className="h-4 w-4" aria-hidden="true" />Sair</button>
    </nav>
  );

  return <div className="min-h-screen bg-background text-foreground">
    <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-border bg-sidebar p-4 lg:block"><Link to="/admin" aria-label="Minha Barbearia — painel" className="flex h-16 items-center gap-3 px-2"><img src="/brand-mark.webp?v=3" alt="" width="56" height="56" className="h-12 w-12 shrink-0 object-contain sm:h-14 sm:w-14" /><span className="flex flex-col justify-center font-serif font-black leading-[0.82] tracking-[0.025em]"><span className="text-[1.55rem] font-black text-white">MINHA</span><span className="mt-1 text-[1.25rem] font-black text-primary">BARBEARIA</span></span></Link><div className="mt-8">{nav}</div></aside>
    <header className="sticky top-0 z-40 flex items-center justify-between border-b border-border bg-background/90 px-4 py-3 backdrop-blur lg:hidden"><Link to="/admin" aria-label="Minha Barbearia — painel" className="flex items-center gap-2"><img src="/brand-mark.webp?v=3" alt="" width="44" height="44" className="h-10 w-10 shrink-0 object-contain" /><span className="flex flex-col justify-center font-serif font-black leading-[0.82] tracking-[0.025em]"><span className="text-[1.2rem] font-black text-white">MINHA</span><span className="mt-1 text-[1rem] font-black text-primary">BARBEARIA</span></span></Link><button onClick={() => setOpen(true)} aria-label="Abrir menu"><Menu className="h-6 w-6" /></button></header>
    {open && <div className="fixed inset-0 z-50 overflow-y-auto bg-background/95 p-4 lg:hidden"><div className="flex items-center justify-between px-3"><span className="font-display text-lg tracking-[0.2em]">MENU</span><button onClick={() => setOpen(false)} aria-label="Fechar menu"><X className="h-6 w-6" /></button></div><div className="mt-6">{nav}</div></div>}
    <main className={`lg:pl-64 ${pathname === "/admin" || pathname === "/admin/vendas-externas" ? "admin-readable" : ""}`}><div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10"><div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>{subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}</div>{actions}</div><div className="mt-8 pb-16">{pathname === "/admin" && <LicenseBannerWithAds />}<AccessGate>{children}</AccessGate></div></div></main>
  </div>;
}

export function Empty({ children }: { children: React.ReactNode }) { return <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">{children}</div>; }
export const input = "w-full rounded-md border border-input bg-card px-3 py-2.5 text-sm outline-none focus:border-primary";
export const btn = "rounded-md bg-primary px-5 py-2.5 font-display text-sm tracking-widest text-primary-foreground hover:bg-primary/90 disabled:opacity-60";
export const btnGhost = "rounded-md border border-border px-4 py-2 text-sm hover:border-primary hover:text-primary";