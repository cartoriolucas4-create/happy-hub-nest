import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Clock3, History, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SuperShell, sBtn, sInput } from "@/components/superadmin/SuperShell";
import { dataHoraBr } from "@/lib/license";

type TrialSettings = {
  trial_duration_hours: number;
  updated_at: string | null;
};

type SettingHistory = {
  id: string;
  previous_value: number;
  new_value: number;
  created_at: string;
};

const durationLabel = (hours: number) => {
  if (hours % 24 === 0) {
    const days = hours / 24;
    return days + (days === 1 ? " dia" : " dias");
  }
  return hours + (hours === 1 ? " hora" : " horas");
};

export const Route = createFileRoute("/_authenticated/super-admin/configuracoes")({
  head: () => ({
    meta: [
      { title: "Teste grátis | Configurações do Super Admin" },
      { name: "description", content: "Configure o período padrão do teste gratuito da plataforma." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Configuracoes,
});

function Configuracoes() {
  const queryClient = useQueryClient();
  const [duration, setDuration] = useState(1);
  const [unit, setUnit] = useState<"hours" | "days">("days");

  const { data: settings, isLoading, error } = useQuery<TrialSettings>({
    queryKey: ["sa-trial-settings"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("platform_settings")
        .select("trial_duration_hours, updated_at")
        .eq("id", "default")
        .single();
      if (error) throw error;
      return data as TrialSettings;
    },
  });

  const { data: history = [], isLoading: historyLoading } = useQuery<SettingHistory[]>({
    queryKey: ["sa-trial-settings-history"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("platform_settings_history")
        .select("id, previous_value, new_value, created_at")
        .eq("setting_key", "trial_duration_hours")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as SettingHistory[];
    },
  });

  useEffect(() => {
    if (!settings) return;
    const hours = Number(settings.trial_duration_hours) || 24;
    if (hours % 24 === 0) {
      setDuration(hours / 24);
      setUnit("days");
    } else {
      setDuration(hours);
      setUnit("hours");
    }
  }, [settings]);

  const save = useMutation({
    mutationFn: async () => {
      const hours = duration * (unit === "days" ? 24 : 1);
      if (!Number.isInteger(duration) || duration < 1 || hours > 8760) {
        throw new Error("Informe um período entre 1 hora e 365 dias.");
      }
      const { error } = await (supabase as any)
        .from("platform_settings")
        .update({ trial_duration_hours: hours, updated_at: new Date().toISOString() })
        .eq("id", "default");
      if (error) throw new Error(error.message);
      return hours;
    },
    onSuccess: async (hours) => {
      toast.success("Período padrão do teste atualizado.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sa-trial-settings"] }),
        queryClient.invalidateQueries({ queryKey: ["sa-trial-settings-history"] }),
      ]);
      setDuration(hours % 24 === 0 ? hours / 24 : hours);
      setUnit(hours % 24 === 0 ? "days" : "hours");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const previewHours = duration * (unit === "days" ? 24 : 1);
  const valid = Number.isInteger(duration) && duration >= 1 && previewHours <= 8760;

  return (
    <SuperShell title="Configurações" subtitle="Controle do período de teste gratuito">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
        <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-sky-400/10 text-sky-300"><Clock3 className="h-5 w-5" /></div>
            <div><h2 className="text-xl font-semibold">Período padrão do teste grátis</h2><p className="mt-1 text-sm text-slate-400">Aplicado automaticamente aos novos cadastros</p></div>
          </div>

          {isLoading ? <p className="mt-6 text-sm text-slate-400">Carregando configuração...</p> : error ? (
            <p className="mt-6 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">Não foi possível carregar a configuração: {(error as Error).message}</p>
          ) : (
            <>
              <div className="mt-6 grid gap-4 sm:grid-cols-[1fr_180px]">
                <label className="text-sm text-slate-300">
                  Duração
                  <input
                    type="number"
                    min={1}
                    max={unit === "days" ? 365 : 8760}
                    step={1}
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                    className={"mt-2 " + sInput + " border-slate-600 bg-slate-950 text-slate-100"}
                  />
                </label>
                <label className="text-sm text-slate-300">
                  Unidade
                  <select value={unit} onChange={(e) => setUnit(e.target.value as "hours" | "days")} className={"mt-2 " + sInput + " border-slate-600 bg-slate-950 text-slate-100"}>
                    <option value="hours">Horas</option>
                    <option value="days">Dias</option>
                  </select>
                </label>
              </div>
              <p className="mt-4 rounded-lg border border-sky-400/20 bg-sky-400/5 p-4 text-sm text-sky-100">
                Novos clientes receberão <strong>{valid ? durationLabel(previewHours) : "um período inválido"}</strong> de teste gratuito a partir do cadastro.
              </p>
              <p className="mt-3 text-xs text-slate-400">
                Alterar este padrão não modifica o prazo de clientes já cadastrados. Cada cliente em teste pode receber uma duração individual na própria ficha.
              </p>
              <button onClick={() => save.mutate()} disabled={!valid || save.isPending || isLoading} className={sBtn + " mt-5 inline-flex items-center gap-2"}>
                <Save className="h-4 w-4" /> {save.isPending ? "SALVANDO..." : "SALVAR CONFIGURAÇÃO"}
              </button>
            </>
          )}
        </section>

        <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <History className="h-5 w-5 text-sky-300" />
            <div><h2 className="text-xl font-semibold">Histórico de alterações</h2><p className="mt-1 text-sm text-slate-400">Registro das mudanças no padrão global</p></div>
          </div>
          <div className="mt-5 space-y-3">
            {historyLoading && <p className="text-sm text-slate-400">Carregando histórico...</p>}
            {!historyLoading && history.length === 0 && <p className="text-sm text-slate-400">Nenhuma alteração registrada ainda.</p>}
            {history.map((item) => (
              <div key={item.id} className="rounded-lg border border-slate-700 bg-slate-950/50 p-3">
                <p className="text-sm font-medium text-slate-100">{durationLabel(item.previous_value)} <span className="text-slate-500">→</span> {durationLabel(item.new_value)}</p>
                <p className="mt-1 text-xs text-slate-400">{dataHoraBr(item.created_at)}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </SuperShell>
  );
}
