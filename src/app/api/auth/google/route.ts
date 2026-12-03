import { NextResponse, type NextRequest } from "next/server";
import { googleLogin } from "@/lib/google-auth";

// Entrar com o Google. Duas formas:
// - JSON (o botão na nossa página manda o "crachá" do Google): responde com o endereço para onde ir;
// - formulário (modo redirecionamento do Google, ex.: celulares que não abrem a janela): redireciona direto.
export async function POST(req: NextRequest) {
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    // só aceita da nossa própria página
    const origin = req.headers.get("origin");
    if (!origin || new URL(origin).host !== req.headers.get("host")) return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
    const body = (await req.json().catch(() => ({}))) as { credential?: unknown };
    const r = await googleLogin(typeof body.credential === "string" ? body.credential : "");
    return NextResponse.json(r, { status: "error" in r ? 400 : 200 });
  }
  const form = await req.formData().catch(() => null);
  const csrf = form?.get("g_csrf_token");
  // proteção do Google contra pedidos falsos: o mesmo valor vem no cookie e no formulário
  if (!csrf || csrf !== req.cookies.get("g_csrf_token")?.value) return NextResponse.redirect(new URL("/entrar?erro=google", req.url), 303);
  const r = await googleLogin(String(form?.get("credential") ?? ""));
  return NextResponse.redirect(new URL("url" in r ? r.url : "/entrar?erro=google", req.url), 303);
}
