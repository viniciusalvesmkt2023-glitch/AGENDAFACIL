import "server-only";
import { db } from "./db";
import { recordOut, windowOpen } from "./funnel";
import { downloadCloudMedia, sendCloudMedia, uploadCloudMedia, waCloudConfigured, WaCloudError } from "./wa-cloud";
import { META_MAX_BYTES, META_MAX_CAPTION, metaCaptionAllowed, mediaTypeForMime, sanitizeFilename, type WhatsAppMediaType } from "./audio/meta-media";
import { prepareRecordedVoiceAudio } from "./audio/webm-ogg";
import { normalizeOutboundAudio } from "./audio/normalize";
import { detectAudioCodec } from "./audio/diagnostics";

// Chat do admin pelo WhatsApp oficial: arquivos recebidos e enviados, áudio gravado e respostas rápidas.
// Conversores de áudio trazidos do GIGACHIP (mesmo dono): o Chrome grava WebM/Opus, que vira Ogg/Opus
// (a mensagem de voz do WhatsApp); o Safari grava MP4/AAC, que é corrigido quando vem fragmentado.

/** Maior arquivo recebido que o sistema baixa (maiores: "abra no celular"). */
export const MAX_INBOUND_BYTES = 15 * 1024 * 1024;
/** Maior arquivo enviado pelo painel (a Vercel limita o envio a 4,5 MB). */
export const MAX_OUTBOUND_BYTES = Math.floor(3.5 * 1024 * 1024);

const LABEL: Record<WhatsAppMediaType, string> = { image: "📷 Foto", audio: "🎤 Áudio", video: "🎥 Vídeo", document: "📄 Documento" };
const MAX_DOWNLOAD_TRIES = 3;

export type SendResult = { ok: true } | { ok: false; message: string };

// ---------- Arquivos recebidos ----------

/**
 * Baixa da Meta os arquivos recebidos que ainda estão pendentes (logo depois do aviso e pelo agendador).
 * Os links da Meta vencem: sem isso, a foto ou o áudio não abrem depois.
 */
