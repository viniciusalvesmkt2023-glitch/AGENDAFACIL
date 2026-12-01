import "../whatsapp-admin.css";
import { Ban, CheckCircle2, Clock, DollarSign, MessageCircle, RefreshCw, RotateCcw, Send, Shield, UserPlus } from "lucide-react";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { PLANS } from "@/lib/plans";
import { ensureFunnelSetup, WEBHOOK_DIAG_KEY, type WebhookDiag } from "@/lib/funnel";
import { getCloudPhoneInfo, listCloudSubscribedApps, waCloudConfigured } from "@/lib/wa-cloud";
import { FUNNEL_DAYS, MARKETING_MSG_CENTS, PROMO_DAYS, PROMO_PRICE_CENTS, templatesForDay, TEMPLATES, VARS } from "@/lib/funnel-rules";
import { nowInTimezone, localToUtc } from "@/lib/time";
import { WaBubble } from "../wa-bubble";
import { refreshStatus, registerNumber, sendTest, submitAll, toggleStep } from "./actions";
import { PendingButton, TemplateEditor } from "./template-editor";

export const metadata = { title: "Funil · Admin HoraBoa" };
// Enviar os modelos para a Meta pode levar alguns segundos
export const maxDuration = 60;

type Props = { searchParams: Promise<{ ok?: string; erro?: string; n?: string; msg?: string }> };

const DAY = 86_400_000;
const DAY_COLOR: Record<number, string> = { 0: "ad-g-brand", 1: "ad-g-blue", 3: "ad-g-purple", 6: "ad-g-green", 8: "ad-g-teal", 15: "ad-g-amber", 30: "ad-g-gray" };
const WHEN: Record<number, string> = {
  0: "Na hora do cadastro · todo mundo",
  1: "Dia seguinte · só quem não terminou a configuração",
  3: "Dia 3 · texto muda se já teve agendamento",
  6: "Véspera do fim do teste · principal venda",
  8: "Dia seguinte ao fim do teste · quem não assinou",
  15: "Uma semana depois · quem não assinou",
  30: "Última mensagem · quem não assinou",
};
const STATUS: Record<string, [string, string]> = {
  APPROVED: ["ad-p-ok", "✓ Aprovada pela Meta"],
  PENDING: ["ad-p-trial", "Em análise na Meta"],
  IN_APPEAL: ["ad-p-trial", "Em recurso na Meta"],
  REJECTED: ["ad-p-off", "Recusada pela Meta"],
  PAUSED: ["ad-p-late", "Pausada pela Meta"],
  DISABLED: ["ad-p-off", "Desativada pela Meta"],
  DRAFT: ["ad-p-gray", "Ainda não enviada"],
  ERROR: ["ad-p-off", "Erro ao enviar"],
};
const MSG: Record<string, string> = {
  enviados: "Modelos enviados para a Meta. A aprovação costuma levar de alguns minutos a algumas horas.",
  sync: "Situação dos modelos atualizada.",
  registrado: "Número registrado na API oficial. Mande uma mensagem de teste para ele.",
  teste: "Mensagem de teste enviada. Veja se chegou no celular e acompanhe em Conversas (os tracinhos mostram se foi entregue e lida).",
};
const ERR: Record<string, string> = {
  config: "O WhatsApp oficial ainda não está configurado. Siga o passo a passo abaixo.",
  envio: "Alguns modelos não foram aceitos pela Meta. Veja o motivo em cada mensagem.",
  sync: "Não foi possível consultar a Meta agora. Tente de novo em alguns minutos.",
  pin: "O PIN precisa ter 6 números.",
  registro: "A Meta não aceitou o registro do número.",
  telefone: "Informe um celular com DDD, ex.: (11) 98765-4321.",
  teste: "A Meta não deixou enviar a mensagem de teste.",
};
const EXAMPLE = TEMPLATES[0].example;

/** Endereço que recebe as mensagens do número (o mais específico vale). */
function webhookTarget(w: { application?: string; whatsapp_business_account?: string; phone_number?: string }) {
  const url = w.phone_number || w.whatsapp_business_account || w.application;
  if (!url) return "✗ Nenhum endereço configurado";
  const ours = url.includes("/api/whatsapp/oficial");
  const where = w.phone_number ? "configurado no número" : w.whatsapp_business_account ? "configurado na conta" : "do app";
  return ours ? `✓ ${url}` : `✗ ${url} (${where}). As mensagens estão indo para outro sistema.`;
}

