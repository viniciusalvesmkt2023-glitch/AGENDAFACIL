"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Paperclip } from "lucide-react";
import { saveQuickReplyAction } from "./actions";

type Reply = { id: string; title: string; body: string | null; fileName: string | null };

function Save({ editing }: { editing: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="wc-btn ad-g-brand" disabled={pending} style={{ justifySelf: "start" }}>
      {pending ? "Salvando..." : editing ? "Salvar alterações" : "Criar resposta"}
    </button>
  );
}

/** Criar ou editar uma resposta rápida (texto e/ou um arquivo). */
export function QuickReplyForm({ reply }: { reply?: Reply }) {
  const [state, action] = useActionState(saveQuickReplyAction, undefined);
  const form = useRef<HTMLFormElement>(null);
  const [removeFile, setRemoveFile] = useState(false);
  useEffect(() => {
    if (state?.savedAt && !reply) form.current?.reset();
  }, [state?.savedAt, reply]);
  return (
    <form ref={form} action={action} className="wc-edit wc-qr-form">
      {reply && <input type="hidden" name="id" value={reply.id} />}
      <label className="wc-qr-field">
        <span>Nome do botão</span>
        <input name="title" defaultValue={reply?.title} maxLength={40} required placeholder="Ex.: Link dos planos" />
      </label>
      <label className="wc-qr-field">
        <span>Texto</span>
        <textarea name="body" defaultValue={reply?.body ?? ""} maxLength={4000} placeholder="Ex.: Oi, {nome}! Segue o link dos planos: https://horaboa.com/painel/assinatura" />
      </label>
      <small>
        Use <code>{"{nome}"}</code> para colocar o primeiro nome da pessoa. Com arquivo, o texto vai como legenda.
      </small>
      <label className="wc-qr-field">
        <span>Arquivo (opcional, até 3,5 MB)</span>
        <input name="file" type="file" accept="image/jpeg,image/png,application/pdf,video/mp4,audio/*,.doc,.docx,.xls,.xlsx,.txt,.csv" />
      </label>
      {reply?.fileName && (
        <label className="wc-qr-check">
          <input type="checkbox" checked={removeFile} onChange={(e) => setRemoveFile(e.target.checked)} />
          <Paperclip /> Tirar o arquivo atual ({reply.fileName})
          {removeFile && <input type="hidden" name="removeFile" value="1" />}
        </label>
      )}
      {state?.error && <p className="wc-err" style={{ margin: 0 }}>{state.error}</p>}
      {state?.savedAt && <p className="wc-ok" style={{ margin: 0 }}>✓ Salvo. Já aparece no chat.</p>}
      <Save editing={!!reply} />
    </form>
  );
}
