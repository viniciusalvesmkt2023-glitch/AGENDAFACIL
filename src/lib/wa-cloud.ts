import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Cliente da API oficial do WhatsApp (Meta Cloud API), usada só pelo número da HoraBoa
// para o funil de vendas e o atendimento. Os avisos dos salões continuam pela Evolution API.
//
// Variáveis de ambiente:
//   WA_CLOUD_TOKEN       token permanente do usuário do sistema (Meta Business)
//   WA_PHONE_NUMBER_ID   ID do número de telefone (Configuração da API)
//   WA_WABA_ID           ID da conta do WhatsApp (para criar os modelos de mensagem)
//   WA_APP_SECRET        chave secreta do app (confere a assinatura do webhook)
//   WA_VERIFY_TOKEN      senha que você inventa e cola no webhook do app
//   WA_GRAPH_URL         opcional (padrão https://graph.facebook.com/v25.0)

export function waCloudConfigured(): boolean {
  return !!(process.env.WA_CLOUD_TOKEN && process.env.WA_PHONE_NUMBER_ID);
}

export class WaCloudError extends Error {
  constructor(message: string, readonly code?: number, readonly status?: number) {
    super(message);
  }
}

/** Erros de limite: tentar de novo no dia seguinte em vez de desistir. */
export const RETRY_LATER_CODES = new Set([130429, 131048, 131049, 131056, 131047]);

const graph = () => (process.env.WA_GRAPH_URL || "https://graph.facebook.com/v25.0").replace(/\/$/, "");

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = process.env.WA_CLOUD_TOKEN;
  if (!token) throw new WaCloudError("WhatsApp oficial não configurado");
  let res: Response;
  try {
    res = await fetch(`${graph()}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new WaCloudError(`Meta indisponível: ${(e as Error).message}`);
  }
  type MetaError = {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    error_user_title?: string;
    error_user_msg?: string;
    error_data?: { details?: string } | string;
    fbtrace_id?: string;
  };
  const data = (await res.json().catch(() => null)) as { error?: MetaError } | null;
  if (!res.ok || data?.error) {
    const err = data?.error;
    // Resposta completa da Meta nos logs da Vercel (não tem token nem conteúdo sigiloso)
    console.error(`[meta] erro ${res.status} em ${method} ${path.split("?")[0]}: ${JSON.stringify(err ?? data)}`);
    // O "message" costuma ser só "Invalid parameter": junta todos os detalhes que a Meta mandar
    const details = typeof err?.error_data === "string" ? err.error_data : err?.error_data?.details;
    const parts = [err?.error_user_title, err?.error_user_msg, details, err?.message].filter((x): x is string => !!x);
    const unique = parts.filter((x, i) => parts.findIndex((y) => y.includes(x) || x.includes(y)) === i);
    const codes = [err?.code && `código ${err.code}`, err?.error_subcode && `subcódigo ${err.error_subcode}`, err?.fbtrace_id && `rastreio ${err.fbtrace_id}`]
      .filter(Boolean)
      .join(", ");
    const text = unique.join(" · ") || `Erro ${res.status} na Meta`;
    throw new WaCloudError(`${text}${codes ? ` (${codes})` : ""}`, err?.code, res.status);
  }
  return data as T;
}

type SendResult = { messages?: { id: string }[] };

export async function sendCloudText(to: string, body: string): Promise<string> {
  const r = await call<SendResult>("POST", `/${process.env.WA_PHONE_NUMBER_ID}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "text",
    text: { body, preview_url: true },
  });
  return r.messages?.[0]?.id ?? "";
}

export async function sendCloudTemplate(opts: { to: string; name: string; params: string[]; urlParams?: string[] }): Promise<string> {
  const components: unknown[] = [];
  if (opts.params.length) components.push({ type: "body", parameters: opts.params.map((text) => ({ type: "text", text })) });
  // Botões de link com final variável (/f/{{1}}): um parâmetro por botão, na ordem
  (opts.urlParams ?? []).forEach((text, i) => components.push({ type: "button", sub_type: "url", index: String(i), parameters: [{ type: "text", text }] }));
  const r = await call<SendResult>("POST", `/${process.env.WA_PHONE_NUMBER_ID}/messages`, {
    messaging_product: "whatsapp",
    to: opts.to,
    type: "template",
    template: { name: opts.name, language: { code: "pt_BR" }, components },
  });
  return r.messages?.[0]?.id ?? "";
}

export type CloudMediaType = "image" | "audio" | "video" | "document";

