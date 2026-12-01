// Etiqueta do plano do dono ao lado do nome nas Conversas (função pura, testada).
import { getAccessState } from "./subscription";

export type PlanCategory = "trial" | "active" | "late" | "ended" | "none";
export type PlanLabel = { cat: PlanCategory; label: string };

const DAY = 86_400_000;
const ddmm = (d: Date) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(d);

/** "Teste · dia 3/7", "Ativo até 15/01", "Atrasado", "Encerrado 28/11", "Cancelou", "Sem conta". */
export function planLabel(
  b: { subscriptionStatus: string; trialEndsAt: Date; currentPeriodEnd: Date | null; createdAt: Date } | null | undefined,
  now: Date = new Date(),
): PlanLabel {
  if (!b) return { cat: "none", label: "Sem conta" };
  const s = getAccessState(b, now);
  if (s.kind === "trial") {
    const total = Math.max(1, Math.round((b.trialEndsAt.getTime() - b.createdAt.getTime()) / DAY));
    const day = Math.min(total, Math.max(1, Math.floor((now.getTime() - b.createdAt.getTime()) / DAY) + 1));
    return { cat: "trial", label: `Teste · dia ${day}/${total}` };
  }
  if (s.kind === "active") return { cat: "active", label: s.renewsAt ? `Ativo até ${ddmm(s.renewsAt)}` : "Ativo" };
  if (s.kind === "grace") return { cat: "late", label: "Atrasado" };
  if (s.reason === "canceled") return { cat: "ended", label: "Cancelou" };
  if (s.reason === "expired") return { cat: "late", label: b.currentPeriodEnd ? `Venceu ${ddmm(b.currentPeriodEnd)}` : "Vencido" };
  return { cat: "ended", label: `Encerrado ${ddmm(b.trialEndsAt)}` };
}

/** Filtro rápido: "Encerrados" também mostra quem está atrasado ou vencido. */
export function matchesPlanFilter(cat: PlanCategory, filter: string): boolean {
  if (filter === "all" || !filter) return true;
  if (filter === "ended") return cat === "ended" || cat === "late";
  return cat === filter;
}
