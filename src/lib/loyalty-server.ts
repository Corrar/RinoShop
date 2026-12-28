import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";
import { storeZone } from "@/lib/store-zone";
import { shortGroups } from "@/lib/addons";
import { parseOptionGroups } from "@/lib/cart";
import { soldByAmount } from "@/lib/combo";
import { activeStaff, isStaffOf } from "@/lib/store-team";
import { addStamp, LOYALTY_MAX_REWARDS, loyaltyRules, reviewStampOk, stampCheck, type LoyaltyRules, type RewardProduct } from "@/lib/loyalty";

/* ==========================================================================
   Cartão fidelidade no banco: selo ao concluir o pedido, prêmio gasto no
   pedido e devolvido no cancelamento. As regras ficam em lib/loyalty.ts.
   ========================================================================== */

export const loyaltyStoreSelect = {
  ownerId: true,
  loyaltyEnabled: true,
  loyaltyGoal: true,
  loyaltyRewardPercent: true,
  loyaltyMaxDiscount: true,
  loyaltyMinOrder: true,
  loyaltyRewardType: true,
  loyaltyRewardAmount: true,
  loyaltyRewardProductId: true,
  loyaltyReviewStamp: true,
} satisfies Prisma.StoreSelect;

/** Campos do visual do cartão (LookInput de lib/loyalty-look.ts) + nome da loja */
export const loyaltyLookSelect = {
  name: true,
  brandColor: true,
  coverUrl: true,
  logoUrl: true,
  loyaltyCardStyle: true,
  loyaltyCardColor: true,
  loyaltyStampIcon: true,
  loyaltyCardName: true,
} satisfies Prisma.StoreSelect;

/** Produtos que podem ser prêmio: da loja, disponíveis, preço fechado e com estoque (ou sem controle). Os vendidos por medida ou por quantidade saem em `usable` */
export function rewardProductWhere(storeId: string) {
  return {
    storeId,
    available: true,
    priceType: "FIXED",
    // remédio com receita não entra na sacola (só por consulta)
    requiresPrescription: false,
    course: { equals: Prisma.DbNull },
    OR: [{ stock: null }, { stock: { gt: 0 } }],
  } satisfies Prisma.ProductWhereInput;
}

export const rewardProductSelect = {
  id: true,
  storeId: true,
  name: true,
  price: true,
  promoPrice: true,
  imageUrl: true,
  available: true,
  priceType: true,
  measure: true,
  options: true,
  stock: true,
  requiresPrescription: true,
  course: true,
} satisfies Prisma.ProductSelect;

type RewardProductRow = Prisma.ProductGetPayload<{ select: typeof rewardProductSelect }>;

export function toRewardProduct(p: RewardProductRow): RewardProduct & { imageUrl: string | null } {
  return {
    id: p.id,
    name: p.name,
    // preço unitário de agora: o promocional quando é menor
    price: p.promoPrice != null && p.promoPrice > 0 && p.promoPrice < p.price ? p.promoPrice : p.price,
    // "1 Bolo" de graça não diz quanto quando ele é vendido por kg ou por cento
    usable: p.available && p.course == null && p.priceType === "FIXED" && !soldByAmount(p) && !p.requiresPrescription && !shortGroups(parseOptionGroups(p.options)).length && (p.stock == null || p.stock > 0),
    imageUrl: p.imageUrl,
  };
}

/** Produto do prêmio como está agora; null = sem id, apagado ou de outra loja */
export async function getRewardProduct(storeId: string, productId: string | null | undefined): Promise<RewardProduct | null> {
  if (!productId) return null;
  const p = await db.product.findUnique({ where: { id: productId }, select: rewardProductSelect });
  if (!p || p.storeId !== storeId) return null;
  return toRewardProduct(p);
}

