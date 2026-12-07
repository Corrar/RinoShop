import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "./lib/session";

// Primeira barreira (rápida) para áreas restritas. As páginas/ações também
// validam no servidor com requireUser/requireAdmin/requireMerchant.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);

  const needsAdmin = pathname.startsWith("/admin");
  const needsMerchant = pathname.startsWith("/painel");

  if ((needsAdmin || needsMerchant) && !session) {
    const url = new URL("/entrar", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  // O papel é conferido no banco por requireAdmin (o do token pode estar desatualizado).
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/painel/:path*"],
};
