import { NextResponse, type NextRequest } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { runFunnel } from "@/lib/funnel";
import { downloadPendingMedia } from "@/lib/wa-chat";

// Funil de vendas pelo WhatsApp oficial da HoraBoa. Chamada a cada 15 minutos pelo agendador
// (Vercel Cron ou cron-job.org), com  Authorization: Bearer <CRON_SECRET>  ou  ?key=<CRON_SECRET>
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  // Arquivos recebidos que não baixaram na hora (o webhook tenta primeiro)
  const media = await downloadPendingMedia(10).catch(() => ({ ok: 0, failed: 0 }));
  return NextResponse.json({ ...(await runFunnel()), media });
}