/** Produtos que o lojista pode escolher como prêmio (para o painel) */
export async function listRewardProducts(storeId: string) {
  const rows = await db.product.findMany({
    where: rewardProductWhere(storeId),
    orderBy: [{ section: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    take: 500,
    select: rewardProductSelect,
  });
  return rows.map(toRewardProduct).filter((p) => p.usable);
}

const DAY_MS = 86_400_000;

export type StampResult = { cardId: string; stamped: boolean; earned: boolean; stamps: number; rewards: number; goal: number } | null;

/**
 * Dá o selo de um pedido concluído (uma vez só por pedido). A linha do cartão é
 * travada (FOR UPDATE): dois pedidos concluídos juntos não perdem selo.
 */
export async function awardStamp(orderId: string): Promise<StampResult> {
  return db.$transaction(async (tx) => {
    const o = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        userId: true,
        storeId: true,
        status: true,
        channel: true,
        subtotal: true,
        loyaltyDiscount: true,
        loyaltyStamped: true,
        completedAt: true,
        store: { select: { ...loyaltyStoreSelect, state: true } },
      },
    });
    if (!o || o.status !== "COMPLETED" || o.channel !== "APP" || o.loyaltyStamped || !o.userId) return null;
    const rules = loyaltyRules(o.store);
    if (!rules.enabled) return null;
    // "1 por dia" é o dia no relógio da loja
    const tz = storeZone(o.store.state);

    const card = await tx.loyaltyCard.upsert({
      where: { storeId_userId: { storeId: o.storeId, userId: o.userId } },
      update: {},
      create: { storeId: o.storeId, userId: o.userId },
      select: { id: true },
    });
    const [locked] = await tx.$queryRaw<{ stamps: number; rewards: number; lastStampAt: Date | null }[]>`
      SELECT "stamps", "rewards", "lastStampAt" FROM "LoyaltyCard" WHERE "id" = ${card.id} FOR UPDATE`;

    const completedAt = o.completedAt ?? new Date();
    const lastStampAt = locked?.lastStampAt ?? null;
    // pedido sem conta guardado depois pode ser de um dia anterior ao último selo: a regra de 1 por
    // dia olha então os outros pedidos daquele dia que já valeram selo
    let sameDay: Date | null = null;
    if (lastStampAt && completedAt < lastStampAt) {
      const near = await tx.order.findMany({
        where: {
          id: { not: o.id },
          storeId: o.storeId,
          userId: o.userId,
          loyaltyStamped: true,
          loyaltyDiscount: 0,
          subtotal: { gte: rules.minOrder ?? 0 },
          completedAt: { gte: new Date(completedAt.getTime() - DAY_MS), lte: new Date(completedAt.getTime() + DAY_MS) },
        },
        select: { completedAt: true },
      });
      sameDay = near.find((n) => n.completedAt && localDayKey(n.completedAt, tz) === localDayKey(completedAt, tz))?.completedAt ?? null;
    }

    const check = stampCheck(
      rules,
      {
        userId: o.userId,
        ownerId: o.store.ownerId,
        staff: await isStaffOf(o.userId, o.storeId, tx),
        subtotal: o.subtotal,
        usedReward: o.loyaltyDiscount > 0,
        completedAt,
      },
      sameDay ?? lastStampAt,
      tz,
    );
    // marca o pedido mesmo sem selo: a decisão vale para sempre (não reavalia depois)
    const claimed = await tx.order.updateMany({ where: { id: o.id, loyaltyStamped: false }, data: { loyaltyStamped: true } });
    if (!claimed.count || !check.ok) return { cardId: card.id, stamped: false, earned: false, stamps: locked?.stamps ?? 0, rewards: locked?.rewards ?? 0, goal: rules.goal };

    const next = addStamp({ stamps: locked?.stamps ?? 0, rewards: locked?.rewards ?? 0 }, rules.goal);
    await tx.loyaltyCard.update({
      where: { id: card.id },
      data: { stamps: next.stamps, rewards: next.rewards, totalStamps: { increment: 1 }, lastStampAt: lastStampAt && lastStampAt > completedAt ? lastStampAt : completedAt },
    });
    return { cardId: card.id, stamped: true, earned: next.earned, stamps: next.stamps, rewards: next.rewards, goal: rules.goal };
  });
}

const reviewStampOrder = {
  userId: true,
  storeId: true,
  subtotal: true,
  loyaltyDiscount: true,
  store: { select: loyaltyStoreSelect },
} satisfies Prisma.OrderSelect;

/** Avaliar este pedido vale um selo agora? (para mostrar no formulário antes de a pessoa avaliar) */
export async function reviewStampOffer(orderId: string, userId: string, now = new Date()): Promise<boolean> {
  const o = await db.order.findUnique({ where: { id: orderId }, select: reviewStampOrder });
  if (!o || o.userId !== userId) return false;
  const card = await db.loyaltyCard.findUnique({ where: { storeId_userId: { storeId: o.storeId, userId } }, select: { lastReviewStampAt: true } });
  return reviewStampOk(
    loyaltyRules(o.store),
    { userId, ownerId: o.store.ownerId, staff: await isStaffOf(userId, o.storeId), subtotal: o.subtotal, usedReward: o.loyaltyDiscount > 0 },
    card?.lastReviewStampAt ?? null,
    now,
  );
}

