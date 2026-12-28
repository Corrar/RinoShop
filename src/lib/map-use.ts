import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { APP_TIME_ZONE } from "./format";
import { rateLimitStoreKey } from "./rate-limit";

/**
 * Conta do uso da Geoapify, para ficar no plano grátis (3.000 créditos por dia; passar pode suspender a conta) e para
 * poucas contas não gastarem a parte de todos. Reserva antes de usar, tudo ou nada: pedidos juntos não passam de teto
 * nenhum, e a recusa não gasta os outros. Não usa rateLimit porque ele, sem banco, conta na memória; aqui, sem
 * conseguir contar, não se chama ninguém.
 */
export const SITE_CREDITS = 2_500;
/**
 * Créditos por dia, como os do site: uma rota gasta 1, mais 1 por endereço a buscar. A loja soma quem entrega e os
 * clientes dela. Cabe um dia cheio: 25 entregas por pessoa e 40 por loja, com duas rotas refeitas no caminho.
 */
export const DAY_MAX = { PERSON: 150, STORE: 300 } as const;
type Tx = Prisma.TransactionClient;
class Full extends Error {}
/** rotas por pedido, de cada lado */
const SIDES = { RIDER: 40, CUSTOMER: 15 } as const;
export type RouteSide = keyof typeof SIDES;
/** entre duas do mesmo pedido: outro trecho não pode deixar a pessoa sem a linha. As telas esperam 20 s para refazer o mesmo */
const ROUTE_EVERY_MS = 5_000;
const KEEP_DAYS = 30;

/** Chaves da conta do dia, na tabela dos limites: um código, sem o id de ninguém. O dia do site é o UTC */
const keyOn = (name: string, timeZone: string, now: Date) => rateLimitStoreKey(`map-day:${name}:${now.toLocaleDateString("en-CA", { timeZone })}`);
export const creditsKey = (now = new Date()) => keyOn("SITE", "UTC", now);
export const dayKey = (scope: keyof typeof DAY_MAX, id: string, now = new Date()) => keyOn(`${scope}:${id}`, APP_TIME_ZONE, now);

/** Soma `n` na conta do dia. Não cabe: lança Full, e a transação desfaz as outras */
async function take(tx: Tx, key: string, n: number, max: number, now: Date): Promise<void> {
  const rows = await tx.$queryRaw<unknown[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt") SELECT ${key}, ${n}::int, ${new Date(now.getTime() + 86_400_000)}::timestamp WHERE ${n}::int <= ${max}::int
    ON CONFLICT ("key") DO UPDATE SET "count" = "RateLimit"."count" + ${n}::int WHERE "RateLimit"."count" + ${n}::int <= ${max}::int
    RETURNING 1`;
  if (!rows.length) throw new Full();
}

type RouteAsk = { orderId: string; side: RouteSide; storeId: string; /** quem entrega; null na rota do cliente */ userId: string | null; /** a rota e cada endereço a buscar */ credits: number };

/** Reserva uma rota, na conta do pedido (os dois trechos juntos) e nas do dia. null = pode chamar */
export async function reserveRoute({ orderId, side, storeId, userId, credits }: RouteAsk, now = new Date()): Promise<"limit" | "wait" | null> {
  const max = SIDES[side];
  try {
    return await db.$transaction(async (tx) => {
      const mine = await tx.$queryRaw<unknown[]>`
        INSERT INTO "OrderRoute" ("orderId", "side", "count", "lastAt") VALUES (${orderId}, ${side}, 1, ${now})
        ON CONFLICT ("orderId", "side") DO UPDATE SET "count" = "OrderRoute"."count" + 1, "lastAt" = ${now}
        WHERE "OrderRoute"."count" < ${max} AND "OrderRoute"."lastAt" <= ${new Date(now.getTime() - ROUTE_EVERY_MS)}
        RETURNING 1`;
      if (!mine.length) {
        const row = await tx.orderRoute.findUnique({ where: { orderId_side: { orderId, side } }, select: { count: true } });
        return row && row.count >= max ? "limit" : "wait";
      }
      // do mais específico para o site: todos travam na mesma ordem, e a linha de todos fica presa o mínimo
      if (userId) await take(tx, dayKey("PERSON", userId, now), credits, DAY_MAX.PERSON, now);
      await take(tx, dayKey("STORE", storeId, now), credits, DAY_MAX.STORE, now);
      await take(tx, creditsKey(now), credits, SITE_CREDITS, now);
      return null;
    });
  } catch (e) {
    if (e instanceof Full) return "limit";
    throw e;
  }
}

/** Faxina: conta de pedido terminado ou esquecido. As do dia saem com as janelas vencidas */
export async function purgeRoutes(now: Date): Promise<number> {
  const old = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
  const { count } = await db.orderRoute.deleteMany({ where: { OR: [{ order: { status: { in: ["COMPLETED", "CANCELLED"] } } }, { lastAt: { lt: old } }] } });
  return count;
}
