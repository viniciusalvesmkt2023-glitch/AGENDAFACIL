"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signup } from "../actions";
import { ErrorBox, Field, GoButton, PasswordField } from "../fields";
import { GoogleButton } from "../google-button";

/** (11) 98765-4321 enquanto digita. */
function maskPhone(value: string) {
  const d = value.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function SignupForm({ google }: { google?: { name: string; email: string } }) {
  const [state, action] = useActionState(signup, undefined);
  const v = state?.values;
  return (
    <>
      <h1>{google ? "Falta pouco!" : "Crie sua conta grátis"}</h1>
      <p className="au-sub">7 dias para testar tudo, sem cartão. Leva menos de 1 minuto.</p>
      {google ? (
        <div className="au-gok" data-testid="google-connected">
          <span aria-hidden="true">✓</span>
          <span>
            <b>Conta Google conectada.</b> Falta só o nome do seu negócio e o WhatsApp.
          </span>
        </div>
      ) : (
        <GoogleButton text="signup_with" divider="after" />
      )}
      <form action={action}>
        {google && <input type="hidden" name="google" value="1" />}
        <ErrorBox error={state?.error} />
        <Field id="name" label="Seu nome" icon="user" required autoComplete="name" placeholder="Seu nome" defaultValue={v?.name ?? google?.name} key={`n${v?.name ?? google?.name ?? ""}`} />
        <Field id="businessName" label="Nome do estabelecimento" icon="shop" required placeholder="Ex.: Barbearia do João" defaultValue={v?.businessName} key={`b${v?.businessName ?? ""}`} />
        <Field
          id="whatsapp"
          label="Seu WhatsApp"
          icon="phone"
          type="tel"
          inputMode="tel"
          required
          autoComplete="tel-national"
          placeholder="(11) 98765-4321"
          hint="A gente te manda dicas do teste por aqui. Dá para sair quando quiser."
          onInput={(e) => (e.currentTarget.value = maskPhone(e.currentTarget.value))}
          defaultValue={v?.whatsapp}
          key={`w${v?.whatsapp ?? ""}`}
        />
        {google ? (
          <Field id="email" label="E-mail (da sua conta Google)" icon="mail" type="email" readOnly defaultValue={google.email} />
        ) : (
          <>
            <Field id="email" label="E-mail" icon="mail" type="email" required autoComplete="email" placeholder="voce@exemplo.com" defaultValue={v?.email} key={`e${v?.email ?? ""}`} />
            <PasswordField id="password" label="Senha" required minLength={8} autoComplete="new-password" placeholder="Crie uma senha" hint="Pelo menos 8 caracteres." />
          </>
        )}
        <label className="au-keep">
          <input type="checkbox" name="acceptTerms" required defaultChecked={v?.acceptTerms === "on"} />
          <span>
            Li e aceito os <Link href="/termos" target="_blank">Termos de Uso</Link> e a <Link href="/privacidade" target="_blank">Política de Privacidade</Link>.
          </span>
        </label>
        <GoButton pending="Criando sua conta...">Criar conta grátis</GoButton>
      </form>
      <div className="au-div">Já tem conta?</div>
      <Link className="au-alt" href="/entrar">Entrar</Link>
    </>
  );
}
