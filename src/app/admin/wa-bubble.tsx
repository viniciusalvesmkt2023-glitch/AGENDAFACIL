export type BubbleMedia = { id: string; kind: string; status: string | null; mime: string | null; name: string | null; size: number | null; voice: boolean };

const LABELS = ["📷 Foto", "🎤 Áudio", "🎥 Vídeo", "📄 Documento", "Figurinha", "🎤 Mensagem de voz"];
const fileSize = (n: number | null) => (!n ? "" : n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Legenda de uma mídia (tira o rótulo automático, ex.: "📷 Foto: oi" → "oi"). */
function captionOf(body: string, m: BubbleMedia) {
  let t = body;
  for (const l of LABELS) if (t === l || t.startsWith(`${l}: `)) t = t.slice(l.length).replace(/^: /, "");
  if (m.kind === "document" && m.name && t === m.name) t = "";
  return t.trim();
}

/** Foto, figurinha, áudio, vídeo ou documento dentro da bolha. */
function Media({ m }: { m: BubbleMedia }) {
  const src = `/admin/conversas/midia/${m.id}`;
  if (m.status === "PENDING") return <span className="wc-media-wait">Carregando arquivo…</span>;
  if (m.status === "LARGE") return <span className="wc-media-wait">Arquivo grande ({fileSize(m.size)}): abra no celular.</span>;
  if (m.status !== "OK") return <span className="wc-media-wait">Não foi possível baixar este arquivo da Meta.</span>;
  if (m.kind === "image" || m.kind === "sticker") {
    return (
      <a href={src} target="_blank" rel="noopener noreferrer" className={m.kind === "sticker" ? "wc-sticker" : "wc-photo"}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={m.kind === "sticker" ? "Figurinha" : "Foto"} loading="lazy" />
      </a>
    );
  }
  if (m.kind === "audio") {
    return (
      <span className="wc-audio">
        {m.voice && <small>🎤 Mensagem de voz</small>}
        <audio src={src} controls preload="metadata" />
      </span>
    );
  }
  if (m.kind === "video") return <video src={src} controls preload="metadata" className="wc-video" />;
  return (
    <a href={`${src}?baixar=1`} className="wc-doc">
      <span>📄</span>
      <span>
        <b>{m.name ?? "Documento"}</b>
        <small>{[m.mime?.split("/")[1]?.toUpperCase(), fileSize(m.size)].filter(Boolean).join(" · ")} · baixar</small>
      </span>
    </a>
  );
}

/** Bolha de mensagem do WhatsApp (chat e prévia dos modelos no admin). */
export function WaBubble({
  body,
  out,
  time,
  tag,
  from,
  buttons,
  failed,
  error,
  highlightVars,
  media,
  read,
}: {
  body: string;
  out?: boolean;
  time?: string;
  tag?: string;
  from?: string;
  buttons?: string[];
  failed?: boolean;
  error?: string | null;
  highlightVars?: boolean;
  media?: BubbleMedia | null;
  read?: boolean;
}) {
  const text = media ? captionOf(body, media) : body;
  const parts = highlightVars ? text.split(/(\{\w+\})/g) : [text];
  return (
    <>
      <div className={`wc-bub ${out ? "out" : ""} ${failed ? "fail" : ""} ${media?.kind === "sticker" && media.status === "OK" ? "is-sticker" : ""}`}>
        {from && <span className="wc-from">{from}</span>}
        {tag && <><span className="wc-tag">🎯 {tag}</span><br /></>}
        {media && <Media m={media} />}
        {parts.map((p, i) => (highlightVars && /^\{\w+\}$/.test(p) ? <span key={i} className="wc-var">{p}</span> : p))}
        {time && <span className={`wc-tm ${read ? "read" : ""}`}>{time}</span>}
        {failed && <span className="wc-errtx">Não entregue{error ? `: ${error}` : ""}</span>}
      </div>
      {buttons && buttons.length > 0 && (
        <div className="wc-btns">
          {buttons.map((b) => (
            <span key={b}>{b}</span>
          ))}
        </div>
      )}
    </>
  );
}
