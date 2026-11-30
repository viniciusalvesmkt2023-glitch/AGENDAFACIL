import { describe, expect, it } from "vitest";
import { DEFAULT_REMINDER_SHORT, renderMessage, SAMPLE_VARS } from "./messages";

describe("lembrete do dia", () => {
  it("texto padrão usa todas as variáveis conhecidas", () => {
    expect(renderMessage(DEFAULT_REMINDER_SHORT, { ...SAMPLE_VARS, quando: "hoje às 14:00" })).not.toMatch(/\{\w+\}/);
    expect(renderMessage(DEFAULT_REMINDER_SHORT, { ...SAMPLE_VARS, quando: "hoje às 14:00" })).toContain("hoje às 14:00");
  });
});
