import "./admin.css";
import type { Viewport } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/admin";
import { UNANSWERED_CONVERSATIONS } from "@/lib/admin-stats";
import { db } from "@/lib/db";
import { BrandIcon } from "@/components/ui";
import { AdminSideNav, AdminTabs } from "./nav";
import { AdminShell, ThemeToggle } from "./shell";

export const metadata = { title: "Admin · HoraBoa", robots: { index: false } };
// No celular, o teclado encolhe a tela (a caixa de escrever do chat fica acima dele)
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

/** Painel admin do HoraBoa (só para os e-mails em ADMIN_EMAILS). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  const [pending, unread] = await Promise.all([
    db.payment.count({ where: { status: "PENDING", createdAt: { gte: new Date(Date.now() - 86_400_000) } } }),
    // Conversas esperando: novas (falta aceitar) e abertas com mensagem não lida
    db.waConversation.count({ where: UNANSWERED_CONVERSATIONS }),
  ]);
  return (
    <AdminShell initialDark={user.adminTheme === "DARK"}>
      <div className="ad-app">
        <aside className="ad-side" aria-label="Menu do admin">
          <Link href="/admin" className="ad-brand"><BrandIcon className="h-[30px] w-[30px]" />Hora<span>Boa</span><em>ADMIN</em></Link>
          <AdminSideNav pending={pending} unread={unread} />
          <ThemeToggle />
          <div className="ad-me">
            <span className="ad-av ad-g-brand">{user.name.charAt(0).toUpperCase()}</span>
            <div className="min-w-0"><b className="truncate">{user.name.split(" ")[0]}</b><span className="block truncate">{user.email}</span></div>
          </div>
          <Link href="/painel" className="ad-nav"><span className="ad-ic ad-soft-ic"><ArrowLeft /></span>Meu painel</Link>
        </aside>
        <main className="ad-main">{children}</main>
      </div>
      <AdminTabs unread={unread} />
    </AdminShell>
  );
}
