import { describe, expect, it } from "vitest";
import { matchesPlanFilter, planLabel } from "./wa-plan";

const D = 86_400_000;
const now = new Date("2026-12-10T15:00:00Z");
const biz = (over: Record<string, unknown>) => ({ subscriptionStatus: "TRIALING", trialEndsAt: new Date(now.getTime() + 5 * D), currentPeriodEnd: null, createdAt: new Date(now.getTime() - 2 * D), ...over });

describe("planLabel", () => {
  it("teste mostra o dia", () => {
    expect(planLabel(biz({}), now)).toEqual({ cat: "trial", label: "Teste · dia 3/7" });
    expect(planLabel(biz({ createdAt: new Date(now.getTime() - 1000), trialEndsAt: new Date(now.getTime() - 1000 + 7 * D) }), now).label).toBe("Teste · dia 1/7");
  });
  it("assinante mostra até quando está pago", () => {
    expect(planLabel(biz({ subscriptionStatus: "ACTIVE", currentPeriodEnd: new Date("2027-01-15T12:00:00Z") }), now)).toEqual({ cat: "active", label: "Ativo até 15/01" });
  });
  it("atrasado, encerrado e sem conta", () => {
    expect(planLabel(biz({ subscriptionStatus: "PAST_DUE", currentPeriodEnd: new Date(now.getTime() - D) }), now).cat).toBe("late");
    expect(planLabel(biz({ trialEndsAt: new Date("2026-11-28T12:00:00Z"), createdAt: new Date("2026-11-21T12:00:00Z") }), now)).toEqual({ cat: "ended", label: "Encerrado 28/11" });
    expect(planLabel(null, now)).toEqual({ cat: "none", label: "Sem conta" });
  });
  it("filtro de encerrados inclui atrasados", () => {
    expect(matchesPlanFilter("late", "ended")).toBe(true);
    expect(matchesPlanFilter("trial", "ended")).toBe(false);
    expect(matchesPlanFilter("trial", "all")).toBe(true);
  });
});
