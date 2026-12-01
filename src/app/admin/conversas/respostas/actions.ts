"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { deleteQuickReply, MAX_OUTBOUND_BYTES, moveQuickReply, saveQuickReply } from "@/lib/wa-chat";

export type QuickReplyState = { error?: string | null; savedAt?: number } | undefined;

export async function saveQuickReplyAction(_: QuickReplyState, formData: FormData): Promise<QuickReplyState> {
  await requireAdmin();
  const f = formData.get("file");
  const file = f instanceof File && f.size > 0 ? f : null;
  if (file && file.size > MAX_OUTBOUND_BYTES) return { error: "Arquivo muito grande (máximo 3,5 MB)." };
  const r = await saveQuickReply({
    id: String(formData.get("id") ?? "") || undefined,
    title: String(formData.get("title") ?? ""),
    body: String(formData.get("body") ?? ""),
    file: file ? { bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type || "application/octet-stream", name: file.name } : null,
    removeFile: formData.get("removeFile") === "1",
  });
  if (r.error) return { error: r.error };
  revalidatePath("/admin/conversas/respostas");
  revalidatePath("/admin/conversas");
  return { savedAt: Date.now() };
}

export async function deleteQuickReplyAction(formData: FormData) {
  await requireAdmin();
  await deleteQuickReply(String(formData.get("id") ?? ""));
  revalidatePath("/admin/conversas/respostas");
  revalidatePath("/admin/conversas");
}

export async function moveQuickReplyAction(formData: FormData) {
  await requireAdmin();
  await moveQuickReply(String(formData.get("id") ?? ""), formData.get("dir") === "up" ? "up" : "down");
  revalidatePath("/admin/conversas/respostas");
  revalidatePath("/admin/conversas");
}
