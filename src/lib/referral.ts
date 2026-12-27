import "server-only";
import { randomInt } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { phoneDigits } from "./utils";
import { dayEnd, localDayKey } from "./dates";
import { storeZone, type StoreZone } from "./store-zone";
import { couponHeadline } from "./cart";
import { visibleStoreWhere } from "./billing";
import { buyerOf, erasedPast } from "./coupon-past";
import { hasMark } from "./erased-marks";
import { sendPushToUser } from "./push";
import { isStaffOf } from "./store-team";
import { FRIEND_DAYS, REFERRAL_MONTH_MAX, REWARD_DAYS, referralCodeOf, type ReferralRules } from "./referral-rules";

/* ==========================================================================
   "Indique um amigo". A loja liga e paga os dois descontos.
   1. Cliente com pedido concluído na loja cria o link dele.
   2. O amigo, com conta e sem pedido na loja, aceita e ganha um cupom pessoal.
   3. Quando o primeiro pedido do amigo é concluído, quem indicou ganha o dele.
   ========================================================================== */

export class ReferralError extends Error {}

const DAY = 86_400_000;
/** sem 0/O, 1/I/L: a pessoa pode ditar o código */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const randomCode = (n: number) => Array.from({ length: n }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

const rulesSelect = { referralEnabled: true, referralType: true, referralValue: true, referralMinOrder: true } satisfies Prisma.StoreSelect;

const rulesOf = (s: { referralType: string; referralValue: number; referralMinOrder: number | null }): ReferralRules => ({
  discountType: s.referralType === "FIXED" ? "FIXED" : "PERCENT",
  discountValue: s.referralValue,
  minOrder: s.referralMinOrder,
});

/** Dono e equipe não indicam nem são indicados na loja em que trabalham */
const worksThere = async (userId: string, store: { id: string; ownerId: string }) =>
  store.ownerId === userId || (await isStaffOf(userId, store.id));

export type ReferralOffer = { storeSlug: string; storeName: string; rules: ReferralRules; invited: number; ordered: number };

/**
 * O convite para mostrar a esta pessoa nesta loja; null = programa desligado, loja fora do ar ou ela ainda não pode indicar.
 * `beforeDone`: a tela do pedido pede antes de ele terminar e só mostra depois de concluído.
 */
export async function referralOffer(storeId: string, userId: string | null | undefined, beforeDone = false): Promise<ReferralOffer | null> {
  if (!userId) return null;
  const s = await db.store.findFirst({ where: { AND: [await visibleStoreWhere(), { id: storeId }] }, select: { id: true, slug: true, name: true, ownerId: true, ...rulesSelect } });
  if (!s?.referralEnabled || (await worksThere(userId, s))) return null;
  const [done, link] = await Promise.all([
    db.order.count({ where: { storeId, userId, channel: "APP", status: beforeDone ? { not: "CANCELLED" } : "COMPLETED" }, take: 1 }),
    db.referralLink.findUnique({
      where: { storeId_userId: { storeId, userId } },
      select: { referrals: { select: { rewardedAt: true } } },
    }),
  ]);
  if (!done) return null;
  const list = link?.referrals ?? [];
  return { storeSlug: s.slug, storeName: s.name, rules: rulesOf(s), invited: list.length, ordered: list.filter((r) => r.rewardedAt).length };
}

/** Código do link da pessoa nesta loja (cria no primeiro pedido dela; depois é sempre o mesmo) */
export async function referralCode(storeSlug: string, userId: string): Promise<string> {
  const store = await db.store.findFirst({ where: { AND: [await visibleStoreWhere(), { slug: storeSlug }] }, select: { id: true } });
  if (!store || !(await referralOffer(store.id, userId))) throw new ReferralError("Esta loja não está com a indicação ligada agora.");
  const { code } = await db.referralLink.upsert({
    where: { storeId_userId: { storeId: store.id, userId } },
    update: {},
    create: { storeId: store.id, userId, code: randomCode(8) },
    select: { code: true },
  });
  return code;
}

export const findReferralLink = async (raw: string) => {
  const code = referralCodeOf(raw);
  return code
    ? db.referralLink.findFirst({
        where: { code, user: { active: true }, store: { AND: [await visibleStoreWhere(), { referralEnabled: true }] } },
        select: {
          id: true,
          userId: true,
          user: { select: { name: true, phone: true } },
          store: { select: { id: true, slug: true, name: true, logoUrl: true, brandColor: true, ownerId: true, state: true, ...rulesSelect } },
        },
      })
    : null;
};
export type FoundLink = NonNullable<Awaited<ReturnType<typeof findReferralLink>>>;
export const linkRules = (l: FoundLink) => rulesOf(l.store);

export type FriendCheck = "OK" | "SELF" | "TEAM" | "TAKEN" | "CUSTOMER";

type Friend = { id: string; phone?: string | null };

/**
 * Este amigo pode aceitar? A indicação é só para quem nunca pediu nesta loja, nem com uma conta que apagou.
 * Responde só pelos dados da própria conta, e trocar o WhatsApp dela tem limite (account-phone.ts).
 */
export async function friendCheck(link: FoundLink, friend: Friend): Promise<FriendCheck> {
  const phone = phoneDigits(friend.phone);
  if (link.userId === friend.id || (phone && phone === phoneDigits(link.user.phone))) return "SELF";
  if (await worksThere(friend.id, link.store)) return "TEAM";
  const [taken, before, past] = await Promise.all([
    db.referral.count({ where: { storeId: link.store.id, friendId: friend.id } }),
    db.order.count({
      where: { storeId: link.store.id, status: { not: "CANCELLED" }, OR: [{ userId: friend.id }, ...(phone ? [{ customerPhone: phone }] : [])] },
      take: 1,
    }),
    buyerOf(db, friend.id).then((who) => erasedPast(db, who, { stores: [link.store.id] })),
  ]);
  return taken ? "TAKEN" : before || past.stores.size ? "CUSTOMER" : "OK";
}

const REFUSED: Record<Exclude<FriendCheck, "OK">, string> = {
  SELF: "Este é o seu próprio link. Mande para um amigo.",
  TEAM: "Quem trabalha na loja não usa a indicação dela.",
  TAKEN: "Você já aceitou uma indicação desta loja.",
  CUSTOMER: "A indicação vale para quem ainda não pediu nesta loja.",
};
export const refusedText = (c: Exclude<FriendCheck, "OK">) => REFUSED[c];

const personalCoupon = (storeId: string, tz: StoreZone, userId: string, r: ReferralRules, days: number, title: string, prefix: string) => ({
  storeId,
  userId,
  code: `${prefix}-${randomCode(6)}`,
  title,
  ...r,
  maxUses: 1,
  oncePerCustomer: true,
  // até 23h59 do último dia, como os cupons da loja e o "Acaba hoje" da tela
  endsAt: dayEnd(localDayKey(new Date(Date.now() + days * DAY), tz), tz),
});

/** O amigo aceita (num toque, nunca ao abrir o link): ganha o cupom do primeiro pedido */
export async function acceptReferral(code: string, friend: Friend) {
  const link = await findReferralLink(code);
  if (!link) throw new ReferralError("Este convite não vale mais. A loja pode ter desligado a indicação.");
  const check = await friendCheck(link, friend);
  if (check !== "OK") throw new ReferralError(REFUSED[check]);
  const rules = rulesOf(link.store);
  try {
    await db.$transaction([
      // uma por pessoa em cada loja: o índice único barra dois toques juntos e desfaz o cupom
      db.referral.create({ data: { storeId: link.store.id, linkId: link.id, friendId: friend.id, ...rules } }),
      db.coupon.create({ data: { ...personalCoupon(link.store.id, storeZone(link.store.state), friend.id, rules, FRIEND_DAYS, `Presente de ${link.user.name.split(" ")[0]}`, "AMIGO"), firstOrderOnly: true } }),
    ]);
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new ReferralError(REFUSED.TAKEN);
    throw e;
  }
  return { slug: link.store.slug };
}

/**
 * Pedido concluído: se é o primeiro de um amigo indicado, quem indicou ganha o cupom, uma vez só.
 * Não vale para quem já foi cliente com uma conta que apagou, para o mesmo WhatsApp de quem indicou, abaixo do
 * pedido mínimo, nem passando do limite do mês.
 */
export async function rewardReferral(orderId: string): Promise<{ userId: string } | null> {
  const won = await db.$transaction(async (tx) => {
    const o = await tx.order.findUnique({
      where: { id: orderId },
      select: { userId: true, storeId: true, status: true, channel: true, customerPhone: true, subtotal: true, createdAt: true },
    });
    if (!o?.userId || o.status !== "COMPLETED" || o.channel !== "APP") return null;
    const ref = await tx.referral.findUnique({
      where: { storeId_friendId: { storeId: o.storeId, friendId: o.userId } },
      select: { id: true, linkId: true, rewardedAt: true, createdAt: true, discountType: true, discountValue: true, minOrder: true, link: { select: { userId: true, user: { select: { phone: true } } } }, friend: { select: { name: true } }, store: { select: { name: true, slug: true, state: true } } },
    });
    if (!ref || ref.rewardedAt || ref.createdAt > o.createdAt || o.subtotal < (ref.minOrder ?? 0)) return null;
    const who = await buyerOf(tx, o.userId);
    if (await hasMark(tx, "CUSTOMER", o.storeId, { ...who, phones: [...(who.phones ?? []), o.customerPhone] })) return null;
    // trava o link: dois amigos concluindo juntos não passam do limite do mês
    await tx.$queryRaw`SELECT 1 FROM "ReferralLink" WHERE "id" = ${ref.linkId} FOR UPDATE`;
    const phone = phoneDigits(o.customerPhone);
    const since = new Date(Date.now() - 30 * DAY);
    const [month, prizes, samePhone] = await Promise.all([
      tx.referral.count({ where: { linkId: ref.linkId, rewardedAt: { gte: since } } }),
      // a indicação some quando o amigo apaga a conta; o cupom que ela já rendeu continua contando
      tx.coupon.count({ where: { storeId: o.storeId, userId: ref.link.userId, code: { startsWith: "INDICOU-" }, createdAt: { gte: since } } }),
      phone ? tx.order.count({ where: { storeId: o.storeId, userId: ref.link.userId, customerPhone: phone }, take: 1 }) : 0,
    ]);
    if (Math.max(month, prizes) >= REFERRAL_MONTH_MAX || samePhone || (phone && phone === phoneDigits(ref.link.user.phone))) return null;
    const claimed = await tx.referral.updateMany({ where: { id: ref.id, rewardedAt: null }, data: { rewardedAt: new Date() } });
    if (!claimed.count) return null;
    const rules: ReferralRules = { discountType: ref.discountType === "FIXED" ? "FIXED" : "PERCENT", discountValue: ref.discountValue, minOrder: ref.minOrder };
    const friend = ref.friend.name.split(" ")[0];
    await tx.coupon.create({ data: personalCoupon(o.storeId, storeZone(ref.store.state), ref.link.userId, rules, REWARD_DAYS, `Você indicou ${friend}`, "INDICOU") });
    return { userId: ref.link.userId, friend, rules, store: ref.store };
  });
  if (!won) return null;
  await sendPushToUser(won.userId, {
    title: `Você ganhou ${couponHeadline(won.rules)} · ${won.store.name}`,
    body: `${won.friend} fez o primeiro pedido com a sua indicação. Seu cupom já está na loja.`,
    url: `/loja/${won.store.slug}`,
    tag: `vitraa-indicou-${orderId}`,
  }).catch((e) => console.error("push: indicação", e));
  return { userId: won.userId };
}

/** Cupons pessoais que a pessoa ainda pode usar, para o perfil */
export async function myCoupons(userId: string) {
  const now = new Date();
  const [rows, visible] = await Promise.all([
    db.coupon.findMany({
      where: { userId, active: true, uses: 0, OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      orderBy: { endsAt: "asc" },
      take: 20,
      select: { id: true, title: true, discountType: true, discountValue: true, minOrder: true, firstOrderOnly: true, endsAt: true, store: { select: { id: true, slug: true, name: true, logoUrl: true, brandColor: true, state: true } } },
    }),
    visibleStoreWhere(),
  ]);
  if (!rows.length) return [];
  const welcome = [...new Set(rows.filter((r) => r.firstOrderOnly).map((r) => r.store.id))];
  const [stores, bought, past] = await Promise.all([
    db.store.findMany({ where: { AND: [visible, { id: { in: rows.map((r) => r.store.id) } }] }, select: { id: true } }),
    // cupom do primeiro pedido: quem já tem pedido (não cancelado) na loja não consegue mais usar, como em orders.ts
    db.order.findMany({
      where: { userId, status: { not: "CANCELLED" }, storeId: { in: welcome } },
      distinct: ["storeId"],
      select: { storeId: true },
    }),
    // e quem já foi cliente com uma conta que apagou
    welcome.length ? buyerOf(db, userId).then((who) => erasedPast(db, who, { stores: welcome })) : null,
  ]);
  const up = new Set(stores.map((s) => s.id));
  const customerOf = new Set([...bought.map((o) => o.storeId), ...(past?.stores ?? [])]);
  return rows.filter((r) => up.has(r.store.id) && !(r.firstOrderOnly && customerOf.has(r.store.id)));
}

/** Números e últimas indicações para o painel da loja (só primeiros nomes) */
export async function referralReport(storeId: string) {
  const [invited, ordered, rows] = await Promise.all([
    db.referral.count({ where: { storeId } }),
    db.referral.count({ where: { storeId, rewardedAt: { not: null } } }),
    db.referral.findMany({
      where: { storeId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, createdAt: true, rewardedAt: true, friend: { select: { name: true } }, link: { select: { user: { select: { name: true } } } } },
    }),
  ]);
  const first = (n: string) => n.split(" ")[0];
  return { invited, ordered, rows: rows.map((r) => ({ id: r.id, friend: first(r.friend.name), by: first(r.link.user.name), at: r.createdAt, ordered: Boolean(r.rewardedAt) })) };
}
