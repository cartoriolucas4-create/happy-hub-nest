import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Clock, CreditCard, Lock, MessageCircle, ShieldCheck } from "lucide-react";
import { dataHoraBr, formatarRestante, montarMensagemSuporte, useIsSuperAdmin, useLicense, useSupportIdentity, useSupportMessageTemplate, useSupportWhatsapp, whatsappSuporte, type Licenca, type SupportMessageData } from "@/lib/license";
import { licensePresentation } from "@/lib/dashboard-license";
import { useLicenseClock } from "@/components/admin/useLicenseClock";
import { useShop } from "@/lib/shop";

function dadosSuporte(shop: any, identity: { nome?: string; email?: string; telefone?: string } | undefined): SupportMessageData {
  return {
    id: shop?.id ?? null,
    slug: shop?.slug ?? null,
    barbearia: shop?.nome ?? null,
    nome: identity?.nome ?? null,
    telefone: shop?.whatsapp || shop?.telefone || identity?.telefone || null,
    email: identity?.email || shop?.email || null,
  };
}

export function LicenseBanner() {
  const { data: licenca } = useLicense();
  const now = useLicenseClock(licenca);
  return <LicenseNotice license={licenca} now={now} />;
}

export function LicenseNotice({ license: licenca, now }: { license: Licenca | null | undefined; now: number }) {
  const { data: supportWhatsapp } = useSupportWhatsapp();
  const { data: supportTemplate } = useSupportMessageTemplate();
  const { data: shop } = useShop();
  const { data: identity } = useSupportIdentity();
  const { remainingMs, urgent: urgente, expired } = licensePresentation(licenca?.expires_at, now, licenca?.status);
  const trial = licenca?.status === "trial";
  const label = expired ? "PLANO VENCIDO" : urgente ? "PLANO PRÓXIMO DO VENCIMENTO" : trial ? "TESTE GRATUITO" : "ACESSO ATIVO";
  const color = urgente ? "text-destructive" : remainingMs !== null ? "text-license-positive" : "text-muted-foreground";
  const mensagem = montarMensagemSuporte(supportTemplate, dadosSuporte(shop, identity));

  return (
    <div role="status" className={`mb-8 flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4 ${urgente ? "border-destructive/40 bg-destructive/10" : remainingMs !== null ? "border-license-positive/30 bg-license-positive/10" : "border-border bg-card"}`}>
      <div className="flex items-start gap-3">
        {urgente || trial ? <Clock className={`mt-0.5 h-5 w-5 ${color}`} aria-hidden="true" /> : <ShieldCheck className={`mt-0.5 h-5 w-5 ${color}`} aria-hidden="true" />}
        <div className="min-w-0"><p className={`font-display text-sm tracking-widest ${color}`}>{remainingMs === null && !expired ? "VALIDADE NÃO INFORMADA" : label}{shop?.plano && <span className="ml-2">· {shop.plano}</span>}</p><p className={`mt-1 text-sm ${color}`}>{remainingMs === null ? "Não há uma data de vencimento válida informada para este acesso." : <>{expired ? "Seu plano venceu em " : urgente ? "Seu plano está próximo de vencer em " : "Vencimento: "}<strong>{dataHoraBr(licenca?.expires_at)}</strong>{" · Tempo restante: "}<strong>{formatarRestante(remainingMs)}</strong></>}</p></div>
      </div>
      <a href={whatsappSuporte(mensagem, supportWhatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-xs tracking-widest hover:border-primary hover:text-primary"><MessageCircle className="h-4 w-4" aria-hidden="true" /> FALAR COM A EQUIPE</a>
    </div>
  );
}

export function AccessGate({ children }: { children: React.ReactNode }) {
  const { data: licenca, isLoading: licenseLoading } = useLicense();
  const { data: isSuperAdmin, isLoading: roleLoading } = useIsSuperAdmin();
  const { data: supportWhatsapp } = useSupportWhatsapp();
  const { data: supportTemplate } = useSupportMessageTemplate();
  const { data: shop } = useShop();
  const { data: identity } = useSupportIdentity();
  const queryClient = useQueryClient();

  // O Super Admin nunca deve ficar preso pelo bloqueio/licença de uma barbearia.
  // Isso garante acesso ao Admin Geral para corrigir configurações da plataforma.
  if (roleLoading) return <p className="text-sm text-muted-foreground">Verificando permissões...</p>;
  if (isSuperAdmin) return <>{children}</>;
  if (licenseLoading) return <p className="text-sm text-muted-foreground">Verificando seu acesso...</p>;
  if (!licenca) return <>{children}</>;

  const bloqueado = licenca.status === "blocked" || licenca.status === "suspended";
  const expirado = licenca.status === "expired";
  if (!bloqueado && !expirado) return <>{children}</>;
  const mensagem = montarMensagemSuporte(supportTemplate, dadosSuporte(shop, identity));

  return (
    <div className="mx-auto max-w-xl rounded-lg border border-border bg-card p-8 text-center">
      <Lock className="mx-auto h-8 w-8 text-destructive" aria-hidden="true" /><h2 className="mt-5 text-2xl">{bloqueado ? "ACESSO BLOQUEADO" : "SEU ACESSO EXPIROU"}</h2>
      <p className="mt-3 text-sm text-muted-foreground">{bloqueado ? "Seu acesso está temporariamente bloqueado. Entre em contato com o suporte." : licenca.access_expires_at ? "Seu período de acesso terminou. Entre em contato para renovar." : "Seu período gratuito de 24 horas terminou. Para continuar utilizando o sistema, entre em contato com nossa equipe para ativar seu acesso."}</p>
      <p className="mt-3 text-xs text-muted-foreground">Nenhum dado da sua barbearia foi excluído. Ao liberarmos o acesso, tudo continua disponível.</p><p className="mt-1 text-xs text-muted-foreground">Venceu em {dataHoraBr(licenca.expires_at)}</p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">{expirado ? <Link to="/admin/assinatura" className="inline-flex items-center gap-2 rounded-md bg-primary px-6 py-3 font-display text-sm tracking-widest text-primary-foreground hover:bg-primary/90"><CreditCard className="h-4 w-4" aria-hidden="true" />VER PLANOS E ASSINAR</Link> : <a href={whatsappSuporte(mensagem, supportWhatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-md bg-primary px-6 py-3 font-display text-sm tracking-widest text-primary-foreground hover:bg-primary/90"><MessageCircle className="h-4 w-4" aria-hidden="true" />ENTRAR EM CONTATO</a>}<button onClick={() => queryClient.invalidateQueries()} className="rounded-md border border-border px-5 py-3 text-sm hover:border-primary hover:text-primary">Já liberei, atualizar</button></div>
    </div>
  );
}

export type { Licenca };
