import { describe, expect, it } from "vitest";
import { PLAN_BUTTONS, STOP_BUTTON, TEMPLATES, canonicalPhone, day3Key, decideFunnel, dueDate, fillBody, inSendWindow, isBrMobile, isStopReply, linkCount, planFromButton, promoEndsFor, toMetaBody, type FunnelCtx, validateBody } from "./funnel-rules";
import { promoPriceFor } from "./plans";

// 2026-12-01 é uma terça. 12:00 UTC = 09:00 em São Paulo.
const at = (iso: string) => new Date(iso);
const base = (over: Partial<FunnelCtx> = {}): FunnelCtx => ({
  createdAt: at("2026-12-01T13:00:00Z"),
  trialEndsAt: at("2026-12-08T13:00:00Z"),
  subscribed: false,
  optedOut: false,
  pausedUntil: null,
  onboarded: true,
  sends: [],
  enabledDays: [0, 1, 3, 6, 7, 9, 16, 30],
  now: at("2026-12-01T13:30:00Z"),
  ...over,
});
const sent = (day: number, iso: string) => ({ day, status: "SENT", sentAt: at(iso), nextAttemptAt: null });

describe("telefone", () => {
  it("guarda com 55 e com o 9 do celular", () => {
    expect(canonicalPhone("(11) 98765-4321")).toBe("5511987654321");
    expect(canonicalPhone("551187654321")).toBe("5511987654321"); // WhatsApp às vezes manda sem o 9
    expect(canonicalPhone("5511987654321")).toBe("5511987654321");
  });
  it("aceita só celular com DDD", () => {
    expect(isBrMobile("(11) 98765-4321")).toBe(true);
    expect(isBrMobile("(11) 3333-4444")).toBe(false);
    expect(isBrMobile("98765-4321")).toBe(false);
  });
});

describe("textos", () => {
  it("todos os textos padrão passam nas regras da Meta", () => {
    for (const t of TEMPLATES) expect(validateBody(t.body), t.key).toBeNull();
  });
  it("troca as variáveis por {{1}}, {{2}} na ordem", () => {
    expect(toMetaBody("Oi, {nome}! A {negocio} e {nome}.")).toEqual({ text: "Oi, {{1}}! A {{2}} e {{3}}.", vars: ["nome", "negocio", "nome"] });
    expect(fillBody("Oi, {nome}!", { nome: "Rafa" })).toBe("Oi, Rafa!");
  });
  it("recusa texto que começa ou termina com variável ou usa variável que não existe", () => {
    expect(validateBody("{nome}, tudo bem? Seu teste está valendo.")).toMatch(/começar/);
    expect(validateBody("Oi! Seu teste está valendo até {data}")).toMatch(/terminar/);
    expect(validateBody("Oi, {apelido}! Seu teste está valendo.")).toMatch(/não existe/);
  });
  it("entende quem quer sair", () => {
    expect(isStopReply("Parar mensagens")).toBe(true);
    expect(isStopReply("  PARAR ")).toBe(true);
    expect(isStopReply("Não quero mais")).toBe(true);
    expect(isStopReply("Quero ajuda")).toBe(false);
  });
});

describe("horário de envio", () => {
  it("9h às 11h30 e 14h às 17h, de segunda a sábado", () => {
    expect(inSendWindow(at("2026-12-01T12:00:00Z"))).toBe(true); // ter 09:00
    expect(inSendWindow(at("2026-12-01T14:45:00Z"))).toBe(false); // ter 11:45
    expect(inSendWindow(at("2026-12-01T17:30:00Z"))).toBe(true); // ter 14:30
    expect(inSendWindow(at("2026-12-01T20:00:00Z"))).toBe(false); // ter 17:00
    expect(inSendWindow(at("2026-12-06T13:00:00Z"))).toBe(false); // domingo
    expect(inSendWindow(at("2026-12-05T13:00:00Z"))).toBe(true); // sábado
  });
});

