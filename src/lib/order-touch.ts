import "server-only";
import type { Prisma } from "@prisma/client";
import { OPEN_ORDER_STATUS } from "./constants";
import { db } from "./db";

/**
 * Mudou por onde o cliente é avisado (ligou, desligou, a inscrição venceu): o quadro da loja só busca a lista de
 * novo quando updatedAt muda. O horário remarcado que espera a loja fica de fora: nele updatedAt diz desde quando
 * o cliente espera. Nunca lança: é só a tela da loja que demora mais a saber.
 */
export async function touchReach(where: Prisma.OrderWhereInput): Promise<void> {
  try {
    await db.order.updateMany({ where: { AND: [where, { status: { in: OPEN_ORDER_STATUS }, NOT: { status: "NEW", slotMoves: { gt: 0 } } }] }, data: { updatedAt: new Date() } });
  } catch (e) {
    console.error("pedido: por onde o cliente é avisado", e);
  }
}
