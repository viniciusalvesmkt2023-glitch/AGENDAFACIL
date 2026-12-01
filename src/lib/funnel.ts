import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { appUrl } from "./brand";
import { generateToken } from "./tokens";
import { addDays, localToUtc, nowInTimezone } from "./time";
import {
  appointmentsLabel,
  canonicalPhone,
  decideFunnel,
  fillBody,
  FUNNEL_DAYS,
  inSendWindow,
  isStopReply,
  PROMO_DAYS,
  PROMO_PRICE_CENTS,
  TEMPLATES,
  templateDef,
  toMetaBody,
  type FunnelDay,
  type TemplateDef,
  type VarName,
} from "./funnel-rules";
import {
  createCloudTemplate,
  listCloudTemplates,
  RETRY_LATER_CODES,
  sendCloudTemplate,
  sendCloudText,
  waCloudConfigured,
  WaCloudError,
} from "./wa-cloud";

// Funil de vendas pelo WhatsApp oficial da HoraBoa: quem cria conta recebe mensagens nos dias 0, 1, 3, 6, 8, 15 e 30.
// As regras (quem recebe o quê e quando) ficam em funnel-rules.ts.

const DAY = 86_400_000;
const PAUSE_DAYS = 2;
const MAX_ATTEMPTS = 3;

// ---------- Modelos e passos ----------

/** Cria no banco os modelos e os passos que ainda não existem (textos padrão). */
export async function ensureFunnelSetup() {
  const [rows, steps] = await Promise.all([db.waTemplate.findMany({ select: { key: true } }), db.funnelStep.findMany({ select: { day: true } })]);
  const have = new Set(rows.map((r) => r.key));
  const missing = TEMPLATES.filter((t) => !have.has(t.key));
  if (missing.length) {
    await db.waTemplate.createMany({ data: missing.map((t) => ({ key: t.key, name: `horaboa_${t.key}_v1`, body: t.body })), skipDuplicates: true });
  }
  const haveDays = new Set(steps.map((s) => s.day));
  const missingDays = FUNNEL_DAYS.filter((d) => !haveDays.has(d));
  if (missingDays.length) await db.funnelStep.createMany({ data: missingDays.map((day) => ({ day })), skipDuplicates: true });
}

function templateSpec(def: TemplateDef, row: { name: string; body: string }) {
  const { text, vars } = toMetaBody(row.body);
  return {
    name: row.name,
    text,
    examples: vars.map((v) => def.example[v] ?? "exemplo"),
    link: def.link ? { text: def.link.text, url: `${appUrl()}/f/{{1}}`, example: `${appUrl()}/f/exemplo123` } : undefined,
    quick: def.quick,
  };
}

/** Manda um modelo para a Meta aprovar. */
export async function submitTemplate(key: string): Promise<{ error?: string }> {
  const def = templateDef(key);
  const row = await db.waTemplate.findUnique({ where: { key } });
  if (!def || !row) return { error: "Modelo não encontrado." };
  try {
    const r = await createCloudTemplate(templateSpec(def, row));
    await db.waTemplate.update({
      where: { key },
      data: {
        metaId: r.id,
        status: r.status || "PENDING",
        rejectedReason: null,
        ...(r.status === "APPROVED" ? { liveName: row.name, liveBody: row.body } : {}),
      },
    });
    return {};
  } catch (e) {
    const msg = e instanceof WaCloudError ? e.message : "Erro ao enviar para a Meta.";
    // Já existe na Meta com esse nome (ex.: um envio anterior que não terminou de registrar aqui): usa a situação de lá
    const remote = await listCloudTemplates()
      .then((all) => all.find((t) => t.name === row.name))
      .catch(() => undefined);
    if (remote) {
      await db.waTemplate.update({ where: { key }, data: { metaId: remote.id } });
      await applyTemplateStatus(row.name, remote.status, remote.rejected_reason);
      return {};
    }
    await db.waTemplate.update({ where: { key }, data: { status: "ERROR", rejectedReason: msg } });
    return { error: msg };
  }
}