/** Funil de vendas pelo WhatsApp oficial: passos, textos, situação na Meta e resultados. */
export default async function FunnelPage({ searchParams }: Props) {
  await requireAdmin();
  const { ok, erro, n, msg } = await searchParams;
  await ensureFunnelSetup();
  const now = new Date();
  const since = new Date(now.getTime() - 30 * DAY);
  const todayStart = localToUtc(nowInTimezone().date, 0);

  const [templates, steps, cohort, sends30, sentToday, configured] = await Promise.all([
    db.waTemplate.findMany(),
    db.funnelStep.findMany(),
    db.user.findMany({
      where: { whatsapp: { not: null }, createdAt: { gte: since } },
      select: {
        id: true,
        business: { select: { subscriptionStatus: true, payments: { where: { status: "PAID" }, orderBy: { createdAt: "asc" }, take: 1, select: { createdAt: true, paidAt: true } } } },
        funnelSends: { where: { sentAt: { not: null } }, select: { day: true, sentAt: true } },
        waConversations: { where: { lastInboundAt: { not: null } }, select: { id: true }, take: 1 },
      },
    }),
    db.funnelSend.findMany({ where: { sentAt: { gte: since } }, select: { day: true, readAt: true, clickedAt: true } }),
    db.funnelSend.count({ where: { sentAt: { gte: todayStart } } }),
    Promise.resolve(waCloudConfigured()),
  ]);

  // Diagnóstico da conexão (qual número, app ligado à conta e último aviso da Meta)
  const [phoneInfo, apps, diagRow] = configured
    ? await Promise.all([
        getCloudPhoneInfo().then((r) => ({ ok: true as const, ...r })).catch((e: Error) => ({ ok: false as const, error: e.message })),
        listCloudSubscribedApps().then((r) => ({ ok: true as const, names: r })).catch((e: Error) => ({ ok: false as const, error: e.message })),
        db.siteSetting.findUnique({ where: { key: WEBHOOK_DIAG_KEY } }),
      ])
    : [null, null, null];
  let diag: WebhookDiag | null = null;
  try {
    diag = diagRow ? (JSON.parse(diagRow.value) as WebhookDiag) : null;
  } catch {
    diag = null;
  }
  const when = (iso: string) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(iso));

  const byKey = new Map(templates.map((t) => [t.key, t]));
  const enabled = new Map(steps.map((s) => [s.day, s.enabled]));
  const subscribedUsers = cohort.filter((u) => u.business.payments.length > 0 || u.business.subscriptionStatus === "ACTIVE");
  const replied = cohort.filter((u) => u.waConversations.length > 0).length;
  const cost = sends30.length * MARKETING_MSG_CENTS;

  // Quem assinou: conta para a última mensagem do funil recebida antes de pagar
  const wins: Record<number, number> = {};
  for (const u of subscribedUsers) {
    const paidAt = u.business.payments[0]?.paidAt ?? u.business.payments[0]?.createdAt ?? now;
    const last = u.funnelSends.filter((s) => s.sentAt! <= paidAt).sort((a, b) => b.sentAt!.getTime() - a.sentAt!.getTime())[0];
    if (last) wins[last.day] = (wins[last.day] ?? 0) + 1;
  }
  const stat = (day: number) => {
    const s = sends30.filter((x) => x.day === day);
    return { sent: s.length, read: s.filter((x) => x.readAt).length, clicked: s.filter((x) => x.clickedAt).length, won: wins[day] ?? 0 };
  };
  const totalWins = Object.values(wins).reduce((a, b) => a + b, 0);
  const maxWin = Math.max(1, ...Object.values(wins));
  const pending = templates.filter((t) => t.status === "DRAFT" || t.status === "ERROR").length;
  // Motivo que a Meta deu (aparece no topo, para não ficar escondido dentro de cada mensagem)
  const errorReason = templates.find((t) => t.status === "ERROR" && t.rejectedReason)?.rejectedReason;

  return (
    <section className="ad-view on">
      <div className="ad-top">
        <div>
          <h1>Funil de vendas</h1>
          <p>Mensagens automáticas do teste grátis no WhatsApp da HoraBoa · últimos 30 dias</p>
        </div>
        <div className={`wc-num ${configured ? "" : "off"}`}>
          <span className="ad-ic ad-g-wa"><MessageCircle /></span>
          <span>
            <b>{configured ? "WhatsApp HoraBoa · conectado" : "WhatsApp oficial não configurado"}</b>
            <small>{configured ? `Hoje: ${sentToday} ${sentToday === 1 ? "pessoa chamada" : "pessoas chamadas"} pelo funil` : "As mensagens ficam esperando até configurar"}</small>
          </span>
        </div>
      </div>
      {ok && MSG[ok] && <p className="wc-ok" role="status">✓ {MSG[ok]}{ok === "enviados" && n ? ` (${n})` : ""}</p>}
      {erro && ERR[erro] && (
        <p className="wc-err" role="alert">
          {ERR[erro]}
          {erro === "envio" && n ? ` (${n} com erro)` : ""}
          {erro === "envio" && errorReason ? ` Motivo da Meta: “${errorReason}”` : ""}
          {(erro === "registro" || erro === "teste") && msg ? ` Motivo: “${msg}”` : ""}
        </p>
      )}

      <div className="ad-grid ad-kpis">
        <div className="ad-card ad-kpi wc-kpi"><span className="ad-ic ad-g-blue"><UserPlus /></span><small>Entraram no funil</small><b>{cohort.length}</b><em>todo mundo que criou conta</em></div>
        <div className="ad-card ad-kpi wc-kpi"><span className="ad-ic ad-g-green"><CheckCircle2 /></span><small>Assinaram</small><b>{subscribedUsers.length}</b><em>{cohort.length ? `${Math.round((subscribedUsers.length / cohort.length) * 100)}% de quem entrou` : "ainda sem cadastros"}</em></div>
        <div className="ad-card ad-kpi wc-kpi"><span className="ad-ic ad-g-purple"><MessageCircle /></span><small>Responderam</small><b>{replied}</b><em>conversas abertas</em></div>
        <div className="ad-card ad-kpi wc-kpi"><span className="ad-ic ad-g-amber"><DollarSign /></span><small>Custo na Meta (aprox.)</small><b>{formatMoney(cost)}</b><em>{subscribedUsers.length ? `${formatMoney(Math.round(cost / subscribedUsers.length))} por assinatura` : `${formatMoney(MARKETING_MSG_CENTS)} por mensagem`}</em></div>
      </div>

      {!configured && (
        <div className="ad-card wc-setup">
          <h3>Como ligar o WhatsApp oficial</h3>
          <ol>
            <li>No app da HoraBoa em <b>developers.facebook.com</b>, gere o <b>token permanente</b> (usuário do sistema) e copie o <b>ID do número</b> e o <b>ID da conta do WhatsApp</b>.</li>
            <li>Na Vercel, em Settings → Environment Variables, crie: <code>WA_CLOUD_TOKEN</code>, <code>WA_PHONE_NUMBER_ID</code>, <code>WA_WABA_ID</code>, <code>WA_APP_SECRET</code> (chave secreta do app) e <code>WA_VERIFY_TOKEN</code> (uma senha que você inventa).</li>
            <li>No app da Meta, em WhatsApp → Configuração, coloque o webhook <code>https://www.horaboa.com/api/whatsapp/oficial</code> com a mesma senha do <code>WA_VERIFY_TOKEN</code> e assine os campos <b>messages</b> e <b>message_template_status_update</b>.</li>
            <li>Volte aqui e toque em <b>Enviar modelos para a Meta</b>.</li>
          </ol>
        </div>
      )}

      <div className="wc-acts" style={{ marginTop: 14 }}>
        <form action={submitAll}>
          <PendingButton className="wc-btn ad-g-brand" pending="Enviando para a Meta... (pode levar alguns segundos)">
            <Send /> Enviar modelos para a Meta{pending ? ` (${pending})` : ""}
          </PendingButton>
        </form>
        <form action={refreshStatus}>
          <PendingButton className="wc-btn" pending="Consultando a Meta...">
            <RefreshCw /> Atualizar situação
          </PendingButton>
        </form>
      </div>

      {configured && (
        <div className="ad-card wc-setup" data-testid="diag">
          <h3>Diagnóstico da conexão</h3>
          <div className="wc-kv" style={{ marginTop: 10 }}>
            <div>
              <span>Número configurado</span>
              <b>
                {phoneInfo?.ok
                  ? `${phoneInfo.display_phone_number ?? "?"} · ${phoneInfo.verified_name ?? ""}`
                  : `✗ Não encontrado (${phoneInfo?.error}). Confira o WA_PHONE_NUMBER_ID.`}
              </b>
            </div>
            {phoneInfo?.ok && phoneInfo.platform_type && (
              <div>
                <span>Registro na API oficial</span>
                <b>
                  {phoneInfo.platform_type === "CLOUD_API"
                    ? `✓ Registrado (${phoneInfo.status ?? "?"})`
                    : `✗ Não registrado (${phoneInfo.platform_type} · ${phoneInfo.status ?? "?"}). Registre com o PIN abaixo.`}
                </b>
              </div>
            )}
            {phoneInfo?.ok && phoneInfo.webhook_configuration && (
              <div>
                <span>Para onde vão as mensagens</span>
                <b>{webhookTarget(phoneInfo.webhook_configuration)}</b>
              </div>
            )}
            <div>
              <span>App ligado à conta</span>
              <b>
                {apps?.ok
                  ? apps.names.length
                    ? `✓ ${apps.names.join(", ")}`
                    : "✗ Nenhum. Toque em Atualizar situação para ligar."
                  : `✗ ${apps?.error}. Confira o WA_WABA_ID.`}
              </b>
            </div>
            <div>
              <span>Chave secreta e senha do webhook</span>
              <b>{process.env.WA_APP_SECRET ? "✓ WA_APP_SECRET" : "✗ Falta WA_APP_SECRET"} · {process.env.WA_VERIFY_TOKEN ? "✓ WA_VERIFY_TOKEN" : "✗ Falta WA_VERIFY_TOKEN"}</b>
            </div>
            <div>
              <span>Último aviso da Meta</span>
              <b>
                {!diag
                  ? "Nenhum ainda. Se você mandou mensagem e nada chegou: assine o campo messages no webhook do app."
                  : diag.result === "ok"
                    ? `✓ Recebido em ${when(diag.at)}`
                    : diag.result === "teste"
                      ? `✓ Teste da Meta recebido em ${when(diag.at)}. A ligação funciona: agora mande uma mensagem de verdade para o número.`
                      : diag.result === "assinatura"
                      ? `✗ Chegou em ${when(diag.at)}, mas a chave secreta não confere. Troque o WA_APP_SECRET pela chave deste app e faça o redeploy.`
                      : `✗ Chegou em ${when(diag.at)} do número de ID ${diag.phoneId}, mas o WA_PHONE_NUMBER_ID é ${process.env.WA_PHONE_NUMBER_ID}. Troque na Vercel e faça o redeploy.`}
              </b>
            </div>
          </div>
          <form action={sendTest} className="wc-acts" style={{ marginTop: 12 }}>
            <input
              name="phone"
              inputMode="tel"
              placeholder="Seu WhatsApp com DDD"
              aria-label="WhatsApp para a mensagem de teste"
              style={{ height: 38, width: 210, padding: "0 12px", borderRadius: 12, border: "1.5px solid var(--line)", font: "inherit" }}
            />
            <PendingButton className="wc-btn" pending="Enviando...">Enviar mensagem de teste</PendingButton>
            <small style={{ color: "var(--muted)", fontSize: 12, flexBasis: "100%" }}>
              Só funciona para quem mandou mensagem para o número da HoraBoa nas últimas 24h (regra da Meta).
            </small>
          </form>
          {phoneInfo?.ok && phoneInfo.platform_type && phoneInfo.platform_type !== "CLOUD_API" && (
            <form action={registerNumber} className="wc-acts" style={{ marginTop: 12 }}>
              <input
                name="pin"
                inputMode="numeric"
                maxLength={6}
                placeholder="PIN de 6 números"
                aria-label="PIN de verificação em duas etapas"
                style={{ height: 38, width: 170, padding: "0 12px", borderRadius: 12, border: "1.5px solid var(--line)", font: "inherit" }}
              />
              <PendingButton className="wc-btn ad-g-brand" pending="Registrando...">Registrar número na API</PendingButton>
              <small style={{ color: "var(--muted)", fontSize: 12, flexBasis: "100%" }}>
                Use o PIN da verificação em duas etapas do número. Se o número nunca teve PIN, os 6 números que você digitar viram o PIN (anote).
              </small>
            </form>
          )}
        </div>
      )}

      <div className="wc-fgrid">
        <div className="ad-card">
          {FUNNEL_DAYS.map((day) => {
            const on = enabled.get(day) ?? true;
            const s = stat(day);
            const defs = templatesForDay(day);
            return (
              <div className={`wc-step ${on ? "" : "off"}`} key={day} data-testid={`step-${day}`}>
                <div className={`wc-dayb ${DAY_COLOR[day]}`}><small>Dia</small><b>{day}</b></div>
                <div className="wc-sc">
                  <div className="wc-sh">
                    <span className="wc-t"><b>{defs[0].label}</b><small>{WHEN[day]}</small></span>
                    <form action={toggleStep}>
                      <input type="hidden" name="day" value={day} />
                      <button className="wc-sw" role="switch" aria-checked={on} aria-label={`${on ? "Desligar" : "Ligar"} a mensagem do dia ${day}`} />
                    </form>
                  </div>
                  <div className="wc-stats">
                    <div><span>Enviadas</span><b>{s.sent}</b></div>
                    <div><span>Lidas</span><b>{s.sent ? `${Math.round((s.read / s.sent) * 100)}%` : "–"}</b></div>
                    <div><span>Clicaram</span><b>{s.clicked}</b></div>
                    <div className="win"><span>Assinaram</span><b>{s.won}</b></div>
                  </div>
                  {day === 15 && (
                    <div className="wc-offer">
                      <b>{formatMoney(PROMO_PRICE_CENTS)}</b>
                      <span>no primeiro mês para quem recebe esta mensagem. Depois segue {formatMoney(PLANS.MONTHLY.priceCents)} por mês. Vale {PROMO_DAYS} dias.</span>
                    </div>
                  )}
                  {defs.map((def) => {
                    const t = byKey.get(def.key)!;
                    const [cls, label] = STATUS[t.status] ?? ["ad-p-gray", t.status];
                    const usingOld = t.liveName && t.liveName !== t.name;
                    return (
                      <details className="wc-var-box" key={def.key}>
                        <summary>
                          {def.variant && <span>{def.variant}</span>}
                          <span className={`ad-pill ${cls}`}>{label}</span>
                          <span className="ad-pill ad-p-gray">Marketing · {formatMoney(MARKETING_MSG_CENTS)}</span>
                          <span className="wc-open">Ver e editar</span>
                        </summary>
                        {t.rejectedReason && <p className="wc-err">Motivo: {t.rejectedReason}</p>}
                        {usingOld && <p className="wc-ok" style={{ background: "rgba(59,130,246,.1)", color: "#1d4ed8" }}>Enquanto a versão nova está em análise, continua saindo a versão aprovada.</p>}
                        <div className="wc-prev wc-wall">
                          <WaBubble body={t.body} from="HoraBoa" time="10:00" highlightVars buttons={[...(def.link ? [def.link.text] : []), ...def.quick]} />
                        </div>
                        <TemplateEditor templateKey={def.key} body={t.body} />
                      </details>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="wc-rules">
          <div className="ad-card">
            <h3 style={{ marginBottom: 10 }}><span className="ad-ic ad-g-brand" style={{ width: 30, height: 30, borderRadius: 10, display: "grid", placeItems: "center" }}><Shield style={{ width: 15, height: 15 }} /></span>Regras para não virar spam</h3>
            <div className="wc-rules">
              <div className="wc-rule"><span className="ad-ic ad-g-green"><CheckCircle2 /></span><span><b>Assinou, parou</b><small>O funil acaba na hora em que a pessoa assina.</small></span></div>
              <div className="wc-rule"><span className="ad-ic ad-g-purple"><MessageCircle /></span><span><b>Respondeu, pausa 2 dias</b><small>Para você conversar sem mensagem automática no meio.</small></span></div>
              <div className="wc-rule"><span className="ad-ic ad-g-red"><Ban /></span><span><b>&quot;Parar mensagens&quot;</b><small>Nunca mais recebe nada do funil.</small></span></div>
              <div className="wc-rule"><span className="ad-ic ad-g-blue"><Clock /></span><span><b>Horário educado</b><small>9h às 11h30 e 14h às 17h, de segunda a sábado.</small></span></div>
              <div className="wc-rule"><span className="ad-ic ad-g-amber"><RotateCcw /></span><span><b>Dia cheio</b><small>Se a Meta recusar pelo limite, tenta de novo no dia seguinte.</small></span></div>
            </div>
          </div>
          <div className="ad-card">
            <h3>Quem assinou depois de cada mensagem</h3>
            <div className="wc-bars">
              {FUNNEL_DAYS.map((day) => (
                <div key={day}>
                  <span>Dia {day} · {templatesForDay(day)[0].label}</span>
                  <b>{wins[day] ?? 0}</b>
                  <i><em style={{ width: `${((wins[day] ?? 0) / maxWin) * 100}%` }} /></i>
                </div>
              ))}
            </div>
            <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--muted)" }}>
              {totalWins} {totalWins === 1 ? "assinatura" : "assinaturas"}, contadas na última mensagem recebida antes de pagar.
            </p>
          </div>
          <div className="ad-card">
            <h3>Variáveis dos textos</h3>
            <div className="wc-kv" style={{ marginTop: 10 }}>
              {Object.entries(VARS).map(([k, v]) => (
                <div key={k}><span>{`{${k}}`}</span><b style={{ fontWeight: 600 }}>{v.replace(/ \(ex\..*\)$/, "")} · ex.: {EXAMPLE[k]}</b></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
