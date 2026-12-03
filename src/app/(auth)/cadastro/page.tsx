import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { readPendingGoogle } from "@/lib/google-auth";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Criar conta — HoraBoa" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  if (await getCurrentUser()) redirect("/painel");
  // Voltou do Google: completa só o negócio e o WhatsApp (nome e e-mail vêm do Google)
  const { google } = await searchParams;
  const g = google === "1" ? await readPendingGoogle() : null;
  return <SignupForm google={g ? { name: g.name, email: g.email } : undefined} />;
}