/** Texto novo: vira uma versão nova (a aprovada continua sendo usada até a nova ser aprovada). */
export async function saveTemplateBody(key: string, body: string): Promise<{ error?: string }> {
  const row = await db.waTemplate.findUnique({ where: { key } });
  if (!row) return { error: "Modelo não encontrado." };
  if (row.body === body && row.status !== "ERROR" && row.status !== "REJECTED") return {};
  const sameDraft = row.status === "DRAFT" || row.status === "ERROR";
  const version = sameDraft ? row.version : row.version + 1;
  await db.waTemplate.update({
    where: { key },
    data: { body, version, name: `horaboa_${key}_v${version}`, status: "DRAFT", metaId: null, rejectedReason: null },
  });
  if (!waCloudConfigured()) return {};
  return submitTemplate(key);
}

/** Atualiza a situação dos modelos consultando a Meta. */
export async function syncTemplates() {
  const remote = await listCloudTemplates();
  const rows = await db.waTemplate.findMany();
  for (const row of rows) {
    const r = remote.find((x) => x.name === row.name);
    if (r) await applyTemplateStatus(row.name, r.status, r.rejected_reason);
  }
}

async function applyTemplateStatus(name: string, status: string, reason?: string | null) {
  const row = await db.waTemplate.findUnique({ where: { name } });
  if (!row) return;
  const st = status.toUpperCase();
  await db.waTemplate.update({
    where: { name },
    data: {
      status: st,
      rejectedReason: st === "REJECTED" && reason && reason !== "NONE" ? reason : null,
      ...(st === "APPROVED" ? { liveName: row.name, liveBody: row.body } : {}),
    },
  });
}

// ---------- Conversas ----------

export async function conversationFor(rawPhone: string, name?: string | null) {
  let phone = canonicalPhone(rawPhone);
  // Celular que chegou sem o 9 (o WhatsApp faz isso com alguns números): procura também com o 9
  const variants = phone.startsWith("55") && phone.length === 12 ? [phone, `${phone.slice(0, 4)}9${phone.slice(4)}`] : [phone];
  const user = await db.user.findFirst({ where: { whatsapp: { in: variants } }, orderBy: { createdAt: "desc" }, select: { id: true, whatsapp: true } });
  if (user?.whatsapp) phone = user.whatsapp;
  else if (variants.length > 1) {
    const known = await db.waConversation.findFirst({ where: { phone: { in: variants } }, select: { phone: true } });
    if (known) phone = known.phone;
  }
  return db.waConversation.upsert({
    where: { phone },
    create: { phone, name: name ?? null, userId: user?.id ?? null },
    update: { ...(name ? { name } : {}), ...(user ? { userId: user.id } : {}) },
  });
}

async function recordOut(
  conversationId: string,
  m: { kind: string; body: string; templateKey?: string; funnelDay?: number; buttons?: string[]; waId?: string | null; status?: string; error?: string | null },
) {
  await db.waMessage.create({
    data: {
      conversationId,
      direction: "OUT",
      kind: m.kind,
      body: m.body,
      templateKey: m.templateKey ?? null,
      funnelDay: m.funnelDay ?? null,
      buttons: m.buttons?.length ? m.buttons : undefined,
      waId: m.waId || null,
      status: m.status ?? "SENT",
      error: m.error ?? null,
    },
  });
  await db.waConversation.update({
    where: { id: conversationId },
    data: { lastMessageAt: new Date(), lastPreview: m.body.slice(0, 140) },
  });
}

/** Mensagem de teste do número oficial para um celular (diagnóstico no admin). */
export async function sendTestMessage(rawPhone: string): Promise<{ error?: string }> {
  const body = "Teste da HoraBoa ✅ Se esta mensagem chegou, o envio pelo número oficial está funcionando.";
  try {
    // Envia primeiro: se a Meta recusar, não fica conversa vazia no admin
    const waId = await sendCloudText(canonicalPhone(rawPhone), body);
    const conv = await conversationFor(rawPhone);
    await recordOut(conv.id, { kind: "TEXT", body, waId });
    return {};
  } catch (e) {
    return { error: e instanceof WaCloudError ? e.message : "Não foi possível enviar." };
  }
}

/** Janela de 24h da Meta: depois da última mensagem da pessoa dá para mandar texto livre. */
export const windowOpen = (lastInboundAt: Date | null, now = new Date()) => !!lastInboundAt && now.getTime() - lastInboundAt.getTime() < DAY;

