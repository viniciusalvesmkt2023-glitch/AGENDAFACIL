"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

const X = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" aria-hidden>
    <path d="M7 7l10 10M17 7 7 17" />
  </svg>
);

/**
 * Cancelar com confirmação no próprio visual da página.
 * "quick" = botão vermelho grande (lembrete do dia); "link" = link discreto (véspera); "button" = botão vermelho (quando não dá para trocar).
 */
export function CancelButton({ variant = "link", question, detail }: { variant?: "quick" | "link" | "button"; question?: string; detail?: string }) {
  const [ask, setAsk] = useState(false);
  if (!ask) {
    if (variant === "link") {
      return (
        <button type="button" className="lk-link" onClick={() => setAsk(true)}>
          Cancelar agendamento
        </button>
      );
    }
    return (
      <button type="button" className="lk-cancel" onClick={() => setAsk(true)}>
        {X} {variant === "quick" ? "Não vou conseguir ir · Cancelar" : "Cancelar agendamento"}
      </button>
    );
  }
  return (
    <div className="lk-conf" role="alertdialog" aria-label="Confirmar cancelamento">
      <b>{question ?? "Cancelar este agendamento?"}</b>
      <small>{detail ?? "O horário fica livre para outra pessoa marcar."}</small>
      <div>
        <button type="button" className="lk-back" onClick={() => setAsk(false)}>
          Voltar
        </button>
        <ConfirmCancel />
      </div>
    </div>
  );
}

function ConfirmCancel() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="lk-yes" disabled={pending}>
      {pending ? "Cancelando..." : "Sim, cancelar"}
    </button>
  );
}
