"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Mic, Paperclip, SendHorizontal, Square, Trash2, X } from "lucide-react";
import { relogio, useRecorder } from "./use-recorder";
import { sendMediaAction, sendQuickFileAction, sendTemplateAction, sendTextAction, type SendState } from "./actions";

export type QuickReplyChip = { id: string; title: string; body: string | null; fileName: string | null };

const MAX_SEND = Math.floor(3.5 * 1024 * 1024);
const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Caixa de resposta: texto, arquivo, áudio e respostas rápidas (24h abertas); mensagem pronta (fechadas). */
export function Composer({
  id,
  open,
  linked,
  quickReplies,
  firstName,
}: {
  id: string;
  open: boolean;
  linked: boolean;
  quickReplies: QuickReplyChip[];
  firstName: string;
}) {
  if (!open) return <TemplateForm id={id} linked={linked} />;
  return <ReplyForm key={id} id={id} quickReplies={quickReplies} firstName={firstName} />;
}

function ReplyForm({ id, quickReplies, firstName }: { id: string; quickReplies: QuickReplyChip[]; firstName: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [quick, setQuick] = useState<QuickReplyChip | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const rec = useRecorder();
  const phone = usePhone();

  const clear = () => {
    setText("");
    setFile(null);
    setQuick(null);
    rec.discard();
    if (fileInput.current) fileInput.current.value = "";
  };

  const send = () => {
    if (pending) return;
    setMsg(null);
    const fd = new FormData();
    fd.set("id", id);
    let action: (fd: FormData) => Promise<SendState>;
    if (rec.state === "pronto" && rec.file) {
      fd.set("file", rec.file);
      fd.set("recording", "1");
      action = sendMediaAction;
    } else if (file) {
      fd.set("file", file);
      fd.set("caption", text);
      action = sendMediaAction;
    } else if (quick?.fileName) {
      fd.set("quickReplyId", quick.id);
      fd.set("caption", text);
      action = sendQuickFileAction;
    } else {
      if (!text.trim()) return;
      fd.set("text", text);
      action = sendTextAction;
    }
    start(async () => {
      const r = await action(fd);
      if (r.ok) {
        clear();
        router.refresh();
      } else setMsg(r.message ?? "Não foi possível enviar.");
    });
  };

  const pickQuick = (q: QuickReplyChip) => {
    setMsg(null);
    const body = (q.body ?? "").replaceAll("{nome}", firstName || "");
    if (q.fileName) {
      setFile(null);
      setQuick(q);
      setText(body);
    } else {
      setText((t) => (t.trim() ? `${t.trimEnd()}\n${body}` : body));
    }
    requestAnimationFrame(() => box.current?.focus());
  };

  const recording = rec.state === "gravando";
  const hasAttachment = Boolean(file || quick?.fileName || rec.state === "pronto");
  const canSend = !pending && !recording && (hasAttachment || Boolean(text.trim()));

  return (
    <div className="wc-composer">
      <div className="wc-quick" data-testid="quick-replies">
        {quickReplies.map((q) => (
          <button key={q.id} type="button" onClick={() => pickQuick(q)} title={q.body ?? q.fileName ?? ""}>
            {q.fileName && <Paperclip />}
            {q.title}
          </button>
        ))}
        <Link href="/admin/conversas/respostas" className="wc-quick-edit">
          {quickReplies.length ? "Editar respostas" : "+ Criar respostas rápidas"}
        </Link>
      </div>

      {(file || quick?.fileName) && (
        <div className="wc-attach">
          <Paperclip />
          <span>
            {file ? file.name : quick!.fileName}
            {file && <small> · {size(file.size)}</small>}
          </span>
          <button type="button" aria-label="Tirar anexo" onClick={() => (setFile(null), setQuick(null), fileInput.current && (fileInput.current.value = ""))}>
            <X />
          </button>
        </div>
      )}
      {rec.state === "pronto" && rec.url && (
        <div className="wc-attach is-audio">
          <Mic />
          <audio src={rec.url} controls preload="metadata" />
          <button type="button" aria-label="Descartar áudio" onClick={rec.discard}>
            <Trash2 />
          </button>
        </div>
      )}

      <div className="wc-compose">
        <input
          ref={fileInput}
          type="file"
          hidden
          data-testid="file-input"
          accept="image/jpeg,image/png,application/pdf,video/mp4,audio/*,.doc,.docx,.xls,.xlsx,.txt,.csv"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setMsg(null);
            if (f && f.size > MAX_SEND) {
              setMsg(`Arquivo muito grande (${size(f.size)}). O máximo pelo painel é 3,5 MB.`);
              e.target.value = "";
              return;
            }
            setQuick(null);
            setFile(f);
          }}
        />
        <div className="wc-tools">
          <button type="button" className="wc-tool" onClick={() => fileInput.current?.click()} disabled={recording || pending} aria-label="Anexar foto, PDF ou arquivo" title="Anexar foto, PDF ou arquivo">
            <Paperclip />
          </button>
          {recording ? (
            <button type="button" className="wc-tool is-rec" onClick={rec.stop} aria-label="Parar gravação" title="Parar gravação">
              <Square />
            </button>
          ) : (
            <button type="button" className="wc-tool" onClick={rec.start} disabled={pending || Boolean(file || quick?.fileName)} aria-label="Gravar áudio" title="Gravar áudio">
              <Mic />
            </button>
          )}
        </div>
        {recording ? (
          <div className="wc-recording">
            <span className="wc-dot" /> Gravando… {relogio(rec.seconds)}
            <button type="button" onClick={rec.discard}>Cancelar</button>
          </div>
        ) : (
          <textarea
            ref={box}
            name="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Resposta"
            placeholder={hasAttachment ? (rec.state === "pronto" ? "Áudio pronto para enviar" : "Legenda (opcional)") : phone ? "Mensagem" : "Escreva sua resposta (Enter envia, Shift+Enter pula linha)"}
            disabled={rec.state === "pronto"}
            onKeyDown={(e) => {
              // No celular o Enter pula linha (como no WhatsApp); envia pelo botão
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !phone) {
                e.preventDefault();
                if (canSend) send();
              }
            }}
          />
        )}
        <button type="button" className="wc-send ad-g-wa" disabled={!canSend} onClick={send} aria-label="Enviar">
          {pending ? <LoaderCircle className="animate-spin" /> : <SendHorizontal />}
        </button>
      </div>
      {(msg || rec.error) && <p className="wc-cerr">{msg ?? rec.error}</p>}
    </div>
  );
}

