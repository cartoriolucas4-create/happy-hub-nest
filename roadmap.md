# Roadmap

## Alternância de banners e validade do dashboard
- [x] Usar licença atual, relógio estável, programação diária determinística e banners isolados.
- [x] Validar limites de 30 dias, ausência de validade/banners e trocas sem modificar dados reais (12 testes e sete cenários mobile; conferência autenticada real).
- [ ] Validação geral limpa: bloqueada por erros anteriores de definições de checkout e erro da página raiz; suíte anterior tem oito falhas fora deste ajuste. Sem publicação.

## Painel Geral exclusivo — nova solicitação
- [ ] Auditar painel existente, autorização exclusiva, fontes reais de assinaturas InfinitePay e políticas.
- [ ] Evoluir indicadores, clientes, licenças, assinaturas, relatórios e auditoria sem alterar pagamentos/clientes comuns.
- [ ] Validar administrador/cliente comum e ajustes de 11 dias em dados isolados; confirmar autorização da conta sem inventar credenciais.

## Assinatura SaaS InfinitePay — solicitação atual
- [ ] Integrar checkout autenticado, pedidos persistidos e confirmação independente/idempotente compatível com licenças existentes.
- [ ] Adicionar planos e retorno com status real, testes das regras e verificação mobile.
- [ ] Aplicar migration e validar fluxo real — bloqueado pelo Lovable Cloud pausado, sem autorização para reativar.
- [ ] Disponibilizar processamento de pagamentos em hospedagem com servidor — GitHub Pages é estático; novas Edge Functions não são permitidas pela arquitetura atual.

## Cadastro em produção — solicitação atual
- [ ] Reativar o serviço de contas pausado — exige solicitação explícita do usuário para retomar Lovable Cloud.
- [ ] Permitir `https://agendocorte.com/**` e `https://www.agendocorte.com/**` em Auth settings → Advanced — lista não editável pelas ferramentas disponíveis.
- [ ] Validar Auth e permissões efetivas da RPC com o serviço ativo.
- [x] Reproduzir erro de rede e verificar configuração pública do build e grants registrados.
- [x] Tratar falhas no cadastro e verificar configuração antes da publicação Pages.

## Concluído
- [x] Painel geral: ações em massa (bloquear/desbloquear/liberar prazo) + registro de troca de senha
- [x] Painel geral: controle de prazo (adicionar/remover tempo, definir vencimento, encerrar acesso) — RPCs criadas e erro "reading 'rest'" corrigido

## Evolução UX/UI completa do BarberControl (solicitada — em andamento)
Ordem de execução planejada. Cada item deve ser entregue completo (mobile-first, estados vazios, loading, toasts).

- [ ] 11) Design system compartilhado: `src/components/admin/ui.tsx` (PageSection, StatCard, EmptyState com ícone/ação, Skeletons, Badge de status, Toolbar de filtros, SegmentedControl, botões/inputs padronizados) — reutilizado por todas as telas abaixo
- [ ] 1) Dashboard: hierarquia (próximos atendimentos + agenda de hoje em destaque), KPIs (faturamento período, agendamentos hoje, clientes/novos, taxa de comparecimento por status concluido vs nao_compareceu), gráficos Recharts (faturamento/agendamentos por dia), manter relatório PDF
- [ ] 2) Agenda: Hoje / anterior / próximo / calendário / semana, filtros barbeiro + status, horários em destaque, estados vazios, mobile
- [ ] 3) Agendamentos: busca por nome/telefone, filtros, detalhes em drawer, ações com feedback (confirmar/concluir/cancelar/não compareceu), preservar regras
- [ ] 4) Clientes/CRM: busca, cards responsivos, última visita, nº atendimentos, total gasto, serviço mais usado, WhatsApp, histórico com status/valores (tudo calculado de `appointments`)
- [ ] 5) Serviços: cards compactos (nome, preço, duração), editar/ativar/desativar/excluir
- [ ] 6) Profissionais: foto, nome, descrição, serviços associados (`barber_services`), status, ações
- [ ] 7) Financeiro: painel em `/admin/custos` + resumo (faturamento, custos, lucro, ticket médio, por barbeiro/serviço, filtros Hoje/7d/30d/mês, gráficos) usando `financial_summary` + appointments
- [ ] 8) Setup inicial: SetupChecklist/SetupWizard com progresso, itens (nome, serviços, profissionais, horários, intervalos, pagamentos, personalização, link) e mensagem de conclusão
- [ ] 9) Página pública: Hero -> Agendar -> Serviços -> Profissionais -> Galeria -> Horários/Local -> CTA final; CTA fixo discreto; galeria otimizada; preservar todos os campos
- [ ] 10) Fluxo público de agendamento: indicador de progresso, voltar sem perder dados, horários grandes, dias fechados diferenciados, estados de erro/sem horários; preservar Mercado Pago/Pix/WhatsApp/RPC
- [ ] 12) Revisão mobile de todas as telas admin + públicas
- [ ] 13) Verificação final: typecheck, rotas, isolamento multi-tenant

## Pendências anteriores
- [ ] Configuração inicial obrigatória da barbearia (checklist no Dashboard, banner de prazo só no Dashboard, bloqueio do agendamento público enquanto incompleto)
- [ ] Revisar avisos do linter de segurança (funções SECURITY DEFINER guardadas por sa_require)
