// Métricas do dia para o painel (widget) do dono — partes puras, testadas.
// A busca no banco fica em metrics-data.ts e a rota em src/app/api/metricas/route.ts.
import { createHash, timingSafeEqual } from "node:crypto";
import { localParts } from "./time";

/** Tamanho mínimo do METRICS_TOKEN: abaixo disso a API fica desligada. */
export const METRICS_TOKEN_MIN_LENGTH = 24;

export type TokenCheck = "ok" | "nao_configurado" | "nao_autorizado";

/**
 * Confere o cabeçalho "Authorization: Bearer <token>" contra o METRICS_TOKEN.
 * Compara os hashes em tempo constante (não vaza o tamanho nem o conteúdo do token).
 * Só aceita o token no cabeçalho — nunca no endereço (?key=), para não parar em logs.
 */
export function checkMetricsToken(authorization: string | null | undefined, expected: string | undefined = process.env.METRICS_TOKEN): TokenCheck {
  const secret = expected?.trim() ?? "";
  if (secret.length < METRICS_TOKEN_MIN_LENGTH) return "nao_configurado";
  const received = /^bearer\s+(.+)$/i.exec(authorization?.trim() ?? "")?.[1]?.trim();
  if (!received) return "nao_autorizado";
  const a = createHash("sha256").update(received).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b) ? "ok" : "nao_autorizado";
}

type PaidRow = { paidAt: Date | null; amountCents: number };

/** Soma dos pagamentos de um dia local ("YYYY-MM-DD") por hora local: 24 posições (0h a 23h). */
export function hourlyCents(rows: PaidRow[], date: string, partsOf: (d: Date) => { date: string; hour: number } = localParts): number[] {
  const hours = Array.from({ length: 24 }, () => 0);
  for (const r of rows) {
    if (!r.paidAt) continue;
    const p = partsOf(r.paidAt);
    if (p.date === date && p.hour >= 0 && p.hour < 24) hours[p.hour] += r.amountCents;
  }
  return hours;
}

/** Soma dos pagamentos feitos antes de um instante (ex.: ontem até o mesmo horário de agora). */
export function sumBefore(rows: PaidRow[], cutoff: Date): number {
  return rows.reduce((sum, r) => (r.paidAt && r.paidAt < cutoff ? sum + r.amountCents : sum), 0);
}

/**
 * Separa as vendas de hoje em primeira compra e renovação.
 * - novosPagantes: estabelecimentos cujo PRIMEIRO pagamento confirmado é de hoje.
 * - renovacoes: pagamentos de hoje de quem já tinha um pagamento confirmado antes.
 * `firstPaidAt` = data do primeiro pagamento confirmado de cada estabelecimento (de todos os tempos).
 */
export function splitNewAndRenewals(paidToday: { businessId: string; paidAt: Date | null }[], firstPaidAt: Map<string, Date>, dayStart: Date) {
  const novos = new Set<string>();
  let renovacoes = 0;
  for (const p of paidToday) {
    const first = firstPaidAt.get(p.businessId);
    if (!p.paidAt || !first) continue;
    if (first < p.paidAt) renovacoes += 1;
    if (first >= dayStart) novos.add(p.businessId);
  }
  return { novosPagantes: novos.size, renovacoes };
}

export type MetricsInput = {
  now: Date;
  dia: string;
  paidToday: PaidRow[];
  paidYesterday: PaidRow[];
  ontem: string;
  /** Instante de ontem equivalente a "agora" (mesmo horário local). */
  ontemCutoff: Date;
  metricas: {
    clientes_ativos: number;
    em_teste: number;
    vencidos: number;
    novos_cadastros_hoje: number;
    novos_pagantes_hoje: number;
    renovacoes_hoje: number;
    conversas_sem_resposta: number;
    agendamentos_hoje: number;
  };
};

/** Monta a resposta da API no formato combinado (versão 1), igual nos três sistemas. Só números, nenhum dado pessoal. */
export function buildMetricsResponse(input: MetricsInput) {
  return {
    versao: 1 as const,
    produto: "horaboa" as const,
    gerado_em: input.now.toISOString(),
    dia: input.dia,
    vendas: {
      quantidade: input.paidToday.length,
      receita_cents: input.paidToday.reduce((sum, r) => sum + r.amountCents, 0),
      por_hora_cents: hourlyCents(input.paidToday, input.dia),
      ontem_por_hora_cents: hourlyCents(input.paidYesterday, input.ontem),
      ontem_ate_agora_cents: sumBefore(input.paidYesterday, input.ontemCutoff),
    },
    metricas: { ...input.metricas },
  };
}

export type MetricsResponse = ReturnType<typeof buildMetricsResponse>;
