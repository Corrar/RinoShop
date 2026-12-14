import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createSession } from "@/lib/auth";
import { FLOW_COOKIE, finishFlow, isProvider, providerEnabled, readFlow, type Provider } from "@/lib/oauth";
import { loginWithProfile } from "@/lib/social-login";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { destination } from "@/app/(auth)/safe-next";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Volta do Google (GET) e da Apple (POST, form_post): confere tudo, entra e segue para o destino */
async function handle(request: NextRequest, provider: string, form: URLSearchParams | FormData) {
  const origin = request.nextUrl.origin;
  const jar = await cookies();
  const fail = (code: string) => {
    jar.delete({ name: FLOW_COOKIE, path: "/api/auth" });
    return NextResponse.redirect(new URL(`/entrar?erro=${code}`, origin), 303);
  };
  if (!isProvider(provider) || !providerEnabled(provider)) return fail("indisponivel");
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : null;
  };
  // a pessoa desistiu na tela do provedor
  if (get("error")) return fail("cancelado");

  const flow = await readFlow(jar.get(FLOW_COOKIE)?.value, provider as Provider);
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
    jar.delete({ name: FLOW_COOKIE, path: "/api/auth" });
    const to = destination(result.user.role, flow.next);
    return NextResponse.redirect(new URL(to, origin), 303);
  } catch (e) {
    console.error(JSON.stringify({ event: "oauth_failed", provider, error: e instanceof Error ? e.message : String(e) }));
    return fail("social");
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
