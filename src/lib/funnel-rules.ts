// Regras do funil de vendas pelo WhatsApp oficial da HoraBoa (funções puras, testadas).
import { addDays, nowInTimezone, weekdayOf } from "./time";

export const FUNNEL_DAYS = [0, 1, 3, 6, 8, 15, 30] as const;
export type FunnelDay = (typeof FUNNEL_DAYS)[number];

/** Preço da oferta do dia 15 (1º mês do plano mensal) e por quantos dias ela vale. */
export const PROMO_PRICE_CENTS = 990;
export const PROMO_DAYS = 7;
/** Preço aproximado de uma mensagem de marketing no Brasil (para o custo no painel). */
export const MARKETING_MSG_CENTS = 32;

/** Variáveis que podem aparecer nos textos. */
export const VARS = {
  nome: "primeiro nome do dono",
  negocio: "nome do estabelecimento",
  n: 'agendamentos recebidos (ex.: "4 agendamentos")',
  falta: 'o que falta configurar (ex.: "cadastrar seus serviços")',
  data: "até quando vale a oferta (ex.: 08/12)",
} as const;
export type VarName = keyof typeof VARS;

/** Para onde levam os botões de link (passam por /f/<token> para contar o clique). */
export const LINK_TARGETS = {
  painel: "/painel",
  configurar: "/comecar",
  planos: "/painel/assinatura#planos",
} as const;
export type LinkTarget = keyof typeof LINK_TARGETS;

export type TemplateDef = {
  key: string;
  day: FunnelDay | null; // null = não faz parte do funil (ex.: retomar conversa)
  label: string;
  variant?: string; // quando o passo tem 2 textos
  body: string;
  link?: { text: string; target: LinkTarget };
  quick: string[];
  example: Record<string, string>;
};

const EX = { nome: "Rafael", negocio: "Barbearia do Rafa", n: "4 agendamentos", falta: "cadastrar seus serviços", data: "08/12" };

export const STOP_BUTTON = "Parar mensagens";

export const TEMPLATES: TemplateDef[] = [
  {
    key: "d0", day: 0, label: "Boas-vindas", link: { text: "Abrir meu painel", target: "painel" }, quick: [STOP_BUTTON], example: EX,
    body: "Oi, {nome}! Aqui é da HoraBoa 👋\nQue bom ter a {negocio} com a gente! Seu teste grátis de 7 dias já está valendo.\nO primeiro passo é deixar seu link de agendamento pronto. Leva uns 5 minutinhos.\nQualquer dúvida, é só responder aqui que eu te ajudo.",
  },
  {
    key: "d1", day: 1, label: "Ajuda na configuração", link: { text: "Continuar configuração", target: "configurar" }, quick: ["Quero ajuda"], example: EX,
    body: "Oi, {nome}! Vi que a configuração da {negocio} ficou pela metade 🙂\nFalta pouco: {falta}. Depois disso seu link já pode receber agendamentos.\nSe travou em alguma parte, me chama aqui que eu te ajudo.",
  },
  {
    key: "d3_com", day: 3, label: "Como está sendo?", variant: "Já teve agendamento", link: { text: "Abrir meu painel", target: "painel" }, quick: [STOP_BUTTON], example: EX,
    body: "Oi, {nome}! Passando para saber como está sendo 😊\nA {negocio} já recebeu {n} pelo link. Mandou bem!\nDica: coloque o link na bio do Instagram e no status do WhatsApp. É onde os clientes mais clicam.",
  },
  {
    key: "d3_sem", day: 3, label: "Como está sendo?", variant: "Ainda sem agendamento", link: { text: "Abrir meu painel", target: "painel" }, quick: [STOP_BUTTON], example: EX,
    body: "Oi, {nome}! Passando para saber como está sendo 😊\nA agenda da {negocio} já está no ar, só falta os clientes conhecerem o link.\nUma dica que funciona: mande o link para quem sempre te pede horário pelo WhatsApp. No painel tem uma mensagem pronta para você só copiar e enviar.",
  },
  {
    key: "d6_com", day: 6, label: "Teste termina amanhã", variant: "Já teve agendamento", link: { text: "Ver planos", target: "planos" }, quick: ["Tenho uma dúvida"], example: EX,
    body: "Oi, {nome}! Seu teste grátis da HoraBoa termina amanhã.\nNesses dias a {negocio} recebeu {n}. Para continuar com a agenda online, os lembretes no WhatsApp e o cartão fidelidade, é só escolher um plano:\n• Mensal: R$ 37,90\n• Anual: sai por R$ 27,90 por mês\nDá para pagar no Pix ou no cartão.",
  },
  {
    key: "d6_sem", day: 6, label: "Teste termina amanhã", variant: "Ainda sem agendamento", link: { text: "Ver planos", target: "planos" }, quick: ["Tenho uma dúvida"], example: EX,
    body: "Oi, {nome}! Seu teste grátis da HoraBoa termina amanhã.\nSe ainda não deu tempo de testar direito a agenda da {negocio}, me responde aqui que eu te ajudo a colocar tudo para rodar.\nPara continuar depois do teste, os planos começam em R$ 27,90 por mês no anual. Dá para pagar no Pix ou no cartão.",
  },
  {
    key: "d8", day: 8, label: "O teste terminou", link: { text: "Reativar minha agenda", target: "planos" }, quick: [STOP_BUTTON], example: EX,
    body: "Oi, {nome}! O teste da {negocio} terminou, mas fica tranquilo: seus serviços, horários e clientes continuam guardados.\nSeu link de agendamento fica pausado até você escolher um plano. Quando escolher, tudo volta na hora, do jeitinho que você deixou.",
  },
  {
    key: "d15", day: 15, label: "Lembrete + oferta", link: { text: "Quero voltar", target: "planos" }, quick: [STOP_BUTTON], example: EX,
    body: "Oi, {nome}! Tudo bem por aí?\nCliente que esquece o horário é cadeira vazia e dinheiro que não volta. Os lembretes automáticos da HoraBoa ajudam a {negocio} a ter menos faltas 💈\nSe quiser voltar, preparei uma condição especial para você: o primeiro mês por R$ 9,90. Vale até {data}, é só tocar no botão abaixo.",
  },
  {
    key: "d30", day: 30, label: "Despedida", quick: ["O preço", "Faltou alguma função", "Não tive tempo"], example: EX,
    body: "Oi, {nome}! Essa é a minha última mensagem, prometo 🙂\nSe um dia quiser a agenda da {negocio} funcionando sozinha de novo, sua conta continua aqui, com tudo guardado.\nObrigado por ter testado a HoraBoa! Me conta: o que faltou para você continuar?",
  },
  {
    key: "retomar", day: null, label: "Retomar conversa", quick: [], example: EX,
    body: "Oi, {nome}! Aqui é da HoraBoa. Vi sua mensagem e quero te ajudar.\nPode me responder por aqui quando puder 🙂",
  },
];

