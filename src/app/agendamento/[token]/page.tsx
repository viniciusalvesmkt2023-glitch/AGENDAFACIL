import "./link.css";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { addDays, formatDateLong, localToUtc, minutesToTime, nowInTimezone } from "@/lib/time";
import { formatDuration, formatMoney, whatsappLink } from "@/lib/format";
import { clientCanChange, deadlineLabel, minutesUntil } from "@/lib/policy";
import { hasAccess } from "@/lib/subscription";
import { directionsUrl } from "@/lib/links";
import { afterBookingFrame, PublicFooter, PublicFrame } from "@/components/public/frame";
import { Confetti } from "@/components/public/confetti";
import { cancelByClient } from "./actions";
import { CancelButton } from "./cancel-button";
import { BigCountdown, Countdown } from "./countdown";
import { loyaltyCard } from "@/lib/loyalty-sync";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ novo?: string; remarcado?: string; cancelado?: string }> };

export const metadata = { title: "Seu agendamento" };

const I = {
  clock: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  pin: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>,
  nav: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m3 11 18-8-8 18-2-8-8-2z" /></svg>,
  cal: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 10h18M12 14v4M10 16h4" /></svg>,
  wa: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.8-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z" /></svg>,
  swap: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></svg>,
  plus: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M12 11v6M9 14h6" /></svg>,
  alert: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>,
  x: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden><path d="M7 7l10 10M17 7 7 17" /></svg>,
  check: <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>,
};

const SERVICE_EMOJI = "✂️";

