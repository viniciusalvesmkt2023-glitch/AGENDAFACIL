import "../whatsapp-admin.css";
import Link from "next/link";
import { Check, ChevronLeft, RotateCcw, Search, User } from "lucide-react";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { formatPhone } from "@/lib/format";
import { getAccessState } from "@/lib/subscription";
import { windowOpen } from "@/lib/funnel";
import { markCloudRead, waCloudConfigured } from "@/lib/wa-cloud";
import { templateDef } from "@/lib/funnel-rules";
import { answeredOpenIds, listQuickReplies } from "@/lib/wa-chat";
import { matchesPlanFilter, planLabel } from "@/lib/wa-plan";
import { WaBubble } from "../wa-bubble";
import { MenuToggle } from "../shell";
import { setConversationState } from "./actions";
import { AutoRefresh, Composer, ScrollBottom } from "./composer";
import { CloseAnswered } from "./close-answered";

export const metadata = { title: "Conversas · Admin HoraBoa" };

type Props = { searchParams: Promise<{ c?: string; t?: string; f?: string; q?: string; i?: string }> };

const TZ = "America/Sao_Paulo";
const COLORS = ["ad-g-brand", "ad-g-purple", "ad-g-blue", "ad-g-teal", "ad-g-amber", "ad-g-green"];
const colorFor = (id: string) => COLORS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];
const timeFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const dayFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ });
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

const TABS = [
  { key: "open", state: "OPEN", label: "Abertos" },
  { key: "new", state: "NEW", label: "Não lidas" },
  { key: "done", state: "RESOLVED", label: "Resolvidas" },
] as const;
const FILTERS = [
  { key: "all", label: "Todos" },
  { key: "trial", label: "Em teste" },
  { key: "active", label: "Assinantes" },
  { key: "ended", label: "Encerrados" },
  { key: "none", label: "Sem conta" },
];
const EMPTY: Record<string, [string, string]> = {
  open: ["Nenhuma conversa aberta", "Aceite as conversas em Não lidas para elas aparecerem aqui."],
  new: ["Nenhuma conversa nova", "Quem mandar mensagem para o número da HoraBoa aparece aqui para você aceitar."],
  done: ["Nada resolvido ainda", "Ao tocar em Resolver, a conversa vem para cá."],
};

function shortWhen(d: Date) {
  if (dayKey(d) === dayKey(new Date())) return timeFmt.format(d);
  if (dayKey(d) === dayKey(new Date(Date.now() - 86_400_000))) return "Ontem";
  return dayFmt.format(d);
}
function dayLabel(key: string) {
  if (key === dayKey(new Date())) return "Hoje";
  if (key === dayKey(new Date(Date.now() - 86_400_000))) return "Ontem";
  const [y, m, d] = key.split("-");
  return `${d}/${m}/${y}`;
}
const firstName = (s: string | null | undefined) => (s ?? "").trim().split(/\s+/)[0] ?? "";

