import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { APP_TIME_ZONE } from "./format";
import { rateLimitStoreKey } from "./rate-limit";

/**
 * Conta do uso do Google Maps, para ficar na faixa grátis (10.000 por mês de cada tipo) e para poucas contas não gastarem
 * a parte de todos. Reserva antes de usar, tudo ou nada: pedidos juntos não passam de teto nenhum, e a recusa não gasta
 * os outros. Não usa rateLimit porque ele, sem banco, conta na memória; aqui, sem conseguir contar, não se usa o Google.
 */
export const MONTH_MAX = 9_000;
/** Por dia. A loja soma quem entrega e os clientes dela. SITE é igual à cota diária posta no console do Google: mude as duas juntas */
export const DAY_MAX = {
  ROUTE: { PERSON: 80, STORE: 100, SITE: 300 },
  MAP: { PERSON: 30, ORDER: 30, STORE: 100, SITE: 300 },
} as const;
type Kind = keyof typeof DAY_MAX;
type DayCap = { key: string; max: number };
type Tx = Prisma.TransactionClient;
class Full extends Error {}
/** rotas por pedido, de cada lado */
const SIDES = { RIDER: 40, CUSTOMER: 15 } as const;
export type RouteSide = keyof typeof SIDES;
const ROUTE_EVERY_MS = 20_000;
const KEEP_DAYS = 30;
const KEEP_MONTHS = 12;

const GOOGLE_ZONE = "America/Los_Angeles";
/** "2027-02" no horário do Pacífico, que é como o Google conta o mês */
export function googleMonth(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: GOOGLE_ZONE, year: "numeric", month: "2-digit" }).formatToParts(now);
  const of = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${of("year")}-${of("month")}`;
}

/** Chave da conta do dia, na tabela dos limites: um código, sem o id de ninguém. O dia do site é o do Google; os outros, o de São Paulo */
export const dayKey = (kind: Kind, scope: string, id: string, now = new Date()) =>
  rateLimitStoreKey(`map-day:${kind}:${scope}:${id}:${now.toLocaleDateString("en-CA", { timeZone: scope === "SITE" ? GOOGLE_ZONE : APP_TIME_ZONE })}`);

/** Do mais específico para o site: todos travam na mesma ordem, e a linha de todos fica presa o mínimo */
function dayCaps(kind: Kind, ids: { userId?: string | null; orderId?: string | null; storeId?: string | null }, now: Date): DayCap[] {
  const max: Record<string, number> = DAY_MAX[kind];
  const scopes = [["PERSON", ids.userId], ["ORDER", ids.orderId], ["STORE", ids.storeId], ["SITE", ""]] as const;
  return scopes.flatMap(([scope, id]) => (id == null || !(scope in max) ? [] : [{ key: dayKey(kind, scope, id, now), max: max[scope] }]));
}

/** Soma 1 em cada conta do dia e na do mês. Alguma cheia: lança Full, e a transação desfaz as outras */
async function take(tx: Tx, kind: Kind, caps: DayCap[], now: Date): Promise<void> {
  const reset = new Date(now.getTime() + 86_400_000);
  for (const { key, max } of caps) {
    const rows = await tx.$queryRaw<unknown[]>`
      INSERT INTO "RateLimit" ("key", "count", "resetAt") VALUES (${key}, 1, ${reset})
      ON CONFLICT ("key") DO UPDATE SET "count" = "RateLimit"."count" + 1 WHERE "RateLimit"."count" < ${max}
      RETURNING 1`;
    if (!rows.length) throw new Full();
  }
  const month = await tx.$queryRaw<unknown[]>`
    INSERT INTO "MapUse" ("month", "kind", "count") VALUES (${googleMonth(now)}, ${kind}, 1)
    ON CONFLICT ("month", "kind") DO UPDATE SET "count" = "MapUse"."count" + 1 WHERE "MapUse"."count" < ${MONTH_MAX}
    RETURNING 1`;
  if (!month.length) throw new Full();
}

type RouteAsk = { orderId: string; side: RouteSide; storeId: string; /** quem entrega; null na rota do cliente */ userId: string | null };

/** Reserva uma rota, na conta do pedido (os dois trechos juntos), nas do dia e na do mês. null = pode chamar o Google */
export async function reserveRoute({ orderId, side, storeId, userId }: RouteAsk, now = new Date()): Promise<"limit" | "wait" | null> {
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
      await take(tx, "ROUTE", dayCaps("ROUTE", { userId, storeId }, now), now);
      return null;
    });
  } catch (e) {
    if (e instanceof Full) return "limit";
    throw e;
  }
}

/** De quem é a abertura do mapa. Sem conta, só o pedido e a loja; motoboy sem pedido, só a pessoa */
export type MapAsk = { userId?: string | null; orderId?: string | null; storeId?: string | null };

/** Conta uma abertura do mapa. false = passou de algum limite */
export async function openMap(ask: MapAsk, now = new Date()): Promise<boolean> {
  try {
    await db.$transaction((tx) => take(tx, "MAP", dayCaps("MAP", ask, now), now));
    return true;
  } catch (e) {
    if (e instanceof Full) return false;
    throw e;
  }
}

/** Ainda cabe abrir o mapa? Só lê */
export async function mapsLeft(ask: MapAsk, now = new Date()): Promise<boolean> {
  const caps = dayCaps("MAP", ask, now);
  const [rows, month] = await Promise.all([
    db.rateLimit.findMany({ where: { key: { in: caps.map((c) => c.key) } }, select: { key: true, count: true } }),
    db.mapUse.findUnique({ where: { month_kind: { month: googleMonth(now), kind: "MAP" } }, select: { count: true } }),
  ]);
  return (month?.count ?? 0) < MONTH_MAX && caps.every((c) => (rows.find((r) => r.key === c.key)?.count ?? 0) < c.max);
}

/** Faxina: conta de pedido terminado ou esquecido, e a dos meses antigos. As do dia saem com as janelas vencidas */
export async function purgeRoutes(now: Date): Promise<number> {
  const old = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
  const { count } = await db.orderRoute.deleteMany({ where: { OR: [{ order: { status: { in: ["COMPLETED", "CANCELLED"] } } }, { lastAt: { lt: old } }] } });
  await db.mapUse.deleteMany({ where: { month: { lt: googleMonth(new Date(now.getTime() - KEEP_MONTHS * 31 * 86_400_000)) } } });
  return count;
}
