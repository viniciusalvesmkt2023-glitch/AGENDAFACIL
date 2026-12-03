import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar — HoraBoa" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  // login salvo: quem já está conectado vai direto para o painel
  if (await getCurrentUser()) redirect("/painel");
  const { erro } = await searchParams;
  return <LoginForm googleError={erro === "google"} />;
}
