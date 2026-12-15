// Busca no banco as métricas do dia para o painel (widget) do dono.
// Usa as mesmas definições do painel admin (admin-stats.ts), para os números baterem.
import "server-only";
import { db } from "./db";
import { classifyAccess, UNANSWERED_CONVERSATIONS } from "./admin-stats";
import { buildMetricsResponse, dailySeries, dayRange, splitNewAndRenewals, waitingMinutes, type DailyPoint } from "./metrics";
import { addDays, localToUtc, nowInTimezone, TIMEZONE } from "./time";

/**
 * Histórico diário (?historico=1): poucas consultas na janela inteira, só datas, ids e valores;
 * o agrupamento por dia fica em dailySeries (metrics.ts, testado).
 */
async function collectHistory(dia: string): Promise<DailyPoint[]> {
  const dias = dayRange(dia);
  const start = localToUtc(dias[0], 0);
  const end = localToUtc(addDays(dia, 1), 0);
  const [paid, cadastros, agendamentos] = await Promise.all([
    db.payment.findMany({ where: { status: "PAID", paidAt: { gte: start, lt: end } }, select: { businessId: true, paidAt: true, amountCents: true } }),
    db.business.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { createdAt: true } }),
    db.appointment.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { createdAt: true } }),
  ]);
  const ids = [...new Set(paid.map((p) => p.businessId))];
  const firsts = ids.length
    ? await db.payment.groupBy({ by: ["businessId"], where: { status: "PAID", businessId: { in: ids } }, _min: { paidAt: true } })
    : [];
  const firstPaidAt = new Map(firsts.filter((f) => f._min.paidAt).map((f) => [f.businessId, f._min.paidAt!]));
  return dailySeries({
    dias,
    paid,
    firstPaidAt,
    cadastros: cadastros.map((b) => b.createdAt),
    agendamentos: agendamentos.map((a) => a.createdAt),
  });
}

export async function collectMetrics(now: Date = new Date(), opts: { historico?: boolean } = {}) {
  const dia = nowInTimezone(TIMEZONE, now).date;
  const ontem = addDays(dia, -1);
  const dayStart = localToUtc(dia, 0);
  const dayEnd = localToUtc(addDays(dia, 1), 0);
  const yStart = localToUtc(ontem, 0);
  // Ontem até o mesmo horário de agora (mesmo tempo decorrido desde a meia-noite local)
  const ontemCutoff = new Date(yStart.getTime() + (now.getTime() - dayStart.getTime()));

  const [paid, businesses, novosCadastros, conversas, espera, agendamentos, serieDiaria] = await Promise.all([
    // Vendas = pagamentos confirmados de todos os provedores (Asaas, Stripe, SyncPay, manual), igual ao gráfico do admin
    db.payment.findMany({
      where: { status: "PAID", paidAt: { gte: yStart, lt: dayEnd } },
      select: { businessId: true, paidAt: true, amountCents: true },
    }),
    // Só os campos da assinatura: nada de nome, telefone ou e-mail
    db.business.findMany({ select: { subscriptionStatus: true, trialEndsAt: true, currentPeriodEnd: true } }),
    db.business.count({ where: { createdAt: { gte: dayStart, lt: dayEnd } } }),
    db.waConversation.count({ where: UNANSWERED_CONVERSATIONS }),
    // Há quanto tempo a conversa sem resposta mais antiga espera (pela última mensagem da pessoa)
    db.waConversation.aggregate({ where: UNANSWERED_CONVERSATIONS, _min: { lastInboundAt: true } }),
    // Mesmo número do "agendamentos hoje" da visão geral do admin
    db.appointment.count({ where: { createdAt: { gte: dayStart } } }),
    // Histórico só quando pedido (?historico=1); sem ele, nenhuma consulta extra
    opts.historico ? collectHistory(dia) : Promise.resolve(undefined),
  ]);

  const paidToday = paid.filter((p) => p.paidAt && p.paidAt >= dayStart);
  const paidYesterday = paid.filter((p) => p.paidAt && p.paidAt < dayStart);

  // Primeiro pagamento confirmado (de todos os tempos) de quem pagou hoje
  const ids = [...new Set(paidToday.map((p) => p.businessId))];
  const firsts = ids.length
    ? await db.payment.groupBy({ by: ["businessId"], where: { status: "PAID", businessId: { in: ids } }, _min: { paidAt: true } })
    : [];
  const firstPaidAt = new Map(firsts.filter((f) => f._min.paidAt).map((f) => [f.businessId, f._min.paidAt!]));
  const { novosPagantes, renovacoes } = splitNewAndRenewals(paidToday, firstPaidAt, dayStart);

  const { paying, trial, late } = classifyAccess(businesses, now);

  return buildMetricsResponse({
    now,
    dia,
    ontem,
    ontemCutoff,
    paidToday,
    paidYesterday,
    metricas: {
      clientes_ativos: paying.length,
      em_teste: trial.length,
      vencidos: late.length,
      novos_cadastros_hoje: novosCadastros,
      novos_pagantes_hoje: novosPagantes,
      renovacoes_hoje: renovacoes,
      conversas_sem_resposta: conversas,
      agendamentos_hoje: agendamentos,
      conversas_espera_max_min: conversas > 0 ? waitingMinutes(espera._min.lastInboundAt, now) : null,
    },
    serieDiaria,
  });
}
