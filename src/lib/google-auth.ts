import "server-only";
import { cookies } from "next/headers";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { db } from "./db";
import { createSession } from "./auth";

// Entrar / criar conta com o Google (Google Identity Services).
// O botão do Google devolve um "crachá" (ID token) assinado pelo Google; aqui conferimos a assinatura
// com as chaves públicas do Google, se é para o nosso app (ID do cliente) e se o e-mail foi verificado.

const JWKS_URL = process.env.GOOGLE_JWKS_URL || "https://www.googleapis.com/oauth2/v3/certs";
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export const googleClientId = () => process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || null;

export type GoogleProfile = { sub: string; email: string; name: string };

export async function verifyGoogleCredential(credential: string): Promise<GoogleProfile | null> {
  const clientId = googleClientId();
  if (!clientId || !credential || credential.length > 4096) return null;
  jwks ??= createRemoteJWKSet(new URL(JWKS_URL));
  try {
    const { payload } = await jwtVerify(credential, jwks, { audience: clientId, issuer: ["https://accounts.google.com", "accounts.google.com"] });
    if (payload.email_verified !== true || typeof payload.email !== "string" || typeof payload.sub !== "string") return null;
    return { sub: payload.sub, email: payload.email.trim().toLowerCase(), name: typeof payload.name === "string" ? payload.name.trim() : "" };
  } catch {
    return null;
  }
}

// ---- Cadastro pelo Google em andamento: guarda (assinado, por 30 min) quem é a pessoa até ela completar os dados ----

const PENDING = "hb_google_signup";
const secret = () => {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET não configurado.");
  return new TextEncoder().encode(s);
};

export async function setPendingGoogle(p: GoogleProfile) {
  const token = await new SignJWT({ sub: p.sub, email: p.email, name: p.name, k: "google-signup" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30m")
    .sign(secret());
  (await cookies()).set(PENDING, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 30 * 60 });
}

export async function readPendingGoogle(): Promise<GoogleProfile | null> {
  const token = (await cookies()).get(PENDING)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.k !== "google-signup" || typeof payload.sub !== "string" || typeof payload.email !== "string") return null;
    return { sub: payload.sub, email: payload.email, name: typeof payload.name === "string" ? payload.name : "" };
  } catch {
    return null;
  }
}

export async function clearPendingGoogle() {
  (await cookies()).delete(PENDING);
}

/**
 * Entrar com o Google: quem já tem conta (pelo Google ou pelo mesmo e-mail) entra direto;
 * quem é novo vai completar o cadastro (nome do negócio e WhatsApp), sem senha.
 */
export async function googleLogin(credential: string): Promise<{ url: string } | { error: string }> {
  const g = await verifyGoogleCredential(credential);
  if (!g) return { error: "Não foi possível confirmar sua conta Google. Tente de novo." };
  const user = (await db.user.findUnique({ where: { googleId: g.sub } })) ?? (await db.user.findUnique({ where: { email: g.email } }));
  if (user) {
    if (user.role === "STAFF") {
      const pro = user.professionalId ? await db.professional.findUnique({ where: { id: user.professionalId }, select: { active: true } }) : null;
      if (!pro?.active) return { error: "Seu acesso à agenda está desativado. Fale com o dono do estabelecimento." };
    }
    await db.user.update({ where: { id: user.id }, data: { googleId: user.googleId ?? g.sub, failedLogins: 0, lockedUntil: null } });
    await createSession({ userId: user.id, businessId: user.businessId, sessionVersion: user.sessionVersion, remember: true });
    return { url: "/painel" };
  }
  await setPendingGoogle(g);
  return { url: "/cadastro?google=1" };
}