function TemplateForm({ id, linked }: { id: string; linked: boolean }) {
  const router = useRouter();
  const [template, setTemplate] = useState("retomar");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="wc-composer">
      <div className="wc-window closed">Passaram 24h desde a última mensagem dele: pela regra da Meta, só dá para mandar uma mensagem pronta.</div>
      <div className="wc-compose">
        <select name="template" value={template} onChange={(e) => setTemplate(e.target.value)} aria-label="Mensagem pronta">
          <option value="retomar">Retomar conversa: “Vi sua mensagem e quero te ajudar”</option>
          {linked && <option value="d15">Oferta: primeiro mês por R$ 9,90</option>}
        </select>
        <button
          type="button"
          className="wc-send ad-g-wa"
          disabled={pending}
          aria-label="Enviar mensagem pronta"
          onClick={() => {
            setMsg(null);
            const fd = new FormData();
            fd.set("id", id);
            fd.set("template", template);
            start(async () => {
              const r = await sendTemplateAction(fd);
              if (r.ok) router.refresh();
              else setMsg(r.message ?? "Não foi possível enviar.");
            });
          }}
        >
          {pending ? <LoaderCircle className="animate-spin" /> : <SendHorizontal />}
        </button>
      </div>
      {msg && <p className="wc-cerr">{msg}</p>}
    </div>
  );
}

/** Tela de celular (chat em tela cheia). */
function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 999px)");
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return phone;
}

/** Atualiza a tela sozinha para mostrar mensagens novas. */
export function AutoRefresh({ ms = 8000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      // Não atualiza enquanto a pessoa grava áudio ou escreve (não perde o que está fazendo)
      const typing = document.activeElement?.tagName === "TEXTAREA" && (document.activeElement as HTMLTextAreaElement).value;
      if (document.visibilityState === "visible" && !typing && !document.querySelector(".wc-recording")) router.refresh();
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