/**
 * Selo por avaliar. Chamar só quando a avaliação do pedido acabou de ser criada (editar não dá outro).
 * O cartão é travado e o prazo conferido de novo: duas avaliações juntas dão um selo só.
 */
export async function awardReviewStamp(orderId: string, now = new Date()): Promise<StampResult> {
  return db.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id: orderId }, select: reviewStampOrder });
    if (!o?.userId) return null;
    const rules = loyaltyRules(o.store);
    if (!rules.enabled || !rules.reviewStamp) return null;
    const card = await tx.loyaltyCard.upsert({
      where: { storeId_userId: { storeId: o.storeId, userId: o.userId } },
      update: {},
      create: { storeId: o.storeId, userId: o.userId },
      select: { id: true },
    });
    const [locked] = await tx.$queryRaw<{ stamps: number; rewards: number; lastReviewStampAt: Date | null }[]>`
      SELECT "stamps", "rewards", "lastReviewStampAt" FROM "LoyaltyCard" WHERE "id" = ${card.id} FOR UPDATE`;
    const state = { stamps: locked?.stamps ?? 0, rewards: locked?.rewards ?? 0 };
    const order = { userId: o.userId, ownerId: o.store.ownerId, staff: await isStaffOf(o.userId, o.storeId, tx), subtotal: o.subtotal, usedReward: o.loyaltyDiscount > 0 };
    if (!reviewStampOk(rules, order, locked?.lastReviewStampAt ?? null, now))
      return { cardId: card.id, stamped: false, earned: false, ...state, goal: rules.goal };
    const next = addStamp(state, rules.goal);
    // lastStampAt não muda: o selo da avaliação não tira o selo de uma compra feita no mesmo dia
    await tx.loyaltyCard.update({
      where: { id: card.id },
      data: { stamps: next.stamps, rewards: next.rewards, totalStamps: { increment: 1 }, lastReviewStampAt: now },
    });
    return { cardId: card.id, stamped: true, earned: next.earned, stamps: next.stamps, rewards: next.rewards, goal: rules.goal };
  });
}

/** Gasta 1 prêmio dentro da transação do pedido (recusa se acabou de ser usado em outro) */
export async function spendReward(tx: Prisma.TransactionClient, storeId: string, userId: string) {
  const res = await tx.loyaltyCard.updateMany({
    where: { storeId, userId, rewards: { gt: 0 } },
    data: { rewards: { decrement: 1 }, redeemed: { increment: 1 } },
  });
  return res.count > 0;
}

/** Pedido com prêmio cancelado: o prêmio volta para o cartão */
export async function refundReward(orderId: string, client: Prisma.TransactionClient = db) {
  const o = await client.order.findUnique({ where: { id: orderId }, select: { storeId: true, userId: true, loyaltyDiscount: true } });
  if (!o?.userId || o.loyaltyDiscount <= 0) return;
  // devolve o prêmio sem passar do teto de prêmios guardados
  await client.$executeRaw`UPDATE "LoyaltyCard" SET "rewards" = LEAST("rewards" + 1, ${LOYALTY_MAX_REWARDS}), "redeemed" = "redeemed" - 1, "updatedAt" = NOW() WHERE "storeId" = ${o.storeId} AND "userId" = ${o.userId} AND "redeemed" > 0`;
}

/**
 * Meta menor: quem já passou dela ganha o prêmio agora (sem isso o cartão mostra
 * "prêmio liberado" sem prêmio de verdade). Com o teto de prêmios, o resto fica parado na meta.
 */
export async function applyLowerGoal(tx: Prisma.TransactionClient, storeId: string, goal: number) {
  await tx.$executeRaw`UPDATE "LoyaltyCard" SET
      "rewards" = LEAST("rewards" + "stamps" / ${goal}, ${LOYALTY_MAX_REWARDS}),
      "stamps" = CASE WHEN "rewards" + "stamps" / ${goal} <= ${LOYALTY_MAX_REWARDS} THEN "stamps" % ${goal} ELSE ${goal} END,
      "updatedAt" = NOW()
    WHERE "storeId" = ${storeId} AND "stamps" >= ${goal}`;
}

export type CustomerCard = {
  stamps: number;
  rewards: number;
  totalStamps: number;
  lastStampAt: Date | null;
  walletGoogleAt: Date | null;
  walletSavedAt: Date | null;
};

/** Cartão do cliente nesta loja (null = ainda não tem selo nenhum) */
export async function getLoyaltyCard(storeId: string, userId: string | null | undefined): Promise<CustomerCard | null> {
  if (!userId) return null;
  return db.loyaltyCard.findUnique({
    where: { storeId_userId: { storeId, userId } },
    select: { stamps: true, rewards: true, totalStamps: true, lastStampAt: true, walletGoogleAt: true, walletSavedAt: true },
  });
}

