import { NextResponse, type NextRequest } from "next/server";
import { FLOW_COOKIE, isProvider, providerEnabled, startFlow } from "@/lib/oauth";
import { clientIp, memoryRateLimit } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { loginErrorHref } from "@/app/(auth)/reason";
import { safeNext } from "@/app/(auth)/safe-next";

/** Botão "Continuar com Google/Apple": guarda a tentativa num cookie assinado e vai para o provedor */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/auth/[provider]">) {
  const { provider } = await ctx.params;
  // o retorno cadastrado no provedor é o endereço oficial: começa nele para o cookie valer na volta
  const official = new URL(siteUrl());
  if (request.nextUrl.host !== official.host && process.env.NODE_ENV === "production") {
    return NextResponse.redirect(new URL(request.nextUrl.pathname + request.nextUrl.search, official), 307);
  }
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  const fail = (code: string) => NextResponse.redirect(new URL(loginErrorHref(code, next), request.nextUrl.origin), 303);
  if (!isProvider(provider) || !providerEnabled(provider)) return fail("indisponivel");
  if (!memoryRateLimit(`oauth-start:${await clientIp()}`, 30, 10 * 60).ok) return fail("muitas-tentativas");
  const { url, cookie, maxAge } = await startFlow(provider, next);
  const res = NextResponse.redirect(url, 303);
  // SameSite=None: a Apple devolve por POST vindo do site dela, e o cookie precisa ir junto
  res.cookies.set(FLOW_COOKIE, cookie, { httpOnly: true, secure: true, sameSite: "none", path: "/api/auth", maxAge });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
