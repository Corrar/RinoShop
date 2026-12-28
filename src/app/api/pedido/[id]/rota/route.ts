import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { customerRoute } from "@/lib/order-route";
import type { RouteAnswer } from "@/lib/route-text";

const answer = (body: RouteAnswer | { error: string }, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Trajeto que falta, para o cliente. Não recebe posição de fora: sai da última que quem entrega compartilhou */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/pedido/[id]/rota">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  try {
    const r = await customerRoute(id, request.nextUrl.searchParams.get("t"), user?.id ?? null);
    return r ? answer(r) : answer({ error: "not_found" }, 404);
  } catch (e) {
    console.error("rota do cliente", e instanceof Error ? e.name : "erro");
    return answer({ route: null, why: "error" });
  }
}
