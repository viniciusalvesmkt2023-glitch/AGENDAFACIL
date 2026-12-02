// Regras do funil de vendas pelo WhatsApp oficial da HoraBoa (funções puras, testadas).
import { addDays, localToUtc, nowInTimezone, weekdayOf } from "./time";
import { monthlyEquivalentCents, PLANS, type PlanId } from "./plans";

/** Passos por data: 0, 1, 3 e 6 contam do cadastro; 7, 9, 16 e 30 contam do fim do teste (dia 7). */
export const FUNNEL_DAYS = [0, 1, 3, 6, 7, 9, 16, 30] as const;
export type FunnelDay = (typeof FUNNEL_DAYS)[number];
/** Passo por acontecimento: sai na hora em que chega o 1º agendamento pelo link (guardado como "dia" 50). */
export const FIRST_BOOKING_DAY = 50;
export type StepDay = FunnelDay | typeof FIRST_BOOKING_DAY;
export const ALL_STEPS: StepDay[] = [0, FIRST_BOOKING_DAY, 1, 3, 6, 7, 9, 16, 30];
export const stepLabel = (day: number) => (day === FIRST_BOOKING_DAY ? "Na hora" : `Dia ${day}`);

/** Oferta de volta (dia 9): 1º mês do plano mensal com desconto, até o fim do dia 16. */
export const PROMO_PRICE_CENTS = 990;
export const PROMO_DAYS = 7;
/** Fim da oferta: meia-noite do dia seguinte ao dia 16 (fim do teste + 9 dias). */
export function promoEndsFor(trialEndsAt: Date): Date {
  return localToUtc(addDays(localDate(trialEndsAt), 10), 0);
}
/** Preço aproximado de uma mensagem de marketing no Brasil (para o custo no painel). */
export const MARKETING_MSG_CENTS = 32;

/** Variáveis que podem aparecer nos textos. */
export const VARS = {
  nome: "primeiro nome do dono",
  negocio: "nome do estabelecimento",
  n: 'agendamentos recebidos (ex.: "4 agendamentos")',
  falta: 'o que falta configurar (ex.: "cadastrar seus serviços")',
  data: "até quando vale a oferta (ex.: 08/12)",
  clientes: 'clientes diferentes que agendaram (ex.: "4 clientes")',
  valor: 'soma dos agendamentos (ex.: "R$ 230,00")',
  cliente: "primeiro nome de quem agendou",
  quando: 'dia e hora do agendamento (ex.: "sábado às 10:00")',
} as const;
export type VarName = keyof typeof VARS;

/** Para onde levam os botões de link (passam por /f/<token> para contar o clique). */
export const LINK_TARGETS = {
  painel: "/painel",
  configurar: "/comecar",
  planos: "/painel/assinatura#planos",
  aulas: "/painel/suporte#aulas",
} as const;
export type LinkTarget = keyof typeof LINK_TARGETS;

export type TemplateDef = {
  key: string;
  day: StepDay | null; // null = não faz parte do funil (ex.: retomar conversa)
  label: string;
  variant?: string; // quando o passo tem 2 textos
  body: string;
  link?: { text: string; target: LinkTarget };
  /** Segundo botão de link (a Meta aceita no máximo 2). */
  link2?: { text: string; target: LinkTarget };
  quick: string[];
  example: Record<string, string>;
};

const EX = {
  nome: "Rafael", negocio: "Barbearia do Rafa", n: "4 agendamentos", falta: "cadastrar seus serviços", data: "08/12",
  clientes: "3 clientes", valor: "R$ 180,00", cliente: "Carlos", quando: "sábado às 10:00",
};

/** Botões do dia 7: ao tocar, a HoraBoa responde na hora com o link do plano escolhido. */
const money = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;
export const PLAN_BUTTONS: { text: string; plan: PlanId; slug: string }[] = [
  { text: `Mensal · ${money(PLANS.MONTHLY.priceCents)}`, plan: "MONTHLY", slug: "mensal" },
  { text: `Semestral · ${money(monthlyEquivalentCents(PLANS.SEMIANNUAL))}/mês`, plan: "SEMIANNUAL", slug: "semestral" },
  { text: `Anual · ${money(monthlyEquivalentCents(PLANS.ANNUAL))}/mês`, plan: "ANNUAL", slug: "anual" },
];
/** Qual plano a pessoa escolheu tocando no botão (ou null). */
export function planFromButton(text: string): (typeof PLAN_BUTTONS)[number] | null {
  const t = text.trim().toLowerCase();
  return PLAN_BUTTONS.find((p) => p.text.toLowerCase() === t) ?? null;
}

// Botão das primeiras versões aprovadas (não vai mais nas mensagens novas, para ninguém sair por um toque sem querer).
// Continua valendo: quem tocar nele numa mensagem antiga, ou escrever "parar", sai do funil.
export const STOP_BUTTON = "Parar mensagens";

