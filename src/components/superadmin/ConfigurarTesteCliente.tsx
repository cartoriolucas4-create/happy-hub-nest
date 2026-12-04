import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Clock3, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { sBtn, sInput } from "@/components/superadmin/SuperShell";
import { dataHoraBr, type LicenseStatus } from "@/lib/license";

type ClienteTeste = {
  user_id: string;
  nome: string | null;
  access_type: string;
  status: LicenseStatus;
  trial_started_at: string;
  vencimento: string;
};

export function ConfigurarTesteCliente({
  cliente,
  onChanged,
}: {
  cliente: ClienteTeste;
  onChanged: () => void;
}) {
  const [quantidade, setQuantidade] = useState(1);
  const [unidade, setUnidade] = useState<"horas" | "dias">("dias");
  const [observacao, setObservacao] = useState("");

  const salvar = useMutation({
    mutationFn: async () => {
      if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > (unidade === "dias" ? 365 : 8760)) {
        throw new Error("Informe uma duração válida entre 1 hora e 365 dias.");
      }
      const { error } = await (supabase as any).rpc("sa_configurar_teste_cliente", {
        p_user_id: cliente.user_id,
        p_quantidade: quantidade,
        p_unidade: unidade,
        ...(observacao.trim() ? { p_observacao: observacao.trim() } : {}),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Período individual do teste atualizado.");
      setObservacao("");
      onChanged();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (cliente.access_type !== "trial") return null;

  return (
    <section className="rounded-lg border border-sky-400/30 bg-slate-900/60 p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-400/10 text-sky-300"><Clock3 className="h-5 w-5" /></div>
        <div>
          <h2 className="text-xl font-semibold">Configuração individual do teste grátis</h2>
          <p className="mt-1 text-sm text-slate-400">Ajuste somente o prazo deste cliente, sem alterar o padrão global</p>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-md border border-slate-700 bg-slate-950/40 p-3">
          <p className="text-xs text-slate-400">Início do teste</p>
          <p className="mt-1 text-sm text-slate-100">{dataHoraBr(cliente.trial_started_at)}</p>
        </div>
        <div className="rounded-md border border-slate-700 bg-slate-950/40 p-3">
          <p className="text-xs text-slate-400">Vencimento atual</p>
          <p className="mt-1 text-sm text-slate-100">{dataHoraBr(cliente.vencimento)}</p>
        </div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_180px]">
        <label className="text-sm text-slate-300">
          Novo período
          <input type="number" min={1} max={unidade === "dias" ? 365 : 8760} step={1} value={quantidade} onChange={(e) => setQuantidade(Number(e.target.value))} className={"mt-1 " + sInput} />
        </label>
        <label className="text-sm text-slate-300">
          Unidade
          <select value={unidade} onChange={(e) => setUnidade(e.target.value as "horas" | "dias")} className={"mt-1 " + sInput}>
            <option value="horas">Horas</option>
            <option value="dias">Dias</option>
          </select>
        </label>
      </div>
      <label className="mt-3 block text-sm text-slate-300">
        Observação (opcional)
        <input value={observacao} onChange={(e) => setObservacao(e.target.value)} className={"mt-1 " + sInput} placeholder="Motivo do ajuste" />
      </label>
      <p className="mt-3 text-xs text-slate-400">Ao salvar, a contagem deste teste recomeça a partir do momento da alteração. A mudança fica registrada no histórico do cliente.</p>
      <button onClick={() => salvar.mutate()} disabled={salvar.isPending || quantidade < 1 || !Number.isInteger(quantidade)} className={sBtn + " mt-4 inline-flex items-center gap-2"}>
        <Save className="h-4 w-4" /> {salvar.isPending ? "SALVANDO..." : "SALVAR PRAZO INDIVIDUAL"}
      </button>
    </section>
  );
}
