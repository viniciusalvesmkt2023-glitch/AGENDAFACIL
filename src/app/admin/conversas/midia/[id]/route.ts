import { requireAdmin } from "@/lib/admin";
import { readMedia } from "@/lib/wa-chat";

// Arquivo de uma mensagem do WhatsApp (foto, áudio, vídeo, figurinha, documento). Só para o admin.
const INLINE = /^(image\/(jpeg|png|webp|gif)|audio\/[a-z0-9.+-]+|video\/(mp4|3gpp|webm)|application\/pdf)$/;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const m = await readMedia(id);
  if (!m) return new Response("Arquivo não encontrado", { status: 404 });
  const download = new URL(req.url).searchParams.has("baixar") || !INLINE.test(m.mime);
  const name = (m.filename ?? `arquivo-${id}`).replace(/["\\\r\n]/g, "");
  return new Response(new Uint8Array(m.data), {
    headers: {
      "Content-Type": m.mime,
      "Content-Length": String(m.size),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; media-src 'self'",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
