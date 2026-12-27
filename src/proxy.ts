import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, newNonce } from "./lib/csp";
import { googleKeys } from "./lib/google-keys";
import { mapsPage } from "./lib/maps-policy";
import { SESSION_COOKIE, sessionCookieOptions, shouldRenew, signSession, verifySession } from "./lib/session";
import { normalizeBackslashes } from "./lib/url-path";
import { safeNext } from "./app/(auth)/safe-next";
import { APP_COOKIE, androidAppSignal, androidPackage } from "./lib/app-mode";

/**
 * Roda antes de cada página:
 * 1. gera o nonce da CSP (o Next aplica nos próprios scripts ao ler o cabeçalho da requisição);
 * 2. primeira barreira (rápida) para áreas restritas. As páginas/ações também validam
 *    no servidor com requireUser/requireAdmin/requireMerchant.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // byte nulo (%00) no caminho ou na busca: o Postgres recusa (erro 22021) e vira 500;
  // nenhuma URL do site tem isso, então para aqui
  if (/%00/.test(request.url) || request.url.includes("\0")) {
    return new NextResponse("Endereço inválido.", { status: 400, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  // barra invertida no caminho (/buscar\ ou /buscar%5C, comum em link colado do WhatsApp):
  // na Vercel isso caía no carregador de páginas antigo e virava 500; leva para o endereço certo
  const clean = normalizeBackslashes(pathname);
  if (clean !== null) {
    const url = request.nextUrl.clone();
    url.pathname = clean;
    return NextResponse.redirect(url, 308);
  }
  // APIs com parâmetro na URL: só a checagem acima (sem CSP de página)
  if (pathname.startsWith("/api/")) return NextResponse.next();

  // aberto pelo app Android (Play Store): marca a sessão para esconder as telas de pagamento
  const markApp =
    androidAppSignal(request.nextUrl, request.headers.get("referer"), androidPackage()) === "on" &&
    request.cookies.get(APP_COOKIE)?.value !== "android";

  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!session && (pathname.startsWith("/admin") || pathname.startsWith("/painel"))) {
    const url = new URL("/entrar", request.url);
    // com a busca: o link do e-mail abre o pedido certo depois de entrar. Se o login a recusaria, só o caminho
    url.searchParams.set("next", safeNext(pathname + request.nextUrl.search) ?? pathname);
    // Botão de uma tela que já estava aberta (salvar, pausar…): o Next só segue este cabeçalho, o mesmo do
    // redirect() dentro da ação. Com o 307 a pessoa lia "Não foi possível concluir agora" e nada mais
    const action = request.headers.has("next-action");
    const login = action
      ? new NextResponse(null, { headers: { "x-action-redirect": `${url.pathname}${url.search};push` } })
      : NextResponse.redirect(url);
    return withAppCookie(login, markApp);
  }
  // O papel é conferido no banco por requireAdmin (o do token pode estar desatualizado).

  const nonce = newNonce();
  // o painel pode abrir o Cadastro do WhatsApp (SDK do Facebook), e as entregas, o mapa do Google; o resto do site, não
  const csp = buildCsp(nonce, undefined, { meta: pathname.startsWith("/painel"), maps: mapsPage(pathname) && googleKeys() !== null });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  if (markApp) {
    // já vale nesta primeira página (o cookie da resposta só chega na próxima)
    const jar = requestHeaders.get("cookie");
    requestHeaders.set("cookie", jar ? `${jar}; ${APP_COOKIE}=android` : `${APP_COOKIE}=android`);
  }
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  // aparelho em uso não sai da conta a cada 30 dias. Só ao abrir a página: uma ação (como "Sair") ou uma
  // busca em segundo plano não pode trazer a sessão de volta. A versão vai junto: sessão derrubada continua fora
  if (session && request.headers.get("sec-fetch-dest") === "document" && shouldRenew(session.iat))
    response.cookies.set(SESSION_COOKIE, await signSession(session), sessionCookieOptions());
  return withAppCookie(response, markApp);
}

/** Cookie de sessão (sem validade): some quando o app/navegador fecha. Lido no cliente pelo AppModeSync. */
function withAppCookie(response: NextResponse, on: boolean) {
  if (on) {
    response.cookies.set(APP_COOKIE, "android", {
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }
  return response;
}

export const config = {
  // páginas; fora: API, arquivos do Next, imagens otimizadas e os arquivos que existem mesmo (pastas de public/, ícones,
  // sitemap…). Nunca "qualquer coisa com extensão": /pedido/abc.png abre a página do pedido, e ficaria sem a CSP.
  // Pasta ou arquivo novo em public/ entra aqui (tests/unit/proxy-matcher.test.ts cobra)
  // + APIs que levam id/termo na URL (a checagem do byte nulo); upload e demais APIs ficam de fora
  matcher: ["/((?!api/|_next/static|_next/image|_vercel|\\.well-known/|(?:bimi|brand|emoji|icons|impressoras|programas|screenshots|splash|uploads|wallet)/|(?:sw\\.js|favicon\\.ico|apple-icon\\.png|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml)$|calendario/[^/]+/agenda\\.ics$|.*\\.rsc$).*)", "/api/pedido/:path*", "/api/orcamento/:path*", "/api/loja/:path*", "/api/motoboy/:path*", "/api/search"],
};
