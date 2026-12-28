import { after, NextResponse } from "next/server";
import { getCurrentUser, renewSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { arrivedCount } from "@/lib/courier/queries-store";
import { getEnrollmentDesk, getEnrollmentsVersion } from "@/lib/enrollments";
import { countNewOrders, getOrderBoard } from "@/lib/orders";
import { acceptingNow } from "@/lib/order-pause";
import { remindDueScheduled } from "@/lib/push";
import { getQuoteDesk, getQuotesVersion } from "@/lib/queries/quote-desk";
import { memberOf } from "@/lib/staff";

/**
 * Quadro de pedidos da loja de quem está logado. `?count=1` devolve só quantos
 * pedidos novos existem (o alerta do painel consulta isso em todas as páginas).
 * As duas respostas levam os orçamentos e as matrículas: quantos esperam a loja, o mais novo e a versão deles.
 * `?v=<versão>`: o quadro manda a versão que já tem; se nada mudou, a resposta é só
 * `{ unchanged: true }` (uma consulta pequena em vez da lista inteira a cada ciclo).
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  const params = new URL(request.url).searchParams;
  // página da equipe: `?equipe=<endereço da loja>`, só para o atendente dela (entregador não vê o quadro)
  const team = params.get("equipe");
  if (!user || (!team && user.role !== "MERCHANT" && user.role !== "ADMIN"))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const store = team
    ? ((await memberOf(user.id, team, "ATTENDANT"))?.store ?? null)
    : await db.store.findFirst({
        where: { ownerId: user.id, deletedAt: null },
        orderBy: { createdAt: "asc" },
        select: { id: true, state: true, acceptingOrders: true, pausedUntil: true },
      });
  if (!store) return NextResponse.json({ error: "no_store" }, { status: 404 });
  await renewSession(user);
  // agendado na hora de preparar: lembra a loja depois da resposta, em qualquer consulta (também `?count=1` e
  // "nada mudou"). Sem isso o aviso só saía se o cliente estivesse com a tela do pedido aberta.
  after(() => remindDueScheduled({ id: store.id, state: store.state }));
  // pausa com hora marcada que já passou conta como retomada
  const accepting = acceptingNow(store);
  const pausedUntil = accepting ? null : (store.pausedUntil?.toISOString() ?? null);
  const headers = { "Cache-Control": "private, no-store" };
  const [agg, quotesVersion, enrollmentsVersion, doors] = await Promise.all([
    db.order.aggregate({
      where: { storeId: store.id, channel: "APP" },
      _max: { updatedAt: true },
      _count: { _all: true },
    }),
    getQuotesVersion(store.id),
    getEnrollmentsVersion(store.id),
    arrivedCount(store.id, new Date()),
  ]);
  // muda com qualquer pedido, orçamento ou matrícula novo/alterado, com motoboy esperando na porta, com pausar pedidos e a cada hora (pedidos
  // antigos saem do quadro depois de 12 h)
  const version = [
    agg._max.updatedAt?.getTime() ?? 0,
    agg._count._all,
    quotesVersion,
    enrollmentsVersion,
    doors,
    accepting ? 1 : 0,
    pausedUntil ?? "",
    Math.floor(Date.now() / 3_600_000),
  ].join(".");
  if (params.get("v") === version) return NextResponse.json({ unchanged: true, version }, { headers });
  const [newest, quotes, enrollments] = await Promise.all([
    db.order.findFirst({
      where: { storeId: store.id, channel: "APP", status: "NEW" },
      orderBy: { createdAt: "desc" },
      select: { id: true, number: true },
    }),
    getQuoteDesk(store.id, quotesVersion),
    getEnrollmentDesk(store.id, enrollmentsVersion),
  ]);
  if (params.get("count")) {
    return NextResponse.json(
      { newCount: await countNewOrders(store.id), newest, ...quotes, ...enrollments, doors, acceptingOrders: accepting, pausedUntil },
      { headers },
    );
  }
  const orders = await getOrderBoard(store.id);
  return NextResponse.json(
    { orders, newCount: orders.filter((o) => o.status === "NEW").length, newest, ...quotes, ...enrollments, doors, acceptingOrders: accepting, pausedUntil, version, at: Date.now() },
    { headers },
  );
}
