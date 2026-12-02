// "Aberto agora · até 19h" / "Fechado agora · abre amanhã às 9h" (pelo horário do estabelecimento).
// O intervalo de almoço não entra aqui: ele só tira horários da agenda; para o cliente o
// estabelecimento aparece aberto da hora que abre até a hora que fecha.
import { minutesToTime } from "./time";

type Hour = { weekday: number; isOpen: boolean; startMinutes: number; endMinutes: number; breakStart: number | null; breakEnd: number | null; walkIn?: boolean };

const DAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
/** 540 → "9h", 1110 → "18h30" */
export const hm = (m: number) => {
  const [h, min] = minutesToTime(m).split(":");
  return `${Number(h)}h${min === "00" ? "" : min}`;
};

export function openStatus(hours: Hour[], now: { weekday: number; minutes: number }, closedToday = false): { open: boolean; text: string; label?: string } {
  const today = hours.find((h) => h.weekday === now.weekday);
  if (today?.isOpen && !closedToday) {
    const m = now.minutes;
    // dia por ordem de chegada: no almoço o selo avisa quando volta
    if (today.walkIn && inBreak(today, m)) return { open: false, label: "Horário de almoço", text: `volta às ${hm(today.breakEnd!)}` };
    // dia por ordem de chegada: avisa já no selo do topo
    const walk = today.walkIn ? "por ordem de chegada, " : "";
    if (m >= today.startMinutes && m < today.endMinutes) return { open: true, text: `${walk}até ${hm(today.endMinutes)}` };
    if (m < today.startMinutes) return { open: false, text: `${walk}abre hoje às ${hm(today.startMinutes)}` };
  }
  for (let i = 1; i <= 7; i++) {
    const wd = (now.weekday + i) % 7;
    const h = hours.find((x) => x.weekday === wd);
    if (h?.isOpen) return { open: false, text: `abre ${i === 1 ? "amanhã" : DAY[wd]} às ${hm(h.startMinutes)}` };
  }
  return { open: false, text: "sem horários definidos" };
}

const inBreak = (h: Hour, m: number) => h.breakStart != null && h.breakEnd != null && m >= h.breakStart && m < h.breakEnd;

/**
 * Texto do aviso "Hoje não tem agendamento" (atendimento por ordem de chegada; inclui o almoço, se tiver).
 * null = já fechou hoje.
 */
export function walkInText(h: Hour, m: number): string | null {
  if (m >= h.endMinutes) return null;
  const lunch = h.breakStart != null && h.breakEnd != null ? { from: hm(h.breakStart), to: hm(h.breakEnd) } : null;
  if (inBreak(h, m)) {
    return `Os atendimentos de hoje são por ordem de chegada. Agora estamos no horário de almoço: voltamos às ${lunch!.to} e atendemos até as ${hm(h.endMinutes)}.`;
  }
  if (m < h.startMinutes) {
    return `Os atendimentos de hoje são por ordem de chegada, das ${hm(h.startMinutes)} às ${hm(h.endMinutes)}${lunch ? `, com pausa para almoço das ${lunch.from} às ${lunch.to}` : ""}.`;
  }
  const lunchAhead = lunch && m < h.breakStart! ? ` Pausa para almoço das ${lunch.from} às ${lunch.to}.` : "";
  return `Os atendimentos de hoje são por ordem de chegada, até as ${hm(h.endMinutes)}.${lunchAhead}`;
}
