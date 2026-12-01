import { after, NextResponse, type NextRequest } from "next/server";
import { handleCloudWebhook, type WaWebhookBody } from "@/lib/funnel";
import { validWebhookSignature } from "@/lib/wa-cloud";
import { downloadPendingMedia } from "@/lib/wa-chat";

// Webhook do WhatsApp oficial da HoraBoa (Meta). No app da Meta:
//   URL de retorno:      https://www.horaboa.com/api/whatsapp/oficial
//                        (o domínio principal: horaboa.com redireciona para www, e a Meta não segue redirecionamentos)
//   Token de verificação: o mesmo valor de WA_VERIFY_TOKEN
//   Campos assinados:     messages e message_template_status_update

/** A Meta confere o endereço uma vez, ao salvar o webhook. */
export function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const expected = process.env.WA_VERIFY_TOKEN;
  if (p.get("hub.mode") === "subscribe" && expected && p.get("hub.verify_token") === expected) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Token inválido", { status: 403 });
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!validWebhookSignature(raw, req.headers.get("x-hub-signature-256"))) {
    // Para o diagnóstico: aviso que parece da Meta, mas a chave secreta (WA_APP_SECRET) não confere
    console.warn(`[whatsapp oficial] aviso recusado: assinatura ${req.headers.get("x-hub-signature-256") ? "não confere" : "ausente"}`);
    return NextResponse.json({ error: "Assinatura inválida" }, { status: 401 });
  }
  let body: WaWebhookBody;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  // Registro de cada aviso da Meta nos logs da Vercel (sem conteúdo das mensagens)
  for (const e of body.entry ?? []) {
    for (const c of e.changes ?? []) {
      const v = c.value ?? {};
      console.info(
        `[whatsapp oficial] aviso: ${c.field} · número ${v.metadata?.phone_number_id ?? "-"} · mensagens ${v.messages?.length ?? 0} · situações ${v.statuses?.length ?? 0}${v.event ? ` · ${v.event}` : ""}`,
      );
    }
  }
  try {
    await handleCloudWebhook(body);
    // Foto, áudio, vídeo, figurinha ou documento recebido: baixa da Meta logo depois de responder (o link vence)
    const MEDIA = ["image", "audio", "video", "sticker", "document"];
    const hasMedia = (body.entry ?? []).some((e) => (e.changes ?? []).some((c) => (c.value?.messages ?? []).some((m) => MEDIA.includes(m.type))));
    if (hasMedia) {
      after(() => downloadPendingMedia(5).then(() => undefined).catch((e) => console.error("[whatsapp oficial] arquivos", e)));
    }
  } catch (e) {
    // Responde 200 mesmo assim: a Meta reenvia em caso de erro e o problema seria repetido
    console.error("[whatsapp oficial] erro no webhook", e);
  }
  return NextResponse.json({ ok: true });
}
