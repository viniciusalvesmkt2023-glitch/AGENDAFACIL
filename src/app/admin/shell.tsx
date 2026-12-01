"use client";

import { createContext, useContext, useEffect, useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { Menu, Moon, Sun } from "lucide-react";
import { setAdminTheme } from "./theme-action";

// Moldura do admin: menu lateral recolhível (já começa recolhido nas Conversas) e tema claro/escuro.
type ShellCtx = { collapsed: boolean; toggle: () => void; dark: boolean; setDark: (d: boolean) => void };
const Ctx = createContext<ShellCtx>({ collapsed: false, toggle: () => {}, dark: false, setDark: () => {} });

const startsCollapsed = (path: string) => path.startsWith("/admin/conversas") && !path.startsWith("/admin/conversas/respostas");

export function AdminShell({ initialDark, children }: { initialDark: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(() => startsCollapsed(path));
  const [dark, setDarkState] = useState(initialDark);
  const [, start] = useTransition();
  // Mudou de tela: as Conversas abrem com o menu recolhido; as outras, com o menu aberto
  useEffect(() => setCollapsed(startsCollapsed(path)), [path]);
  const setDark = (d: boolean) => {
    setDarkState(d);
    start(() => setAdminTheme(d ? "DARK" : "LIGHT"));
  };
  return (
    <Ctx.Provider value={{ collapsed, toggle: () => setCollapsed((c) => !c), dark, setDark }}>
      <div className={`ad ${dark ? "ad-dark" : ""} ${collapsed ? "ad-collapsed" : ""}`}>{children}</div>
    </Ctx.Provider>
  );
}

/** Botão ☰ que abre e fecha o menu lateral. */
export function MenuToggle() {
  const { collapsed, toggle } = useContext(Ctx);
  return (
    <button type="button" className="ad-burger" onClick={toggle} aria-label={collapsed ? "Abrir menu" : "Recolher menu"} aria-expanded={!collapsed} data-testid="menu-toggle">
      <Menu />
    </button>
  );
}

/** Claro / Escuro (fica salvo na conta). */
export function ThemeToggle() {
  const { dark, setDark } = useContext(Ctx);
  return (
    <div className="ad-theme" role="group" aria-label="Tema do admin">
      <button type="button" className={dark ? "" : "on"} aria-pressed={!dark} onClick={() => setDark(false)}>
        <Sun /> Claro
      </button>
      <button type="button" className={dark ? "on" : ""} aria-pressed={dark} onClick={() => setDark(true)} data-testid="theme-dark">
        <Moon /> Escuro
      </button>
    </div>
  );
}