export const TEMPLATES: TemplateDef[] = [
  {
    key: "d0", day: 0, label: "Boas-vindas", link: { text: "Abrir meu painel", target: "painel" }, link2: { text: "Ver as aulas", target: "aulas" }, quick: [], example: EX,
    body: "Oi, {nome}! Que bom ter a {negocio} na HoraBoa 🧡 Estamos aqui para te ajudar a deixar tudo pronto. Qualquer dúvida, é só responder esta mensagem.",
  },
  {
    key: "primeiro", day: FIRST_BOOKING_DAY, label: "Primeiro agendamento", link: { text: "Ver na agenda", target: "painel" }, quick: [], example: EX,
    body: "Oi, {nome}! A {negocio} acabou de receber o primeiro agendamento pelo link: {cliente}, {quando} 🎉 É assim que vai ser daqui pra frente!",
  },
  {
    key: "d1", day: 1, label: "Ajuda na configuração", link: { text: "Continuar configuração", target: "configurar" }, quick: ["Quero ajuda"], example: EX,
    body: "Oi, {nome}! Falta pouco para a agenda da {negocio} ficar pronta: {falta}. Se travou em alguma parte, me chama aqui 🙂",
  },
  {
    key: "d3_bom", day: 3, label: "Como está sendo?", variant: "3 ou mais agendamentos", link: { text: "Abrir meu painel", target: "painel" }, quick: [], example: EX,
    body: "Oi, {nome}! Olha só: em 3 dias a {negocio} recebeu {n} de {clientes}, somando {valor} na agenda 🎉 Parabéns, e isso é só o começo!",
  },
  {
    key: "d3_com", day: 3, label: "Como está sendo?", variant: "1 ou 2 agendamentos", link: { text: "Abrir meu painel", target: "painel" }, quick: [], example: EX,
    body: "Oi, {nome}! A {negocio} já recebeu {n} pelo link, parabéns pelo começo 👏 Dica: coloque o link na bio do Instagram, é onde os clientes mais clicam.",
  },
  {
    key: "d3_sem", day: 3, label: "Como está sendo?", variant: "Nenhum agendamento", link: { text: "Abrir meu painel", target: "painel" }, link2: { text: "Ver as aulas", target: "aulas" }, quick: [], example: EX,
    body: "Oi, {nome}! A agenda da {negocio} já está no ar 😊 Dica que funciona: coloque o link na bio do Instagram e no status do WhatsApp. É onde os clientes mais clicam.",
  },
  {
    key: "d6_com", day: 6, label: "Teste termina amanhã", variant: "Já teve agendamento", link: { text: "Ver planos", target: "planos" }, quick: ["Tenho uma dúvida"], example: EX,
    body: "Oi, {nome}! Seu teste termina amanhã. Em 6 dias a {negocio} recebeu {n}, somando {valor} na agenda 🎉 Para continuar, os planos começam em R$ 27,90 por mês.",
  },
  {
    key: "d6_sem", day: 6, label: "Teste termina amanhã", variant: "Ainda sem agendamento", link: { text: "Ver planos", target: "planos" }, quick: ["Tenho uma dúvida"], example: EX,
    body: "Oi, {nome}! Seu teste grátis termina amanhã. Se não deu tempo de testar a agenda da {negocio}, me responde aqui que eu te ajudo 🙂",
  },
  {
    key: "d7", day: 7, label: "O teste terminou", quick: PLAN_BUTTONS.map((p) => p.text), example: EX,
    body: "Oi, {nome}! Seu teste grátis terminou. Para a agenda da {negocio} continuar recebendo agendamentos, é só escolher seu plano 👇",
  },
  {
    key: "d9", day: 9, label: "Oferta de volta", link: { text: "Quero voltar", target: "planos" }, quick: [], example: EX,
    body: "Oi, {nome}! Os dados da {negocio} continuam guardados. Para você voltar, preparei o primeiro mês por R$ 9,90, válido até {data} 💈",
  },
  {
    key: "d16", day: 16, label: "Último dia da oferta", link: { text: "Quero aproveitar", target: "planos" }, quick: [], example: EX,
    body: "Oi, {nome}! Hoje é o último dia do primeiro mês por R$ 9,90 para a {negocio} voltar 💈 Amanhã volta ao preço normal. Quer aproveitar?",
  },
  {
    key: "d30", day: 30, label: "Despedida", quick: ["O preço", "Faltou alguma função", "Não tive tempo"], example: EX,
    body: "Oi, {nome}! Essa é minha última mensagem, prometo 🙂 A conta da {negocio} continua guardada. Me conta: o que faltou para você continuar?",
  },
  {
    key: "retomar", day: null, label: "Retomar conversa", quick: [], example: EX,
    body: "Oi, {nome}! Aqui é da HoraBoa. Vi sua mensagem e quero te ajudar.\nPode me responder por aqui quando puder 🙂",
  },
];

/** Quantos botões de link o modelo tem (cada um recebe o seu código de rastreio). */
export const linkCount = (def: TemplateDef) => (def.link ? 1 : 0) + (def.link2 ? 1 : 0);
/** Texto do dia 3 conforme os agendamentos recebidos. */
export const day3Key = (n: number) => (n >= 3 ? "d3_bom" : n >= 1 ? "d3_com" : "d3_sem");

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
    case 7: return end;
    case 9: return addDays(end, 2);
    case 16: return addDays(end, 9);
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
    if (s && s.status !== "PENDING") return false;
    // "O teste terminou" só depois que o teste terminou de verdade (na hora do cadastro, 7 dias depois)
    if (d === 7 && c.now < c.trialEndsAt) return false;
    return dueDate(d, c.createdAt, c.trialEndsAt) <= today;
  });
  if (!open.length) return { send: null, skip: [] };

  const latest = open[open.length - 1];
  const skip: FunnelDay[] = open.slice(0, -1).filter((d) => !byDay.has(d) || byDay.get(d)!.status === "PENDING");
  const latestDue = dueDate(latest, c.createdAt, c.trialEndsAt);
  const notWanted =
    !c.enabledDays.includes(latest) ||
    (latest === 1 && c.onboarded) ||
    // "Último dia da oferta": só se a oferta (dia 9) foi enviada, e só no próprio dia
    (latest === 16 && (byDay.get(9)?.status !== "SENT" || latestDue < today));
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
