"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { replyTemplate, replyText } from "@/lib/funnel";

export type ReplyState = { error?: string | null; ok?: number } | undefined;

export async function sendReply(_: ReplyState, formData: FormData): Promise<ReplyState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const text = String(formData.get("text") ?? "").trim();
  const template = String(formData.get("template") ?? "");
  let r: { error?: string };
  if (template === "retomar" || template === "d15") r = await replyTemplate(id, template);
  else if (!text) return { error: "Escreva a mensagem." };
  else if (text.length > 4000) return { error: "Mensagem muito longa." };
  else r = await replyText(id, text);
  if (r.error) return { error: r.error };
  revalidatePath("/admin/conversas");
  return { ok: Date.now() };
}

export async function toggleResolved(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const conv = await db.waConversation.findUnique({ where: { id }, select: { resolvedAt: true } });
  if (!conv) return;
  await db.waConversation.update({ where: { id }, data: { resolvedAt: conv.resolvedAt ? null : new Date(), unread: 0 } });
  revalidatePath("/admin/conversas");
}
