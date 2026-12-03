import { requireActiveUser } from "@/lib/auth";

// Telas que exigem teste grátis ou assinatura ativa
export default async function ActiveLayout({ children }: { children: React.ReactNode }) {
  // O profissional da equipe passa aqui (cada tela/ação abaixo decide se ele pode usar)
  await requireActiveUser({ staff: true });
  return children;
}
