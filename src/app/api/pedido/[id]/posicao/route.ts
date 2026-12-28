import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { orderIdSchema } from "@/lib/order-id";
import { readOrderTrack } from "@/lib/orders";

/** Só a posição, para o mapa do cliente andar sem reler o pedido inteiro a cada 5 s */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/pedido/[id]/posicao">) {
  const id = orderIdSchema.safeParse((await ctx.params).id);
  const headers = { "Cache-Control": "private, no-store" };
  const seen = id.success && (await readOrderTrack(id.data, request.nextUrl.searchParams.get("t"), async () => (await getCurrentUser())?.id ?? null));
  if (!seen) return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  return NextResponse.json({ track: seen.track, now: new Date().toISOString() }, { headers });
}
