import { describe, expect, it } from "vitest";
import { buildMetricsResponse, checkMetricsToken, dailySeries, dayRange, hourlyCents, METRICS_LINKS, splitNewAndRenewals, sumBefore, waitingMinutes } from "./metrics";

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
      conversas_espera_max_min: 42,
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
    expect(r.links).toEqual({ conversas: "/admin/conversas", clientes: "/admin/clientes", vencidos: "/admin/clientes?f=VENCIDO", pagamentos: "/admin/pagamentos" });
    // Sem ?historico=1 não vem a série diária
    expect(Object.keys(r).sort()).toEqual(["dia", "gerado_em", "links", "metricas", "produto", "vendas", "versao"]);
    expect(Object.keys(r.vendas).sort()).toEqual(["ontem_ate_agora_cents", "ontem_por_hora_cents", "por_hora_cents", "quantidade", "receita_cents"]);
  });
});

describe("espera da conversa mais antiga", () => {
  const now = at("2026-12-15T18:30:00Z");
  it("minutos inteiros desde a última mensagem da pessoa", () => {
    expect(waitingMinutes(at("2026-12-15T18:00:00Z"), now)).toBe(30);
    expect(waitingMinutes(at("2026-12-15T18:29:01Z"), now)).toBe(0);
    expect(waitingMinutes(at("2026-12-14T18:30:00Z"), now)).toBe(1440);
  });
  it("null sem conversa esperando e nunca negativo", () => {
    expect(waitingMinutes(null, now)).toBeNull();
    expect(waitingMinutes(undefined, now)).toBeNull();
    expect(waitingMinutes(at("2026-12-15T18:31:00Z"), now)).toBe(0);
  });
});

describe("links do painel admin", () => {
  it("são caminhos relativos", () => {
    for (const v of Object.values(METRICS_LINKS)) expect(v.startsWith("/admin/")).toBe(true);
  });
});