/** Cartão que a carteira mostra: com selo, com prêmio ou salvo na Carteira do Google (este aparece mesmo sem selo) */
export const heldCardWhere = { OR: [{ stamps: { gt: 0 } }, { rewards: { gt: 0 } }, { walletGoogleAt: { not: null } }] } satisfies Prisma.LoyaltyCardWhereInput;

/** Cartões do cliente em todas as lojas (perfil), os com prêmio primeiro */
export async function getUserLoyaltyCards(userId: string) {
  const rows = await db.loyaltyCard.findMany({
    where: {
      userId,
      ...heldCardWhere,
      store: { status: "ACTIVE" },
      // onde a pessoa trabalha ela não junta selo: o cartão só aparece se tiver prêmio para usar
      AND: { OR: [{ rewards: { gt: 0 } }, { store: { staff: { none: { userId, ...activeStaff() } } } }] },
    },
    orderBy: [{ rewards: "desc" }, { updatedAt: "desc" }],
    take: 30,
    select: {
      stamps: true,
      rewards: true,
      walletGoogleAt: true,
      walletSavedAt: true,
      store: {
        select: {
          id: true,
          slug: true,
          ...loyaltyLookSelect,
          ...loyaltyStoreSelect,
          loyaltyRewardProduct: { select: rewardProductSelect },
        },
      },
    },
  });
  // prêmio ganho continua valendo mesmo se a loja pausar o programa; cartão sem prêmio de loja pausada some
  return rows
    .map((r) => {
      const p = r.store.loyaltyRewardProduct;
      return { ...r, rules: loyaltyRules(r.store), product: p && p.storeId === r.store.id ? toRewardProduct(p) : null };
    })
    .filter((r) => r.rules.enabled || r.rewards > 0);
}

export type LoyaltyCustomer = { name: string; stamps: number; rewards: number; totalStamps: number; redeemed: number };

/** Números do programa para o painel do lojista */
export async function getLoyaltySummary(storeId: string, rules: LoyaltyRules) {
  const [agg, closeRows, top, rewardOrders] = await Promise.all([
    db.loyaltyCard.aggregate({
      where: { storeId },
      _count: { _all: true },
      _sum: { rewards: true, redeemed: true, totalStamps: true },
    }),
    // a 1 ou 2 selos do prêmio: bons para lembrar
    db.loyaltyCard.count({ where: { storeId, rewards: 0, stamps: { gte: Math.max(1, rules.goal - 2) } } }),
    db.loyaltyCard.findMany({
      where: { storeId, totalStamps: { gt: 0 } },
      orderBy: [{ totalStamps: "desc" }, { updatedAt: "desc" }],
      take: 8,
      select: { stamps: true, rewards: true, totalStamps: true, redeemed: true, user: { select: { name: true } } },
    }),
    db.order.aggregate({
      where: { storeId, channel: "APP", loyaltyDiscount: { gt: 0 }, status: "COMPLETED" },
      _count: { _all: true },
      _sum: { total: true, loyaltyDiscount: true },
    }),
  ]);
  return {
    customers: agg._count._all,
    stamps: agg._sum.totalStamps ?? 0,
    rewardsOpen: agg._sum.rewards ?? 0,
    redeemed: agg._sum.redeemed ?? 0,
    closeToReward: closeRows,
    rewardOrders: rewardOrders._count._all,
    rewardRevenue: rewardOrders._sum.total ?? 0,
    rewardGiven: rewardOrders._sum.loyaltyDiscount ?? 0,
    top: top.map<LoyaltyCustomer>((c) => ({
      // só o primeiro nome: o lojista reconhece o cliente sem expor o nome completo
      name: c.user.name.trim().split(/\s+/)[0] || "Cliente",
      stamps: c.stamps,
      rewards: c.rewards,
      totalStamps: c.totalStamps,
      redeemed: c.redeemed,
    })),
  };
}

/** Ticket médio (itens) dos pedidos concluídos pelo app nos últimos 90 dias; null sem pedidos */
export async function getAvgTicket(storeId: string) {
  const since = new Date(Date.now() - 90 * 86_400_000);
  const r = await db.order.aggregate({
    // serviço sob orçamento não tem preço no pedido: contaria como zero
    where: { storeId, channel: "APP", status: "COMPLETED", createdAt: { gte: since }, subtotal: { gt: 0 } },
    _avg: { subtotal: true },
  });
  return r._avg.subtotal ? Math.round(r._avg.subtotal) : null;
}
