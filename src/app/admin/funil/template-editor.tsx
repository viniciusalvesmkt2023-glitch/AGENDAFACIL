"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { saveTemplate } from "./actions";

function Save() {
  const { pending } = useFormStatus();
  return (
    <button className="wc-btn ad-g-brand" disabled={pending} style={{ justifySelf: "start" }}>
      {pending ? "Enviando..." : "Salvar e enviar para aprovação"}
    </button>
  );
}

/** Editar o texto de um modelo (vira uma versão nova que a Meta precisa aprovar). */
export function TemplateEditor({ templateKey, body }: { templateKey: string; body: string }) {
  const [state, action] = useActionState(saveTemplate, undefined);
  return (
    <form action={action} className="wc-edit">
      <input type="hidden" name="key" value={templateKey} />
      <textarea name="body" defaultValue={body} aria-label="Texto da mensagem" maxLength={1000} />
      <small>
        Variáveis: <code>{"{nome}"}</code> <code>{"{negocio}"}</code> <code>{"{n}"}</code> <code>{"{falta}"}</code> <code>{"{data}"}</code>. O texto não pode começar nem terminar
        com uma variável. Enquanto a versão nova está em análise, a aprovada continua sendo enviada.
      </small>
      {state?.error && <p className="wc-err" style={{ margin: 0 }}>{state.error}</p>}
      {state?.ok && <p className="wc-ok" style={{ margin: 0 }}>✓ {state.ok}</p>}
      <Save />
    </form>
  );
}

/** Botão que mostra que está trabalhando enquanto a ação roda. */
export function PendingButton({ children, pending, className }: { children: React.ReactNode; pending: string; className: string }) {
  const { pending: busy } = useFormStatus();
  return (
    <button className={className} disabled={busy} aria-busy={busy}>
      {busy ? pending : children}
    </button>
  );
}
