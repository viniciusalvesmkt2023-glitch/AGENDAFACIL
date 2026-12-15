import { describe, expect, it } from "vitest";
import { buildMetricsResponse, checkMetricsToken, hourlyCents, splitNewAndRenewals, sumBefore } from "./metrics";

const TOKEN = "a".repeat(32);
// Horários em São Paulo (UTC-3): 12:00Z = 09h locais
const at = (iso: string) => new Date(iso);

describe("token da API de métricas", () => {
  it("sem token configurado (ou curto demais) a API fica desligada", () => {
    expect(checkMetricsToken(`Bearer ${TOKEN}`, undefined)).toBe("nao_configurado");
    expect(checkMetricsToken(`Bearer ${TOKEN}`, "")).toBe("nao_configurado");
    expect(checkMetricsToken("Bearer curto", "curto-demais-1234567890")).toBe("nao_configurado");
  });
  it("aceita só o token certo no formato Bearer", () => {
    expect(checkMetricsToken(`Bearer ${TOKEN}`, TOKEN)).toBe("ok");
    expect(checkMetricsToken(`bearer   ${TOKEN}  `, ` ${TOKEN} `)).toBe("ok");
  });
  it("recusa token ausente, errado, de outro tamanho ou sem Bearer", () => {
    expect(checkMetricsToken(null, TOKEN)).toBe("nao_autorizado");
    expect(checkMetricsToken("", TOKEN)).toBe("nao_autorizado");
    expect(checkMetricsToken("Bearer ", TOKEN)).toBe("nao_autorizado");
    expect(checkMetricsToken(`Bearer ${"b".repeat(32)}`, TOKEN)).toBe("nao_autorizado");
    expect(checkMetricsToken(`Bearer ${TOKEN}x`, TOKEN)).toBe("nao_autorizado");
    expect(checkMetricsToken(TOKEN, TOKEN)).toBe("nao_autorizado");
    expect(checkMetricsToken(`Basic ${TOKEN}`, TOKEN)).toBe("nao_autorizado");
  });
});

describe("vendas por hora", () => {
  it("agrupa pela hora local e ignora outros dias e pagamentos sem data", () => {
    const h = hourlyCents(
      [
        { paidAt: at("2026-12-15T03:00:00Z"), amountCents: 100 }, // 00h local
        { paidAt: at("2026-12-15T12:30:00Z"), amountCents: 3790 }, // 09h
        { paidAt: at("2026-12-15T12:59:59Z"), amountCents: 210 }, // 09h
        { paidAt: at("2026-12-16T02:59:00Z"), amountCents: 50 }, // 23h
        { paidAt: at("2026-12-15T02:59:00Z"), amountCents: 999 }, // 23h do dia anterior
        { paidAt: null, amountCents: 777 },
      ],
      "2026-12-15",
    );
    expect(h).toHaveLength(24);
    expect(h[0]).toBe(100);
    expect(h[9]).toBe(4000);
    expect(h[23]).toBe(50);
    expect(h.reduce((a, b) => a + b, 0)).toBe(4150);
  });
  it("soma só o que foi pago antes do corte", () => {
    const rows = [
      { paidAt: at("2026-12-14T12:00:00Z"), amountCents: 100 },
      { paidAt: at("2026-12-14T15:00:00Z"), amountCents: 200 },
      { paidAt: null, amountCents: 300 },
    ];
    expect(sumBefore(rows, at("2026-12-14T15:00:00Z"))).toBe(100);
    expect(sumBefore(rows, at("2026-12-14T15:00:01Z"))).toBe(300);
  });
});

describe("primeira compra x renovação", () => {
  const dayStart = at("2026-12-15T03:00:00Z");
  it("separa quem pagou pela primeira vez hoje de quem renovou", () => {
    const paidToday = [
      { businessId: "novo", paidAt: at("2026-12-15T13:00:00Z") },
      { businessId: "antigo", paidAt: at("2026-12-15T14:00:00Z") },
      { businessId: "dobro", paidAt: at("2026-12-15T10:00:00Z") },
      { businessId: "dobro", paidAt: at("2026-12-15T18:00:00Z") },
    ];
    const first = new Map([
      ["novo", at("2026-12-15T13:00:00Z")],
      ["antigo", at("2026-10-01T13:00:00Z")],
      ["dobro", at("2026-12-15T10:00:00Z")],
    ]);
    // "dobro" comprou pela 1ª vez hoje e pagou de novo mais tarde: conta como novo e como renovação
    expect(splitNewAndRenewals(paidToday, first, dayStart)).toEqual({ novosPagantes: 2, renovacoes: 2 });
  });
  it("sem vendas hoje, tudo zero", () => {
    expect(splitNewAndRenewals([], new Map(), dayStart)).toEqual({ novosPagantes: 0, renovacoes: 0 });
  });
});

describe("resposta da API", () => {
  it("monta o formato combinado, só com números", () => {
    const metricas = {
      clientes_ativos: 12,
      em_teste: 5,
      vencidos: 2,
      novos_cadastros_hoje: 3,
      novos_pagantes_hoje: 1,
      renovacoes_hoje: 1,
      conversas_sem_resposta: 4,
      agendamentos_hoje: 37,
    };
    const r = buildMetricsResponse({
      now: at("2026-12-15T18:30:00Z"),
      dia: "2026-12-15",
      ontem: "2026-12-14",
      ontemCutoff: at("2026-12-14T18:30:00Z"),
      paidToday: [
        { paidAt: at("2026-12-15T12:10:00Z"), amountCents: 3790 },
        { paidAt: at("2026-12-15T17:00:00Z"), amountCents: 19740 },
      ],
      paidYesterday: [
        { paidAt: at("2026-12-14T12:00:00Z"), amountCents: 3790 },
        { paidAt: at("2026-12-14T22:00:00Z"), amountCents: 33480 },
      ],
      metricas,
    });
    expect(r).toMatchObject({ versao: 1, produto: "horaboa", gerado_em: "2026-12-15T18:30:00.000Z", dia: "2026-12-15", metricas });
    expect(r.vendas.quantidade).toBe(2);
    expect(r.vendas.receita_cents).toBe(23530);
    expect(r.vendas.por_hora_cents[9]).toBe(3790);
    expect(r.vendas.por_hora_cents[14]).toBe(19740);
    expect(r.vendas.ontem_por_hora_cents[9]).toBe(3790);
    expect(r.vendas.ontem_por_hora_cents[19]).toBe(33480);
    expect(r.vendas.ontem_ate_agora_cents).toBe(3790);
    expect(Object.keys(r).sort()).toEqual(["dia", "gerado_em", "metricas", "produto", "vendas", "versao"]);
    expect(Object.keys(r.vendas).sort()).toEqual(["ontem_ate_agora_cents", "ontem_por_hora_cents", "por_hora_cents", "quantidade", "receita_cents"]);
  });
});
