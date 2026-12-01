"use client";

import { useEffect, useState } from "react";

/** Minutos que faltam até o horário, atualizando sozinho a cada 20 segundos. */
function useMinutesLeft(target: string, initial: number) {
  const [left, setLeft] = useState(initial);
  useEffect(() => {
    const at = new Date(target).getTime();
    const tick = () => setLeft(Math.max(0, Math.ceil((at - Date.now()) / 60000)));
    tick();
    const id = setInterval(tick, 20000);
    return () => clearInterval(id);
  }, [target]);
  return left;
}

/** Véspera: caixinhas de dias, horas e minutos (a de dias some quando é zero). */
export function Countdown({ target, initial }: { target: string; initial: number }) {
  const left = useMinutesLeft(target, initial);
  const d = Math.floor(left / 1440);
  const h = Math.floor((left % 1440) / 60);
  const m = left % 60;
  return (
    <div className="lk-cd" data-testid="countdown" aria-label="Quanto falta para o seu horário">
      {d > 0 && <div><b>{d}</b><small>{d === 1 ? "dia" : "dias"}</small></div>}
      <div><b>{String(h).padStart(2, "0")}</b><small>{h === 1 ? "hora" : "horas"}</small></div>
      <div><b>{String(m).padStart(2, "0")}</b><small>min</small></div>
    </div>
  );
}

/** Dia do horário: contagem grande em minutos (ou horas e minutos). */
export function BigCountdown({ target, initial }: { target: string; initial: number }) {
  const left = useMinutesLeft(target, initial);
  if (left <= 0) {
    return <div className="lk-big" data-testid="countdown"><b style={{ fontSize: 56 }}>É agora!</b></div>;
  }
  const h = Math.floor(left / 60);
  const m = left % 60;
  return (
    <div className="lk-big" data-testid="countdown">
      {h > 0 && <><b>{h}</b><span>h</span></>}
      {(h === 0 || m > 0) && <><b>{h > 0 ? String(m).padStart(2, "0") : m}</b><span>min</span></>}
    </div>
  );
}