/** Sobe um arquivo para a Meta e devolve o id dele (serve só para enviar). */
export async function uploadCloudMedia(bytes: Uint8Array, mime: string, filename: string): Promise<string> {
  const token = process.env.WA_CLOUD_TOKEN;
  if (!token) throw new WaCloudError("WhatsApp oficial não configurado");
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mime);
  form.append("file", new Blob([new Uint8Array(bytes)], { type: mime }), filename);
  let res: Response;
  try {
    res = await fetch(`${graph()}/${process.env.WA_PHONE_NUMBER_ID}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    throw new WaCloudError(`Meta indisponível: ${(e as Error).message}`);
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string; error?: { code?: number; message?: string; error_user_msg?: string } };
  if (!res.ok || !json.id) {
    console.error(`[meta] erro ${res.status} ao subir arquivo: ${JSON.stringify(json.error ?? json)}`);
    throw new WaCloudError(json.error?.error_user_msg || json.error?.message || `Erro ${res.status} ao subir o arquivo`, json.error?.code, res.status);
  }
  return json.id;
}

/** Envia foto, áudio, vídeo ou documento que já subiu com uploadCloudMedia. */
export async function sendCloudMedia(
  to: string,
  type: CloudMediaType,
  mediaId: string,
  opts: { caption?: string | null; filename?: string | null; voice?: boolean } = {},
): Promise<string> {
  const media: Record<string, unknown> = { id: mediaId };
  if (opts.caption && type !== "audio") media.caption = opts.caption;
  if (opts.filename && type === "document") media.filename = opts.filename;
  if (opts.voice && type === "audio") media.voice = true;
  const r = await call<SendResult>("POST", `/${process.env.WA_PHONE_NUMBER_ID}/messages`, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type,
    [type]: media,
  });
  return r.messages?.[0]?.id ?? "";
}

/** Baixa um arquivo recebido (o link da Meta só funciona com o token e vence em minutos). */
export async function downloadCloudMedia(
  mediaId: string,
  maxBytes: number,
): Promise<{ bytes: Uint8Array; mime: string } | { tooLarge: true; mime: string; size: number }> {
  const info = await call<{ url?: string; mime_type?: string; file_size?: number }>("GET", `/${mediaId}`);
  const mime = info.mime_type ?? "application/octet-stream";
  if (!info.url) throw new WaCloudError("A Meta não devolveu o link do arquivo");
  if (info.file_size && info.file_size > maxBytes) return { tooLarge: true, mime, size: info.file_size };
  const res = await fetch(info.url, {
    headers: { Authorization: `Bearer ${process.env.WA_CLOUD_TOKEN}` },
    cache: "no-store",
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new WaCloudError(`Erro ${res.status} ao baixar o arquivo`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > maxBytes) return { tooLarge: true, mime, size: bytes.byteLength };
  return { bytes, mime };
}

/** Marca a mensagem recebida como lida (os dois tracinhos azuis para a pessoa). */
export async function markCloudRead(messageId: string) {
  await call("POST", `/${process.env.WA_PHONE_NUMBER_ID}/messages`, { messaging_product: "whatsapp", status: "read", message_id: messageId }).catch(() => null);
}

export type TemplateSpec = {
  name: string;
  text: string; // com {{1}}, {{2}}...
  examples: string[];
  link?: { text: string; url: string; example: string }; // url termina em {{1}}
  link2?: { text: string; url: string; example: string }; // segundo botão de link (a Meta aceita no máximo 2)
  quick: string[];
};

/** Envia um modelo de mensagem para a Meta aprovar. */
export async function createCloudTemplate(t: TemplateSpec): Promise<{ id: string; status: string }> {
  const waba = process.env.WA_WABA_ID;
  if (!waba) throw new WaCloudError("Falta o WA_WABA_ID (ID da conta do WhatsApp).");
  const buttons = [
    ...(t.link ? [{ type: "URL", text: t.link.text, url: t.link.url, example: [t.link.example] }] : []),
    ...(t.link2 ? [{ type: "URL", text: t.link2.text, url: t.link2.url, example: [t.link2.example] }] : []),
    ...t.quick.map((text) => ({ type: "QUICK_REPLY", text })),
  ];
  const r = await call<{ id: string; status: string }>("POST", `/${waba}/message_templates`, {
    name: t.name,
    language: "pt_BR",
    category: "MARKETING",
    components: [
      { type: "BODY", text: t.text, ...(t.examples.length ? { example: { body_text: [t.examples] } } : {}) },
      ...(buttons.length ? [{ type: "BUTTONS", buttons }] : []),
    ],
  });
  return { id: r.id, status: r.status };
}

/**
 * Liga a conta do WhatsApp ao app (para as mensagens recebidas chegarem no webhook).
 * Necessário quando a conta não foi criada pelo próprio app. Pode chamar várias vezes.
 */
export async function subscribeCloudApp(): Promise<void> {
  const waba = process.env.WA_WABA_ID;
  if (!waba) throw new WaCloudError("Falta o WA_WABA_ID (ID da conta do WhatsApp).");
  await call("POST", `/${waba}/subscribed_apps`);
}

/** Situação atual dos modelos na Meta (APPROVED, PENDING, REJECTED...). */
export async function listCloudTemplates(): Promise<{ name: string; status: string; id: string; rejected_reason?: string }[]> {
  const waba = process.env.WA_WABA_ID;
  if (!waba) return [];
  const r = await call<{ data?: { name: string; status: string; id: string; rejected_reason?: string }[] }>(
    "GET",
    `/${waba}/message_templates?fields=name,status,id,rejected_reason&limit=200`,
  );
  return r.data ?? [];
}

/** Confere a assinatura do webhook (cabeçalho X-Hub-Signature-256). */
export function validWebhookSignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.WA_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
