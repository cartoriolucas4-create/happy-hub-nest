import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell } from "@/components/admin/AdminShell";
import { SetupWizard } from "@/components/admin/SetupWizard";
import { useShop } from "@/lib/shop";

export const Route = createFileRoute("/_authenticated/admin/configurar")({
  head: () => ({
    meta: [
      { title: "Configuração inicial | BarberFlow" },
      { name: "description", content: "Configure serviços, profissionais, dias, horários e pagamentos da sua barbearia." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Configurar,
});

function Configurar() {
  const { data: shop } = useShop();
  useEffect(() => {
    if (!shop?.id) return;
    let active = true;
    void (async () => {
      const { data: userData } = await supabase.auth.getUser();
      const order = userData.user?.user_metadata?.compra_order_nsu;
      if (!order || typeof order !== "string") return;
      const { data, error } = await supabase.rpc("claim_paid_public_checkout", { p_order_nsu: order });
      if (!active) return;
      if (error) { console.error("[Configuração] Falha ao vincular pagamento público:", error); return; }
      if (data?.ok) {
        await supabase.auth.updateUser({ data: { compra_order_nsu: null } });
        toast.success("Pagamento confirmado e assinatura ativada.");
      } else if (data?.reason !== "barbershop_not_created") {
        console.warn("[Configuração] Pagamento ainda não vinculado:", data?.reason);
      }
    })();
    return () => { active = false; };
  }, [shop?.id]);
  return (
    <AdminShell title="Configuração inicial" subtitle="Complete os dados reais da sua barbearia para colocar o site no ar.">
      {shop ? <SetupWizard shopId={shop.id} /> : <p className="text-sm text-muted-foreground">Carregando barbearia...</p>}
    </AdminShell>
  );
}
