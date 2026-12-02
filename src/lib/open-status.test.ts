import { describe, expect, it } from "vitest";
import { openStatus } from "./open-status";

const week = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday, isOpen: weekday !== 0, startMinutes: 540, endMinutes: weekday === 6 ? 840 : 1140, breakStart: weekday === 6 ? null : 720, breakEnd: weekday === 6 ? null : 780,
}));

describe("aberto agora", () => {
  it("aberto até a hora que fecha (o almoço não conta)", () => {
    expect(openStatus(week, { weekday: 1, minutes: 600 })).toEqual({ open: true, text: "até 19h" });
    expect(openStatus(week, { weekday: 1, minutes: 750 })).toEqual({ open: true, text: "até 19h" });
    expect(openStatus(week, { weekday: 1, minutes: 900 })).toEqual({ open: true, text: "até 19h" });
  });
  it("antes de abrir e depois de fechar", () => {
    expect(openStatus(week, { weekday: 1, minutes: 480 })).toEqual({ open: false, text: "abre hoje às 9h" });
    expect(openStatus(week, { weekday: 1, minutes: 1200 })).toEqual({ open: false, text: "abre amanhã às 9h" });
    expect(openStatus(week, { weekday: 6, minutes: 900 })).toEqual({ open: false, text: "abre segunda às 9h" });
  });
  it("bloqueado hoje", () => {
    expect(openStatus(week, { weekday: 1, minutes: 600 }, true)).toEqual({ open: false, text: "abre amanhã às 9h" });
  });
  it("dia por ordem de chegada avisa no selo", () => {
    const h = [{ weekday: 5, isOpen: true, startMinutes: 480, endMinutes: 1200, breakStart: null, breakEnd: null, walkIn: true }];
    expect(openStatus(h, { weekday: 5, minutes: 600 })).toEqual({ open: true, text: "por ordem de chegada, até 20h" });
    expect(openStatus(h, { weekday: 5, minutes: 420 })).toEqual({ open: false, text: "por ordem de chegada, abre hoje às 8h" });
  });
});
