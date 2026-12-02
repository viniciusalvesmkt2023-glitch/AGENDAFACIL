"use client";

import { useRef, useState } from "react";

/**
 * Dia por ordem de chegada: a página mostra só o aviso. As etapas de agendamento ficam guardadas
 * atrás do botão "Quero agendar para outro dia".
 */
export function WalkInGate({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  if (open) return <div ref={ref}>{children}</div>;
  return (
    <div className="hb-walkgate">
      <button
        type="button"
        className="hb-walkbtn"
        data-testid="walkin-book-other"
        onClick={() => {
          setOpen(true);
          requestAnimationFrame(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
        }}
      >
        📅 Quero agendar para outro dia
      </button>
    </div>
  );
}
