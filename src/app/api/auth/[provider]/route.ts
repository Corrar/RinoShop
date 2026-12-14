import { NextResponse, type NextRequest } from "next/server";
import { FLOW_COOKIE, isProvider, providerEnabled, startFlow } from "@/lib/oauth";
import { clientIp, memoryRateLimit } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { safeNext } from "@/app/(auth)/safe-next";

/** Botão "Continuar com Google/Apple": guarda a tentativa num cookie assinado e vai para o provedor */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/auth/[provider]">) {
  const { provider } = await ctx.params;
  // o retorno cadastrado no provedor é o endereço oficial: começa nele para o cookie valer na volta
  const official = new URL(siteUrl());
  if (request.nextUrl.host !== official.host && process.env.NODE_ENV === "production") {
    return NextResponse.redirect(new URL(request.nextUrl.pathname + request.nextUrl.search, official), 307);
  }
  const login = new URL("/entrar", request.nextUrl.origin);
  if (!isProvider(provider) || !providerEnabled(provider)) {
    login.searchParams.set("erro", "indisponivel");
    return NextResponse.redirect(login, 303);
  }
  if (!memoryRateLimit(`oauth-start:${await clientIp()}`, 30, 10 * 60).ok) {
    login.searchParams.set("erro", "muitas-tentativas");
    return NextResponse.redirect(login, 303);
  }
  const { url, cookie, maxAge } = await startFlow(provider, safeNext(request.nextUrl.searchParams.get("next")));
  const res = NextResponse.redirect(url, 303);
  // SameSite=None: a Apple devolve por POST vindo do site dela, e o cookie precisa ir junto
  res.cookies.set(FLOW_COOKIE, cookie, { httpOnly: true, secure: true, sameSite: "none", path: "/api/auth", maxAge });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
