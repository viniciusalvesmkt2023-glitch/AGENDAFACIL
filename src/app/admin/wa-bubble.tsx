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
}) {
  const parts = highlightVars ? body.split(/(\{\w+\})/g) : [body];
  return (
    <>
      <div className={`wc-bub ${out ? "out" : ""} ${failed ? "fail" : ""}`}>
        {from && <span className="wc-from">{from}</span>}
        {tag && <><span className="wc-tag">🎯 {tag}</span><br /></>}
        {parts.map((p, i) => (highlightVars && /^\{\w+\}$/.test(p) ? <span key={i} className="wc-var">{p}</span> : p))}
        {time && <span className="wc-tm">{time}</span>}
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
