import "server-only";
import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { CODE_LENGTH, type AskReason, type BoardHandoff, type DeliveryHandoff } from "./handoff-text";
import { storeKindOf } from "./verticals";

/**
 * Código de entrega. O cliente vê o código na tela do pedido e diz a quem entrega; o entregador só marca
 * "entregue" com ele. O código nunca sai para o entregador nem para a loja: quem lê para as telas deles usa
 * `deliverySelect` e `boardHandoffSelect`, que não têm o campo. Faltou o código? A loja confirma, e fica gravado.
 */

/** Códigos errados até só a loja poder confirmar */
export const CODE_TRIES = 5;
/** Por quanto tempo fica o nome de quem recebeu no lugar do cliente */
export const HANDOFF_KEEP_DAYS = 90;
/** Quem confirmou a entrega e como */
export type ConfirmedBy = { via: "CODE" | "STORE"; userId: string };

const newCode = () => String(randomInt(10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");

/** Cria o código do pedido, se for entrega de produto e ele ainda não tiver. Dentro da mudança de status */
export async function openHandoff(tx: Prisma.TransactionClient, orderId: string) {
  const o = await tx.order.findUnique({
    where: { id: orderId },
    select: { mode: true, channel: true, store: { select: { offersServices: true, category: { select: { slug: true } } } } },
  });
  if (o?.mode !== "DELIVERY" || o.channel !== "APP") return;
  // serviço: o profissional atende no endereço, não há o que entregar
  if (storeKindOf({ categorySlug: o.store.category?.slug, offersServices: o.store.offersServices }) === "service") return;
  await tx.orderHandoff.createMany({ data: [{ orderId, code: newCode() }], skipDuplicates: true });
}

/** Entrega confirmada: grava quem confirmou e apaga o código */
export const closeHandoff = (tx: Prisma.TransactionClient, orderId: string, by: ConfirmedBy) =>
  tx.orderHandoff.updateMany({ where: { orderId, via: null }, data: { via: by.via, confirmedById: by.userId, confirmedAt: new Date(), code: null } });

/**
 * Confere o código digitado. Um comando só no banco: palpites ao mesmo tempo entram em fila, e nenhum passa do limite.
 * "none" = este pedido não pede código.
 */
export async function checkCode(orderId: string, typed: string | null | undefined): Promise<{ result: "none" | "right" } | { result: "format" | "wrong" | "locked"; triesLeft: number }> {
  const code = (typed ?? "").replace(/\s/g, "");
  const row = await db.orderHandoff.findUnique({ where: { orderId }, select: { misses: true, via: true } });
  if (!row || row.via) return { result: "none" };
  if (row.misses >= CODE_TRIES) return { result: "locked", triesLeft: 0 };
  if (code.length !== CODE_LENGTH || /\D/.test(code)) return { result: "format", triesLeft: CODE_TRIES - row.misses };
  const [hit] = await db.$queryRaw<{ misses: number; correct: boolean }[]>`
    UPDATE "OrderHandoff" SET "misses" = "misses" + CASE WHEN "code" = ${code} THEN 0 ELSE 1 END
    WHERE "orderId" = ${orderId} AND "code" IS NOT NULL AND "misses" < ${CODE_TRIES}
    RETURNING "misses", "code" = ${code} AS "correct"`;
  if (!hit) {
    // outro toque chegou antes: ou concluiu a entrega, ou gastou a última tentativa
    const done = await db.orderHandoff.count({ where: { orderId, via: { not: null } } });
    return done ? { result: "none" } : { result: "locked", triesLeft: 0 };
  }
  return hit.correct ? { result: "right" } : { result: "wrong", triesLeft: CODE_TRIES - hit.misses };
}

/* ------------------------------ o que cada tela recebe ------------------------------ */

/** Entregador: só o que a tela precisa. Sem o código */
export const deliverySelect = { misses: true, askReason: true } satisfies Prisma.OrderHandoffSelect;
export const deliveryHandoff = (h: { misses: number; askReason: string | null } | null): DeliveryHandoff | null =>
  h && { triesLeft: Math.max(0, CODE_TRIES - h.misses), asked: h.askReason as AskReason | null };

/** Quadro da loja: como está a confirmação. Sem o código */
export const boardHandoffSelect = { askReason: true, leftWith: true, via: true, confirmedBy: { select: { name: true } } } satisfies Prisma.OrderHandoffSelect;
export const boardHandoff = (h: Prisma.OrderHandoffGetPayload<{ select: typeof boardHandoffSelect }> | null): BoardHandoff | null =>
  h && { waiting: h.via === null, asked: h.askReason as AskReason | null, leftWith: h.leftWith, via: h.via as BoardHandoff["via"], by: h.confirmedBy?.name ?? null };

/** Faxina: sai o nome de quem recebeu e o código de pedido que não foi entregue */
export const purgeHandoffs = async (now: Date) =>
  (
    await db.orderHandoff.updateMany({
      where: { createdAt: { lt: new Date(now.getTime() - HANDOFF_KEEP_DAYS * 86_400_000) }, OR: [{ leftWith: { not: null } }, { code: { not: null } }] },
      data: { leftWith: null, code: null },
    })
  ).count;
