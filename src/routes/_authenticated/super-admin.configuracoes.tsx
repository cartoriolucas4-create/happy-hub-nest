import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Clock3, History, Save, Package, Bell, Database, Wrench, Download, RotateCcw, CheckCircle2, Copy, FileJson, Gift, ExternalLink, TrendingDown } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SuperShell, sBtn, sInput, sBtnGhost } from "@/components/superadmin/SuperShell";
import { dataHoraBr } from "@/lib/license";

type TrialSettings = { trial_duration_hours: number; updated_at: string | null };
type SettingHistory = { id: string; previous_value: number; new_value: number; created_at: string };
type Plan = { key: "mensal" | "semestral" | "anual"; name: string; price_cents: number; original_price_cents: number; period_months: number; active: boolean; description: string; benefits: string[] };
type NoticeRule = { enabled: boolean; title: string; message: string };
type NoticeRules = Record<string, NoticeRule>;
type MaintenanceSettings = { notice_enabled: boolean; notice_title: string; notice_message: string; scheduled_start: string | null; scheduled_end: string | null };
type ControlSettings = { subscription_plans: Plan[]; notification_rules: NoticeRules; maintenance: MaintenanceSettings; backup_enabled: boolean; backup_frequency: "daily" | "weekly" };
type FullBackup = { id: string; backup_type: string; created_at: string; snapshot: Record<string, any>; table_counts: Record<string, number> };
type Announcement = { id: string; title: string; message: string; priority: "normal" | "important" | "critical"; audience: "all" | "barbershop_admin" | "super_admin"; is_published: boolean; starts_at: string; expires_at: string | null; created_at: string };
type Audit = { id: string; section: string; action: string; previous_value: unknown; new_value: unknown; created_at: string };

