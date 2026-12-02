import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/brand";
import { LINK_TARGETS, templateDef, type LinkTarget } from "@/lib/funnel-rules";

// Botões de link das mensagens do funil: conta o clique e leva para a página certa.
export async function GET(_: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const go = (path: string) => NextResponse.redirect(`${appUrl()}${path}`, 302);
  if (token in LINK_TARGETS) return go(LINK_TARGETS[token as LinkTarget]);
  // O segundo botão de link da mensagem usa o mesmo código com ".2" no final
  const second = token.endsWith(".2");
  const code = second ? token.slice(0, -2) : token;
  const send = /^[A-Za-z0-9_-]{10,100}$/.test(code) ? await db.funnelSend.findUnique({ where: { token: code } }) : null;
  if (!send) return go("/painel");
  if (!send.clickedAt) await db.funnelSend.update({ where: { id: send.id }, data: { clickedAt: new Date() } });
  const def = templateDef(send.templateKey);
  const target = second ? def?.link2?.target : def?.link?.target;
  return go(target ? LINK_TARGETS[target] : "/painel");
}
