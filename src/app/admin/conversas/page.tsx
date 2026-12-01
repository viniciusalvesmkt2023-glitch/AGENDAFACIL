import "../whatsapp-admin.css";
import Link from "next/link";
import { ChevronLeft, Check, MessageCircle, Search, User } from "lucide-react";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { formatPhone } from "@/lib/format";
import { getAccessState } from "@/lib/subscription";
import { windowOpen } from "@/lib/funnel";
import { waCloudConfigured, markCloudRead } from "@/lib/wa-cloud";
import { templateDef } from "@/lib/funnel-rules";
import { WaBubble } from "../wa-bubble";
import { toggleResolved } from "./actions";
import { AutoRefresh, Composer, ScrollBottom } from "./composer";
import { listQuickReplies } from "@/lib/wa-chat";

export const metadata = { title: "Conversas · Admin HoraBoa" };

type Props = { searchParams: Promise<{ c?: string; f?: string; q?: string }> };

const TZ = "America/Sao_Paulo";
const COLORS = ["ad-g-brand", "ad-g-purple", "ad-g-blue", "ad-g-teal", "ad-g-amber", "ad-g-green"];
const colorFor = (id: string) => COLORS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];
const timeFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const dayFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ });
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

function shortWhen(d: Date) {
  const today = dayKey(new Date());
  if (dayKey(d) === today) return timeFmt.format(d);
  const y = new Date(Date.now() - 86_400_000);
  if (dayKey(d) === dayKey(y)) return "Ontem";
  return dayFmt.format(d);
}
function dayLabel(key: string) {
  if (key === dayKey(new Date())) return "Hoje";
  if (key === dayKey(new Date(Date.now() - 86_400_000))) return "Ontem";
  const [y, m, d] = key.split("-");
  return `${d}/${m}/${y}`;
}

