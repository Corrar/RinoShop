import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { GCAL_COOKIE, calendarConnectEnabled, startCalendarFlow } from "@/lib/google-calendar";
import { clientIp, memoryRateLimit } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";

const back = (origin: string, code: string) => NextResponse.redirect(new URL(`/painel/loja?secao=servico&agenda=${code}`, origin), 303);

/**
 * Botão "Conectar Google Agenda" do painel: guarda a tentativa num cookie assinado
 * (amarrado à loja de quem está logado) e manda para a tela de permissão do Google.
 * A volta chega em /api/auth/google/callback, o mesmo endereço do login.
 */
export async function GET(request: NextRequest) {
  // o retorno cadastrado no Google é o endereço oficial: começa nele para o cookie valer na volta
  const official = new URL(siteUrl());
  if (request.nextUrl.host !== official.host && process.env.NODE_ENV === "production") {
    return NextResponse.redirect(new URL(request.nextUrl.pathname, official), 307);
  }
  const origin = request.nextUrl.origin;
  // só começa a partir do próprio painel: um link em outro site não joga o lojista na tela do Google
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin" && from !== "none") return NextResponse.redirect(new URL("/painel/loja?secao=servico", origin), 303);
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/entrar?next=/painel/loja", origin), 303);
  if (!calendarConnectEnabled()) return back(origin, "indisponivel");
  const store = await db.store.findFirst({ where: { ownerId: user.id, deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!store) return NextResponse.redirect(new URL("/cadastro/empresa", origin), 303);
  if (!memoryRateLimit(`gcal-start:${await clientIp()}`, 20, 10 * 60).ok) return back(origin, "muitas-tentativas");

  const { url, cookie, maxAge } = await startCalendarFlow(store.id);
  const res = NextResponse.redirect(url, 303);
  // Lax: a volta do Google é uma navegação GET de primeiro nível, e o cookie vai junto
  res.cookies.set(GCAL_COOKIE, cookie, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/auth", maxAge });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
