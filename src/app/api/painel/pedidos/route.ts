import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { countNewOrders, getOrderBoard } from "@/lib/orders";
import { acceptingNow } from "@/lib/order-pause";

/**
 * Quadro de pedidos da loja de quem está logado. `?count=1` devolve só quantos
 * pedidos novos existem (o alerta do painel consulta isso em todas as páginas).
 * `?v=<versão>`: o quadro manda a versão que já tem; se nada mudou, a resposta é só
 * `{ unchanged: true }` (uma consulta pequena em vez da lista inteira a cada ciclo).
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "MERCHANT" && user.role !== "ADMIN"))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const store = await db.store.findFirst({
    where: { ownerId: user.id, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, acceptingOrders: true, pausedUntil: true },
  });
  if (!store) return NextResponse.json({ error: "no_store" }, { status: 404 });
  // pausa com hora marcada que já passou conta como retomada
  const accepting = acceptingNow(store);
  const pausedUntil = accepting ? null : (store.pausedUntil?.toISOString() ?? null);
  const headers = { "Cache-Control": "private, no-store" };
  const params = new URL(request.url).searchParams;
  const agg = await db.order.aggregate({
    where: { storeId: store.id, channel: "APP" },
    _max: { updatedAt: true },
    _count: { _all: true },
  });
  // muda com qualquer pedido novo/alterado, com pausar pedidos e a cada hora (pedidos
  // antigos saem do quadro depois de 12 h)
  const version = [
    agg._max.updatedAt?.getTime() ?? 0,
    agg._count._all,
    accepting ? 1 : 0,
    pausedUntil ?? "",
    Math.floor(Date.now() / 3_600_000),
  ].join(".");
  if (params.get("v") === version) return NextResponse.json({ unchanged: true, version }, { headers });
  const newest = await db.order.findFirst({
    where: { storeId: store.id, channel: "APP", status: "NEW" },
    orderBy: { createdAt: "desc" },
    select: { id: true, number: true },
  });
  if (params.get("count")) {
    return NextResponse.json(
      { newCount: await countNewOrders(store.id), newest, acceptingOrders: accepting, pausedUntil },
      { headers },
    );
  }
  const orders = await getOrderBoard(store.id);
  return NextResponse.json(
    { orders, newCount: orders.filter((o) => o.status === "NEW").length, newest, acceptingOrders: accepting, pausedUntil, version, at: Date.now() },
    { headers },
  );
}