/** Central de atendimento no WhatsApp da HoraBoa: Abertos, Não lidas (aceitar) e Resolvidas (reabrir). */
export default async function ConversationsPage({ searchParams }: Props) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = TABS.find((x) => x.key === sp.t) ?? TABS[0];
  const filter = FILTERS.some((x) => x.key === sp.f) ? (sp.f as string) : "all";
  const search = (sp.q ?? "").trim();
  const digits = search.replace(/\D/g, "");
  const showInfo = sp.i === "1";

  const userSelect = {
    select: {
      id: true,
      name: true,
      funnelOptOutAt: true,
      funnelPausedUntil: true,
      business: { select: { id: true, name: true, subscriptionStatus: true, trialEndsAt: true, currentPeriodEnd: true, createdAt: true, onboardedAt: true } },
    },
  };
  const [rows, counts, answered] = await Promise.all([
    db.waConversation.findMany({
      where: search
        ? {
            // Busca procura em todas as conversas (inclusive as que ainda não responderam)
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : []),
              { user: { name: { contains: search, mode: "insensitive" } } },
              { user: { business: { name: { contains: search, mode: "insensitive" } } } },
            ],
          }
        : { state: tab.state },
      orderBy: { lastMessageAt: "desc" },
      take: 200,
      include: {
        user: userSelect,
        // última mensagem (para mostrar "Você:" quando foi a HoraBoa quem escreveu por último)
        messages: { where: { kind: { not: "SYSTEM" } }, orderBy: { createdAt: "desc" }, take: 1, select: { direction: true } },
      },
    }),
    db.waConversation.groupBy({ by: ["state"], _count: true }),
    tab.key === "open" && !search ? answeredOpenIds() : Promise.resolve([] as string[]),
  ]);
  const count = (state: string) => counts.find((x) => x.state === state)?._count ?? 0;
  const now = new Date();
  const convs = rows
    .map((x) => ({ ...x, plan: planLabel(x.user?.business, now) }))
    .filter((x) => matchesPlanFilter(x.plan.cat, filter));

  const selected = (sp.c && convs.find((x) => x.id === sp.c)) || (sp.c ? null : convs[0]);
  const conv = selected
    ? await db.waConversation.findUnique({
        where: { id: selected.id },
        include: { user: userSelect, messages: { orderBy: { createdAt: "desc" }, take: 200 } },
      })
    : null;

  // Abriu a conversa (já aceita): zera as não lidas e marca como lida no WhatsApp da pessoa
  if (conv && conv.state === "OPEN" && conv.unread > 0) {
    await db.waConversation.update({ where: { id: conv.id }, data: { unread: 0 } });
    const lastIn = conv.messages.find((m) => m.direction === "IN" && m.waId);
    if (lastIn?.waId && waCloudConfigured()) markCloudRead(lastIn.waId).catch(() => null);
  }
  const msgs = conv ? [...conv.messages].reverse() : [];
  const open = conv ? windowOpen(conv.lastInboundAt) : false;
  const hoursLeft = conv?.lastInboundAt ? Math.max(1, Math.floor((conv.lastInboundAt.getTime() + 86_400_000 - Date.now()) / 3_600_000)) : 0;
  const quickReplies = conv?.state === "OPEN" ? await listQuickReplies() : [];
  const href = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { t: tab.key !== "open" ? tab.key : undefined, f: filter !== "all" ? filter : undefined, q: search || undefined, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    const s = p.toString();
    return `/admin/conversas${s ? `?${s}` : ""}`;
  };

  // Ficha do dono (abre pelo ícone de pessoa)
  const u = conv?.user;
  const b = u?.business;
  const plan = conv ? planLabel(b, now) : null;
  const [appointments] = b && showInfo ? await Promise.all([db.appointment.count({ where: { businessId: b.id, status: { not: "CANCELED" } } })]) : [0];
  const access = b ? getAccessState(b) : null;
  const paid = b ? b.subscriptionStatus === "ACTIVE" || access?.kind === "active" : false;
  const funnelText = !u
    ? "Este número não está ligado a nenhuma conta."
    : u.funnelOptOutAt
      ? `Saiu do funil em ${dayFmt.format(u.funnelOptOutAt)}. Não recebe mais mensagens automáticas.`
      : paid
        ? "Assinou: o funil foi encerrado."
        : u.funnelPausedUntil && u.funnelPausedUntil > now
          ? `Pausado até ${dayFmt.format(u.funnelPausedUntil)} porque respondeu.`
          : "Ativo: recebendo as mensagens do teste grátis.";
  const title = (x: { name: string | null; phone: string; user: { name: string } | null }) => x.user?.name ?? x.name ?? formatPhone(x.phone);
  const initial = (s: string) => (/^[\d(+]/.test(s) ? "?" : s.charAt(0).toUpperCase());

  let lastDay = "";
  return (
    <section className="ad-view on wc-central">
      <AutoRefresh />
      <div className="wc-top">
        <MenuToggle />
        <div>
          <h1>Conversas</h1>
          <p>Central de atendimento no WhatsApp da HoraBoa</p>
        </div>
      </div>

      <div className={`wc-inbox ${sp.c && conv && plan ? "open" : ""} ${showInfo && conv ? "with-info" : ""}`}>
        <aside className="ad-card wc-list">
          <div className="wc-srow">
            <form className="wc-search" action="/admin/conversas">
              <Search />
              {tab.key !== "open" && <input type="hidden" name="t" value={tab.key} />}
              {filter !== "all" && <input type="hidden" name="f" value={filter} />}
              <input name="q" defaultValue={search} placeholder="Buscar nome, negócio ou número" aria-label="Buscar conversa" />
            </form>
            {answered.length > 0 && <CloseAnswered count={answered.length} waiting={count("OPEN") - answered.length} />}
          </div>
          <div className="wc-tabs" role="tablist">
            {TABS.map((x) => (
              <Link key={x.key} role="tab" aria-selected={x.key === tab.key && !search} className={`${x.key === tab.key && !search ? "on" : ""} ${x.key === "new" ? "is-new" : ""}`} href={href({ t: x.key === "open" ? undefined : x.key, q: undefined, c: undefined })}>
                {x.label} <small>{count(x.state)}</small>
              </Link>
            ))}
          </div>
          <div className="wc-filters">
            {FILTERS.map((x) => (
              <Link key={x.key} className={x.key === filter ? "on" : ""} href={href({ f: x.key === "all" ? undefined : x.key, c: undefined })}>
                {x.label}
              </Link>
            ))}
          </div>
          <div className="wc-convs">
            {convs.length === 0 && (
              <div className="wc-empty">
                <b>{search ? "Nada encontrado" : EMPTY[tab.key][0]}</b>
                {search ? "Tente outro nome ou número." : EMPTY[tab.key][1]}
              </div>
            )}
            {convs.map((x) => (
              <Link key={x.id} href={href({ c: x.id, i: showInfo ? "1" : undefined })} className={`wc-cv ${x.id === conv?.id ? "on" : ""} ${x.unread ? "unread" : ""}`} data-testid="conv">
                <span className={`wc-av ${colorFor(x.id)}`}>{initial(title(x))}</span>
                <span className="wc-t">
                  <b className="wc-nm">
                    <span>{x.user ? firstName(x.user.name) : title(x)}</span>
                    <span className={`wc-plan ${x.plan.cat}`}>{x.plan.label}</span>
                  </b>
                  <small>{x.messages[0]?.direction === "OUT" && <em className="wc-you">Você: </em>}{x.user?.business ? `${x.user.business.name} · ` : ""}{x.lastPreview ?? ""}</small>
                </span>
                <span className="wc-m">
                  {shortWhen(x.lastMessageAt)}
                  {x.unread > 0 && <i>{x.unread}</i>}
                </span>
              </Link>
            ))}
          </div>
        </aside>

        {conv && plan ? (
          <>
            <section className="ad-card wc-chat" data-testid="chat">
              <div className="wc-hd">
                <Link className="wc-back" href={href({ c: undefined })} aria-label="Voltar para a lista"><ChevronLeft /></Link>
                <span className={`wc-av ${colorFor(conv.id)}`} style={{ width: 40, height: 40, fontSize: 15 }}>{initial(title(conv))}</span>
                <span className="wc-t">
                  <b className="wc-nm">
                    <span>{title(conv)}</span> <span className={`wc-plan ${plan.cat}`}>{plan.label}</span>
                  </b>
                  <span className="wc-sub">
                    <span className="wc-ph">{formatPhone(conv.phone)}</span>
                    {b && <span className="wc-biz">· {b.name}</span>}
                    {conv.state !== "RESOLVED" && (
                      <span className={`wc-win ${open ? "" : "closed"}`} data-testid="window" title={open ? `Dá para responder por mais ${hoursLeft}h` : "Passaram 24h: só mensagem pronta"}>
                        <i />
                        <span className="wc-long">{open ? `Responder por ${hoursLeft}h` : "Só mensagem pronta"}</span>
                        <span className="wc-short">{open ? `${hoursLeft}h` : "24h"}</span>
                      </span>
                    )}
                  </span>
                </span>
                <Link
                  href={href({ c: conv.id, i: showInfo ? undefined : "1" })}
                  className={`wc-hbtn icon ${showInfo ? "on" : ""}`}
                  aria-label={showInfo ? "Fechar dados do cliente" : "Ver dados do cliente"}
                  title="Dados do cliente"
                  data-testid="toggle-info"
                >
                  <User />
                </Link>
                {conv.state === "OPEN" && (
                  <form action={setConversationState}>
                    <input type="hidden" name="id" value={conv.id} />
                    <input type="hidden" name="to" value="RESOLVED" />
                    <button className="wc-hbtn wc-resolve-btn" aria-label="Resolver" title="Resolver"><Check /> <span className="wc-lbl">Resolver</span></button>
                  </form>
                )}
                {conv.state === "RESOLVED" && <span className="wc-hbtn done" title="Resolvida"><Check /> <span className="wc-lbl">Resolvida</span></span>}
              </div>
              <div className="wc-msgs wc-wall" id="wc-msgs">
                {msgs.map((m) => {
                  const k = dayKey(m.createdAt);
                  const showDay = k !== lastDay;
                  lastDay = k;
                  const day = showDay ? <span className="wc-day">{dayLabel(k)}</span> : null;
                  if (m.kind === "SYSTEM") return <div key={m.id} style={{ display: "contents" }}>{day}<span className="wc-sys">{m.body}</span></div>;
                  const tick = m.direction === "OUT" ? (m.status === "READ" || m.status === "DELIVERED" ? " ✓✓" : " ✓") : "";
                  const tag = m.funnelDay !== null && m.funnelDay !== undefined ? `Dia ${m.funnelDay} · ${templateDef(m.templateKey ?? "")?.label ?? ""}` : m.kind === "TEMPLATE" ? "Mensagem pronta" : undefined;
                  return (
                    <div key={m.id} style={{ display: "contents" }}>
                      {day}
                      <WaBubble
                        body={m.body}
                        out={m.direction === "OUT"}
                        time={`${timeFmt.format(m.createdAt)}${tick}`}
                        read={m.status === "READ"}
                        tag={tag}
                        buttons={Array.isArray(m.buttons) ? (m.buttons as string[]) : undefined}
                        failed={m.status === "FAILED"}
                        error={m.status === "FAILED" ? m.error : null}
                        media={m.mediaKind ? { id: m.id, kind: m.mediaKind, status: m.mediaStatus, mime: m.mediaMime, name: m.mediaName, size: m.mediaSize, voice: m.mediaVoice } : null}
                      />
                    </div>
                  );
                })}
                <ScrollBottom dep={`${conv.id}:${msgs.length}`} />
              </div>
              {conv.state === "NEW" || conv.state === "SILENT" ? (
                <form action={setConversationState} className="wc-footbar">
                  <input type="hidden" name="id" value={conv.id} />
                  <input type="hidden" name="to" value="OPEN" />
                  {showInfo && <input type="hidden" name="i" value="1" />}
                  <span>{conv.state === "NEW" ? "Nova conversa. Aceite para começar o atendimento." : "Esta pessoa ainda não respondeu. Abra a conversa para escrever."}</span>
                  <button className="wc-big ad-g-wa">{conv.state === "NEW" ? "Aceitar conversa" : "Abrir conversa"}</button>
                </form>
              ) : conv.state === "RESOLVED" ? (
                <form action={setConversationState} className="wc-footbar">
                  <input type="hidden" name="id" value={conv.id} />
                  <input type="hidden" name="to" value="OPEN" />
                  {showInfo && <input type="hidden" name="i" value="1" />}
                  <span>Conversa resolvida.</span>
                  <button className="wc-big ad-g-brand"><RotateCcw /> Reabrir conversa</button>
                </form>
              ) : (
                <Composer
                  id={conv.id}
                  open={open}
                  linked={!!u}
                  quickReplies={quickReplies.map((q) => ({ id: q.id, title: q.title, body: q.body, fileName: q.fileName }))}
                  firstName={firstName(u?.name ?? conv.name)}
                />
              )}
            </section>

            {showInfo && <Link className="wc-shade" href={href({ c: conv.id })} aria-label="Fechar dados do cliente" scroll={false} />}
            {showInfo && (
              <aside className="ad-card wc-side" data-testid="client-info">
                <Link className="wc-x" href={href({ c: conv.id })} aria-label="Fechar dados do cliente">✕</Link>
                <div className="wc-who">
                  <span className={`wc-av ${colorFor(conv.id)}`}>{initial(b?.name ?? title(conv))}</span>
                  <b>{b?.name ?? conv.name ?? "Número sem conta"}</b>
                  <small>{u ? `${u.name} · ` : ""}{formatPhone(conv.phone)}</small>
                  <div style={{ marginTop: 8 }}><span className={`wc-plan ${plan.cat}`}>{plan.label}</span></div>
                </div>
                {b && (
                  <div className="wc-kv">
                    <div><span>Agendamentos</span><b>{appointments}</b></div>
                    <div><span>Configuração</span><b>{b.onboardedAt ? "Completa" : "Pela metade"}</b></div>
                    <div><span>Cadastro</span><b>{dayFmt.format(b.createdAt)}</b></div>
                  </div>
                )}
                <div className="wc-fstate"><b>🎯 Funil</b>{funnelText}</div>
                {b && <Link className="wc-sbtn" href={`/admin/clientes/${b.id}`}><User /> Abrir ficha do cliente</Link>}
              </aside>
            )}
          </>
        ) : (
          <section className="ad-card wc-chat">
            <div className="wc-empty" style={{ margin: "auto" }}>
              <b>Nenhuma conversa selecionada</b>
              Escolha uma conversa na lista.
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
