import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

/** Depois da hora de acabar, por quanto tempo a pessoa ainda termina a entrega que está na mão */
export const STAFF_GRACE_H = 12;

/**
 * Quem é da equipe agora: não foi retirado e o prazo, se houver, não acabou. O fim é esta condição no banco,
 * nenhuma rotina precisa rodar. Tudo dentro de AND, para não apagar o OR de quem usa.
 */
export const activeStaff = (now = new Date()): Prisma.StoreStaffWhereInput => ({
  AND: [{ removedAt: null }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
});

/**
 * Quem é da equipe ou acabou há pouco com pedido aberto em seu nome: vê e conclui só esse pedido. Serve para
 * entrar e entregar; para receber pedido novo, aviso ou desconto, vale activeStaff.
 */
export const workingStaff = (now = new Date()): Prisma.StoreStaffWhereInput => ({
  AND: [
    { removedAt: null },
    {
      OR: [
        { endsAt: null },
        { endsAt: { gt: now } },
        { endsAt: { gt: new Date(now.getTime() - STAFF_GRACE_H * 3_600_000) }, orders: { some: { status: { in: ["NEW", "ACCEPTED", "READY"] } } } },
      ],
    },
  ],
});

/** Trabalha na loja agora (convite aceito, não retirada, dentro do prazo)? Não avalia, não indica e não junta selo nela, igual ao dono */
export const isStaffOf = async (userId: string, storeId: string, client: Pick<typeof db, "storeStaff"> = db) =>
  (await client.storeStaff.count({ where: { userId, storeId, ...activeStaff() } })) > 0;
