import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, newNonce } from "./lib/csp";
import { SESSION_COOKIE, verifySession } from "./lib/session";

/**
 * Roda antes de cada página:
 * 1. gera o nonce da CSP (o Next aplica nos próprios scripts ao ler o cabeçalho da requisição);
 * 2. primeira barreira (rápida) para áreas restritas. As páginas/ações também validam
 *    no servidor com requireUser/requireAdmin/requireMerchant.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/admin") || pathname.startsWith("/painel")) {
    const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
    if (!session) {
      const url = new URL("/entrar", request.url);
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    // O papel é conferido no banco por requireAdmin (o do token pode estar desatualizado).
  }

  const nonce = newNonce();
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // páginas; fora: API, arquivos do Next, imagens otimizadas e qualquer arquivo com extensão
  matcher: ["/((?!api/|_next/static|_next/image|_vercel|.*\\.[a-z0-9]+$).*)"],
};
