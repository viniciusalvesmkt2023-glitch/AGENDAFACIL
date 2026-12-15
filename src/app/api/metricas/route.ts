import { NextResponse, type NextRequest } from "next/server";
import { checkMetricsToken } from "@/lib/metrics";
import { collectMetrics } from "@/lib/metrics-data";

// Métricas do dia para o painel (widget) do dono, consultado a cada 1–2 minutos.
// Só leitura e só números (nenhum nome, telefone ou e-mail).
// Acesso: cabeçalho "Authorization: Bearer <METRICS_TOKEN>" (separado do CRON_SECRET).
// Com ?historico=1 inclui também a série diária dos últimos 62 dias (o token continua só no cabeçalho).
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  const auth = checkMetricsToken(req.headers.get("authorization"));
  if (auth === "nao_configurado") return NextResponse.json({ erro: "nao_configurado" }, { status: 503, headers: NO_STORE });
  if (auth !== "ok") return NextResponse.json({ erro: "nao_autorizado" }, { status: 401, headers: NO_STORE });

  const historico = req.nextUrl.searchParams.get("historico") === "1";
  return NextResponse.json(await collectMetrics(new Date(), { historico }), { headers: NO_STORE });
}
