import "server-only";
import type { Prisma } from "@prisma/client";
import { offerTo } from "./courier/offer";
import { db } from "./db";
import { FAIL_NOTE_MAX, type BoardFail, type CustomerFail, type DeliveryFailView, type FailAnswer, type FailReason, type FailState } from "./delivery-fail-text";
import { retryLockConflict } from "./lock-retry";
import { workingStaff } from "./store-team";
import { closeTrack } from "./track";

/**
 * "Não consegui entregar". Quem entrega conta o motivo, a loja é avisada e responde: tentar de novo ou voltar com o
 * pedido. Quando ele chega, a loja marca que recebeu: o pedido volta a "em preparo", sem entregador, para sair de novo
 * ou ser cancelado. Nada aqui conclui nem cancela sozinho, e o código do cliente continua valendo enquanto o pedido está
 * na rua. Uma linha por pedido, sem histórico da pessoa.
 */
export class FailError extends Error {}
type Tx = Prisma.TransactionClient;
const NOT_YOURS = "Esta entrega não está mais com você.";
const MOVED = "Esta entrega mudou enquanto você olhava. A lista foi atualizada.";
/** A loja já mandou voltar: quem entrega não conclui mais este pedido */
export const GO_BACK = "A loja pediu para voltar com o pedido. Fale com ela.";
/** sobra de pedido esquecido aberto */
export const FAIL_KEEP_DAYS = 30;

const lock = (tx: Tx, orderId: string) => tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
/** O quadro da loja e a tela do cliente só leem de novo quando updatedAt muda */
const touch = (tx: Tx, orderId: string) => tx.order.update({ where: { id: orderId }, data: { updatedAt: new Date() } });

/** `first`: só o primeiro toque de cada tentativa avisa a loja; os outros corrigem o motivo */
export async function reportFail(userId: string, orderId: string, reason: FailReason, said: string, now = new Date()): Promise<{ first: boolean }> {
  const note = said.replace(/[\s\0]+/g, " ").trim().slice(0, FAIL_NOTE_MAX) || null;
  if (reason === "OTHER" && (note?.length ?? 0) < 3) throw new FailError("Conte o que aconteceu.");
  return retryLockConflict(() =>
    db.$transaction(async (tx) => {
      await lock(tx, orderId);
      const o = await tx.order.findFirst({
        where: { id: orderId, channel: "APP", mode: "DELIVERY", status: "READY", courier: { userId, role: "COURIER", ...workingStaff(now) } },
        select: { courierId: true, fail: true },
      });
      if (!o?.courierId) throw new FailError(NOT_YOURS);
      const was = o.fail?.staffId === o.courierId ? o.fail : null;
      if (was?.answer === "RETURN") throw new FailError("A loja já pediu para você voltar com o pedido.");
      const first = !was || was.answer !== null;
      const row = { staffId: o.courierId, reason, note, ...(first ? { tries: (was?.tries ?? 0) + 1, failedAt: now, answer: null, answeredAt: null } : {}) };
      await tx.deliveryFail.upsert({ where: { orderId }, create: { orderId, ...row }, update: row });
      // ele ainda está com o pacote: não há entrega para a loja confirmar
      await tx.orderHandoff.updateMany({ where: { orderId, via: null }, data: { askedAt: null, askReason: null, leftWith: null } });
      // "Estou chegando" era desta tentativa: na próxima, o cliente é avisado de novo
      if (first) await tx.orderTrack.updateMany({ where: { orderId }, data: { arrivingAt: null } });
      await touch(tx, orderId);
      return { first };
    }),
  );
}

/** A loja responde. Quem chama já conferiu que a pessoa é desta loja. `changed`: só a resposta nova avisa quem entrega */
export async function answerFail(storeId: string, orderId: string, answer: FailAnswer, now = new Date()): Promise<{ changed: boolean }> {
  return retryLockConflict(() =>
    db.$transaction(async (tx) => {
      await lock(tx, orderId);
      const o = await tx.order.findFirst({ where: { id: orderId, storeId, channel: "APP", status: "READY" }, select: { courierId: true, fail: { select: { staffId: true, answer: true } } } });
      if (!o?.courierId || o.fail?.staffId !== o.courierId) throw new FailError(MOVED);
      if (o.fail.answer === answer) return { changed: false };
      await tx.deliveryFail.update({ where: { orderId }, data: { answer, answeredAt: now } });
      // voltando para a loja, o cliente não acompanha mais ninguém
      if (answer !== "RETRY") await closeTrack(tx, { orderId });
      if (answer !== "BACK") await touch(tx, orderId);
      else {
        // já foi preparado: o lembrete de pedido agendado não vale mais
        await tx.order.update({ where: { id: orderId }, data: { status: "ACCEPTED", readyAt: null, courierId: null, storeRemindedAt: now } });
        await offerTo(tx, { orderId, staffId: null, before: o.courierId, status: "ACCEPTED" }, now);
      }
      return { changed: true };
    }),
  );
}

/** Apaga o relato, dentro da transação que termina o pedido, manda sair de novo ou troca o entregador */
export const closeFail = (tx: Tx, where: Prisma.DeliveryFailWhereInput) => tx.deliveryFail.deleteMany({ where });

/** Faxina */
export const purgeFails = async (now: Date) => (await db.deliveryFail.deleteMany({ where: { failedAt: { lt: new Date(now.getTime() - FAIL_KEEP_DAYS * 86_400_000) } } })).count;

/* ------------------------------ o que cada tela recebe ------------------------------ */

export const failSelect = { staffId: true, reason: true, note: true, tries: true, answer: true } satisfies Prisma.DeliveryFailSelect;
type Row = Prisma.DeliveryFailGetPayload<{ select: typeof failSelect }>;
type Failed = { status: string; courierId: string | null; fail: Row | null };

/** O relato que vale agora: de quem está com o pedido na rua, ou o do que voltou e ainda não saiu */
function current({ status, courierId, fail }: Failed): (Row & { state: FailState }) | null {
  if (!fail) return null;
  const ok = fail.answer === "BACK" ? status === "ACCEPTED" : status === "READY" && fail.staffId === courierId;
  return ok ? { ...fail, state: (fail.answer as FailAnswer | null) ?? "WAITING" } : null;
}

export function deliveryFail(o: Failed): DeliveryFailView | null {
  const f = current(o);
  return f && f.state !== "BACK" ? { reason: f.reason as FailReason, note: f.note, state: f.state } : null;
}
export function boardFail(o: Failed): BoardFail | null {
  const f = current(o);
  return f && { reason: f.reason as FailReason, note: f.note, state: f.state, tries: f.tries };
}
export function customerFail(o: Failed): CustomerFail | null {
  const f = current(o);
  if (!f || f.state === "RETRY") return null;
  return { state: f.state, reason: f.state === "WAITING" && (f.reason === "NO_ANSWER" || f.reason === "ADDRESS") ? f.reason : null };
}
