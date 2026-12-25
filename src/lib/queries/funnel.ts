import "server-only";
import { db } from "@/lib/db";
import { blockLabel, funnelSteps, funnelWindow, worstDrop, type FunnelCounts } from "@/lib/funnel";

const DIRECT_TYPES = ["WHATSAPP_CLICK", "PHONE_CLICK"];
const FUNNEL_TYPES = ["VIEW", "CART_ADD", "CHECKOUT_TRY"] as const;
const KEY_OF = { VIEW: "views", CART_ADD: "carts", CHECKOUT_TRY: "tries" } as const;

export type FunnelStoreRow = FunnelCounts & { id: string; name: string; city: string; direct: number };

/**
 * Funil do primeiro pedido nos últimos `days` dias: etapas, maior queda, o que travou o envio,
 * contatos diretos e a tabela por loja. Poucos groupBy, sem N+1.
 */
export async function getFunnel(days: number, now = new Date()) {
  // a primeira sacola medida marca o início da medição (índice type+createdAt)
  const first = await db.storeEvent.findFirst({ where: { type: "CART_ADD" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } });
  const { since, clamped } = funnelWindow(days, now, first?.createdAt ?? null);
  // loja de teste não entra no funil (os testes do app distorceriam a conversão)
  const inRange = { createdAt: { gte: since, lte: now }, store: { isTest: false } };
  const [events, direct, blocks, orders] = await Promise.all([
    db.storeEvent.groupBy({ by: ["storeId", "type"], where: { ...inRange, type: { in: [...FUNNEL_TYPES] } }, _count: { _all: true } }),
    // "mandar o pedido no WhatsApp" (refId order, ou quote no orçamento) é parte do pedido, não contato por fora
    db.storeEvent.groupBy({
      by: ["storeId"],
      where: { ...inRange, type: { in: DIRECT_TYPES }, OR: [{ refId: null }, { refId: { notIn: ["order", "quote"] } }] },
      _count: { _all: true },
    }),
    db.storeEvent.groupBy({ by: ["refId"], where: { ...inRange, type: "CHECKOUT_BLOCK" }, _count: { _all: true } }),
    db.order.groupBy({ by: ["storeId"], where: inRange, _count: { _all: true } }),
  ]);

  const rows = new Map<string, Omit<FunnelStoreRow, "id" | "name" | "city">>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) rows.set(id, (r = { views: 0, carts: 0, tries: 0, orders: 0, direct: 0 }));
    return r;
  };
  for (const e of events) row(e.storeId)[KEY_OF[e.type as (typeof FUNNEL_TYPES)[number]]] += e._count._all;
  for (const d of direct) row(d.storeId).direct += d._count._all;
  for (const o of orders) row(o.storeId).orders += o._count._all;

  const stores = rows.size
    ? await db.store.findMany({ where: { id: { in: [...rows.keys()] } }, select: { id: true, name: true, city: true } })
    : [];
  const storeRows: FunnelStoreRow[] = stores
    .map((s) => ({ id: s.id, name: s.name, city: s.city, ...rows.get(s.id)! }))
    .sort((a, b) => b.views - a.views || b.orders - a.orders || a.name.localeCompare(b.name, "pt-BR"));

  const totals: FunnelCounts = { views: 0, carts: 0, tries: 0, orders: 0 };
  let directTotal = 0;
  for (const r of rows.values()) {
    totals.views += r.views;
    totals.carts += r.carts;
    totals.tries += r.tries;
    totals.orders += r.orders;
    directTotal += r.direct;
  }
  const steps = funnelSteps(totals);
  return {
    since,
    clamped,
    /** false = ninguém pôs nada na sacola ainda: o funil não tem o que comparar */
    measured: !!first,
    steps,
    drop: worstDrop(steps),
    blocks: blocks
      .map((b) => ({ reason: b.refId, label: blockLabel(b.refId), count: b._count._all }))
      .sort((a, b) => b.count - a.count),
    direct: directTotal,
    stores: storeRows,
  };
}