const DEFAULT_PLANS: Plan[] = [
  { key: "mensal", name: "Mensal", price_cents: 5999, original_price_cents: 7990, period_months: 1, active: true, description: "Plano mensal", benefits: [] },
  { key: "semestral", name: "Semestral", price_cents: 23994, original_price_cents: 47940, period_months: 6, active: true, description: "Plano semestral", benefits: [] },
  { key: "anual", name: "Anual", price_cents: 29999, original_price_cents: 95880, period_months: 12, active: true, description: "Plano anual", benefits: [] },
];
const DEFAULT_RULES: NoticeRules = {
  trial_welcome: { enabled: true, title: "Boas-vindas ao teste", message: "Olá, {{nome}}! Seu teste gratuito da Minha Barbearia já começou. Aproveite!" },
  trial_3_days: { enabled: true, title: "Teste perto do fim", message: "Olá, {{nome}}! Seu período de teste termina em breve. Entre no painel para conhecer os recursos." },
  trial_1_day: { enabled: true, title: "Último dia de teste", message: "Olá, {{nome}}! Seu teste termina amanhã. Não perca o acesso à sua barbearia." },
  trial_expired: { enabled: true, title: "Teste encerrado", message: "Olá, {{nome}}! Seu período de teste terminou. Acesse sua conta para conhecer as opções de assinatura." },
};
const DEFAULT_MAINTENANCE: MaintenanceSettings = { notice_enabled: false, notice_title: "Manutenção programada", notice_message: "Teremos uma manutenção programada para melhorar a plataforma.", scheduled_start: null, scheduled_end: null };
const money = (cents: number) => (Number(cents || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const durationLabel = (hours: number) => hours % 24 === 0 ? String(hours / 24) + (hours / 24 === 1 ? " dia" : " dias") : String(hours) + (hours === 1 ? " hora" : " horas");
const sectionLabels: Record<string, string> = { plans: "Planos", notifications: "Notificações", maintenance: "Sistema", backup: "Backup" };

export const Route = createFileRoute("/_authenticated/super-admin/configuracoes")({
  head: () => ({ meta: [{ title: "Configurações | Super Admin" }, { name: "description", content: "Central de configurações administrativas da plataforma." }, { name: "robots", content: "noindex" }] }),
  component: Configuracoes,
});

function Configuracoes() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("backup");
  const [duration, setDuration] = useState(1);
  const [unit, setUnit] = useState<"hours" | "days">("days");
  const [plans, setPlans] = useState<Plan[]>(DEFAULT_PLANS);
  const [rules, setRules] = useState<NoticeRules>(DEFAULT_RULES);
  const [maintenance, setMaintenance] = useState<MaintenanceSettings>(DEFAULT_MAINTENANCE);
  const [backupEnabled, setBackupEnabled] = useState(true);
  const [backupFrequency, setBackupFrequency] = useState<"daily" | "weekly">("daily");
  const [affiliateEnabled, setAffiliateEnabled] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [announcementId, setAnnouncementId] = useState<string | null>(null);
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementMessage, setAnnouncementMessage] = useState("");
  const [announcementPriority, setAnnouncementPriority] = useState<Announcement["priority"]>("important");
  const [announcementAudience, setAnnouncementAudience] = useState<Announcement["audience"]>("all");
  const [announcementExpires, setAnnouncementExpires] = useState("");

  const { data: trialSettings, isLoading: trialLoading, error: trialError } = useQuery<TrialSettings>({
    queryKey: ["sa-trial-settings"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("platform_settings").select("trial_duration_hours, updated_at").eq("id", "default").single();
      if (error) throw error;
      return data as TrialSettings;
    },
  });
  const { data: controlSettings, isLoading: controlLoading, error: controlError } = useQuery<ControlSettings>({
    queryKey: ["sa-platform-control-settings"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("platform_control_settings").select("subscription_plans, notification_rules, maintenance, backup_enabled, backup_frequency").eq("id", "default").single();
      if (error) throw error;
      return data as ControlSettings;
    },
  });
  const { data: affiliateProgramSettings } = useQuery<{ enabled: boolean }>({
    queryKey: ["sa-affiliate-program-settings"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("affiliate_program_settings").select("enabled").eq("id", "default").single();
      if (error) throw error;
      return data as { enabled: boolean };
    },
  });
  const { data: trialHistory = [], isLoading: trialHistoryLoading } = useQuery<SettingHistory[]>({
    queryKey: ["sa-trial-settings-history"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("platform_settings_history").select("id, previous_value, new_value, created_at").eq("setting_key", "trial_duration_hours").order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return (data ?? []) as SettingHistory[];
    },
  });
  const { data: backups = [], isLoading: backupsLoading } = useQuery<FullBackup[]>({
    queryKey: ["sa-platform-full-backups"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("platform_full_backups").select("id, backup_type, created_at, snapshot, table_counts").order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      return (data ?? []) as FullBackup[];
    },
  });
  const { data: announcements = [], isLoading: announcementsLoading } = useQuery<Announcement[]>({
    queryKey: ["sa-platform-announcements"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("platform_announcements").select("id,title,message,priority,audience,is_published,starts_at,expires_at,created_at").order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return (data ?? []) as Announcement[];
    },
  });
  const { data: audit = [], isLoading: auditLoading } = useQuery<Audit[]>({
    queryKey: ["sa-platform-control-audit"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("platform_control_audit").select("id, section, action, previous_value, new_value, created_at").order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return (data ?? []) as Audit[];
    },
  });

  useEffect(() => {
    if (!trialSettings) return;
    const hours = Number(trialSettings.trial_duration_hours) || 24;
    setDuration(hours % 24 === 0 ? hours / 24 : hours);
    setUnit(hours % 24 === 0 ? "days" : "hours");
  }, [trialSettings]);
  useEffect(() => {
    if (affiliateProgramSettings) setAffiliateEnabled(affiliateProgramSettings.enabled);
  }, [affiliateProgramSettings]);
  useEffect(() => {
    if (!controlSettings || hydrated) return;
    setPlans(Array.isArray(controlSettings.subscription_plans) ? controlSettings.subscription_plans.map((p: any) => ({ ...p, original_price_cents: Number(p.original_price_cents ?? (p.key === "mensal" ? 7990 : p.key === "semestral" ? 47940 : 95880)) })) : DEFAULT_PLANS);
    setRules(controlSettings.notification_rules ?? DEFAULT_RULES);
    setMaintenance(controlSettings.maintenance ?? DEFAULT_MAINTENANCE);
    setBackupEnabled(controlSettings.backup_enabled ?? true);
    setBackupFrequency(controlSettings.backup_frequency ?? "daily");
    setHydrated(true);
  }, [controlSettings, hydrated]);

  const saveTrial = useMutation({
    mutationFn: async () => {
      const hours = duration * (unit === "days" ? 24 : 1);
      if (!Number.isInteger(duration) || duration < 1 || hours > 8760) throw new Error("Informe um período entre 1 hora e 365 dias.");
      const { error } = await (supabase as any).from("platform_settings").update({ trial_duration_hours: hours, updated_at: new Date().toISOString() }).eq("id", "default");
      if (error) throw error;
      return hours;
    },
    onSuccess: async (hours) => {
      toast.success("Período padrão do teste atualizado.");
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["sa-trial-settings"] }), queryClient.invalidateQueries({ queryKey: ["sa-trial-settings-history"] })]);
      setDuration(hours % 24 === 0 ? hours / 24 : hours);
      setUnit(hours % 24 === 0 ? "days" : "hours");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const saveControl = useMutation({
    mutationFn: async () => {
      for (const plan of plans) {
        if (!plan.name.trim() || !Number.isInteger(plan.price_cents) || plan.price_cents < 1 || !Number.isInteger(plan.original_price_cents) || plan.original_price_cents < plan.price_cents || !Number.isInteger(plan.period_months) || plan.period_months < 1) throw new Error("O preço anterior precisa ser maior ou igual ao promocional. Revise nome, preços e duração dos planos.");
      }
      const { error } = await (supabase as any).rpc("sa_save_platform_control_settings", {
        p_subscription_plans: plans, p_notification_rules: rules, p_maintenance: maintenance,
        p_backup_enabled: backupEnabled, p_backup_frequency: backupFrequency,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Configurações salvas com sucesso.");
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["sa-platform-control-settings"] }), queryClient.invalidateQueries({ queryKey: ["sa-platform-control-audit"] })]);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const createBackup = useMutation({
    mutationFn: async () => {
      const { data: backupId, error } = await (supabase as any).rpc("sa_create_full_backup");
      if (error) throw error;
      const { data: backup, error: readError } = await (supabase as any).from("platform_full_backups").select("id,snapshot,table_counts,created_at").eq("id", backupId).single();
      if (readError) throw readError;
      return backup as FullBackup;
    },
    onSuccess: async (backup) => {
      const blob = new Blob([JSON.stringify(backup.snapshot, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "minha-barbearia-backup-completo-" + new Date(backup.created_at).toISOString().slice(0, 10) + ".json";
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Backup completo criado e baixado.");
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["sa-platform-full-backups"] }), queryClient.invalidateQueries({ queryKey: ["sa-platform-control-audit"] })]);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const restoreFullBackup = useMutation({
    mutationFn: async (backupId: string) => {
      const { error } = await (supabase as any).rpc("sa_restore_full_backup", { p_backup_id: backupId });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Restauração concluída: registros do backup foram recuperados/atualizados. Registros mais novos não foram apagados.");
      await Promise.all([queryClient.invalidateQueries(), queryClient.invalidateQueries({ queryKey: ["sa-platform-control-audit"] })]);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const saveAnnouncement = useMutation({
    mutationFn: async () => {
      if (!announcementTitle.trim() || !announcementMessage.trim()) throw new Error("Informe o título e o conteúdo do aviso.");
      const payload = {
        title: announcementTitle.trim(),
        message: announcementMessage.trim(),
        priority: announcementPriority,
        audience: announcementAudience,
        is_published: true,
        starts_at: new Date().toISOString(),
        expires_at: announcementExpires ? new Date(announcementExpires).toISOString() : null,
        updated_at: new Date().toISOString(),
      };
      const result = announcementId
        ? await (supabase as any).from("platform_announcements").update(payload).eq("id", announcementId)
        : await (supabase as any).from("platform_announcements").insert({ ...payload, created_by: (await supabase.auth.getUser()).data.user?.id });
      if (result.error) throw result.error;
    },
    onSuccess: async () => {
      toast.success("Aviso publicado na plataforma.");
      setAnnouncementId(null); setAnnouncementTitle(""); setAnnouncementMessage(""); setAnnouncementPriority("important"); setAnnouncementAudience("all"); setAnnouncementExpires("");
      await queryClient.invalidateQueries({ queryKey: ["sa-platform-announcements"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const toggleAnnouncement = useMutation({
    mutationFn: async ({ id, published }: { id: string; published: boolean }) => {
      const { error } = await (supabase as any).from("platform_announcements").update({ is_published: published, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sa-platform-announcements"] }),
    onError: (error: Error) => toast.error(error.message),
  });
  const deleteAnnouncement = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("platform_announcements").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Aviso excluído."); return queryClient.invalidateQueries({ queryKey: ["sa-platform-announcements"] }); },
    onError: (error: Error) => toast.error(error.message),
  });

  const previewHours = duration * (unit === "days" ? 24 : 1);
  const trialValid = Number.isInteger(duration) && duration >= 1 && previewHours <= 8760;
  const lastBackup = backups[0];
  const updatePlan = (key: Plan["key"], patch: Partial<Plan>) => setPlans((current) => current.map((plan) => plan.key === key ? { ...plan, ...patch } : plan));
  const updateRule = (key: string, patch: Partial<NoticeRule>) => setRules((current) => ({ ...current, [key]: { ...(current[key] ?? { enabled: false, title: "", message: "" }), ...patch } }));
  const priceInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
  const copyMessage = async (message: string) => {
    try { await navigator.clipboard.writeText(message); toast.success("Mensagem copiada."); }
    catch { toast.error("Não foi possível copiar a mensagem neste navegador."); }
  };
  const tabs = [
    { id: "trial", label: "Teste grátis", icon: Clock3 },
    { id: "plans", label: "Planos", icon: Package },
    { id: "indications", label: "Indicações", icon: Gift },
    { id: "notifications", label: "Avisos importantes", icon: Bell },
    { id: "backup", label: "Backup completo", icon: Database },
    { id: "system", label: "Sistema", icon: Wrench },
    { id: "history", label: "Histórico", icon: History },
  ];

  return (
    <SuperShell title="Configurações" subtitle="Central de controle da plataforma">
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2 border-b border-slate-700 pb-3">
          {tabs.map((item) => {
            const Icon = item.icon;
            return <button key={item.id} onClick={() => setTab(item.id)} className={"inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition " + (tab === item.id ? "bg-sky-400/15 text-sky-200 ring-1 ring-sky-400/30" : "text-slate-400 hover:bg-slate-800 hover:text-slate-100")}><Icon className="h-4 w-4" />{item.label}</button>;
          })}
        </div>
        {controlError && <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">Não foi possível carregar as configurações: {(controlError as Error).message}</div>}
        {controlLoading && <p className="text-sm text-slate-400">Carregando central de configurações...</p>}

        {tab === "trial" && <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
          <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6">
            <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-lg bg-sky-400/10 text-sky-300"><Clock3 className="h-5 w-5" /></div><div><h2 className="text-xl font-semibold">Período padrão do teste grátis</h2><p className="mt-1 text-sm text-slate-400">Aplicado automaticamente aos novos cadastros</p></div></div>
            {trialLoading ? <p className="mt-6 text-sm text-slate-400">Carregando configuração...</p> : trialError ? <p className="mt-6 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{(trialError as Error).message}</p> : <>
              <div className="mt-6 grid gap-4 sm:grid-cols-[1fr_180px]">
                <label className="text-sm text-slate-300">Duração<input type="number" min={1} max={unit === "days" ? 365 : 8760} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className={"mt-2 " + sInput + " border-slate-600 bg-slate-950 text-slate-100"} /></label>
                <label className="text-sm text-slate-300">Unidade<select value={unit} onChange={(e) => setUnit(e.target.value as "hours" | "days")} className={"mt-2 " + sInput + " border-slate-600 bg-slate-950 text-slate-100"}><option value="hours">Horas</option><option value="days">Dias</option></select></label>
              </div>
              <p className="mt-4 rounded-lg border border-sky-400/20 bg-sky-400/5 p-4 text-sm text-sky-100">Novos clientes receberão <strong>{trialValid ? durationLabel(previewHours) : "um período inválido"}</strong> de teste gratuito a partir do cadastro.</p>
              <p className="mt-3 text-xs text-slate-400">Alterar este padrão não modifica o prazo de clientes já cadastrados. O prazo individual continua disponível na ficha do cliente.</p>
              <button onClick={() => saveTrial.mutate()} disabled={!trialValid || saveTrial.isPending || trialLoading} className={sBtn + " mt-5 inline-flex items-center gap-2"}><Save className="h-4 w-4" />{saveTrial.isPending ? "SALVANDO..." : "SALVAR CONFIGURAÇÃO"}</button>
            </>}
          </section>
          <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6"><h2 className="text-lg font-semibold">Últimas alterações</h2><div className="mt-4 space-y-3">
            {trialHistoryLoading && <p className="text-sm text-slate-400">Carregando histórico...</p>}
            {!trialHistoryLoading && trialHistory.length === 0 && <p className="text-sm text-slate-400">Nenhuma alteração registrada ainda.</p>}
            {trialHistory.map((item) => <div key={item.id} className="rounded-lg border border-slate-700 bg-slate-950/50 p-3"><p className="text-sm font-medium">{durationLabel(item.previous_value)} <span className="text-slate-500">→</span> {durationLabel(item.new_value)}</p><p className="mt-1 text-xs text-slate-400">{dataHoraBr(item.created_at)}</p></div>)}
          </div></section>
        </div>}

        {tab === "plans" && <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6">
          <h2 className="text-xl font-semibold">Preços e ofertas dos planos</h2><p className="mt-1 text-sm text-slate-400">Defina o preço anterior e o preço promocional. A economia e o desconto são calculados automaticamente e exibidos na página pública de compra.</p>
          <div className="mt-4 rounded-lg border border-sky-400/20 bg-sky-400/5 p-3 text-sm text-sky-100">Ao salvar, o preço promocional passa a ser usado também na geração de novos checkouts InfinitePay. Pedidos já criados e pagamentos em andamento mantêm o valor registrado no pedido.</div>
          <div className="mt-5 grid gap-4 lg:grid-cols-3">{plans.map((plan) => {
            const saving = Math.max(0, plan.original_price_cents - plan.price_cents);
            const discount = plan.original_price_cents > 0 ? Math.round(saving / plan.original_price_cents * 100) : 0;
            return <div key={plan.key} className="rounded-lg border border-slate-700 bg-slate-950/40 p-4">
              <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{plan.name}</h3><label className="flex items-center gap-2 text-xs text-slate-400"><input type="checkbox" checked={plan.active} onChange={(e) => updatePlan(plan.key, { active: e.target.checked })} />Ativo</label></div>
              <label className="mt-4 block text-sm text-slate-300">Nome do plano<input value={plan.name} onChange={(e) => updatePlan(plan.key, { name: e.target.value })} className={"mt-1 " + sInput} /></label>
              <label className="mt-3 block text-sm text-slate-300">Preço anterior (R$)<input inputMode="decimal" value={priceInput(plan.original_price_cents)} onChange={(e) => updatePlan(plan.key, { original_price_cents: Math.round(Number(e.target.value.replace(",", ".")) * 100) || 0 })} className={"mt-1 " + sInput} /></label>
              <label className="mt-3 block text-sm text-slate-300">Preço promocional total (R$)<input inputMode="decimal" value={priceInput(plan.price_cents)} onChange={(e) => updatePlan(plan.key, { price_cents: Math.round(Number(e.target.value.replace(",", ".")) * 100) || 0 })} className={"mt-1 " + sInput} /></label>
              <label className="mt-3 block text-sm text-slate-300">Duração (meses)<input type="number" min={1} max={36} value={plan.period_months} onChange={(e) => updatePlan(plan.key, { period_months: Number(e.target.value) })} className={"mt-1 " + sInput} /></label>
              <label className="mt-3 block text-sm text-slate-300">Descrição<input value={plan.description} onChange={(e) => updatePlan(plan.key, { description: e.target.value })} className={"mt-1 " + sInput} /></label>
              <label className="mt-3 block text-sm text-slate-300">Benefícios (um por linha)<textarea rows={3} value={plan.benefits.join("\n")} onChange={(e) => updatePlan(plan.key, { benefits: e.target.value.split("\n").map(v => v.trim()).filter(Boolean) })} className={"mt-1 " + sInput} /></label>
              <div className="mt-4 rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3"><div className="flex items-center justify-between text-xs"><span className="text-slate-400">Economia</span><strong className="text-emerald-300">{money(saving)}</strong></div><div className="mt-1 flex items-center justify-between text-xs"><span className="text-slate-400">Desconto</span><strong className="text-emerald-300">{discount}% OFF</strong></div><div className="mt-2 flex items-baseline gap-2"><span className="text-sm text-slate-500 line-through">{money(plan.original_price_cents)}</span><strong className="text-xl text-white">{money(plan.price_cents)}</strong></div></div>
            </div>;
          })}</div>
          <div className="mt-4 rounded-lg border border-slate-700 bg-slate-950/40 p-4"><h3 className="font-semibold">Prévia da oferta no site</h3><div className="mt-3 grid gap-3 sm:grid-cols-3">{plans.filter(p => p.active).map(p => <div key={p.key} className="rounded-lg border border-slate-700 p-3"><p className="text-sm font-semibold">{p.name}</p><p className="mt-2 text-xs text-slate-500 line-through">{money(p.original_price_cents)}</p><p className="text-xl font-bold">{money(p.price_cents)}</p><p className="mt-1 text-xs font-semibold text-emerald-300">Economize {money(Math.max(0,p.original_price_cents-p.price_cents))} · {p.original_price_cents>0?Math.round((p.original_price_cents-p.price_cents)/p.original_price_cents*100):0}% OFF</p></div>)}</div></div>
          <button onClick={() => saveControl.mutate()} disabled={saveControl.isPending || controlLoading} className={sBtn + " mt-5 inline-flex items-center gap-2"}><Save className="h-4 w-4" />{saveControl.isPending ? "SALVANDO..." : "SALVAR PREÇOS E OFERTAS"}</button>
        </section>}

        {tab === "indications" && <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold">Programa de indicações</h2><p className="mt-1 text-sm text-slate-400">Controle as regras gerais do programa existente de indicação entre barbearias.</p></div><a href="/super-admin/indicacoes" className={sBtnGhost + " inline-flex items-center gap-2"}>Abrir painel de resultados <ExternalLink className="h-4 w-4" /></a></div>
          <div className="mt-5 rounded-lg border border-slate-700 bg-slate-950/40 p-4"><label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" checked={affiliateEnabled} onChange={(e) => setAffiliateEnabled(e.target.checked)} />Programa de indicações ativo</label><p className="mt-2 text-xs text-slate-400">Quando desativado, novos pagamentos não geram novas recompensas e o resgate de benefícios fica temporariamente indisponível. Os registros e benefícios já acumulados são preservados.</p></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="rounded-lg border border-slate-700 p-4"><p className="text-xs text-slate-400">Regra atual de elegibilidade</p><p className="mt-1 font-semibold">Somente assinatura anual paga</p><p className="mt-1 text-xs text-slate-500">Planos mensal e semestral não geram recompensa.</p></div><div className="rounded-lg border border-slate-700 p-4"><p className="text-xs text-slate-400">Benefício atual por indicação confirmada</p><p className="mt-1 text-2xl font-bold text-emerald-300">R$ 100,00</p><p className="mt-1 text-xs text-slate-500">Crédito para renovação anual, sem saque ou transferência.</p></div></div>
          <div className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">O sistema atual registra indicações de responsáveis por barbearias. Indicações feitas por clientes finais ainda não fazem parte do fluxo e não serão misturadas aos números oficiais.</div>
          <button onClick={async () => { try { const { error } = await (supabase as any).rpc("sa_save_affiliate_program_settings", { p_enabled: affiliateEnabled }); if (error) throw error; toast.success("Programa de indicações atualizado."); await queryClient.invalidateQueries({ queryKey: ["sa-affiliate-dashboard"] }); await queryClient.invalidateQueries({ queryKey: ["sa-platform-control-audit"] }); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar as regras."); } }} className={sBtn + " mt-5 inline-flex items-center gap-2"}><Save className="h-4 w-4" />SALVAR REGRAS DO PROGRAMA</button>
        </section>}

        {tab === "notifications" && <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6">
          <h2 className="text-xl font-semibold">Avisos importantes da plataforma</h2>
          <p className="mt-1 text-sm text-slate-400">Publique comunicados que aparecem no sino de notificações dentro das áreas autenticadas. Nenhuma mensagem é enviada por WhatsApp.</p>
          <div className="mt-4 rounded-lg border border-sky-400/20 bg-sky-400/5 p-3 text-sm text-sky-100">Avisos críticos e importantes ficam destacados. Você pode escolher quem recebe, publicar, desativar ou excluir cada comunicado.</div>
          <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.9fr)]">
            <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-4">
              <h3 className="font-semibold">{announcementId ? "Editar aviso" : "Novo aviso"}</h3>
              <label className="mt-4 block text-sm text-slate-300">Título<input value={announcementTitle} onChange={(e) => setAnnouncementTitle(e.target.value)} maxLength={120} placeholder="Ex.: Manutenção programada" className={"mt-1 " + sInput} /></label>
              <label className="mt-3 block text-sm text-slate-300">Conteúdo<textarea rows={5} value={announcementMessage} onChange={(e) => setAnnouncementMessage(e.target.value)} maxLength={3000} placeholder="Escreva o comunicado que aparecerá aos usuários..." className={"mt-1 " + sInput} /></label>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block text-sm text-slate-300">Prioridade<select value={announcementPriority} onChange={(e) => setAnnouncementPriority(e.target.value as Announcement["priority"])} className={"mt-1 " + sInput}><option value="normal">Normal</option><option value="important">Importante</option><option value="critical">Crítica</option></select></label>
                <label className="block text-sm text-slate-300">Destinatários<select value={announcementAudience} onChange={(e) => setAnnouncementAudience(e.target.value as Announcement["audience"])} className={"mt-1 " + sInput}><option value="all">Todos os usuários</option><option value="barbershop_admin">Administradores de barbearias</option><option value="super_admin">Somente Super Admin</option></select></label>
              </div>
              <label className="mt-3 block text-sm text-slate-300">Expira em (opcional)<input type="datetime-local" value={announcementExpires} onChange={(e) => setAnnouncementExpires(e.target.value)} className={"mt-1 " + sInput} /></label>
              <div className="mt-4 flex flex-wrap gap-2"><button onClick={() => saveAnnouncement.mutate()} disabled={saveAnnouncement.isPending} className={sBtn + " inline-flex items-center gap-2"}><Bell className="h-4 w-4" />{saveAnnouncement.isPending ? "PUBLICANDO..." : announcementId ? "SALVAR E PUBLICAR" : "PUBLICAR AVISO"}</button>{announcementId && <button onClick={() => { setAnnouncementId(null); setAnnouncementTitle(""); setAnnouncementMessage(""); setAnnouncementExpires(""); }} className={sBtnGhost}>Cancelar edição</button>}</div>
            </div>
            <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-4"><div className="flex items-center justify-between"><h3 className="font-semibold">Avisos cadastrados</h3><span className="text-xs text-slate-500">{announcements.length} registros</span></div>
              <div className="mt-3 space-y-3">{announcementsLoading && <p className="text-sm text-slate-400">Carregando avisos...</p>}{!announcementsLoading && announcements.length === 0 && <p className="text-sm text-slate-400">Nenhum aviso criado ainda.</p>}
                {announcements.map((item) => <div key={item.id} className="rounded-lg border border-slate-700 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><span className={"rounded px-2 py-1 text-[10px] font-semibold uppercase " + (item.priority === "critical" ? "bg-red-500/15 text-red-300" : item.priority === "important" ? "bg-amber-400/15 text-amber-200" : "bg-sky-400/15 text-sky-200")}>{item.priority === "critical" ? "Crítico" : item.priority === "important" ? "Importante" : "Normal"}</span><span className={"text-xs " + (item.is_published ? "text-emerald-300" : "text-slate-500")}>{item.is_published ? "Publicado" : "Desativado"}</span></div><span className="text-[11px] text-slate-500">{dataHoraBr(item.created_at)}</span></div><p className="mt-2 text-sm font-semibold">{item.title}</p><p className="mt-1 whitespace-pre-wrap text-xs text-slate-400">{item.message}</p><p className="mt-2 text-[11px] text-slate-500">Público: {item.audience === "all" ? "Todos" : item.audience === "barbershop_admin" ? "Barbearias" : "Super Admin"}</p><div className="mt-3 flex flex-wrap gap-2"><button onClick={() => { setAnnouncementId(item.id); setAnnouncementTitle(item.title); setAnnouncementMessage(item.message); setAnnouncementPriority(item.priority); setAnnouncementAudience(item.audience); setAnnouncementExpires(item.expires_at ? new Date(item.expires_at).toISOString().slice(0,16) : ""); }} className={sBtnGhost}>Editar</button><button onClick={() => toggleAnnouncement.mutate({ id: item.id, published: !item.is_published })} className={sBtnGhost}>{item.is_published ? "Desativar" : "Publicar"}</button><button onClick={() => { if (window.confirm("Excluir este aviso permanentemente?")) deleteAnnouncement.mutate(item.id); }} className={sBtnGhost + " text-red-300"}>Excluir</button></div></div>)}
              </div>
            </div>
          </div>
        </section>}

        {tab === "backup" && <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6">
          <h2 className="text-xl font-semibold">Backup completo e recuperação de dados</h2><p className="mt-1 text-xs font-semibold uppercase tracking-wider text-emerald-300">Central de proteção de dados · versão atualizada</p>
          <p className="mt-1 text-sm text-slate-400">Cópia de todas as tabelas operacionais do banco de dados da Minha Barbearia.</p>
          <div className="mt-4 rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-sm text-emerald-100">Inclui cadastros de barbearias, perfis e permissões, clientes, barbeiros, serviços, horários, agendamentos, vendas, itens, produtos, pagamentos, comissões, despesas, assinaturas, afiliados, configurações e históricos administrativos.</div>
          <div className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">Importante: a cópia contém os registros do schema público do banco. Arquivos binários de imagens/fotos armazenados no Storage e contas/senhas do provedor de autenticação não são exportados. Os backups automáticos ficam no mesmo projeto de banco; para proteção contra perda total do projeto, baixe periodicamente uma cópia e guarde fora dele.</div>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-4"><label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" checked={backupEnabled} onChange={(e) => setBackupEnabled(e.target.checked)} />Backup completo automático ativado</label>
              <label className="mt-4 block text-sm text-slate-300">Frequência<select value={backupFrequency} onChange={(e) => setBackupFrequency(e.target.value as "daily" | "weekly")} className={"mt-1 " + sInput}><option value="daily">Todos os dias — 06:00 UTC</option><option value="weekly">Toda segunda-feira — 06:00 UTC</option></select></label>
              <button onClick={() => saveControl.mutate()} disabled={saveControl.isPending || controlLoading} className={sBtn + " mt-4 inline-flex items-center gap-2"}><Save className="h-4 w-4" />Salvar agendamento</button>
            </div>
            <div className="rounded-lg border border-slate-700 bg-slate-950/40 p-4"><p className="text-sm text-slate-400">Último backup completo</p><p className="mt-2 text-lg font-semibold">{backups[0] ? dataHoraBr(backups[0].created_at) : "Nenhum backup ainda"}</p><p className="mt-1 text-xs text-slate-500">{backups[0] ? (backups[0].backup_type === "scheduled" ? "Automático" : "Manual") : "Crie a primeira cópia agora."}</p>
              <button onClick={() => createBackup.mutate()} disabled={createBackup.isPending} className={sBtn + " mt-4 inline-flex items-center gap-2"}><Download className="h-4 w-4" />{createBackup.isPending ? "GERANDO CÓPIA..." : "CRIAR E BAIXAR BACKUP COMPLETO"}</button>
            </div>
          </div>
          <div className="mt-6"><h3 className="font-semibold">Backups disponíveis (últimos 30)</h3><div className="mt-3 space-y-2">
            {backupsLoading && <p className="text-sm text-slate-400">Carregando backups...</p>}
            {!backupsLoading && backups.length === 0 && <p className="text-sm text-slate-400">Nenhum backup completo disponível.</p>}
            {backups.map((backup) => <div key={backup.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-950/40 p-3">
              <div><p className="text-sm font-medium">{dataHoraBr(backup.created_at)}</p><p className="text-xs text-slate-500">{backup.backup_type === "scheduled" ? "Automático" : "Manual"} · {Object.keys(backup.table_counts ?? {}).length} tabelas · {backup.id.slice(0, 8)}</p><p className="mt-1 text-[11px] text-slate-500">{Object.entries(backup.table_counts ?? {}).filter(([,count]) => count > 0).slice(0,8).map(([name,count]) => name + ": " + count).join(" · ")}</p></div>
              <div className="flex gap-2"><button onClick={() => { const blob = new Blob([JSON.stringify(backup.snapshot, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "minha-barbearia-backup-completo-" + backup.id.slice(0, 8) + ".json"; a.click(); URL.revokeObjectURL(url); }} className={sBtnGhost + " inline-flex items-center gap-2"}><FileJson className="h-4 w-4" />Baixar</button>
                <button onClick={() => { if (window.confirm("A restauração irá inserir registros ausentes e atualizar registros existentes conforme este backup. Registros mais novos que não constam na cópia NÃO serão apagados. Faça o download de um backup atual antes de continuar. Deseja restaurar?")) restoreFullBackup.mutate(backup.id); }} disabled={restoreFullBackup.isPending} className={sBtnGhost + " inline-flex items-center gap-2"}><RotateCcw className="h-4 w-4" />Restaurar dados</button>
              </div>
            </div>)}
          </div></div>
        </section>}

        {tab === "system" && <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
          <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6"><div className="flex items-center gap-3"><Wrench className="h-5 w-5 text-sky-300" /><div><h2 className="text-xl font-semibold">Sistema e manutenção</h2><p className="mt-1 text-sm text-slate-400">Planeje comunicados e janelas de manutenção.</p></div></div>
            <label className="mt-5 flex items-center gap-3 text-sm"><input type="checkbox" checked={maintenance.notice_enabled} onChange={(e) => setMaintenance(v => ({ ...v, notice_enabled: e.target.checked }))} />Aviso interno de manutenção ativado</label>
            <label className="mt-4 block text-sm text-slate-300">Título do aviso<input value={maintenance.notice_title} onChange={(e) => setMaintenance(v => ({ ...v, notice_title: e.target.value }))} className={"mt-1 " + sInput} /></label>
            <label className="mt-3 block text-sm text-slate-300">Mensagem<textarea rows={3} value={maintenance.notice_message} onChange={(e) => setMaintenance(v => ({ ...v, notice_message: e.target.value }))} className={"mt-1 " + sInput} /></label>
            <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm text-slate-300">Início previsto<input type="datetime-local" value={maintenance.scheduled_start ?? ""} onChange={(e) => setMaintenance(v => ({ ...v, scheduled_start: e.target.value || null }))} className={"mt-1 " + sInput} /></label><label className="text-sm text-slate-300">Fim previsto<input type="datetime-local" value={maintenance.scheduled_end ?? ""} onChange={(e) => setMaintenance(v => ({ ...v, scheduled_end: e.target.value || null }))} className={"mt-1 " + sInput} /></label></div>
            <p className="mt-3 text-xs text-slate-500">O planejamento fica salvo nesta central. Não ativa modo de manutenção, não bloqueia logins e não altera o site público.</p>
            <button onClick={() => saveControl.mutate()} disabled={saveControl.isPending || controlLoading} className={sBtn + " mt-5 inline-flex items-center gap-2"}><Save className="h-4 w-4" />Salvar manutenção</button>
          </section>
          <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6"><h2 className="text-xl font-semibold">Status operacional</h2><div className="mt-4 space-y-3">
            <div className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-950/40 p-3"><span className="text-sm text-slate-300">Banco de configurações</span>{controlError ? <span className="text-xs text-red-300">Indisponível</span> : controlLoading ? <span className="text-xs text-slate-400">Verificando...</span> : <span className="inline-flex items-center gap-1 text-xs text-emerald-300"><CheckCircle2 className="h-4 w-4" />Conectado</span>}</div>
            <div className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-950/40 p-3"><span className="text-sm text-slate-300">Fluxo de agendamentos</span><span className="text-xs text-slate-400">Preservado</span></div>
            <div className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-950/40 p-3"><span className="text-sm text-slate-300">Checkout e pagamentos</span><span className="text-xs text-slate-400">Sem alterações</span></div>
            <div className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-950/40 p-3"><span className="text-sm text-slate-300">Dados dos clientes</span><span className="text-xs text-slate-400">Preservados</span></div>
          </div><div className="mt-4 rounded-lg border border-sky-400/20 bg-sky-400/5 p-3 text-sm text-sky-100">Esta área é informativa e de planejamento. Nenhum modo de manutenção será aplicado automaticamente.</div></section>
        </div>}

        {tab === "history" && <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6"><div className="flex items-center gap-3"><History className="h-5 w-5 text-sky-300" /><div><h2 className="text-xl font-semibold">Histórico administrativo</h2><p className="mt-1 text-sm text-slate-400">Registro de alterações feitas nesta central.</p></div></div>
          <div className="mt-5 space-y-3">{auditLoading && <p className="text-sm text-slate-400">Carregando histórico...</p>}{!auditLoading && audit.length === 0 && <p className="text-sm text-slate-400">Nenhuma alteração registrada ainda.</p>}
            {audit.map((item) => <details key={item.id} className="rounded-lg border border-slate-700 bg-slate-950/40 p-3"><summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm"><span className="font-medium">{sectionLabels[item.section] ?? item.section} — {item.action === "schedule_updated" ? "Agendamento alterado" : item.action === "restored" ? "Backup restaurado" : "Configuração atualizada"}</span><span className="text-xs text-slate-400">{dataHoraBr(item.created_at)}</span></summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2"><div><p className="mb-1 text-xs text-slate-500">Valor anterior</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-900 p-2 text-xs text-slate-300">{JSON.stringify(item.previous_value, null, 2)}</pre></div><div><p className="mb-1 text-xs text-slate-500">Novo valor</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-900 p-2 text-xs text-slate-300">{JSON.stringify(item.new_value, null, 2)}</pre></div></div>
            </details>)}
          </div>
        </section>}
      </div>
    </SuperShell>
  );
}
