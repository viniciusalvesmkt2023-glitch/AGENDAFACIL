"use server";

import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";

/** Tema do admin (claro ou escuro), salvo na conta. */
export async function setAdminTheme(theme: "LIGHT" | "DARK") {
  const user = await requireAdmin();
  if (theme !== "LIGHT" && theme !== "DARK") return;
  await db.user.update({ where: { id: user.id }, data: { adminTheme: theme } });
}
