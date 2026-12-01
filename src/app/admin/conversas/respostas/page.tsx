import "../../whatsapp-admin.css";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowUp, Paperclip, Trash2 } from "lucide-react";
import { requireAdmin } from "@/lib/admin";
import { listQuickReplies } from "@/lib/wa-chat";
import { deleteQuickReplyAction, moveQuickReplyAction } from "./actions";
import { QuickReplyForm } from "./form";

export const metadata = { title: "Respostas rápidas · Admin HoraBoa" };

/** Respostas rápidas do chat: botões acima da caixa de escrever, criados pelo admin. */
export default async function QuickRepliesPage() {
  await requireAdmin();
  const list = await listQuickReplies();
  return (
    <section className="ad-view on">
      <Link href="/admin/conversas" className="wc-backlink"><ArrowLeft /> Conversas</Link>
      <div className="ad-top">
        <div>
          <h1>Respostas rápidas</h1>
          <p>Aparecem como botões acima da caixa de escrever. O texto entra na caixa para você conferir antes de enviar; o arquivo vai com o texto como legenda.</p>
        </div>
      </div>

      <div className="wc-qr-grid">
        <div className="ad-card">
          <h3>Nova resposta</h3>
          <QuickReplyForm />
        </div>

        <div className="ad-card" data-testid="qr-list">
          <h3>Suas respostas <small>{list.length}</small></h3>
          {list.length === 0 && <p className="wc-qr-empty">Nenhuma ainda. Crie a primeira ao lado.</p>}
          <ul className="wc-qr-list">
            {list.map((q, i) => (
              <li key={q.id}>
                <div className="wc-qr-row">
                  <span className="wc-qr-title">
                    <b>{q.fileName && <Paperclip />} {q.title}</b>
                    <small>{q.body ? q.body.slice(0, 90) + (q.body.length > 90 ? "…" : "") : q.fileName}</small>
                  </span>
                  <span className="wc-qr-acts">
                    <form action={moveQuickReplyAction}>
                      <input type="hidden" name="id" value={q.id} />
                      <input type="hidden" name="dir" value="up" />
                      <button disabled={i === 0} aria-label={`Subir ${q.title}`} title="Subir"><ArrowUp /></button>
                    </form>
                    <form action={moveQuickReplyAction}>
                      <input type="hidden" name="id" value={q.id} />
                      <input type="hidden" name="dir" value="down" />
                      <button disabled={i === list.length - 1} aria-label={`Descer ${q.title}`} title="Descer"><ArrowDown /></button>
                    </form>
                    <form action={deleteQuickReplyAction}>
                      <input type="hidden" name="id" value={q.id} />
                      <button className="wc-qr-del" aria-label={`Apagar ${q.title}`} title="Apagar"><Trash2 /></button>
                    </form>
                  </span>
                </div>
                <details className="wc-var-box">
                  <summary><span className="wc-open">Editar</span></summary>
                  <QuickReplyForm reply={q} />
                </details>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