export const templateDef = (key: string) => TEMPLATES.find((t) => t.key === key);
export const templatesForDay = (day: number) => TEMPLATES.filter((t) => t.day === day);

/** Troca {nome}, {negocio}... por {{1}}, {{2}}... na ordem em que aparecem (formato da Meta). */
export function toMetaBody(body: string): { text: string; vars: VarName[] } {
  const vars: VarName[] = [];
  const text = body.replace(/\{(\w+)\}/g, (_, name: string) => {
    vars.push(name as VarName);
    return `{{${vars.length}}}`;
  });
  return { text, vars };
}

/** Preenche o texto com os valores (para mostrar no chat). */
export function fillBody(body: string, values: Partial<Record<VarName, string>>): string {
  return body.replace(/\{(\w+)\}/g, (m, name: string) => values[name as VarName] ?? m);
}

/** Confere um texto editado no painel antes de mandar para a Meta. Devolve o erro ou null. */
export function validateBody(body: string): string | null {
  const t = body.trim();
  if (t.length < 20) return "O texto está muito curto.";
  if (t.length > 1000) return "O texto pode ter no máximo 1.000 caracteres.";
  const unknown = [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((n) => !(n in VARS));
  if (unknown.length) return `Variável que não existe: {${unknown[0]}}. Use só ${Object.keys(VARS).map((v) => `{${v}}`).join(", ")}.`;
  if (/\{\{|\}\}/.test(t)) return "Use as variáveis com uma chave só, ex.: {nome}.";
  if (/^\{\w+\}/.test(t)) return "O texto não pode começar com uma variável (regra da Meta).";
  if (/\{\w+\}\s*$/.test(t)) return "O texto não pode terminar com uma variável (regra da Meta).";
  if (/\n{3,}/.test(t)) return "Use no máximo uma linha em branco entre os parágrafos.";
  return null;
}

/** "4 agendamentos" / "1 agendamento". */
export const appointmentsLabel = (n: number) => `${n} ${n === 1 ? "agendamento" : "agendamentos"}`;

// ---------- Telefone (o WhatsApp às vezes manda celular sem o 9) ----------

/** Só dígitos, com 55 e com o 9 do celular (padrão para guardar e comparar). */
export function canonicalPhone(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  // 55 + DDD + 8 dígitos começando com 6-9 = celular antigo sem o 9
  if (d.startsWith("55") && d.length === 12 && /[6-9]/.test(d[4])) d = `${d.slice(0, 4)}9${d.slice(4)}`;
  return d;
}

/** Celular brasileiro válido (DDD + 9 + 8 dígitos). */
export function isBrMobile(raw: string): boolean {
  const d = canonicalPhone(raw);
  return /^55[1-9]{2}9\d{8}$/.test(d);
}

// ---------- Quando mandar ----------

/** Horário educado: 9h às 11h30 e 14h às 17h, de segunda a sábado (horário de Brasília). */
export function inSendWindow(now: Date): boolean {
  const { date, minutes } = nowInTimezone(undefined, now);
  if (weekdayOf(date) === 0) return false;
  return (minutes >= 540 && minutes < 690) || (minutes >= 840 && minutes < 1020);
}

const localDate = (d: Date) => nowInTimezone(undefined, d).date;

/** Dia (data local) em que cada passo vence. Os primeiros contam do cadastro; os outros, do fim do teste. */
export function dueDate(day: FunnelDay, createdAt: Date, trialEndsAt: Date): string {
  const start = localDate(createdAt);
  const end = localDate(trialEndsAt);
  switch (day) {
    case 0: return start;
    case 1: return addDays(start, 1);
    case 3: return addDays(start, 3);
    case 6: return addDays(end, -1);
    case 8: return addDays(end, 1);
    case 15: return addDays(end, 8);
    case 30: return addDays(end, 23);
  }
}

/** Um passo que venceu há mais que isso não é mais enviado (a mensagem perderia o sentido). */
export const STALE_DAYS = 3;
/** Intervalo mínimo entre duas mensagens do funil para a mesma pessoa. */
export const MIN_GAP_HOURS = 20;

export type FunnelCtx = {
  createdAt: Date;
  trialEndsAt: Date;
  subscribed: boolean;
  optedOut: boolean;
  pausedUntil: Date | null;
  onboarded: boolean;
  /** Passos que já têm registro: status e, se pendente, quando pode tentar de novo. */
  sends: { day: number; status: string; sentAt: Date | null; nextAttemptAt: Date | null }[];
  enabledDays: number[];
  now: Date;
};

export type FunnelDecision = { send: FunnelDay | null; skip: FunnelDay[]; reason?: string };

/**
 * Decide qual passo mandar agora (no máximo um) e quais pular de vez.
 * Só manda o passo mais recente que venceu; os anteriores que ficaram para trás são pulados.
 */
export function decideFunnel(c: FunnelCtx): FunnelDecision {
  if (c.optedOut) return { send: null, skip: [], reason: "saiu do funil" };
  if (c.subscribed) return { send: null, skip: [], reason: "assinou" };
  const today = localDate(c.now);
  const byDay = new Map(c.sends.map((s) => [s.day, s]));
  const open = FUNNEL_DAYS.filter((d) => {
    const s = byDay.get(d);
    if (!s) return dueDate(d, c.createdAt, c.trialEndsAt) <= today;
    return s.status === "PENDING" && dueDate(d, c.createdAt, c.trialEndsAt) <= today;
  });
  if (!open.length) return { send: null, skip: [] };

  const latest = open[open.length - 1];
  const skip: FunnelDay[] = open.slice(0, -1).filter((d) => !byDay.has(d) || byDay.get(d)!.status === "PENDING");
  const latestDue = dueDate(latest, c.createdAt, c.trialEndsAt);
  const notWanted = !c.enabledDays.includes(latest) || (latest === 1 && c.onboarded);
  if (notWanted || latestDue < addDays(today, -STALE_DAYS)) return { send: null, skip: [...skip, latest], reason: "pulado" };

  const pending = byDay.get(latest);
  if (pending?.nextAttemptAt && pending.nextAttemptAt > c.now) return { send: null, skip, reason: "aguardando nova tentativa" };
  if (c.pausedUntil && c.pausedUntil > c.now) return { send: null, skip, reason: "pausado (respondeu)" };
  const lastSent = Math.max(0, ...c.sends.filter((s) => s.sentAt).map((s) => s.sentAt!.getTime()));
  if (lastSent && c.now.getTime() - lastSent < MIN_GAP_HOURS * 3_600_000) return { send: null, skip, reason: "mensagem recente" };
  return { send: latest, skip };
}

/** Respostas que tiram a pessoa do funil. */
export function isStopReply(text: string): boolean {
  const t = text.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return t === STOP_BUTTON.toLowerCase() || ["parar", "pare", "sair", "stop", "cancelar mensagens", "nao quero mais"].includes(t);
}
