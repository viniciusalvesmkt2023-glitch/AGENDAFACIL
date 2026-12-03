import { CalendarOff, LogOut } from "lucide-react";
import { redirect } from "next/navigation";
import { isStaff, requireUser } from "@/lib/auth";
import { hasAccess } from "@/lib/subscription";
import { logout } from "@/app/(auth)/actions";

/** Profissional da equipe quando a assinatura do estabelecimento não está ativa. */
export default async function UnavailablePage() {
  const user = await requireUser({ staff: true });
  if (!isStaff(user) || hasAccess(user.business)) redirect("/painel");
  return (
    <div className="card mx-auto max-w-md p-6 text-center">
      <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-amber-50 text-amber-600">
        <CalendarOff className="h-6 w-6" />
      </span>
      <h1 className="text-lg font-bold">Agenda indisponível no momento</h1>
      <p className="mt-2 text-sm text-zinc-500">A agenda de {user.business.name} está pausada. Fale com o dono para voltar a usar.</p>
      <form action={logout} className="mt-5">
        <button className="btn-secondary w-full">
          <LogOut className="h-4 w-4" /> Sair
        </button>
      </form>
    </div>
  );
}