export default async function AppointmentPage({ params, searchParams }: Props) {
  const { token } = await params;
  const { novo, remarcado, cancelado } = await searchParams;
  const a = await db.appointment.findUnique({
    where: { cancelToken: token },
    include: { business: true, service: true, professional: true },
  });
  if (!a) notFound();
  const b = a.business;

  const now = nowInTimezone();
  const check = clientCanChange(b, a, now);
  const canceled = a.status === "CANCELED";
  const active = a.status === "SCHEDULED" || a.status === "CONFIRMED";
  const left = minutesUntil(a, now);
  const upcoming = active && left > -(a.endMinutes - a.startMinutes);
  const canReschedule = check.allowed && b.clientCanReschedule && hasAccess(b);
  const time = minutesToTime(a.startMinutes);
  const dateLong = formatDateLong(a.date);
  const isToday = a.date === now.date;
  const isTomorrow = a.date === addDays(now.date, 1);
  const pretty = dateLong.replace("-feira", "").replace(/^./, (c) => c.toUpperCase());
  const dayWord = isToday ? "Hoje" : isTomorrow ? "Amanhã" : pretty;
  const directions = b.homeService ? null : directionsUrl(b.mapsUrl, b.address);
  const place = b.homeService ? "Atendimento a domicílio" : b.address;
  const celebrate = !canceled && (novo === "1" || remarcado === "1");
  const pending = a.status === "SCHEDULED";
  const quick = upcoming && isToday && !celebrate;
  const target = localToUtc(a.date, a.startMinutes).toISOString();
  const card = !canceled ? await loyaltyCard(b, a.clientId) : null;
  const waTalk = b.phone ? whatsappLink(b.phone, `Olá! Sobre meu horário de ${a.service.name} ${dayWord.toLowerCase()} às ${time}.`) : null;
  const waCantGo = b.phone
    ? whatsappLink(b.phone, `Olá! Não vou conseguir ir no meu horário de ${a.service.name} ${dayWord.toLowerCase()} às ${time}. Desculpe avisar em cima da hora.`)
    : null;

  const top = (
    <Link href={`/${b.slug}`} className="lk-top">
      <span className="lk-lg">
        {b.logoImageId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/i/${b.logoImageId}`} alt={`Logo ${b.name}`} />
        ) : (
          b.name.charAt(0).toUpperCase()
        )}
      </span>
      <span>
        <b>{b.name}</b>
        <small>Seu agendamento</small>
      </span>
    </Link>
  );

  const pendingNote = pending && upcoming && (
    <p className="lk-pending" data-testid="pending-note">
      ⏳ Aguardando a confirmação de {b.name}. Você recebe a confirmação no WhatsApp.
    </p>
  );

  const cancelForm = (variant: "quick" | "link" | "button", question?: string) => (
    <form action={cancelByClient}>
      <input type="hidden" name="token" value={token} />
      <CancelButton variant={variant} question={question} />
    </form>
  );

  // ---------- Cancelado ----------
  if (canceled) {
    const byClient = cancelado === "1";
    return (
      <PublicFrame uid="agendamento" {...afterBookingFrame(b.brandColor)}>
        <div className="lk">
          {top}
          <section className="lk-hero cx" data-testid="canceled-view">
            <span className="lk-pill"><i /> Horário cancelado</span>
            <div className="lk-x">
              <span className="lk-xi">{I.x}</span>
              <span className="lk-xt"><b>{time}</b><i /></span>
            </div>
            <p>
              {dayWord} às {time} · {byClient ? "cancelado por você" : "cancelado"}
            </p>
          </section>
          <div className="lk-done">
            <b>Horário cancelado</b>
            <small>
              {byClient ? "Obrigado por avisar! " : ""}Seu horário de {a.service.name} com {a.professional.name} foi cancelado. Quando quiser, é só agendar de novo.
            </small>
          </div>
          <div className="lk-qb">
            <Link href={`/${b.slug}`} className="hb-btn hb-btn-green hb-pulse" style={{ margin: 0 }}>
              {I.plus} Agendar outro horário
            </Link>
          </div>
          <PublicFooter />
        </div>
      </PublicFrame>
    );
  }

  // ---------- Lembrete do dia: página rápida ----------
  if (quick) {
    return (
      <PublicFrame uid="agendamento" {...afterBookingFrame(b.brandColor)}>
        <div className="lk" data-testid="quick-view">
          {top}
          <section className="lk-hero">
            <span className="lk-pill"><i /> {left > 0 ? "Seu horário é daqui a pouco" : "Seu horário é agora"}</span>
            <BigCountdown target={target} initial={Math.max(0, left)} />
            <p>Hoje às <b>{time}</b></p>
            {pendingNote}
          </section>
          <div className="lk-qs">
            <span className="lk-ph">
              {a.service.imageId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/i/${a.service.imageId}`} alt="" />
              ) : (
                SERVICE_EMOJI
              )}
            </span>
            <span className="lk-tx">
              <b>{a.service.name}</b>
              <small>com {a.professional.name}{place ? ` · ${place}` : ""}</small>
            </span>
            {directions && (
              <a className="lk-map" href={directions} target="_blank" rel="noopener noreferrer">Mapa →</a>
            )}
          </div>
          {check.allowed ? (
            <div className="lk-qb">
              {cancelForm("quick", `Cancelar seu horário de hoje às ${time}?`)}
              {canReschedule && (
                <Link href={`/agendamento/${token}/remarcar`} className="lk-resch">
                  {I.swap} Mudar horário
                </Link>
              )}
            </div>
          ) : (
            <CantChange reason={check.reason} wa={waCantGo} />
          )}
          <p className="lk-note">
            Vai vir? <b>Não precisa fazer nada</b>, é só aparecer no horário 😉
          </p>
          <PublicFooter />
        </div>
      </PublicFrame>
    );
  }

  // ---------- Véspera (ou logo depois de agendar) ----------
  const missing = card ? card.goal - card.count : 0;
  const ready = card ? card.rewards.length > 0 : false;
  const completes = card && !ready && upcoming && missing === 1;
  const finished = a.status === "COMPLETED";

  return (
    <PublicFrame uid="agendamento" {...afterBookingFrame(b.brandColor)}>
      {celebrate && <Confetti />}
      <div className="lk" data-testid="full-view">
        {top}
        {celebrate ? (
          <section className="hb-card hb-glass" style={{ marginTop: 0 }}>
            <div className="hb-status">
              <div className="hb-success">{I.check}</div>
              <h1>{pending ? (remarcado ? "Pedido de troca enviado!" : "Pedido enviado!") : remarcado ? "Horário alterado!" : "Agendamento confirmado!"}</h1>
              <p>{dateLong} às {time}</p>
              {pending && (
                <p className="hb-pending" data-testid="pending-note">
                  ⏳ Aguardando a confirmação de {b.name}. Você recebe a confirmação no WhatsApp.
                </p>
              )}
              {!pending && <p className="hb-legal">A confirmação foi enviada para o seu WhatsApp. Pelo link dela você volta aqui quando quiser.</p>}
            </div>
          </section>
        ) : upcoming ? (
          <section className="lk-hero">
            <span className="lk-pill"><i /> {isToday ? "Seu horário é hoje" : isTomorrow ? "Seu horário é amanhã" : "Seu horário está marcado"}</span>
            <h1>
              {pretty}
              <br />
              às {time}
            </h1>
            <p>Faltam</p>
            <Countdown target={target} initial={Math.max(0, left)} />
            {pendingNote}
          </section>
        ) : (
          <section className="lk-hero">
            <span className="lk-pill"><i /> {finished ? "Atendimento concluído" : "Este horário já passou"}</span>
            <h1>
              {pretty}
              <br />
              às {time}
            </h1>
          </section>
        )}

        <div className="lk-dt">
          <div className="lk-svc">
            <span className="lk-ph">
              {a.service.imageId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/i/${a.service.imageId}`} alt="" />
              ) : (
                SERVICE_EMOJI
              )}
            </span>
            <span className="lk-tx">
              <small>Serviço</small>
              <b>{a.service.name}</b>
            </span>
            <span className="lk-pr">{formatMoney(a.priceCents)}</span>
          </div>
          <div className="lk-grid">
            <div className="lk-ch">
              <span className="lk-ic lk-blue">{I.clock}</span>
              <span style={{ minWidth: 0 }}><small>Duração</small><b>{formatDuration(a.endMinutes - a.startMinutes)}</b></span>
            </div>
            <div className="lk-ch">
              <span className="lk-av">
                {a.professional.imageId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/i/${a.professional.imageId}`} alt="" />
                ) : (
                  a.professional.name.charAt(0).toUpperCase()
                )}
              </span>
              <span style={{ minWidth: 0 }}><small>Profissional</small><b>{a.professional.name}</b></span>
            </div>
          </div>
          {place && (
            <div className="lk-addr">
              <span className="lk-ic lk-brand">{I.pin}</span>
              <span className="lk-tx"><small>Local</small><b>{place}</b></span>
              {directions && (
                <a className="lk-map" href={directions} target="_blank" rel="noopener noreferrer">
                  {I.nav} Como chegar
                </a>
              )}
            </div>
          )}
        </div>

        {upcoming && (
          <div className="lk-acts">
            <a className={`lk-a cal ${waTalk ? "" : "solo"}`} href={`/agendamento/${token}/agenda.ics`}>
              <span>{I.cal}</span> Salvar na agenda
            </a>
            {waTalk && (
              <a className="lk-a wa" href={waTalk} target="_blank" rel="noopener noreferrer">
                <span>{I.wa}</span> Chamar no WhatsApp
              </a>
            )}
          </div>
        )}

        {card && (
          <div className="lk-loy" data-testid="loyalty-card">
            <div className="lk-lh">
              <span className="lk-lt">🎁 Cartão fidelidade</span>
              <span className="lk-lc"><b>{card.count}</b>/{card.goal}</span>
            </div>
            <p className="lk-lm">
              {ready ? (
                <>🎉 Você tem: <b>{card.rewards[0].label}</b>! Avise no atendimento.</>
              ) : (
                <>Falta{missing === 1 ? "" : "m"} só <b>{missing} selo{missing === 1 ? "" : "s"}</b> para {card.next}!</>
              )}
            </p>
            {/* sempre em fileiras iguais: até 6 numa linha; mais que isso, 2 linhas (12 → 6+6, 10 → 5+5, 8 → 4+4) */}
            <div className="lk-st" style={{ "--cols": card.goal <= 6 ? card.goal : Math.ceil(card.goal / 2) } as React.CSSProperties}>
              {Array.from({ length: card.goal }, (_, i) => {
                const last = i === card.goal - 1;
                const on = i < card.count;
                // selo "a caminho": atendimento confirmado que ainda vai acontecer
                const soon = !on && i < card.count + card.pending;
                return (
                  <i key={i} className={on ? "on" : soon ? `soon${last ? " gift" : ""}` : last ? "gift" : ""} style={on ? { animationDelay: `${0.15 + i * 0.12}s` } : undefined} title={soon ? "Selo a caminho: entra depois do atendimento" : undefined}>
                    {on ? "✓" : last ? "🎁" : soon ? "+1" : ""}
                  </i>
                );
              })}
            </div>
            <div className="lk-bar"><i style={{ width: `${Math.round((card.count / card.goal) * 100)}%` }} /></div>
            <p className="lk-lf">
              {ready
                ? "É só agendar e usar."
                : completes
                  ? "Este atendimento completa o seu cartão ✨"
                  : card.pending > 0
                    ? "O selo deste atendimento já está a caminho: entra no cartão depois do atendimento."
                    : card.stampMonths
                    ? `Cada atendimento vale 1 selo. Os selos valem ${card.stampMonths} meses.`
                    : "Cada atendimento concluído vale 1 selo."}
            </p>
          </div>
        )}

        {upcoming &&
          (check.allowed ? (
            <div className="lk-chg" data-testid="change-box">
              <div className="lk-chh">
                <span className="lk-ic lk-amber">{I.alert}</span>
                <span>
                  <b>Não vai conseguir vir?</b>
                  <small>
                    {b.clientCancelPolicy === "DEADLINE" ? (
                      <>Você pode trocar ou cancelar por aqui até <b>{deadlineLabel(b.cancelDeadlineMinutes)}</b> antes do horário.</>
                    ) : (
                      "Você pode trocar ou cancelar por aqui, sem precisar ligar."
                    )}
                  </small>
                </span>
              </div>
              {canReschedule ? (
                <>
                  <Link href={`/agendamento/${token}/remarcar`} className="lk-main">
                    {I.swap} Trocar dia ou horário
                  </Link>
                  {cancelForm("link")}
                </>
              ) : (
                cancelForm("button")
              )}
            </div>
          ) : (
            <CantChange reason={check.reason} wa={waCantGo} />
          ))}

        {!upcoming && (
          <div className="lk-qb">
            <Link href={`/${b.slug}`} className="hb-btn hb-btn-green" style={{ margin: 0 }}>
              {I.plus} Agendar de novo
            </Link>
          </div>
        )}
        <PublicFooter />
      </div>
    </PublicFrame>
  );
}

/** Fora do prazo do estabelecimento: em vez de cancelar, avisa pelo WhatsApp. */
function CantChange({ reason, wa }: { reason: string; wa: string | null }) {
  return (
    <div className="lk-chg" data-testid="cant-change">
      <div className="lk-chh">
        <span className="lk-ic lk-amber">{I.alert}</span>
        <span>
          <b>Não vai conseguir vir?</b>
          <small>{reason}</small>
        </span>
      </div>
      {wa && (
        <a className="lk-wa" href={wa} target="_blank" rel="noopener noreferrer">
          {I.wa} Avisar pelo WhatsApp que não vou
        </a>
      )}
    </div>
  );
}