/** Resposta do admin pelo chat. */
export async function replyText(conversationId: string, text: string): Promise<{ error?: string }> {
  const conv = await db.waConversation.findUnique({ where: { id: conversationId } });
  if (!conv) return { error: "Conversa não encontrada." };
  if (!windowOpen(conv.lastInboundAt)) return { error: "Passaram 24h desde a última mensagem. Use uma mensagem pronta." };
  try {
    const waId = await sendCloudText(conv.phone, text);
    await recordOut(conv.id, { kind: "TEXT", body: text, waId });
    await db.waConversation.update({ where: { id: conv.id }, data: { unread: 0 } });
    return {};
  } catch (e) {
    return { error: e instanceof WaCloudError ? `A Meta recusou: ${e.message}` : "Não foi possível enviar." };
  }
}

// ---------- Envio de um passo ----------

/** Valores das variáveis para um dono. */
async function valuesFor(userId: string, promoEndsAt?: Date | null) {
  const user = await db.user.findUnique({ where: { id: userId }, include: { business: true } });
  if (!user) return null;
  const b = user.business;
  const [appointments, services] = await Promise.all([
    db.appointment.count({ where: { businessId: b.id, status: { not: "CANCELED" } } }),
    db.service.count({ where: { businessId: b.id } }),
  ]);
  const ends = promoEndsAt ?? b.promoEndsAt;
  const values: Record<VarName, string> = {
    nome: user.name.trim().split(/\s+/)[0] || "tudo bem",
    negocio: b.name,
    n: appointmentsLabel(appointments),
    falta: services === 0 ? "cadastrar seus serviços" : "terminar os últimos passos da configuração",
    data: ends ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(ends) : "",
  };
  return { user, business: b, appointments, values };
}

function nextMorning(now: Date) {
  return localToUtc(addDays(nowInTimezone(undefined, now).date, 1), 9 * 60);
}

export type StepResult = "SENT" | "FAILED" | "PENDING" | "WAITING" | "SKIPPED";

/** Manda uma mensagem pronta (modelo) para uma pessoa e registra na conversa. */
async function sendTemplateTo(
  phone: string,
  key: string,
  values: Record<VarName, string>,
  opts: { token?: string; funnelDay?: number },
): Promise<{ waId: string; body: string }> {
  const def = templateDef(key)!;
  const row = await db.waTemplate.findUnique({ where: { key } });
  if (!row?.liveName || !row.liveBody) throw new WaCloudError("Modelo ainda não aprovado pela Meta.");
  const { vars } = toMetaBody(row.liveBody);
  const waId = await sendCloudTemplate({ to: phone, name: row.liveName, params: vars.map((v) => values[v] || "-"), urlParam: def.link ? opts.token : undefined });
  const body = fillBody(row.liveBody, values);
  const conv = await conversationFor(phone);
  await recordOut(conv.id, {
    kind: "TEMPLATE",
    body,
    templateKey: key,
    funnelDay: opts.funnelDay,
    buttons: [...(def.link ? [def.link.text] : []), ...def.quick],
    waId,
  });
  return { waId, body };
}

