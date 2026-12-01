"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { sendReply } from "./actions";

const QUICK = ["Te mando um vídeo explicando 🎥", "Te mandei o link dos planos 👇 https://horaboa.com/painel/assinatura", "Vou ver isso e já te respondo", "Qualquer coisa me chama aqui 😊"];

const SEND_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m22 2-7 20-4-9-9-4z" />
    <path d="M22 2 11 13" />
  </svg>
);

function SendButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="wc-send ad-g-wa" disabled={pending} aria-label={label}>
      {SEND_ICON}
    </button>
  );
}

/** Caixa de resposta: texto livre dentro das 24h; depois disso, só mensagem pronta (regra da Meta). */
export function Composer({ id, open, hoursLeft, linked }: { id: string; open: boolean; hoursLeft: number; linked: boolean }) {
  const [state, action] = useActionState(sendReply, undefined);
  const text = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (state?.ok && text.current) text.current.value = "";
  }, [state?.ok]);

  if (!open) {
    return (
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <div className="wc-window closed">🟠 Passaram 24h desde a última mensagem. Pela regra da Meta, agora só dá para mandar uma mensagem pronta.</div>
        <div className="wc-compose">
          <select name="template" aria-label="Mensagem pronta" defaultValue="retomar">
            <option value="retomar">Retomar conversa: “Vi sua mensagem e quero te ajudar”</option>
            {linked && <option value="d15">Oferta: primeiro mês por R$ 9,90</option>}
          </select>
          <SendButton label="Enviar mensagem pronta" />
        </div>
        {state?.error && <p className="wc-cerr">{state.error}</p>}
      </form>
    );
  }
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <div className="wc-window">🟢 Pode responder à vontade por mais <b>{hoursLeft}h</b> (janela de 24h da Meta)</div>
      <div className="wc-quick">
        {QUICK.map((q) => (
          <button type="button" key={q} onClick={() => { if (text.current) { text.current.value = q; text.current.focus(); } }}>
            {q.length > 34 ? `${q.slice(0, 32)}…` : q}
          </button>
        ))}
      </div>
      <div className="wc-compose">
        <textarea
          ref={text}
          name="text"
          placeholder="Escreva sua resposta"
          aria-label="Resposta"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <SendButton label="Enviar" />
      </div>
      {state?.error && <p className="wc-cerr">{state.error}</p>}
    </form>
  );
}

/** Atualiza a tela sozinha para mostrar mensagens novas. */
export function AutoRefresh({ ms = 8000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, ms);
    return () => clearInterval(t);
  }, [router, ms]);
  return null;
}

/** Leva a conversa para a última mensagem. */
export function ScrollBottom({ dep }: { dep: string }) {
  useEffect(() => {
    const el = document.getElementById("wc-msgs");
    if (el) el.scrollTop = el.scrollHeight;
  }, [dep]);
  return null;
}
