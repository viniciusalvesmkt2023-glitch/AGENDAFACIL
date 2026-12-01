"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { FUNNEL_DAYS, isBrMobile, validateBody } from "@/lib/funnel-rules";
import { ensureFunnelSetup, saveTemplateBody, sendTestMessage, submitTemplate, syncTemplates } from "@/lib/funnel";
import { registerCloudPhone, subscribeCloudApp, waCloudConfigured, WaCloudError } from "@/lib/wa-cloud";

export async function toggleStep(formData: FormData) {
  await requireAdmin();
  const day = Number(formData.get("day"));
  if (!FUNNEL_DAYS.includes(day as (typeof FUNNEL_DAYS)[number])) return;
  const s = await db.funnelStep.findUnique({ where: { day } });
  await db.funnelStep.upsert({ where: { day }, create: { day, enabled: false }, update: { enabled: !(s?.enabled ?? true) } });
  revalidatePath("/admin/funil");
}

export type TemplateState = { error?: string | null; ok?: string | null } | undefined;

export async function saveTemplate(_: TemplateState, formData: FormData): Promise<TemplateState> {
  await requireAdmin();
  const key = String(formData.get("key") ?? "");
  const body = String(formData.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  const err = validateBody(body);
  if (err) return { error: err };
  const r = await saveTemplateBody(key, body);
  revalidatePath("/admin/funil");
  if (r.error) return { error: `Salvo, mas a Meta recusou o envio: ${r.error}` };
  return { ok: waCloudConfigured() ? "Salvo e enviado para a Meta aprovar. Costuma levar de alguns minutos a algumas horas." : "Salvo. Vai para a Meta assim que o WhatsApp oficial estiver configurado." };
}

/** Envia para a Meta todos os modelos que ainda não foram enviados (ou deram erro). */
export async function submitAll() {
  await requireAdmin();
  if (!waCloudConfigured()) redirect("/admin/funil?erro=config");
  await ensureFunnelSetup();
  // Garante que as respostas desse número cheguem no webhook do app
  await subscribeCloudApp().catch((e) => console.error("[funil] erro ao ligar o webhook", e));
  const rows = await db.waTemplate.findMany({ where: { status: { in: ["DRAFT", "ERROR"] } } });
  // De 2 em 2: rápido o bastante para o tempo da Vercel, sem mandar tudo de uma vez para a Meta
  const results: { error?: string }[] = [];
  for (let i = 0; i < rows.length; i += 2) {
    results.push(...(await Promise.all(rows.slice(i, i + 2).map((r) => submitTemplate(r.key)))));
  }
  const fail = results.filter((r) => r.error).length;
  if (fail) console.error("[funil] modelos recusados", results.filter((r) => r.error));
  revalidatePath("/admin/funil");
  redirect(`/admin/funil?${fail ? `erro=envio&n=${fail}` : `ok=enviados&n=${rows.length}`}`);
}

export async function refreshStatus() {
  await requireAdmin();
  if (!waCloudConfigured()) redirect("/admin/funil?erro=config");
  try {
    await subscribeCloudApp().catch((e) => console.error("[funil] erro ao ligar o webhook", e));
    await syncTemplates();
  } catch (e) {
    console.error("[funil] erro ao consultar modelos", e);
    redirect("/admin/funil?erro=sync");
  }
  revalidatePath("/admin/funil");
  redirect("/admin/funil?ok=sync");
}

/** Registra o número da HoraBoa na API oficial (com o PIN de verificação em duas etapas). */
export async function registerNumber(formData: FormData) {
  await requireAdmin();
  const pin = String(formData.get("pin") ?? "").replace(/\D/g, "");
  if (pin.length !== 6) redirect("/admin/funil?erro=pin");
  let error: string | null = null;
  try {
    await registerCloudPhone(pin);
    await subscribeCloudApp().catch(() => null);
  } catch (e) {
    error = e instanceof WaCloudError ? e.message : "Erro ao registrar o número.";
  }
  if (error) redirect(`/admin/funil?erro=registro&msg=${encodeURIComponent(error.slice(0, 200))}`);
  redirect("/admin/funil?ok=registrado");
}

/** Manda uma mensagem de teste do número da HoraBoa para um celular. */
export async function sendTest(formData: FormData) {
  await requireAdmin();
  const phone = String(formData.get("phone") ?? "");
  if (!isBrMobile(phone)) redirect("/admin/funil?erro=telefone");
  const r = await sendTestMessage(phone);
  if (r.error) redirect(`/admin/funil?erro=teste&msg=${encodeURIComponent(r.error.slice(0, 200))}`);
  redirect("/admin/funil?ok=teste");
}
