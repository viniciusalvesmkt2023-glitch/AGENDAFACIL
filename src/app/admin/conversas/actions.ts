"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { replyTemplate, replyText } from "@/lib/funnel";
import { MAX_OUTBOUND_BYTES, answeredOpenIds, sendMediaMessage, sendQuickReplyFile } from "@/lib/wa-chat";

export type SendState = { ok?: boolean; message?: string | null };

const done = (r: { error?: string } | { ok: boolean; message?: string }): SendState => {
  if ("error" in r && r.error) return { ok: false, message: r.error };
  if ("ok" in r && !r.ok) return { ok: false, message: r.message ?? "Não foi possível enviar." };
  revalidatePath("/admin/conversas");
  return { ok: true };
};

/** Texto livre (dentro das 24h). */
export async function sendTextAction(formData: FormData): Promise<SendState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return { ok: false, message: "Escreva a mensagem." };
  if (text.length > 4000) return { ok: false, message: "Mensagem muito longa." };
  return done(await replyText(id, text));
}

/** Arquivo anexado ou áudio gravado (dentro das 24h). */
export async function sendMediaAction(formData: FormData): Promise<SendState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Escolha um arquivo." };
  if (file.size > MAX_OUTBOUND_BYTES) return { ok: false, message: "Arquivo muito grande (máximo 3,5 MB)." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  return done(
    await sendMediaMessage(id, {
      bytes,
      mime: file.type || "application/octet-stream",
      filename: file.name || "arquivo",
      caption: String(formData.get("caption") ?? ""),
      recording: formData.get("recording") === "1",
    }),
  );
}

/** Resposta rápida que tem arquivo (o texto digitado vai como legenda). */
export async function sendQuickFileAction(formData: FormData): Promise<SendState> {
  await requireAdmin();
  return done(await sendQuickReplyFile(String(formData.get("id") ?? ""), String(formData.get("quickReplyId") ?? ""), String(formData.get("caption") ?? "")));
}

/** Mensagem pronta (fora das 24h). */
export async function sendTemplateAction(formData: FormData): Promise<SendState> {
  await requireAdmin();
  const template = String(formData.get("template") ?? "");
  if (template !== "retomar" && template !== "d15") return { ok: false, message: "Escolha a mensagem pronta." };
  return done(await replyTemplate(String(formData.get("id") ?? ""), template));
}

/** Aceitar (Não lidas → Abertos), resolver (→ Resolvidas) ou reabrir (→ Abertos). */
export async function setConversationState(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const to = String(formData.get("to") ?? "");
  if (!["OPEN", "RESOLVED"].includes(to)) return;
  await db.waConversation.updateMany({
    where: { id },
    data: to === "RESOLVED" ? { state: "RESOLVED", resolvedAt: new Date(), unread: 0 } : { state: "OPEN", resolvedAt: null },
  });
  revalidatePath("/admin/conversas");
  // Aceitou ou reabriu: vai direto para a conversa em "Abertos"
  if (to === "OPEN") redirect(`/admin/conversas?c=${encodeURIComponent(id)}${formData.get("i") === "1" ? "&i=1" : ""}`);
}

/** Fecha de uma vez as conversas em que você mandou a última mensagem (quem está esperando resposta fica). */
export async function closeAnsweredAction(): Promise<{ closed: number }> {
  await requireAdmin();
  const ids = await answeredOpenIds();
  if (ids.length === 0) return { closed: 0 };
  const r = await db.waConversation.updateMany({
    where: { id: { in: ids }, state: "OPEN" },
    data: { state: "RESOLVED", resolvedAt: new Date(), unread: 0 },
  });
  revalidatePath("/admin/conversas");
  return { closed: r.count };
}
