import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { IG_COOKIE, finishInstagramFlow, instagramApiEnabled, readInstagramFlow } from "@/lib/instagram/api";
import { connectInstagram } from "@/lib/instagram/sync";
import { revalidatePath } from "@/lib/public-cache";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Volta do Instagram (opção 2). Confere o `state` da tentativa; a loja conectada é a da
 * tentativa E precisa ser de quem está logado agora. Troca o código pelo token, grava
 * (cifrado) e já traz os posts.
 */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const qs = request.nextUrl.searchParams;
  const back = (result: string) => {
    const res = NextResponse.redirect(new URL(`/painel/instagram?instagram=${result}`, origin), 303);
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  const jar = await cookies();
  const flow = await readInstagramFlow(jar.get(IG_COOKIE)?.value);
  jar.delete({ name: IG_COOKIE, path: "/api/instagram" });
  // o Instagram cola "#_" no fim do código: não faz parte dele
  const code = (qs.get("code") ?? "").replace(/#_$/, "");
  const state = qs.get("state") ?? "";
  if (!flow || !state || !same(state, flow.state)) return back("expirou");
  if (qs.get("error") || !code) return back("cancelado");
  if (!instagramApiEnabled()) return back("indisponivel");
  if (!(await rateLimit(`ig-callback:${await clientIp()}`, 20, 10 * 60)).ok) return back("muitas-tentativas");
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/entrar?next=/painel/instagram", origin), 303);
  const store = await db.store.findFirst({ where: { id: flow.storeId, ownerId: user.id, deletedAt: null }, select: { id: true, slug: true } });
  if (!store) return back("erro");
  try {
    const synced = await connectInstagram(store.id, await finishInstagramFlow(code));
    revalidatePath(`/loja/${store.slug}`);
    return back(synced.ok ? "conectado" : "conectado-sem-posts");
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    console.error(JSON.stringify({ event: "instagram_connect_failed", error: reason.slice(0, 120) }));
    return back(reason === "scope" ? "sem-permissao" : "erro");
  }
}