describe("histórico diário", () => {
  it("dayRange: 62 dias terminando hoje, do mais antigo ao mais novo, atravessando meses", () => {
    const d = dayRange("2026-12-15");
    expect(d).toHaveLength(62);
    expect(d[0]).toBe("2026-10-15");
    expect(d[61]).toBe("2026-12-15");
    expect(dayRange("2026-03-01", 3)).toEqual(["2026-02-27", "2026-02-28", "2026-03-01"]);
  });

  it("todos os dias aparecem, com zeros quando não há nada", () => {
    const dias = dayRange("2026-12-15", 5);
    const s = dailySeries({ dias, paid: [], firstPaidAt: new Map(), cadastros: [], agendamentos: [] });
    expect(s.map((p) => p.dia)).toEqual(dias);
    for (const p of s) expect(p).toEqual({ dia: p.dia, vendas: 0, receita_cents: 0, novos_pagantes: 0, renovacoes: 0, cadastros: 0, agendamentos: 0 });
  });

  it("agrupa pelo dia local (São Paulo) e ignora o que cai fora da janela", () => {
    const dias = ["2026-12-14", "2026-12-15"];
    const s = dailySeries({
      dias,
      paid: [
        { businessId: "a", paidAt: at("2026-12-15T02:59:00Z"), amountCents: 100 }, // 14/12 23h59 local
        { businessId: "b", paidAt: at("2026-12-15T03:00:00Z"), amountCents: 200 }, // 15/12 00h local
        { businessId: "c", paidAt: at("2026-12-13T12:00:00Z"), amountCents: 999 }, // fora
        { businessId: "d", paidAt: null, amountCents: 777 },
      ],
      firstPaidAt: new Map([
        ["a", at("2026-12-15T02:59:00Z")],
        ["b", at("2026-12-15T03:00:00Z")],
        ["c", at("2026-12-13T12:00:00Z")],
      ]),
      cadastros: [at("2026-12-14T10:00:00Z"), at("2026-12-16T02:00:00Z"), at("2026-12-16T03:00:00Z")], // 14/12, 15/12 (23h), fora
      agendamentos: [at("2026-12-14T03:00:00Z"), at("2026-12-14T02:59:59Z"), at("2026-12-15T15:00:00Z"), at("2026-12-15T16:00:00Z")],
    });
    expect(s[0]).toEqual({ dia: "2026-12-14", vendas: 1, receita_cents: 100, novos_pagantes: 1, renovacoes: 0, cadastros: 1, agendamentos: 1 });
    expect(s[1]).toEqual({ dia: "2026-12-15", vendas: 1, receita_cents: 200, novos_pagantes: 1, renovacoes: 0, cadastros: 1, agendamentos: 2 });
  });

  it("primeira compra x renovação por dia, com as mesmas regras de hoje", () => {
    const dias = dayRange("2026-12-15", 3); // 13, 14 e 15/12
    const s = dailySeries({
      dias,
      paid: [
        // "novo": 1ª compra dia 13 e renovação dia 15
        { businessId: "novo", paidAt: at("2026-12-13T13:00:00Z"), amountCents: 3790 },
        { businessId: "novo", paidAt: at("2026-12-15T13:00:00Z"), amountCents: 3790 },
        // "antigo": já pagava antes da janela, então todo pagamento aqui é renovação
        { businessId: "antigo", paidAt: at("2026-12-14T13:00:00Z"), amountCents: 19740 },
        // "dobro": 1ª compra e mais um pagamento no mesmo dia (novo + renovação, como no número de hoje)
        { businessId: "dobro", paidAt: at("2026-12-15T10:00:00Z"), amountCents: 3790 },
        { businessId: "dobro", paidAt: at("2026-12-15T18:00:00Z"), amountCents: 3790 },
      ],
      firstPaidAt: new Map([
        ["novo", at("2026-12-13T13:00:00Z")],
        ["antigo", at("2026-08-01T13:00:00Z")],
        ["dobro", at("2026-12-15T10:00:00Z")],
      ]),
      cadastros: [],
      agendamentos: [],
    });
    expect(s.map((p) => [p.dia, p.vendas, p.receita_cents, p.novos_pagantes, p.renovacoes])).toEqual([
      ["2026-12-13", 1, 3790, 1, 0],
      ["2026-12-14", 1, 19740, 0, 1],
      ["2026-12-15", 3, 11370, 1, 2],
    ]);
    // O dia de hoje bate com splitNewAndRenewals (o número "de hoje" da API)
    const dayStart = at("2026-12-15T03:00:00Z");
    const paidToday = [
      { businessId: "novo", paidAt: at("2026-12-15T13:00:00Z") },
      { businessId: "dobro", paidAt: at("2026-12-15T10:00:00Z") },
      { businessId: "dobro", paidAt: at("2026-12-15T18:00:00Z") },
    ];
    const first = new Map([
      ["novo", at("2026-12-13T13:00:00Z")],
      ["dobro", at("2026-12-15T10:00:00Z")],
    ]);
    expect(splitNewAndRenewals(paidToday, first, dayStart)).toEqual({ novosPagantes: s[2].novos_pagantes, renovacoes: s[2].renovacoes });
  });

  it("entra na resposta só quando pedido", () => {
    const base = {
      now: at("2026-12-15T18:30:00Z"),
      dia: "2026-12-15",
      ontem: "2026-12-14",
      ontemCutoff: at("2026-12-14T18:30:00Z"),
      paidToday: [],
      paidYesterday: [],
      metricas: {
        clientes_ativos: 0,
        em_teste: 0,
        vencidos: 0,
        novos_cadastros_hoje: 0,
        novos_pagantes_hoje: 0,
        renovacoes_hoje: 0,
        conversas_sem_resposta: 0,
        agendamentos_hoje: 0,
        conversas_espera_max_min: null,
      },
    };
    expect(buildMetricsResponse(base)).not.toHaveProperty("serie_diaria");
    const serie = dailySeries({ dias: dayRange("2026-12-15"), paid: [], firstPaidAt: new Map(), cadastros: [], agendamentos: [] });
    const r = buildMetricsResponse({ ...base, serieDiaria: serie });
    expect(r.serie_diaria).toHaveLength(62);
    expect(r.versao).toBe(1);
  });
});
