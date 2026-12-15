// Métricas do dia para o painel (widget) do dono — partes puras, testadas.
// A busca no banco fica em metrics-data.ts e a rota em src/app/api/metricas/route.ts.
import { createHash, timingSafeEqual } from "node:crypto";
import { addDays, localParts } from "./time";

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

/**
 * Minutos que a conversa sem resposta mais antiga está esperando (desde a última mensagem da pessoa).
 * null quando não há conversa esperando. Nunca negativo (relógios um pouco fora de sincronia).
 */
export function waitingMinutes(oldestInbound: Date | null | undefined, now: Date): number | null {
  if (!oldestInbound) return null;
  return Math.max(0, Math.floor((now.getTime() - oldestInbound.getTime()) / 60_000));
}

/** Telas do painel admin (caminhos relativos) para o widget abrir no lugar certo. */
export const METRICS_LINKS = {
  conversas: "/admin/conversas",
  clientes: "/admin/clientes",
  vencidos: "/admin/clientes?f=VENCIDO",
  pagamentos: "/admin/pagamentos",
} as const;

/** Quantos dias o histórico (?historico=1) devolve, terminando hoje. */
export const HISTORY_DAYS = 62;

/** Lista de dias "YYYY-MM-DD" (do mais antigo ao mais novo) com `n` dias terminando em `lastDay`. */
export function dayRange(lastDay: string, n: number = HISTORY_DAYS): string[] {
  return Array.from({ length: n }, (_, i) => addDays(lastDay, i - (n - 1)));
}

export type DailyPoint = {
  dia: string;
  vendas: number;
  receita_cents: number;
  novos_pagantes: number;
  renovacoes: number;
  cadastros: number;
  agendamentos: number;
};

export type DailySeriesInput = {
  /** Dias da série, do mais antigo ao mais novo (ver dayRange). */
  dias: string[];
  /** Pagamentos confirmados (PAID) da janela, pela data do pagamento. */
  paid: { businessId: string; paidAt: Date | null; amountCents: number }[];
  /** Primeiro pagamento confirmado (de todos os tempos) de cada estabelecimento que pagou na janela. */
  firstPaidAt: Map<string, Date>;
  /** Data de criação dos estabelecimentos criados na janela. */
  cadastros: Date[];
  /** Data de criação dos agendamentos criados na janela. */
  agendamentos: Date[];
};

/**
 * Série diária (um ponto por dia, zeros incluídos) com as mesmas regras dos números de hoje:
 * vendas/receita = pagamentos confirmados pela data do pagamento; novos_pagantes = estabelecimentos
 * cujo primeiro pagamento confirmado caiu no dia; renovacoes = pagamentos do dia de quem já tinha pago antes;
 * cadastros = estabelecimentos criados no dia; agendamentos = agendamentos criados no dia.
 */
export function dailySeries(input: DailySeriesInput, dateOf: (d: Date) => string = (d) => localParts(d).date): DailyPoint[] {
  const points: DailyPoint[] = input.dias.map((dia) => ({ dia, vendas: 0, receita_cents: 0, novos_pagantes: 0, renovacoes: 0, cadastros: 0, agendamentos: 0 }));
  const idx = new Map(points.map((p, i) => [p.dia, i]));
  const at = (d: Date | null | undefined) => (d ? idx.get(dateOf(d)) : undefined);

  const novos = new Set<string>();
  for (const p of input.paid) {
    const i = at(p.paidAt);
    if (i === undefined) continue;
    points[i].vendas += 1;
    points[i].receita_cents += p.amountCents;
    const first = input.firstPaidAt.get(p.businessId);
    if (first && p.paidAt && first < p.paidAt) points[i].renovacoes += 1;
    novos.add(p.businessId);
  }
  // Primeira compra: conta uma vez por estabelecimento, no dia do primeiro pagamento confirmado
  for (const id of novos) {
    const i = at(input.firstPaidAt.get(id));
    if (i !== undefined) points[i].novos_pagantes += 1;
  }
  for (const d of input.cadastros) {
    const i = at(d);
    if (i !== undefined) points[i].cadastros += 1;
  }
  for (const d of input.agendamentos) {
    const i = at(d);
    if (i !== undefined) points[i].agendamentos += 1;
  }
  return points;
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
    /** Minutos que a conversa sem resposta mais antiga está esperando (null se nenhuma). */
    conversas_espera_max_min: number | null;
  };
  /** Só com ?historico=1: últimos 62 dias, do mais antigo para hoje. */
  serieDiaria?: DailyPoint[];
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
    links: { ...METRICS_LINKS },
    ...(input.serieDiaria ? { serie_diaria: input.serieDiaria } : {}),
  };
}

export type MetricsResponse = ReturnType<typeof buildMetricsResponse>;
