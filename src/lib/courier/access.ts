import "server-only";
import { StaffError } from "@/lib/staff";
import { activeStaff } from "@/lib/store-team";
import { closeTrack } from "@/lib/track";
import { closeOffer } from "./offer";
import type { Tx } from "./types";

/**
 * Acesso do motoboy contratado às entregas da loja: uma linha de StoreStaff com hora para acabar.
 * Toda mudança trava a linha antes, e assignCourier trava a mesma: um pedido nunca é passado para quem está
 * sendo cortado. Entregador fixo (endsAt vazio) não é tocado por nenhuma das três.
 */
const lockRow = async (tx: Tx, id: string) => {
  await tx.$queryRaw`SELECT 1 FROM "StoreStaff" WHERE "id" = ${id} FOR NO KEY UPDATE`;
  return tx.storeStaff.findUnique({ where: { id }, select: { id: true, role: true, endsAt: true, removedAt: true, joinedAt: true } });
};

/**
 * Cria ou reativa a linha (depois de "É ele mesmo"). Entregador fixo não é tocado; atendente é recusado
 * (StaffError). Convite com data mais longa continua valendo: fica o fim mais tarde.
 */
export async function openAccess(tx: Tx, i: { storeId: string; userId: string; name: string; until: Date }): Promise<{ staffId: string }> {
  const pair = { storeId_userId: { storeId: i.storeId, userId: i.userId } };
  // dois toques juntos: o segundo não cria outra linha nem derruba a transação, só encontra a do primeiro
  const { count } = await tx.storeStaff.createMany({
    data: [{ storeId: i.storeId, userId: i.userId, role: "COURIER", name: i.name, joinedAt: new Date(), endsAt: i.until }],
    skipDuplicates: true,
  });
  const { id } = await tx.storeStaff.findUniqueOrThrow({ where: pair, select: { id: true } });
  if (count) return { staffId: id };
  const row = (await lockRow(tx, id))!;
  const working = (await tx.storeStaff.count({ where: { id, ...activeStaff() } })) > 0;
  if (working && row.role === "ATTENDANT") throw new StaffError("Esta pessoa já é da sua equipe.");
  if (working && !row.endsAt) return { staffId: id };
  const end = row.endsAt && row.endsAt > i.until ? row.endsAt : i.until;
  await tx.storeStaff.update({
    where: { id },
    // o nome que o dono deu continua enquanto a pessoa está na equipe
    data: { role: "COURIER", removedAt: null, endsAt: end, joinedAt: row.joinedAt ?? new Date(), ...(working ? {} : { name: i.name }) },
  });
  return { staffId: id };
}

/**
 * Fim normal: não recebe pedido novo; o que já apareceu para ele ainda conclui (STAFF_GRACE_H). O que a loja
 * nem aceitou ele nunca viu: volta a ficar sem entregador, para ela escolher outro.
 */
export async function endAccess(tx: Tx, staffId: string, at: Date): Promise<void> {
  const row = await lockRow(tx, staffId);
  if (!row?.endsAt) return;
  if (row.endsAt > at) await tx.storeStaff.update({ where: { id: staffId }, data: { endsAt: at } });
  await tx.order.updateMany({ where: { courierId: staffId, status: "NEW" }, data: { courierId: null } });
}

/**
 * Corte na hora (cancelado, recusado na porta, pausa grave): devolve os pedidos abertos que ficaram sem
 * entregador. A conta continua ligada à linha (o dia seguinte volta para ela), e o prazo que restava acaba junto.
 */
export async function cutAccess(tx: Tx, staffId: string, at: Date): Promise<{ orderIds: string[] }> {
  const row = await lockRow(tx, staffId);
  if (!row?.endsAt) return { orderIds: [] };
  await tx.storeStaff.update({ where: { id: staffId }, data: { removedAt: row.removedAt ?? at, endsAt: row.endsAt > at ? at : row.endsAt } });
  const open = { courierId: staffId, status: { in: ["NEW", "ACCEPTED", "READY"] } } satisfies NonNullable<Parameters<Tx["order"]["findMany"]>[0]>["where"];
  const orders = await tx.order.findMany({ where: open, select: { id: true } });
  await tx.order.updateMany({ where: open, data: { courierId: null } });
  await closeTrack(tx, { staffId });
  await closeOffer(tx, { staffId });
  return { orderIds: orders.map((o) => o.id) };
}