export async function downloadPendingMedia(limit = 5): Promise<{ ok: number; failed: number }> {
  if (!waCloudConfigured()) return { ok: 0, failed: 0 };
  const rows = await db.waMessage.findMany({
    where: { direction: "IN", mediaStatus: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: { id: true, mediaId: true, mediaName: true, error: true },
  });
  let ok = 0;
  let failed = 0;
  for (const r of rows) {
    if (!r.mediaId) {
      await db.waMessage.update({ where: { id: r.id }, data: { mediaStatus: "ERROR" } });
      continue;
    }
    try {
      const got = await downloadCloudMedia(r.mediaId, MAX_INBOUND_BYTES);
      if ("tooLarge" in got) {
        await db.waMessage.update({ where: { id: r.id }, data: { mediaStatus: "LARGE", mediaSize: got.size, mediaMime: got.mime } });
        continue;
      }
      const mime = got.mime.split(";")[0].trim().toLowerCase();
      const filename = r.mediaName ? sanitizeFilename(r.mediaName) : null;
      await db.waMedia.upsert({
        where: { messageId: r.id },
        create: { messageId: r.id, mime, size: got.bytes.byteLength, filename, data: new Uint8Array(got.bytes) },
        update: {},
      });
      await db.waMessage.update({ where: { id: r.id }, data: { mediaStatus: "OK", mediaSize: got.bytes.byteLength, mediaMime: mime, error: null } });
      ok++;
    } catch (e) {
      failed++;
      const tries = Number(/^tentativas:(\d+)$/.exec(r.error ?? "")?.[1] ?? 0) + 1;
      console.error(`[whatsapp oficial] arquivo não baixado (tentativa ${tries}): ${(e as Error).message}`);
      await db.waMessage.update({
        where: { id: r.id },
        data: { mediaStatus: tries >= MAX_DOWNLOAD_TRIES ? "ERROR" : "PENDING", error: `tentativas:${tries}` },
      });
    }
  }
  return { ok, failed };
}

/** Arquivo de uma mensagem para mostrar no admin. */
export async function readMedia(messageId: string) {
  if (!/^[a-z0-9]{10,40}$/i.test(messageId)) return null;
  return db.waMedia.findUnique({ where: { messageId } });
}

// ---------- Enviar arquivo ----------

/**
 * Envia um arquivo (foto, PDF, áudio, vídeo...) numa conversa com a janela de 24h aberta.
 * `recording`: áudio gravado no painel (vira mensagem de voz).
 */
export async function sendMediaMessage(
  conversationId: string,
  input: { bytes: Uint8Array; mime: string; filename: string; caption?: string; recording?: boolean },
): Promise<SendResult> {
  if (!waCloudConfigured()) return { ok: false, message: "WhatsApp oficial não configurado." };
  if (input.bytes.byteLength === 0) return { ok: false, message: "Arquivo vazio." };
  if (input.bytes.byteLength > MAX_OUTBOUND_BYTES) return { ok: false, message: "Arquivo muito grande para enviar pelo painel (máximo 3,5 MB)." };
  const conv = await db.waConversation.findUnique({ where: { id: conversationId } });
  if (!conv) return { ok: false, message: "Conversa não encontrada." };
  if (!windowOpen(conv.lastInboundAt)) return { ok: false, message: "Passaram 24h desde a última mensagem: pela regra da Meta, só dá para mandar mensagem pronta." };

  let bytes = input.bytes;
  let mime = input.mime.split(";")[0].trim().toLowerCase() || "application/octet-stream";
  let filename = sanitizeFilename(input.filename);
  let voice = false;
  if (input.recording) {
    // Gravação do navegador → mensagem de voz que o WhatsApp entende
    const v = prepareRecordedVoiceAudio(bytes, { audioSource: "recording", isAudio: true, maxBytes: META_MAX_BYTES.audio });
    if (!v.ok) return { ok: false, message: v.message };
    if (v.converted) {
      bytes = v.bytes;
      mime = "audio/ogg";
      filename = `${filename.replace(/\.[a-z0-9]+$/i, "")}.ogg`;
    }
  }
  if (mime === "audio/mp4" || mime === "audio/x-m4a") {
    const n = normalizeOutboundAudio(bytes, { isAudio: true, maxBytes: META_MAX_BYTES.audio });
    if (!n.ok) return { ok: false, message: n.message };
    bytes = n.bytes;
    mime = "audio/mp4";
  }
  if (mime === "audio/ogg") {
    const c = detectAudioCodec(bytes);
    voice = Boolean(input.recording) && c.container === "ogg" && c.codec === "opus";
  }
  const type = mediaTypeForMime(mime);
  if (!type) {
    return { ok: false, message: "Formato não aceito pelo WhatsApp. Envie foto JPG/PNG, PDF, Word/Excel, áudio (MP3, OGG, M4A) ou vídeo MP4." };
  }
  if (bytes.byteLength > META_MAX_BYTES[type]) return { ok: false, message: "Arquivo maior que o limite do WhatsApp para esse tipo." };
  const caption = metaCaptionAllowed(type) ? (input.caption ?? "").trim().slice(0, META_MAX_CAPTION) || null : null;

  try {
    const mediaId = await uploadCloudMedia(bytes, mime, filename);
    const waId = await sendCloudMedia(conv.phone, type, mediaId, { caption, filename, voice });
    const body = caption ?? (type === "document" ? `${LABEL.document}: ${filename}` : voice ? "🎤 Mensagem de voz" : LABEL[type]);
    const msg = await recordOut(conv.id, {
      kind: "MEDIA",
      body,
      waId,
      media: { kind: type, mime, name: type === "document" ? filename : null, size: bytes.byteLength, voice },
    });
    if (msg) {
      await db.waMedia.create({ data: { messageId: msg.id, mime, size: bytes.byteLength, filename, data: new Uint8Array(bytes) } });
    }
    await db.waConversation.update({ where: { id: conv.id }, data: { unread: 0 } });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof WaCloudError ? `A Meta recusou: ${e.message}` : "Não foi possível enviar o arquivo." };
  }
}

// ---------- Respostas rápidas ----------

export type QuickReplyView = { id: string; title: string; body: string | null; fileName: string | null; fileMime: string | null; fileSize: number | null };