describe("decideFunnel", () => {
  it("dias contam do cadastro (0, 1, 3) e do fim do teste (6, 7, 9, 16, 30)", () => {
    const c = at("2026-12-01T13:00:00Z");
    const e = at("2026-12-08T13:00:00Z");
    expect([0, 1, 3, 6, 7, 9, 16, 30].map((d) => dueDate(d as 0, c, e))).toEqual(["2026-12-01", "2026-12-02", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-10", "2026-12-17", "2026-12-31"]);
  });
  it('"o teste terminou" (dia 7) só sai depois do horário em que o teste acabou', () => {
    const sends = [sent(0, "2026-12-01T13:05:00Z"), sent(6, "2026-12-07T12:00:00Z")];
    // teste acaba 08/12 às 13:00 UTC (10:00 em Brasília)
    expect(decideFunnel(base({ sends, now: at("2026-12-08T12:30:00Z") })).send).toBeNull();
    expect(decideFunnel(base({ sends, now: at("2026-12-08T13:30:00Z") })).send).toBe(7);
  });
  it("oferta 2 dias depois do fim do teste e o último dia da oferta só se a oferta saiu, no próprio dia", () => {
    const done = (day: number) => ({ day, status: "SKIPPED", sentAt: null, nextAttemptAt: null });
    const before = [sent(0, "2026-12-01T13:05:00Z"), done(1), done(3), sent(6, "2026-12-07T12:00:00Z"), sent(7, "2026-12-08T14:00:00Z")];
    expect(decideFunnel(base({ sends: before, now: at("2026-12-10T12:30:00Z") })).send).toBe(9);
    const withOffer = [...before, sent(9, "2026-12-10T12:30:00Z")];
    expect(decideFunnel(base({ sends: withOffer, now: at("2026-12-17T12:30:00Z") })).send).toBe(16);
    // no dia seguinte já não faz sentido ("hoje é o último dia")
    expect(decideFunnel(base({ sends: withOffer, now: at("2026-12-18T12:30:00Z") }))).toMatchObject({ send: null, skip: [16] });
    // sem a oferta, não manda o "último dia"
    const noOffer = [...before, { day: 9, status: "SKIPPED", sentAt: null, nextAttemptAt: null }];
    expect(decideFunnel(base({ sends: noOffer, now: at("2026-12-17T12:30:00Z") }))).toMatchObject({ send: null, skip: [16] });
  });
  it("manda as boas-vindas no dia do cadastro", () => {
    expect(decideFunnel(base()).send).toBe(0);
  });
  it("pula o dia 1 de quem já terminou a configuração e manda para quem não terminou", () => {
    const d1 = { sends: [sent(0, "2026-12-01T13:05:00Z")], now: at("2026-12-02T13:30:00Z") };
    expect(decideFunnel(base({ ...d1, onboarded: true }))).toMatchObject({ send: null, skip: [1] });
    expect(decideFunnel(base({ ...d1, onboarded: false })).send).toBe(1);
  });
  it("no dia 3 manda só o dia 3 e pula o que ficou para trás", () => {
    const r = decideFunnel(base({ sends: [sent(0, "2026-12-01T13:05:00Z")], now: at("2026-12-04T13:00:00Z"), onboarded: false }));
    expect(r).toMatchObject({ send: 3, skip: [1] });
  });
  it("para de vez quando assina ou pede para sair", () => {
    expect(decideFunnel(base({ subscribed: true })).send).toBeNull();
    expect(decideFunnel(base({ optedOut: true })).send).toBeNull();
  });
  it("respondeu: espera a pausa e depois manda se ainda faz sentido", () => {
    const ctx = { sends: [sent(0, "2026-12-01T13:05:00Z"), sent(3, "2026-12-04T13:00:00Z")], now: at("2026-12-07T13:00:00Z") };
    expect(decideFunnel(base({ ...ctx, pausedUntil: at("2026-12-08T13:00:00Z") })).send).toBeNull();
    expect(decideFunnel(base({ ...ctx, pausedUntil: at("2026-12-07T12:00:00Z") })).send).toBe(6);
  });
  it("não manda passo velho (mais de 3 dias atrasado)", () => {
    const r = decideFunnel(base({ sends: [sent(0, "2026-12-01T13:05:00Z")], now: at("2026-12-20T13:00:00Z") }));
    expect(r.send).toBeNull();
    expect(r.skip).toEqual([1, 3, 6, 7, 9, 16]);
  });
  it("passo desligado no admin é pulado", () => {
    const r = decideFunnel(base({ sends: [sent(0, "2026-12-01T13:05:00Z")], now: at("2026-12-04T13:00:00Z"), enabledDays: [0, 1, 6, 7, 9, 16, 30] }));
    expect(r).toMatchObject({ send: null, skip: [1, 3] });
  });
  it("nunca manda duas mensagens com menos de 20h", () => {
    const r = decideFunnel(base({ sends: [sent(0, "2026-12-01T23:00:00Z")], now: at("2026-12-02T13:00:00Z"), onboarded: false }));
    expect(r.send).toBeNull();
  });
  it("tentativa por limite da Meta: espera a hora marcada", () => {
    const pending = { day: 6, status: "PENDING", sentAt: null, nextAttemptAt: at("2026-12-08T12:00:00Z") };
    const ctx = { sends: [sent(0, "2026-12-01T13:05:00Z"), sent(3, "2026-12-04T13:00:00Z"), pending] };
    expect(decideFunnel(base({ ...ctx, now: at("2026-12-07T15:00:00Z") })).send).toBeNull();
    expect(decideFunnel(base({ ...ctx, now: at("2026-12-08T12:30:00Z") })).send).toBe(6);
  });
});

describe("oferta do 1º mês", () => {
  const b = { promoPriceCents: 990, promoEndsAt: at("2026-12-10T00:00:00Z"), subscriptionStatus: "TRIALING" };
  it("vale até a data e só para quem nunca pagou", () => {
    expect(promoPriceFor(b, false, at("2026-12-05T00:00:00Z"))).toBe(990);
    expect(promoPriceFor(b, false, at("2026-12-11T00:00:00Z"))).toBeNull();
    expect(promoPriceFor(b, true, at("2026-12-05T00:00:00Z"))).toBeNull();
    expect(promoPriceFor({ ...b, subscriptionStatus: "ACTIVE" }, false, at("2026-12-05T00:00:00Z"))).toBeNull();
    expect(promoPriceFor({ ...b, promoPriceCents: null }, false, at("2026-12-05T00:00:00Z"))).toBeNull();
  });
});

describe("funil novo", () => {
  it("dia 3: texto conforme os agendamentos", () => {
    expect([0, 1, 2, 3, 9].map(day3Key)).toEqual(["d3_sem", "d3_com", "d3_com", "d3_bom", "d3_bom"]);
  });
  it("oferta vale até o fim do dia 16 (fim do teste + 9)", () => {
    // teste acaba 08/12 às 10:00 em Brasília → oferta até 17/12 23:59 (meia-noite de 18/12 = 03:00 UTC)
    expect(promoEndsFor(at("2026-12-08T13:00:00Z")).toISOString()).toBe("2026-12-18T03:00:00.000Z");
  });
  it("botões dos planos: preços certos, cabem no limite da Meta e são reconhecidos", () => {
    expect(PLAN_BUTTONS.map((p) => p.text)).toEqual(["Mensal · R$ 37,90", "Semestral · R$ 32,90/mês", "Anual · R$ 27,90/mês"]);
    expect(PLAN_BUTTONS.every((p) => p.text.length <= 25)).toBe(true);
    expect(planFromButton(" anual · r$ 27,90/mês ")?.slug).toBe("anual");
    expect(planFromButton("Tenho uma dúvida")).toBeNull();
  });
  it("textos do funil: curtos, num parágrafo, válidos para a Meta e com no máximo 2 links", () => {
    for (const t of TEMPLATES.filter((x) => x.key !== "retomar")) {
      expect(validateBody(t.body), t.key).toBeNull();
      expect(t.body.includes("\n"), t.key).toBe(false);
      expect(t.body.length, t.key).toBeLessThanOrEqual(170);
      expect(linkCount(t), t.key).toBeLessThanOrEqual(2);
    }
    expect(TEMPLATES.some((t) => t.quick.includes(STOP_BUTTON))).toBe(false);
  });
});
