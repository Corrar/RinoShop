import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getTrackedQuote, quoteSnapshot } from "@/lib/quotes";

/** Situação do orçamento agora (a tela do cliente e a lista do aparelho consultam) */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/orcamento/[id]">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const q = await getTrackedQuote(id, request.nextUrl.searchParams.get("t"), user?.id ?? null);
  const headers = { "Cache-Control": "private, no-store" };
  if (!q) return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  return NextResponse.json(quoteSnapshot(q), { headers });
}