/** Conversas do WhatsApp oficial da HoraBoa (respostas dos donos ao funil e atendimento). */
export default async function ConversationsPage({ searchParams }: Props) {
  await requireAdmin();
  const { c, f = "all", q = "" } = await searchParams;
  const search = q.trim();
  const digits = search.replace(/\D/g, "");
  const where = {
    ...(f === "unread" ? { unread: { gt: 0 } } : f === "done" ? { resolvedAt: { not: null } } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : []),
            { user: { name: { contains: search, mode: "insensitive" as const } } },
            { user: { business: { name: { contains: search, mode: "insensitive" as const } } } },
          ],
        }
      : {}),
  };
  const [convs, counts] = await Promise.all([
    db.waConversation.findMany({
      where,
      orderBy: { lastMessageAt: "desc" },
      take: 100,
      include: { user: { select: { id: true, name: true, business: { select: { name: true } } } } },
    }),
    Promise.all([db.waConversation.count(), db.waConversation.count({ where: { unread: { gt: 0 } } }), db.waConversation.count({ where: { resolvedAt: { not: null } } })]),
  ]);
  const selectedId = c ?? convs[0]?.id;
  const conv = selectedId
    ? await db.waConversation.findUnique({
        where: { id: selectedId },
        include: {
          user: { include: { business: true, funnelSends: { where: { status: "SENT" }, orderBy: { sentAt: "desc" }, take: 1 } } },
          messages: { orderBy: { createdAt: "desc" }, take: 200 },
        },
      })
    : null;

  // Abriu a conversa: zera as não lidas e marca como lida no WhatsApp da pessoa
  if (conv && conv.unread > 0) {
    await db.waConversation.update({ where: { id: conv.id }, data: { unread: 0 } });
    const lastIn = conv.messages.find((m) => m.direction === "IN" && m.waId);
    if (lastIn?.waId && waCloudConfigured()) markCloudRead(lastIn.waId).catch(() => null);
  }
  const msgs = conv ? [...conv.messages].reverse() : [];
  const quickReplies = conv ? await listQuickReplies() : [];
  const open = conv ? windowOpen(conv.lastInboundAt) : false;
  const hoursLeft = conv?.lastInboundAt ? Math.max(1, Math.floor((conv.lastInboundAt.getTime() + 86_400_000 - Date.now()) / 3_600_000)) : 0;
  const href = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { f: f !== "all" ? f : undefined, q: search || undefined, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    const s = p.toString();
    return `/admin/conversas${s ? `?${s}` : ""}`;
  };

  // Ficha do dono ao lado
  const u = conv?.user;
  const b = u?.business;
  const [appointments, firstPaid] = b
    ? await Promise.all([
        db.appointment.count({ where: { businessId: b.id, status: { not: "CANCELED" } } }),
        db.payment.findFirst({ where: { businessId: b.id, status: "PAID" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
      ])
    : [0, null];
  const access = b ? getAccessState(b) : null;
  const statusPill = !b || !access
    ? null
    : access.kind === "trial"
      ? ["ad-p-trial", `Teste · faltam ${access.daysLeft} ${access.daysLeft === 1 ? "dia" : "dias"}`]
      : access.kind === "active"
        ? ["ad-p-ok", "Assinante"]
        : access.kind === "grace"
          ? ["ad-p-late", "Pagamento atrasado"]
          : ["ad-p-gray", b.subscriptionStatus === "CANCELED" ? "Cancelou" : "Teste encerrado"];
  const lastStep = u?.funnelSends[0];
  const funnelText = !u
    ? "Este número não está ligado a nenhuma conta."
    : u.funnelOptOutAt
      ? `Saiu do funil em ${dayFmt.format(u.funnelOptOutAt)}. Não recebe mais mensagens automáticas.`
      : firstPaid || b?.subscriptionStatus === "ACTIVE"
        ? "Assinou: o funil foi encerrado."
        : u.funnelPausedUntil && u.funnelPausedUntil > new Date()
          ? `Pausado até ${dayFmt.format(u.funnelPausedUntil)} porque respondeu.${lastStep ? ` Última: dia ${lastStep.day}.` : ""}`
          : lastStep
            ? `Ativo. Última mensagem: dia ${lastStep.day} (${templateDef(lastStep.templateKey)?.label ?? ""}).`
            : "Ativo. Ainda não recebeu mensagens do funil.";

  let lastDay = "";
  return (
    <section className="ad-view on">
      <AutoRefresh />
      <div className="ad-top">
        <div>
          <h1>Conversas</h1>
          <p>Respostas dos donos no WhatsApp da HoraBoa</p>
        </div>
        <div className={`wc-num ${waCloudConfigured() ? "" : "off"}`}>
          <span className="ad-ic ad-g-wa"><MessageCircle /></span>
          <span>
            <b>WhatsApp HoraBoa</b>
            <small>{waCloudConfigured() ? "Conectado · API oficial" : "Ainda não configurado (veja a aba Funil)"}</small>
          </span>
        </div>
      </div>

      <div className={`wc-inbox ${c ? "open" : ""}`}>
        <aside className="ad-card wc-list">
          <form className="wc-search" action="/admin/conversas">
            <Search />
            {f !== "all" && <input type="hidden" name="f" value={f} />}
            <input name="q" defaultValue={search} placeholder="Buscar nome, negócio ou número" aria-label="Buscar conversa" />
          </form>
          <div className="wc-chips">
            <Link className={`wc-chip ${f === "all" ? "on" : ""}`} href={href({ f: undefined })}>Todas <small>{counts[0]}</small></Link>
            <Link className={`wc-chip ${f === "unread" ? "on" : ""}`} href={href({ f: "unread" })}>Não lidas <small>{counts[1]}</small></Link>
            <Link className={`wc-chip ${f === "done" ? "on" : ""}`} href={href({ f: "done" })}>Resolvidas <small>{counts[2]}</small></Link>
          </div>
          <div className="wc-convs">
            {convs.length === 0 && (
              <div className="wc-empty">
                <b>{search || f !== "all" ? "Nenhuma conversa aqui" : "Nenhuma conversa ainda"}</b>
                {search || f !== "all" ? "Tente outro filtro." : "Quando um dono responder uma mensagem do funil, a conversa aparece aqui."}
              </div>
            )}
            {convs.map((x) => {
              const title = x.user?.business.name ?? x.name ?? formatPhone(x.phone);
              return (
                <Link key={x.id} href={href({ c: x.id })} className={`wc-cv ${x.id === conv?.id ? "on" : ""} ${x.unread ? "unread" : ""}`} data-testid="conv">
                  <span className={`wc-av ${colorFor(x.id)}`}>{title.charAt(0).toUpperCase()}</span>
                  <span className="wc-t">
                    <b>{title}</b>
                    <small>{x.lastPreview ?? ""}</small>
                  </span>
                  <span className="wc-m">
                    {shortWhen(x.lastMessageAt)}
                    {x.unread > 0 && <i>{x.unread}</i>}
                  </span>
                </Link>
              );
            })}
          </div>
        </aside>

        {conv ? (
          <>
            <section className="ad-card wc-chat" data-testid="chat">
              <div className="wc-hd">
                <Link className="wc-back" href={href({ c: undefined })} aria-label="Voltar para a lista"><ChevronLeft /></Link>
                <span className={`wc-av ${colorFor(conv.id)}`} style={{ width: 38, height: 38, fontSize: 14 }}>{(b?.name ?? conv.name ?? "?").charAt(0).toUpperCase()}</span>
                <span className="wc-t">
                  <b>{u?.name ?? conv.name ?? formatPhone(conv.phone)}</b>
                  <small>{b ? `${b.name} · ` : ""}{formatPhone(conv.phone)}</small>
                </span>
                <form action={toggleResolved}>
                  <input type="hidden" name="id" value={conv.id} />
                  <button className={`wc-resolve ${conv.resolvedAt ? "done" : ""}`}><Check />{conv.resolvedAt ? "Resolvida" : "Resolver"}</button>
                </form>
              </div>
              <div className="wc-msgs wc-wall" id="wc-msgs">
                {msgs.map((m) => {
                  const k = dayKey(m.createdAt);
                  const showDay = k !== lastDay;
                  lastDay = k;
                  const day = showDay ? <span className="wc-day">{dayLabel(k)}</span> : null;
                  if (m.kind === "SYSTEM") return <div key={m.id} style={{ display: "contents" }}>{day}<span className="wc-sys">{m.body}</span></div>;
                  const tick = m.direction === "OUT" ? (m.status === "READ" ? " ✓✓" : m.status === "DELIVERED" ? " ✓✓" : " ✓") : "";
                  const tag = m.funnelDay !== null && m.funnelDay !== undefined ? `Dia ${m.funnelDay} · ${templateDef(m.templateKey ?? "")?.label ?? ""}` : m.kind === "TEMPLATE" ? "Mensagem pronta" : undefined;
                  return (
                    <div key={m.id} style={{ display: "contents" }}>
                      {day}
                      <WaBubble
                        body={m.body}
                        out={m.direction === "OUT"}
                        time={`${timeFmt.format(m.createdAt)}${tick}`}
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
              <Composer
                id={conv.id}
                open={open}
                hoursLeft={hoursLeft}
                linked={!!u}
                quickReplies={quickReplies.map((q) => ({ id: q.id, title: q.title, body: q.body, fileName: q.fileName }))}
                firstName={(u?.name ?? conv.name ?? "").trim().split(/\s+/)[0] ?? ""}
              />
            </section>

            <aside className="ad-card wc-side">
              <div className="wc-who">
                <span className={`wc-av ${colorFor(conv.id)}`}>{(b?.name ?? conv.name ?? "?").charAt(0).toUpperCase()}</span>
                <b>{b?.name ?? conv.name ?? "Número sem conta"}</b>
                <small>{u ? u.name : formatPhone(conv.phone)}</small>
                {statusPill && <div style={{ marginTop: 8 }}><span className={`ad-pill ${statusPill[0]}`}>{statusPill[1]}</span></div>}
              </div>
              {b && (
                <div className="wc-kv">
                  <div><span>Agendamentos</span><b>{appointments}</b></div>
                  <div><span>Configuração</span><b>{b.onboardedAt ? "Completa" : "Pela metade"}</b></div>
                  <div><span>Cadastro</span><b>{dayFmt.format(b.createdAt)}</b></div>
                  <div><span>WhatsApp</span><b>{formatPhone(conv.phone)}</b></div>
                </div>
              )}
              <div className="wc-fstate"><b>🎯 Funil</b>{funnelText}</div>
              {b && (
                <Link className="wc-sbtn" href={`/admin/clientes/${b.id}`}><User /> Abrir ficha do cliente</Link>
              )}
            </aside>
          </>
        ) : (
          <section className="ad-card wc-chat">
            <div className="wc-empty" style={{ margin: "auto" }}>
              <b>Nenhuma conversa aberta</b>
              As respostas dos donos às mensagens do funil aparecem aqui.
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