/** Manda o passo `day` do funil para o dono. */
export async function sendFunnelStep(userId: string, day: FunnelDay, now = new Date()): Promise<StepResult> {
  if (!waCloudConfigured()) return "WAITING";
  const promoEndsAt = day === 15 ? new Date(now.getTime() + PROMO_DAYS * DAY) : null;
  const ctx = await valuesFor(userId, promoEndsAt);
  if (!ctx?.user.whatsapp || ctx.user.funnelOptOutAt) return "SKIPPED";
  const key = day === 3 || day === 6 ? `d${day}_${ctx.appointments > 0 ? "com" : "sem"}` : `d${day}`;
  const tpl = await db.waTemplate.findUnique({ where: { key }, select: { liveName: true } });
  // Modelo ainda não aprovado: espera (o passo continua valendo enquanto não ficar velho)
  if (!tpl?.liveName) return "WAITING";

  const existing = await db.funnelSend.findUnique({ where: { userId_day: { userId, day } } });
  if (existing && existing.status !== "PENDING") return existing.status as StepResult;
  const send =
    existing ??
    (await db.funnelSend.create({ data: { userId, day, templateKey: key, token: generateToken() } }).catch(() => null));
  if (!send) return "SKIPPED"; // outra execução criou ao mesmo tempo

  try {
    const { waId } = await sendTemplateTo(ctx.user.whatsapp, key, ctx.values, { token: send.token, funnelDay: day });
    await db.funnelSend.update({
      where: { id: send.id },
      data: { status: "SENT", templateKey: key, waId: waId || null, sentAt: now, attempts: { increment: 1 }, nextAttemptAt: null, error: null },
    });
    if (day === 15) {
      await db.business.update({ where: { id: ctx.business.id }, data: { promoPriceCents: PROMO_PRICE_CENTS, promoEndsAt } });
    }
    return "SENT";
  } catch (e) {
    const err = e instanceof WaCloudError ? e : new WaCloudError((e as Error).message);
    const retry = (err.code && RETRY_LATER_CODES.has(err.code)) || !err.code;
    const attempts = send.attempts + 1;
    const again = retry && attempts < MAX_ATTEMPTS;
    await db.funnelSend.update({
      where: { id: send.id },
      data: { status: again ? "PENDING" : "FAILED", attempts, nextAttemptAt: again ? nextMorning(now) : null, error: err.message.slice(0, 300) },
    });
    console.error(`[funil] dia ${day} para ${userId}: ${err.message}`);
    return again ? "PENDING" : "FAILED";
  }
}

async function skipSteps(userId: string, days: FunnelDay[]) {
  for (const day of days) {
    await db.funnelSend.upsert({
      where: { userId_day: { userId, day } },
      create: { userId, day, templateKey: `d${day}`, token: generateToken(), status: "SKIPPED" },
      update: { status: "SKIPPED", nextAttemptAt: null },
    });
  }
}

/** Roda o funil (chamado pelo agendador a cada 15 minutos). */
export async function runFunnel(now = new Date()) {
  if (!waCloudConfigured()) return { skipped: "WhatsApp oficial não configurado" };
  await ensureFunnelSetup();
  // FUNNEL_ANY_HOUR=1 só para testes (ignora o horário educado)
  if (!inSendWindow(now) && process.env.FUNNEL_ANY_HOUR !== "1") return { skipped: "fora do horário de envio" };

  const enabledDays = (await db.funnelStep.findMany({ where: { enabled: true } })).map((s) => s.day);
  const users = await db.user.findMany({
    where: { whatsapp: { not: null }, funnelOptOutAt: null, role: "OWNER", business: { createdAt: { gte: new Date(now.getTime() - 45 * DAY) } } },
    select: {
      id: true,
      funnelPausedUntil: true,
      funnelSends: { select: { day: true, status: true, sentAt: true, nextAttemptAt: true } },
      business: { select: { createdAt: true, trialEndsAt: true, subscriptionStatus: true, currentPeriodEnd: true, onboardedAt: true } },
    },
    take: 2000,
  });

  const results: Record<string, number> = { SENT: 0, FAILED: 0, PENDING: 0, WAITING: 0, SKIPPED: 0 };
  let sentNow = 0;
  for (const u of users) {
    const b = u.business;
    const decision = decideFunnel({
      createdAt: b.createdAt,
      trialEndsAt: b.trialEndsAt,
      subscribed: b.subscriptionStatus === "ACTIVE" || b.subscriptionStatus === "PAST_DUE" || !!b.currentPeriodEnd,
      optedOut: false,
      pausedUntil: u.funnelPausedUntil,
      onboarded: !!b.onboardedAt,
      sends: u.funnelSends,
      enabledDays,
      now,
    });
    if (decision.skip.length) await skipSteps(u.id, decision.skip);
    if (decision.send === null) continue;
    const r = await sendFunnelStep(u.id, decision.send, now);
    results[r]++;
    if (r === "SENT" && ++sentNow % 10 === 0) await new Promise((res) => setTimeout(res, 1000));
  }
  return { checked: users.length, ...results };
}

// ---------- Webhook (mensagens recebidas e situação das enviadas) ----------

export const WEBHOOK_DIAG_KEY = "wa_webhook_diag";
export type WebhookDiag = { at: string; result: "ok" | "assinatura" | "outro_numero" | "teste"; phoneId?: string };

