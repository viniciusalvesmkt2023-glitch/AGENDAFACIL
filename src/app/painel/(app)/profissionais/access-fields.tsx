"use client";

import { useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound } from "lucide-react";
import { Switch } from "@/components/switch";

/** Senha fácil de ditar: letras e números, sem os que confundem (0/O, 1/l). */
function newPassword() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const rnd = new Uint32Array(8);
  crypto.getRandomValues(rnd);
  return Array.from(rnd, (n) => chars[n % chars.length]).join("");
}

/**
 * Acesso ao app do profissional da equipe: e-mail e senha próprios.
 * Ele entra só na agenda (os dele) e no novo agendamento.
 */
export function AccessFields({ accessEmail, proName }: { accessEmail?: string | null; proName?: string }) {
  const had = !!accessEmail;
  const [on, setOn] = useState(had);
  const [email, setEmail] = useState(accessEmail ?? "");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);

  const message = () =>
    `Oi${proName ? `, ${proName.split(" ")[0]}` : ""}! Seu acesso à agenda:\n` +
    `Site: ${typeof window !== "undefined" ? window.location.origin : "https://www.horaboa.com"}/entrar\n` +
    `E-mail: ${email}\n` +
    (password ? `Senha: ${password}` : "Senha: a mesma de antes");

  return (
    <section className="fm-sec" data-testid="access-section">
      <h3><KeyRound /> Acesso ao app</h3>
      <input type="hidden" name="access" value={on ? "1" : "0"} />
      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-zinc-200 px-3 py-2.5">
        <span className="min-w-0 flex-1 text-sm font-semibold text-navy-900">Dar acesso ao app para ele</span>
        <Switch name="accessSwitch" label="Dar acesso ao app" checked={on} onChange={setOn} />
      </label>
      <p className="fm-d">
        {on
          ? "Ele entra no app com o próprio e-mail e senha, pelo mesmo endereço que você usa."
          : had
            ? "O acesso dele será removido quando você salvar."
            : "Ligue para ele entrar no app e ver a agenda dele."}
      </p>
      {on && (
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="accessEmail">E-mail de acesso</label>
            <input className="input" id="accessEmail" name="accessEmail" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@exemplo.com" required />
          </div>
          <div>
            <label className="label" htmlFor="accessPassword">{had ? "Nova senha (deixe vazio para manter)" : "Senha"}</label>
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <input
                  className="input pr-10"
                  id="accessPassword"
                  name="accessPassword"
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={had ? "••••••••" : "Mínimo 8 caracteres"}
                  minLength={password ? 8 : undefined}
                  required={!had}
                />
                <button type="button" className="absolute inset-y-0 right-2 grid place-items-center px-1 text-zinc-400" onClick={() => setShow((v) => !v)} aria-label={show ? "Esconder senha" : "Mostrar senha"}>
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <button type="button" className="btn-secondary shrink-0" onClick={() => (setPassword(newPassword()), setShow(true))} data-testid="access-generate">
                Gerar
              </button>
            </div>
          </div>
          <div className="rounded-xl bg-zinc-50 px-3 py-2.5 text-[13px] leading-relaxed text-zinc-600">
            <b className="block text-navy-900">O que ele pode fazer no app</b>
            ✅ Ver a agenda <span className="text-zinc-400">(só os agendamentos dele)</span>
            <br />✅ Criar novo agendamento <span className="text-zinc-400">(para ele mesmo)</span>
            <br />🚫 Mudar serviços, preços, horários, equipe e configurações
            <br />🚫 Ver finanças, clientes e faturamento
          </div>
          {email && (
            <button
              type="button"
              className="btn-secondary btn-sm w-full"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(message());
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                } catch {
                  /* sem permissão para copiar */
                }
              }}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copiado!" : "Copiar dados de acesso para mandar no WhatsApp"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
