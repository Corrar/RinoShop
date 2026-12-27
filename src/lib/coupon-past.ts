import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { emailProof, emailProofSelect } from "./email-proof";
import { markHashes, type Who } from "./erased-marks";

/* ==========================================================================
   O que este cliente já gastou na loja: pelos pedidos da conta e pelas marcas de uma
   conta que ele apagou nos últimos 12 meses (lib/erased-marks.ts).
   ========================================================================== */

type Client = Prisma.TransactionClient;

/** Os dados da conta para a consulta. O e-mail só entra quando a pessoa já provou que é dela (código, Google ou Apple) */
export async function buyerOf(client: Client, userId: string): Promise<Who> {
  const u = await client.user.findUnique({ where: { id: userId }, select: { phone: true, ...emailProofSelect } });
  return u ? { emails: emailProof(u) ? [u.email] : [], phones: [u.phone] } : {};
}
type Rules = { id: string; oncePerCustomer: boolean; firstOrderOnly: boolean };

/** Destas lojas e cupons, quais têm marca com este e-mail ou WhatsApp. Uma consulta só, e nenhuma quando não há o que conferir */
export async function erasedPast(client: Client, who: Who, ask: { stores?: readonly string[]; coupons?: readonly string[] }, now = new Date()) {
  const stores = new Map((ask.stores ?? []).flatMap((id) => markHashes("CUSTOMER", id, who).map((h) => [h, id] as const)));
  const coupons = new Map((ask.coupons ?? []).flatMap((id) => markHashes("COUPON", id, who).map((h) => [h, id] as const)));
  const hashes = [...stores.keys(), ...coupons.keys()];
  const found = hashes.length ? await client.erasedMark.findMany({ where: { hash: { in: hashes }, expiresAt: { gt: now } }, select: { hash: true } }) : [];
  const ids = (from: Map<string, string>) => new Set(found.flatMap(({ hash }) => from.get(hash) ?? []));
  return { stores: ids(stores), coupons: ids(coupons) };
}

/** Já gastou a vez dele neste cupom com uma conta que apagou? */
export async function erasedCouponUse(client: Client, coupon: Rules, storeId: string, who: Who): Promise<boolean> {
  const past = await erasedPast(client, who, { stores: coupon.firstOrderOnly ? [storeId] : [], coupons: coupon.oncePerCustomer ? [coupon.id] : [] });
  return past.stores.size + past.coupons.size > 0;
}

/**
 * Para a loja e a sacola: esta pessoa já comprou aqui e quais cupons de uma vez ela já usou (as mesmas regras do
 * envio, em orders.ts). É de cada pessoa: nunca vai para página guardada para todos.
 */
export async function couponPast(
  user: { id: string } | null,
  storeId: string,
  coupons: readonly (Rules & { code: string })[],
): Promise<{ returning: boolean; usedCoupons: string[] }> {
  const welcome = coupons.some((c) => c.firstOrderOnly);
  const once = coupons.filter((c) => c.oncePerCustomer).map((c) => c.id);
  if (!user || (!welcome && !once.length)) return { returning: false, usedCoupons: [] };
  const mine = { storeId, userId: user.id, status: { not: "CANCELLED" } } satisfies Prisma.OrderWhereInput;
  const [orders, used, past] = await Promise.all([
    welcome ? db.order.count({ where: mine, take: 1 }) : 0,
    once.length ? db.order.findMany({ where: { ...mine, couponId: { in: once } }, select: { couponId: true }, distinct: ["couponId"] }) : [],
    buyerOf(db, user.id).then((who) => erasedPast(db, who, { stores: welcome ? [storeId] : [], coupons: once })),
  ]);
  const gone = new Set([...used.map((o) => o.couponId), ...past.coupons]);
  return { returning: orders > 0 || past.stores.size > 0, usedCoupons: coupons.filter((c) => gone.has(c.id)).map((c) => c.code) };
}