/** Guarda o último aviso que chegou da Meta (aparece no diagnóstico do Funil). */
export async function recordWebhookDiag(d: Omit<WebhookDiag, "at">) {
  const value = JSON.stringify({ ...d, at: new Date().toISOString() });
  await db.siteSetting.upsert({ where: { key: WEBHOOK_DIAG_KEY }, create: { key: WEBHOOK_DIAG_KEY, value }, update: { value } }).catch(() => null);
}

type WaInbound = {
  from: string;
  id: string;
  timestamp?: string;
  type: string;
  text?: { body: string };
  button?: { text?: string; payload?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  context?: { id?: string };
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { caption?: string; filename?: string };
};
type WaStatus = { id: string; status: string; timestamp?: string; recipient_id?: string; errors?: { code?: number; title?: string; message?: string }[] };
type WaChange = {
  field: string;
  value: {
    metadata?: { phone_number_id?: string };
    contacts?: { wa_id: string; profile?: { name?: string } }[];
    messages?: WaInbound[];
    statuses?: WaStatus[];
    event?: string;
    message_template_name?: string;
    reason?: string;
  };
};
export type WaWebhookBody = { object?: string; entry?: { changes?: WaChange[] }[] };

const MEDIA_LABEL: Record<string, string> = {
  image: "📷 Foto",
  audio: "🎤 Áudio",
  video: "🎥 Vídeo",
  document: "📄 Documento",
  sticker: "Figurinha",
  location: "📍 Localização",
  contacts: "👤 Contato",
};

function inboundText(m: WaInbound): { kind: string; body: string } {
  if (m.type === "text") return { kind: "TEXT", body: m.text?.body ?? "" };
  if (m.type === "button") return { kind: "BUTTON", body: m.button?.text || m.button?.payload || "" };
  if (m.type === "interactive") return { kind: "BUTTON", body: m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || "" };
  const caption = m.image?.caption || m.video?.caption || m.document?.caption || m.document?.filename;
  return { kind: "MEDIA", body: `${MEDIA_LABEL[m.type] ?? "Mensagem"}${caption ? `: ${caption}` : ""}` };
}

const STATUS_ORDER = ["SENT", "DELIVERED", "READ"];

export async function handleCloudWebhook(body: WaWebhookBody) {
  const phoneId = process.env.WA_PHONE_NUMBER_ID;
  for (const entry of body.entry ?? []) {
    for (const ch of entry.changes ?? []) {
      const v = ch.value ?? {};
      if (ch.field === "message_template_status_update" && v.message_template_name && v.event) {
        await applyTemplateStatus(v.message_template_name, v.event, v.reason);
        continue;
      }
      if (ch.field !== "messages") continue;
      if (phoneId && v.metadata?.phone_number_id && v.metadata.phone_number_id !== phoneId) {
        // 123456123 é o número de mentira do botão "Teste" da Meta: a ligação funciona.
        // Qualquer outro ID: o WA_PHONE_NUMBER_ID não é o deste número.
        const isMetaTest = v.metadata.phone_number_id === "123456123";
        await recordWebhookDiag({ result: isMetaTest ? "teste" : "outro_numero", phoneId: v.metadata.phone_number_id });
        continue;
      }
      if (v.messages?.length || v.statuses?.length) await recordWebhookDiag({ result: "ok", phoneId: v.metadata?.phone_number_id });

      for (const m of v.messages ?? []) await handleInbound(m, v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name);
      for (const s of v.statuses ?? []) await handleStatus(s);
    }
  }
}

async function handleInbound(m: WaInbound, profileName?: string) {
  if (await db.waMessage.findUnique({ where: { waId: m.id } })) return; // a Meta pode reenviar
  const { kind, body } = inboundText(m);
  const at = m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date();
  const conv = await conversationFor(m.from, profileName);
  await db.waMessage.create({ data: { conversationId: conv.id, direction: "IN", kind, body, waId: m.id, status: "RECEIVED", createdAt: at } });
  await db.waConversation.update({
    where: { id: conv.id },
    data: { lastInboundAt: at, lastMessageAt: at, lastPreview: body.slice(0, 140), unread: { increment: 1 }, resolvedAt: null },
  });

  // Tocou num botão de uma mensagem do funil: conta como clique
  if (m.context?.id) {
    await db.funnelSend.updateMany({ where: { waId: m.context.id, clickedAt: null }, data: { clickedAt: at } });
  }
  if (!conv.userId) return;
  if (isStopReply(body)) {
    await db.user.update({ where: { id: conv.userId }, data: { funnelOptOutAt: at } });
    await db.funnelSend.updateMany({ where: { userId: conv.userId, status: "PENDING" }, data: { status: "SKIPPED", nextAttemptAt: null } });
    const ack = "Pronto! Você não vai mais receber essas mensagens. Se precisar de qualquer coisa, é só chamar aqui 🙂";
    try {
      const waId = await sendCloudText(conv.phone, ack);
      await recordOut(conv.id, { kind: "TEXT", body: ack, waId });
    } catch {
      /* a saída do funil já foi registrada */
    }
    await db.waMessage.create({ data: { conversationId: conv.id, direction: "OUT", kind: "SYSTEM", body: "Saiu do funil. Não recebe mais mensagens automáticas.", status: "SENT" } });
    return;
  }
  // Respondeu: o funil espera 2 dias para vocês conversarem
  await db.user.update({ where: { id: conv.userId }, data: { funnelPausedUntil: new Date(at.getTime() + PAUSE_DAYS * DAY) } });
}

async function handleStatus(s: WaStatus) {
  const st = s.status.toUpperCase();
  const at = s.timestamp ? new Date(Number(s.timestamp) * 1000) : new Date();
  const msg = await db.waMessage.findUnique({ where: { waId: s.id } });
  if (msg) {
    const forward = st === "FAILED" || STATUS_ORDER.indexOf(st) > STATUS_ORDER.indexOf(msg.status);
    if (forward) {
      const err = s.errors?.[0];
      await db.waMessage.update({ where: { id: msg.id }, data: { status: st, error: err ? `${err.code ?? ""} ${err.message || err.title || ""}`.trim() : null } });
    }
  }
  const send = await db.funnelSend.findUnique({ where: { waId: s.id } });
  if (!send) return;
  const data: Prisma.FunnelSendUpdateInput = {};
  if (st === "DELIVERED" && !send.deliveredAt) data.deliveredAt = at;
  if (st === "READ") {
    if (!send.readAt) data.readAt = at;
    if (!send.deliveredAt) data.deliveredAt = at;
  }
  if (st === "FAILED") {
    const code = s.errors?.[0]?.code;
    const again = !!code && RETRY_LATER_CODES.has(code) && send.attempts < MAX_ATTEMPTS;
    Object.assign(data, {
      status: again ? "PENDING" : "FAILED",
      waId: again ? null : send.waId,
      sentAt: again ? null : send.sentAt,
      nextAttemptAt: again ? nextMorning(at) : null,
      error: `${code ?? ""} ${s.errors?.[0]?.title ?? ""}`.trim(),
    });
  }
  if (Object.keys(data).length) await db.funnelSend.update({ where: { id: send.id }, data });
}

// ---------- Mensagem pronta pelo chat (fora da janela de 24h) ----------

export async function replyTemplate(conversationId: string, key: "retomar" | "d15"): Promise<{ error?: string }> {
  const conv = await db.waConversation.findUnique({ where: { id: conversationId } });
  if (!conv) return { error: "Conversa não encontrada." };
  const promoEndsAt = key === "d15" ? new Date(Date.now() + PROMO_DAYS * DAY) : null;
  const ctx = conv.userId ? await valuesFor(conv.userId, promoEndsAt) : null;
  const values: Record<VarName, string> = ctx?.values ?? { nome: conv.name?.split(" ")[0] || "tudo bem", negocio: "sua agenda", n: "", falta: "", data: "" };
  if (key === "d15" && !ctx) return { error: "Esta conversa não está ligada a uma conta, então não dá para mandar a oferta." };
  try {
    // envio manual: o botão leva direto para a página (sem contar clique de um passo do funil)
    await sendTemplateTo(conv.phone, key, values, { token: templateDef(key)?.link?.target });
    if (key === "d15" && ctx) {
      await db.business.update({ where: { id: ctx.business.id }, data: { promoPriceCents: PROMO_PRICE_CENTS, promoEndsAt } });
    }
    return {};
  } catch (e) {
    return { error: e instanceof WaCloudError ? e.message : "Não foi possível enviar." };
  }
}
