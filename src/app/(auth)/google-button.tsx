"use client";

import { useEffect, useRef, useState } from "react";

type GoogleId = {
  initialize: (o: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
};
declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleId } };
  }
}

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

/** Botão "Entrar com o Google" / "Criar conta com o Google" (desenhado pelo próprio Google). Sem o ID do cliente, não aparece. */
export function GoogleButton({ text, divider }: { text: "signin_with" | "signup_with"; divider: "before" | "after" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!CLIENT_ID) return;
    const init = () => {
      const g = window.google?.accounts?.id;
      if (!g || !ref.current) return;
      g.initialize({
        client_id: CLIENT_ID,
        context: text === "signup_with" ? "signup" : "signin",
        ux_mode: "popup",
        callback: async (r: { credential?: string }) => {
          setBusy(true);
          setError(null);
          try {
            const res = await fetch("/api/auth/google", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ credential: r.credential }) });
            const j = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
            if (j.url) return window.location.assign(j.url);
            setError(j.error ?? "Não foi possível entrar com o Google. Tente de novo.");
          } catch {
            setError("Sem conexão. Tente de novo.");
          }
          setBusy(false);
        },
      });
      g.renderButton(ref.current, { type: "standard", theme: "outline", size: "large", text, shape: "rectangular", logo_alignment: "center", locale: "pt-BR", width: Math.max(220, Math.min(400, ref.current.offsetWidth || 320)) });
    };
    if (window.google?.accounts?.id) return init();
    const existing = document.getElementById("gsi-client") as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", init);
      return () => existing.removeEventListener("load", init);
    }
    const s = document.createElement("script");
    s.id = "gsi-client";
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = init;
    document.head.appendChild(s);
  }, [text]);

  if (!CLIENT_ID) return null;
  const line = <div className="au-div">{divider === "before" ? "ou" : "ou preencha"}</div>;
  return (
    <div className="au-google" data-testid="google-area">
      {divider === "before" && line}
      <div ref={ref} data-testid="google-button" style={{ display: "flex", justifyContent: "center", minHeight: 44 }} />
      {busy && <p className="au-sub" style={{ textAlign: "center", marginTop: 8 }}>Entrando com o Google...</p>}
      {error && <p className="au-sub" role="alert" style={{ textAlign: "center", marginTop: 8, color: "#dc2626" }}>{error}</p>}
      {divider === "after" && line}
    </div>
  );
}
