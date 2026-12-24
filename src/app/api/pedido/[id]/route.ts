import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getTrackedOrder, trackingSnapshot } from "@/lib/orders";
import { remindStoreLater } from "@/lib/push";
import { storeKindOf } from "@/lib/verticals";

/** Status atual do pedido (a tela de acompanhamento consulta a cada poucos segundos) */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/pedido/[id]">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const order = await getTrackedOrder(id, request.nextUrl.searchParams.get("t"), user?.id ?? null);
  if (!order) return NextResponse.json({ error: "not_found" }, { status: 404 });
  // pedido parado sem aceite: lembra a loja (uma vez)
  remindStoreLater(order);
  // as listas do aparelho só têm esta resposta para saber se a loja é de serviço
  const service = storeKindOf({ categorySlug: order.store.category?.slug, offersServices: order.store.offersServices }) === "service";
  return NextResponse.json({ ...trackingSnapshot(order), service }, { headers: { "Cache-Control": "private, no-store" } });
}