export async function listQuickReplies(): Promise<QuickReplyView[]> {
  return db.waQuickReply.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, title: true, body: true, fileName: true, fileMime: true, fileSize: true },
  });
}

export async function saveQuickReply(input: {
  id?: string;
  title: string;
  body: string;
  file?: { bytes: Uint8Array; mime: string; name: string } | null;
  removeFile?: boolean;
}): Promise<{ error?: string }> {
  const title = input.title.trim();
  const body = input.body.replace(/\r\n/g, "\n").trim();
  if (!title) return { error: "Dê um nome para a resposta (é o texto do botão)." };
  if (title.length > 40) return { error: "O nome pode ter no máximo 40 letras." };
  if (body.length > 4000) return { error: "O texto pode ter no máximo 4.000 letras." };
  let file: { fileMime: string; fileName: string; fileSize: number; fileData: Uint8Array<ArrayBuffer> } | null = null;
  if (input.file) {
    const mime = input.file.mime.split(";")[0].trim().toLowerCase();
    if (!mediaTypeForMime(mime)) return { error: "Formato de arquivo não aceito pelo WhatsApp (use foto JPG/PNG, PDF, Word/Excel, MP3, OGG, M4A ou MP4)." };
    if (input.file.bytes.byteLength > MAX_OUTBOUND_BYTES) return { error: "Arquivo muito grande (máximo 3,5 MB)." };
    file = { fileMime: mime, fileName: sanitizeFilename(input.file.name), fileSize: input.file.bytes.byteLength, fileData: new Uint8Array(input.file.bytes) };
  }
  const current = input.id ? await db.waQuickReply.findUnique({ where: { id: input.id }, select: { fileMime: true } }) : null;
  if (input.id && !current) return { error: "Resposta não encontrada." };
  const keepsFile = !input.removeFile && Boolean(current?.fileMime);
  if (!body && !file && !keepsFile) return { error: "Escreva um texto ou escolha um arquivo." };

  const fileData = file ?? (input.removeFile ? { fileMime: null, fileName: null, fileSize: null, fileData: null } : {});
  if (input.id) {
    await db.waQuickReply.update({ where: { id: input.id }, data: { title, body: body || null, ...fileData } });
  } else {
    const last = await db.waQuickReply.aggregate({ _max: { sortOrder: true } });
    await db.waQuickReply.create({ data: { title, body: body || null, sortOrder: (last._max.sortOrder ?? 0) + 1, ...(file ?? {}) } });
  }
  return {};
}

export async function deleteQuickReply(id: string) {
  await db.waQuickReply.deleteMany({ where: { id } });
}

export async function moveQuickReply(id: string, dir: "up" | "down") {
  const all = await db.waQuickReply.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const i = all.findIndex((q) => q.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= all.length) return;
  [all[i], all[j]] = [all[j], all[i]];
  await db.$transaction(all.map((q, k) => db.waQuickReply.update({ where: { id: q.id }, data: { sortOrder: k } })));
}

/** Envia o arquivo de uma resposta rápida (com o texto digitado como legenda). */
export async function sendQuickReplyFile(conversationId: string, quickReplyId: string, caption: string): Promise<SendResult> {
  const q = await db.waQuickReply.findUnique({ where: { id: quickReplyId } });
  if (!q?.fileData || !q.fileMime) return { ok: false, message: "Essa resposta rápida não tem arquivo." };
  return sendMediaMessage(conversationId, { bytes: new Uint8Array(q.fileData), mime: q.fileMime, filename: q.fileName ?? "arquivo", caption });
}

/** Conversas em "Abertos" em que a HoraBoa mandou a última mensagem (o cliente não está esperando resposta). */
export async function answeredOpenIds(): Promise<string[]> {
  const rows = await db.waConversation.findMany({
    where: { state: "OPEN" },
    select: { id: true, messages: { where: { kind: { not: "SYSTEM" } }, orderBy: { createdAt: "desc" }, take: 1, select: { direction: true, status: true } } },
  });
  return rows.filter((r) => r.messages[0]?.direction === "OUT" && r.messages[0].status !== "FAILED").map((r) => r.id);
}
