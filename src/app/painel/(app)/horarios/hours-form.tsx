"use client";

import { useActionState, useState } from "react";
import { saveProfessionalHours, saveWorkingHours } from "@/app/painel/actions";
import { FormMessage } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { Switch } from "@/components/switch";

type Day = {
  weekday: number;
  label: string;
  isOpen: boolean;
  start: string;
  end: string;
  breakStart: string;
  breakEnd: string;
  walkIn?: boolean;
};

/**
 * Horários da semana. Sem `professional`: horário do estabelecimento.
 * Com `professional`: horário próprio do profissional (com a opção de seguir o do estabelecimento).
 */
export function HoursForm({ days, professional }: { days: Day[]; professional?: { id: string; name: string; customHours: boolean } }) {
  const [state, action] = useActionState(professional ? saveProfessionalHours : saveWorkingHours, undefined);
  const [open, setOpen] = useState<Record<number, boolean>>(Object.fromEntries(days.map((d) => [d.weekday, d.isOpen])));
  const [custom, setCustom] = useState(professional?.customHours ?? true);
  // Dia aberto por ordem de chegada (só no horário do estabelecimento)
  const [walk, setWalk] = useState<Record<number, boolean>>(Object.fromEntries(days.map((d) => [d.weekday, !!d.walkIn])));

  return (
    <form action={action} className="space-y-3">
      {professional && (
        <>
          <input type="hidden" name="professionalId" value={professional.id} />
          <div className="card flex items-center gap-3 p-4">
            <Switch name="customHours" label="Horário próprio" checked={custom} onChange={setCustom} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-navy-900">Horário próprio</p>
              <p className="text-sm text-zinc-500">
                {custom ? `${professional.name} atende só nos dias e horários abaixo.` : `${professional.name} segue o horário do estabelecimento.`}
              </p>
            </div>
          </div>
        </>
      )}
      <div className={custom ? "space-y-3" : "hidden"}>
      {days.map((d) => {
        const isOpen = open[d.weekday];
        return (
          <div key={d.weekday} className="card p-4">
            <div className="flex items-center gap-3">
              <Switch
                name={`open_${d.weekday}`}
                label={`${d.label} aberto`}
                checked={isOpen}
                onChange={(v) => setOpen((o) => ({ ...o, [d.weekday]: v }))}
              />
              <p className="min-w-0 flex-1 truncate font-semibold text-navy-900">{d.label}</p>
              {!isOpen && <span className="shrink-0 text-sm text-zinc-400">Fechado</span>}
              {isOpen && !professional && walk[d.weekday] && <span className="shrink-0 text-xs font-bold text-brand-700">Ordem de chegada</span>}
            </div>
            {/* Campos sempre enviados (ficam escondidos quando o dia está fechado) */}
            <div className={isOpen ? "mt-3 space-y-3" : "hidden"}>
              {!professional && (
                <div className="space-y-2">
                  <input type="hidden" name={`walkin_${d.weekday}`} value={walk[d.weekday] ? "1" : "0"} />
                  <div className="grid grid-cols-2 gap-1 rounded-2xl bg-zinc-100 p-1" role="radiogroup" aria-label={`Como funciona ${d.label}`}>
                    {[
                      { v: false, label: "📅 Com agendamento" },
                      { v: true, label: "✂️ Ordem de chegada" },
                    ].map((o) => {
                      const on = !!walk[d.weekday] === o.v;
                      return (
                        <button
                          key={String(o.v)}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          data-testid={`mode-${d.weekday}-${o.v ? "chegada" : "agenda"}`}
                          onClick={() => setWalk((w) => ({ ...w, [d.weekday]: o.v }))}
                          className={`rounded-xl px-2 py-2 text-[13px] font-bold transition ${on ? (o.v ? "bg-[var(--ui-solid)] text-brand-700 shadow-sm" : "bg-[var(--ui-solid)] text-navy-900 shadow-sm") : "text-zinc-500"}`}
                        >
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                  {walk[d.weekday] && (
                    <p className="rounded-xl bg-brand-50 px-3 py-2 text-[12.5px] leading-snug text-brand-800">
                      Nesse dia o cliente não agenda: a página avisa <b>&quot;Hoje não tem agendamento&quot;</b> e que os atendimentos são por ordem de chegada, no horário abaixo.
                    </p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <label className="min-w-0">
                  <span className="label">Abre</span>
                  <input type="time" name={`start_${d.weekday}`} defaultValue={d.start} className="input" />
                </label>
                <label className="min-w-0">
                  <span className="label">Fecha</span>
                  <input type="time" name={`end_${d.weekday}`} defaultValue={d.end} className="input" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="min-w-0">
                  <span className="label">Intervalo de</span>
                  <input type="time" name={`breakStart_${d.weekday}`} defaultValue={d.breakStart} className="input" />
                </label>
                <label className="min-w-0">
                  <span className="label">até</span>
                  <input type="time" name={`breakEnd_${d.weekday}`} defaultValue={d.breakEnd} className="input" />
                </label>
              </div>
            </div>
          </div>
        );
      })}
      </div>
      <div className="sticky bottom-[116px] z-10 space-y-2 md:bottom-4">
        <FormMessage error={state?.error} success={state?.success} />
        <SubmitButton className="btn-primary w-full shadow-lg md:w-auto">Salvar horários</SubmitButton>
      </div>
    </form>
  );
}
