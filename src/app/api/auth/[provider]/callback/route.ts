import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createSession, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { GCAL_COOKIE, calendarConnectEnabled, finishCalendarFlow, readCalendarFlow } from "@/lib/google-calendar";
import { backfillStore, connectStore } from "@/lib/google-calendar-sync";
import { after } from "next/server";
import { FLOW_COOKIE, finishFlow, isProvider, providerEnabled, readFlow } from "@/lib/oauth";
import { PASSWORD_OFF_COOKIE } from "@/lib/password-off";
import { loginWithProfile, sendPasswordOffEmail } from "@/lib/social-login";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { loginErrorHref } from "@/app/(auth)/reason";
import { destination } from "@/app/(auth)/safe-next";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Volta do Google (GET) e da Apple (POST, form_post): confere tudo, entra e segue para o destino */
async function handle(request: NextRequest, provider: string, form: URLSearchParams | FormData) {
  const origin = request.nextUrl.origin;
  const jar = await cookies();
  // lida antes de tudo: quem desiste ou falha volta para a tela de entrar com o mesmo destino
  const flow = isProvider(provider) ? await readFlow(jar.get(FLOW_COOKIE)?.value, provider) : null;
  const fail = (code: string) => {
    jar.delete({ name: FLOW_COOKIE, path: "/api/auth" });
    return NextResponse.redirect(new URL(loginErrorHref(code, flow?.next ?? null), origin), 303);
  };
  if (!isProvider(provider) || !providerEnabled(provider)) return fail("indisponivel");
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : null;
  };
  // "Conectar Google Agenda" volta pelo mesmo endereço do login: quem decide é o cookie da tentativa
  if (provider === "google" && jar.get(GCAL_COOKIE)) {
    const done = await calendarReturn(origin, get("state"), get("code"), Boolean(get("error")));
    if (done) return done;
  }
  // a pessoa desistiu na tela do provedor
  if (get("error")) return fail("cancelado");

  const state = get("state");
  const code = get("code");
  if (!flow || !state || !code || !same(state, flow.state)) return fail("expirou");

  const limit = await rateLimit(`oauth-callback:${await clientIp()}`, 30, 10 * 60);
  if (!limit.ok) return fail("muitas-tentativas");

  try {
    const profile = await finishFlow(flow, code, get("user"));
    const result = await loginWithProfile(profile);
    if (!result.ok) return fail(result.reason === "inactive" ? "desativada" : result.reason === "no_email" ? "sem-email" : "nao-confirmado");
    await createSession(result.user);
    if (result.passwordTurnedOff) {
      // a próxima tela avisa uma vez (PasswordOffNotice); o e-mail vai depois da resposta
      jar.set(PASSWORD_OFF_COOKIE, provider, { path: "/", maxAge: 10 * 60, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
      after(() => sendPasswordOffEmail(profile.email, result.user.name, provider).catch((e) => console.error("[senha] aviso não enviado", e)));
    }
    jar.delete({ name: FLOW_COOKIE, path: "/api/auth" });
    const to = destination(result.user.role, flow.next);
    return NextResponse.redirect(new URL(to, origin), 303);
  } catch (e) {
    console.error(JSON.stringify({ event: "oauth_failed", provider, error: e instanceof Error ? e.message : String(e) }));
    return fail("social");
  }
}

/**
 * Volta do Google no fluxo "Conectar Google Agenda". Devolve null quando o `state` não é
 * desta tentativa (aí é um login normal que segue adiante). A loja conectada é a da
 * tentativa E precisa ser de quem está logado agora.
 */
async function calendarReturn(origin: string, state: string | null, code: string | null, denied: boolean) {
  const jar = await cookies();
  const flow = await readCalendarFlow(jar.get(GCAL_COOKIE)?.value);
  if (!flow || !state || !same(state, flow.state)) return null;
  jar.delete({ name: GCAL_COOKIE, path: "/api/auth" });
  const back = (result: string) => NextResponse.redirect(new URL(`/painel/loja?secao=servico&agenda=${result}`, origin), 303);
  if (denied || !code) return back("cancelado");
  if (!calendarConnectEnabled()) return back("indisponivel");
  if (!(await rateLimit(`gcal-callback:${await clientIp()}`, 20, 10 * 60)).ok) return back("muitas-tentativas");
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/entrar?next=/painel/loja", origin), 303);
  const store = await db.store.findFirst({ where: { id: flow.storeId, ownerId: user.id, deletedAt: null }, select: { id: true, name: true, state: true } });
  if (!store) return back("erro");
  try {
    await connectStore(store, await finishCalendarFlow(flow, code));
    // os atendimentos já aceitos vão depois da resposta: a volta do Google não fica esperando
    after(() => backfillStore(store.id));
    return back("conectada");
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    console.error(JSON.stringify({ event: "gcal_connect_failed", error: reason.slice(0, 120) }));
    // a pessoa desmarcou a permissão da agenda na tela do Google
    return back(reason === "scope" ? "sem-permissao" : "erro");
  }
}

export async function GET(request: NextRequest, ctx: RouteContext<"/api/auth/[provider]/callback">) {
  const { provider } = await ctx.params;
  return handle(request, provider, request.nextUrl.searchParams);
}

export async function POST(request: NextRequest, ctx: RouteContext<"/api/auth/[provider]/callback">) {
  const { provider } = await ctx.params;
  const form = await request.formData().catch(() => new FormData());
  return handle(request, provider, form);
}
