"use client";

import { useEffect, useMemo, useRef } from "react";
import { Clock, Moon, Sun, Sunrise } from "lucide-react";
import { useSlots } from "../use-slots";
import { addDays, formatDateLong, WEEKDAYS_SHORT, weekdayOf } from "@/lib/time";

export type TimeValue = { date?: string; time?: number; label?: string };
type ProDays = { openWeekdays: number[]; closedDates: string[] };
/** Dias da semana por ordem de chegada (abertos, mas sem agendamento pela página) */
export type WalkInDay = { weekday: number; from: string; until: string; lunchFrom?: string; lunchTo?: string };

const PERIODS = [
  { key: "manha", label: "Manhã", from: 0, to: 12 * 60, Icon: Sunrise },
  { key: "tarde", label: "Tarde", from: 12 * 60, to: 18 * 60, Icon: Sun },
  { key: "noite", label: "Noite", from: 18 * 60, to: 24 * 60, Icon: Moon },
];
const MONTH = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const asDate = (d: string) => new Date(`${d}T12:00:00Z`);
const WEEKDAYS_LONG = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/**
 * Escolha de dia e horário no visual da página do cliente (dias + blocos Manhã/Tarde/Noite).
 * `pros`: profissionais considerados para saber quais dias estão fechados.
 */
export function TimePicker({
  slug,
  serviceId,
  professionalId,
  pros,
  today,
  maxAdvanceDays,
  token,
  walkIn = [],
  value,
  onChange,
}: {
  slug: string;
  serviceId: string;
  professionalId?: string;
  pros: ProDays[];
  today: string;
  maxAdvanceDays: number;
  /** Remarcação pelo cliente: o próprio agendamento não ocupa o horário */
  token?: string;
  walkIn?: WalkInDay[];
  value: TimeValue;
  onChange: (v: TimeValue) => void;
}) {
  const { date, time } = value;
  const walkOf = (d?: string) => (d ? walkIn.find((w) => w.weekday === weekdayOf(d)) : undefined);
  const walkDay = walkOf(date);
  // dia por ordem de chegada: não busca horários, mostra o aviso
  const { slots, loading, message, closed, loadedFor } = useSlots({ slug, serviceId, professionalId, date: walkDay ? undefined : date, token });
  const days = useMemo(() => Array.from({ length: maxAdvanceDays + 1 }, (_, i) => addDays(today, i)), [today, maxAdvanceDays]);
  const isClosed = useMemo(
    () => (d: string) => pros.every((p) => !p.openWeekdays.includes(weekdayOf(d)) || p.closedDates.includes(d)),
    [pros],
  );

  // Começa no primeiro dia com agendamento (pula fechados e os de ordem de chegada)
  const autoPicked = useRef<string | null>(null);
  const walkWeekdays = walkIn.map((w) => w.weekday).join(",");
  const bookable = useMemo(() => (d: string) => !isClosed(d) && !walkWeekdays.split(",").includes(String(weekdayOf(d))), [isClosed, walkWeekdays]);
  useEffect(() => {
    if (!date || isClosed(date)) {
      const first = days.find((d) => bookable(d)) ?? days.find((d) => !isClosed(d));
      if (first) {
        autoPicked.current = first;
        onChange({ date: first });
      }
    }
  }, [date, days, isClosed, bookable, onChange]);
  // Se o dia escolhido sozinho for hoje e já não tiver horário (ex.: à noite), pula para o próximo dia aberto
  useEffect(() => {
    if (loading || loadedFor !== date || slots.length > 0 || !date || date !== autoPicked.current || date !== today) return;
    const next = days.find((d) => d > date && bookable(d));
    autoPicked.current = null;
    if (next) onChange({ date: next });
  }, [loading, loadedFor, slots.length, date, today, days, bookable, onChange]);

  return (
    <>
      <div className="hb-label-row">
        <span className="hb-label">Dia</span>
        {date && <span className="hb-month">{MONTH.format(asDate(date))}</span>}
      </div>
      <div className="hb-days">
        {days.map((d) => {
          const off = isClosed(d);
          const walk = !off && !!walkOf(d);
          return (
            <button
              key={d}
              type="button"
              disabled={off}
              className={`hb-day ${d === date ? "sel" : ""} ${walk ? "walk" : ""}`}
              onClick={() => onChange({ date: d })}
              aria-label={`${formatDateLong(d)}${off ? " (fechado)" : walk ? " (por ordem de chegada)" : ""}`}
            >
              <small>{d === today ? "Hoje" : WEEKDAYS_SHORT[weekdayOf(d)]}</small>
              <b>{Number(d.slice(8))}</b>
              {off && <em>fechado</em>}
              {walk && <em className="walk">chegada</em>}
            </button>
          );
        })}
      </div>

      <div className="hb-sep" />
      {walkDay && date ? (
        <div className="hb-walkbox" data-testid="walkin-day">
          <div aria-hidden="true">✂️</div>
          <b>{date === today ? "Hoje" : WEEKDAYS_LONG[weekdayOf(date)]} não tem agendamento</b>
          <span>
            Os atendimentos {date === today ? "de hoje" : "desse dia"} são por ordem de chegada, das {walkDay.from} às {walkDay.until}
            {walkDay.lunchFrom ? ` (almoço das ${walkDay.lunchFrom} às ${walkDay.lunchTo})` : ""}.
            <br />
            Quer garantir um horário? Escolha outro dia acima.
          </span>
        </div>
      ) : (
      <>
      <div className="hb-label-row">
        <span className="hb-label">Horário</span>
        {!loading && slots.length > 0 && <span className="hb-month">{slots.length} livres</span>}
      </div>
      {loading ? (
        <p className="hb-loading">Buscando horários...</p>
      ) : slots.length === 0 ? (
        date && <p className="hb-empty" style={{ marginTop: 0 }}>{message ?? "Nenhum horário livre nesta data. Escolha outro dia."}</p>
      ) : (
        PERIODS.map(({ key, label, from, to, Icon }) => {
          const list = slots.filter((s) => s.time >= from && s.time < to);
          if (!list.length) return null;
          return (
            <div key={key} className="hb-pbox">
              <div className="hb-phead">
                <span className={`hb-pico ${key}`}><Icon /></span>
                <b>{label}</b>
                <small>{list.length} {list.length === 1 ? "horário" : "horários"}</small>
              </div>
              <div className="hb-slots">
                {list.map((s) => (
                  <button
                    key={s.time}
                    type="button"
                    className={`hb-slot ${s.time === time ? "sel" : ""}`}
                    onClick={() => onChange({ date, time: s.time, label: s.label })}
                    aria-pressed={s.time === time}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })
      )}
      {!loading && slots.length > 0 && closed.length > 0 && (
        <p className="hb-note">
          <Clock />
          <span>
            Sem atendimento{" "}
            {closed.map((c, i) => (
              <span key={c}>
                {i > 0 && " e "}das <b>{c}</b>
              </span>
            ))}
          </span>
        </p>
      )}
      </>
      )}
    </>
  );
}
