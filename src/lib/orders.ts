import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { visibleStoreWhere } from "@/lib/billing";
import { activeCouponWhere } from "@/lib/queries/public";
import {
  MAX_QTY,
  NOTE_MAX,
  cleanNote,
  computeTotals,
  findCoupon,
  lineKey,
  resolveLines,
  type CartCoupon,
  type CartProduct,
  type FulfillmentMode,
} from "@/lib/cart";

/* ==========================================================================
   Pedidos (histórico de quem está logado). Os preços nunca vêm do navegador:
   o servidor recalcula tudo com o catálogo e os cupons atuais da loja.
   ========================================================================== */

export const orderInputSchema = z.object({
  storeId: z.string().min(8).max(40),
  lines: z
    .array(
      z.object({
        productId: z.string().min(8).max(40),
        qty: z.number().int().min(1).max(MAX_QTY),
        note: z.string().max(NOTE_MAX).default(""),
      }),
    )
    .min(1)
    .max(50),
  mode: z.enum(["DELIVERY", "PICKUP"]).nullable(),
  coupon: z.string().max(40).nullable(),
});
export type OrderInput = z.infer<typeof orderInputSchema>;

export type OrderItem = { productId: string; name: string; qty: number; unitPrice: number; note: string };

export class OrderError extends Error {}

/** Monta o pedido com preços do servidor (sem gravar) */
export async function priceOrder(input: OrderInput) {
  const visible = await visibleStoreWhere();
  const store = await db.store.findFirst({
    where: { AND: [visible, { id: input.storeId }] },
    select: { id: true, deliveryFee: true, deliveryAvailable: true, pickupAvailable: true },
  });
  if (!store) throw new OrderError("Esta loja não está mais disponível no app.");

  const ids = [...new Set(input.lines.map((l) => l.productId))];
  const products = await db.product.findMany({
    where: { storeId: store.id, id: { in: ids } },
    select: { id: true, name: true, price: true, promoPrice: true, available: true },
  });
  const byId = new Map<string, CartProduct>(products.map((p) => [p.id, p]));
  const lines = resolveLines(
    input.lines.map((l) => {
      const note = cleanNote(l.note);
      return { key: lineKey(l.productId, note), productId: l.productId, qty: l.qty, note };
    }),
    byId,
  );
  if (!lines.length) throw new OrderError("Nenhum item do pedido está disponível agora.");

  const mode: FulfillmentMode | null =
    input.mode === "DELIVERY" && store.deliveryAvailable
      ? "DELIVERY"
      : input.mode === "PICKUP" && store.pickupAvailable
        ? "PICKUP"
        : null;
  let coupon: CartCoupon | null = null;
  if (input.coupon) {
    const coupons = await db.coupon.findMany({
      where: { storeId: store.id, ...activeCouponWhere() },
      select: { id: true, code: true, title: true, discountType: true, discountValue: true, minOrder: true },
    });
    coupon = findCoupon(coupons, input.coupon);
  }
  const totals = computeTotals({ lines, mode, deliveryFee: store.deliveryFee, coupon });
  const items: OrderItem[] = lines.map((l) => ({
    productId: l.productId,
    name: l.name,
    qty: l.qty,
    unitPrice: l.unitPrice,
    note: l.note,
  }));
  return {
    storeId: store.id,
    items,
    itemCount: totals.count,
    subtotal: totals.subtotal,
    discount: totals.discount + totals.deliveryDiscount,
    deliveryCharged: totals.deliveryCharged,
    total: totals.total,
    mode,
    couponCode: totals.coupon?.valid && coupon ? coupon.code : null,
  };
}

/** Lê os itens gravados (JSON) com segurança */
export function readOrderItems(raw: unknown): OrderItem[] {
  if (!Array.isArray(raw)) return [];
  const out: OrderItem[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (typeof o.productId !== "string" || typeof o.name !== "string") continue;
    out.push({
      productId: o.productId,
      name: o.name,
      qty: typeof o.qty === "number" ? o.qty : 1,
      unitPrice: typeof o.unitPrice === "number" ? o.unitPrice : 0,
      note: typeof o.note === "string" ? o.note : "",
    });
  }
  return out;
}

export const ORDER_HISTORY_LIMIT = 60;

/** Histórico do usuário (mais recentes primeiro) com os dados da loja para o cartão */
export async function getUserOrders(userId: string) {
  const rows = await db.order.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: ORDER_HISTORY_LIMIT,
    include: {
      store: {
        select: { id: true, slug: true, name: true, logoUrl: true, brandColor: true, status: true, whatsapp: true },
      },
    },
  });
  return rows.map((o) => ({ ...o, items: readOrderItems(o.items) }));
}
