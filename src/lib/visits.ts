import "server-only";
import type { Prisma } from "@prisma/client";
import { isDay, loadStore, type AgendaItem } from "./agenda-blocks";
import { BLOCK_DAYS_AHEAD } from "./agenda-board";
import { DEFAULT_SLOT_MINUTES, MAX_BOOKING_MINUTES, toMinutes } from "./booking";
import { busyBlocks } from "./booking-server";
import { addDays } from "./calendar-grid";
import { moveAnswers } from "./clients/intake";
import { planKind, REAL_PLAN } from "./clients/plan-mark";
import { nearClients, orderLinked, orderUnlinked, quiet, type SaveResult } from "./clients/server";
import { db } from "./db";
import { NO_SHOW } from "./order-details";
import { parseSlot, slotDay, slotPassed } from "./preferred-slot";
import { storeZone } from "./store-zone";

/**
 * Consultas que a profissional marca no painel (StoreVisit) e a ligação da consulta do app (Order) com a ficha.
 * Tudo pela loja de quem está logado. Marcar e remarcar travam a loja, como o pedido novo e o bloqueio.
 */
/** PLAN: uma das consultas do acompanhamento por mês */
export type VisitKind = "FIRST" | "RETURN" | "PLAN";
export type VisitStatus = "BOOKED" | "DONE" | "MISSED" | "CANCELLED";
export type VisitWhen = { day: string; time: string; minutes: number; proId: string | null };
export type VisitInput = VisitWhen & { clientId: string; kind: VisitKind; /** de qual acompanhamento, quando quem marca já sabe */ planId?: string };

const GONE = "Não achei essa consulta.";
const TAKEN = "Esse horário já está ocupado. Escolha outro.";

/** Outra consulta, pedido, bloqueio, turma ou horário fixo por cima? `visitId`: a própria consulta não conta */
async function taken(tx: Prisma.TransactionClient, storeId: string, v: { day: string; start: number; minutes: number; proId: string | null }, visitId?: string): Promise<boolean> {
  // a conta começa no dia da consulta: a agenda é lida só dali para a frente
  const busy = await busyBlocks(tx, storeId, new Date(`${v.day}T12:00:00-03:00`), undefined, { visitId, days: 1 });
  return busy.some((b) => b.day === v.day && v.start < b.end && b.start < v.start + v.minutes && (b.pro === null || v.proId === null || b.pro === v.proId));
}

const lockStore = (tx: Prisma.TransactionClient, storeId: string) => tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;

/** Com a loja travada: o horário serve? Devolve o que gravar, ou o motivo. Fora do funcionamento quem decide é a loja */
async function place(tx: Prisma.TransactionClient, storeId: string, w: VisitWhen, now: Date, visitId?: string): Promise<{ error: string } | { data: { slot: string; minutes: number; professionalId: string | null; professionalName: string | null } }> {
  const { ctx } = await loadStore(tx, storeId, now);
  if (!isDay(w.day)) return { error: "Escolha o dia da consulta." };
  if (w.day < slotDay(now, 0, ctx.tz)) return { error: "Esse dia já passou. Escolha de hoje em diante." };
  if (w.day > slotDay(now, BLOCK_DAYS_AHEAD, ctx.tz)) return { error: "Dá para marcar até 1 ano à frente." };
  const slot = `${w.day}|${w.time}`;
  if (parseSlot(slot)?.time === undefined) return { error: "Escolha a hora da consulta." };
  if (!Number.isInteger(w.minutes) || w.minutes < 5 || w.minutes > MAX_BOOKING_MINUTES) return { error: "Escolha quanto tempo dura a consulta." };
  const start = toMinutes(w.time);
  if (start + w.minutes > 1440) return { error: "A consulta precisa terminar no mesmo dia." };
  const pro = w.proId ? ctx.pros.find((p) => p.id === w.proId) : ctx.pros.length === 1 ? ctx.pros[0] : null;
  if (pro === undefined) return { error: "Essa profissional não está mais na agenda. Atualize a página." };
  if (!pro && ctx.pros.length > 1) return { error: "Escolha quem atende." };
  const who = pro?.id ?? null;
  if (await taken(tx, storeId, { day: w.day, start, minutes: w.minutes, proId: who }, visitId)) return { error: TAKEN };
  return { data: { slot, minutes: w.minutes, professionalId: who, professionalName: pro?.name ?? null } };
}

/** A consulta do pacote guarda de qual ele é: o que vale na ficha nesse dia. Dois ao mesmo tempo: não dá para saber */
async function kindFor(tx: Prisma.TransactionClient, storeId: string, v: VisitInput): Promise<string> {
  if (v.kind !== "PLAN") return v.kind;
  if (v.planId) return planKind(v.planId);
  const plans = await tx.clientPlan.findMany({ where: { storeId, clientId: v.clientId, endedAt: null, startsOn: { lte: v.day }, endsOn: { gte: v.day }, ...REAL_PLAN }, select: { id: true }, take: 2 });
  return plans.length === 1 ? planKind(plans[0].id) : v.kind;
}

export async function bookVisit(storeId: string, v: VisitInput, now = new Date()): Promise<SaveResult> {
  return quiet("marcar a consulta", () =>
    db.$transaction(async (tx): Promise<SaveResult> => {
      await lockStore(tx, storeId);
      const client = await tx.storeClient.findFirst({ where: { id: v.clientId, storeId, light: false }, select: { archivedAt: true } });
      if (!client) return { ok: false, error: "Não achei essa ficha." };
      if (client.archivedAt) return { ok: false, error: "Esta ficha está arquivada. Tire do arquivo para marcar." };
      const at = await place(tx, storeId, v, now);
      if ("error" in at) return { ok: false, error: at.error };
      const { id } = await tx.storeVisit.create({ data: { storeId, clientId: v.clientId, kind: await kindFor(tx, storeId, v), ...at.data }, select: { id: true } });
      return { ok: true, id };
    }),
  );
}

export async function moveVisit(storeId: string, id: string, w: VisitWhen, now = new Date()): Promise<SaveResult> {
  return quiet("remarcar a consulta", () =>
    db.$transaction(async (tx): Promise<SaveResult> => {
      await lockStore(tx, storeId);
      const visit = await tx.storeVisit.findFirst({ where: { id, storeId }, select: { status: true } });
      if (!visit) return { ok: false, error: GONE };
      if (visit.status !== "BOOKED") return { ok: false, error: "Essa consulta não está mais marcada. Marque outra." };
      const at = await place(tx, storeId, w, now, id);
      if ("error" in at) return { ok: false, error: at.error };
      await tx.storeVisit.update({ where: { id }, data: at.data });
      return { ok: true, id };
    }),
  );
}

/** Desfazer o cancelamento confere o horário de novo: alguém pode ter marcado nele */
export async function setVisitStatus(storeId: string, id: string, status: VisitStatus): Promise<SaveResult> {
  return quiet("mudar a consulta", () =>
    db.$transaction(async (tx): Promise<SaveResult> => {
      await lockStore(tx, storeId);
      const visit = await tx.storeVisit.findFirst({ where: { id, storeId } });
      if (!visit) return { ok: false, error: GONE };
      if (visit.status === "CANCELLED" && status !== "CANCELLED") {
        const s = parseSlot(visit.slot)!;
        if (await taken(tx, storeId, { day: s.day, start: toMinutes(s.time!), minutes: visit.minutes, proId: visit.professionalId })) return { ok: false, error: TAKEN };
      }
      await tx.storeVisit.update({ where: { id }, data: { status } });
      return { ok: true, id };
    }),
  );
}

/**
 * Faltou (ou desfaz) na consulta que veio do app. O pedido fica cancelado pela loja com este motivo, sem avisar
 * ninguém: sai das vendas e a pessoa volta para a fila. O cupom volta para a loja, como em todo cancelamento. Com
 * Pix, prêmio ou estoque no meio não dá para desfazer sem erro: a loja resolve pelo pedido.
 */
export async function setOrderMissed(storeId: string, id: string, missed: boolean, now = new Date()): Promise<SaveResult> {
  return quiet("anotar a falta", () =>
    db.$transaction(async (tx): Promise<SaveResult> => {
      await lockStore(tx, storeId);
      await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${id} FOR UPDATE`;
      const o = await tx.order.findFirst({ where: { id, storeId, channel: "APP", clientId: { not: null } }, include: { store: { select: { state: true } } } });
      const s = parseSlot(o?.preferredSlot);
      if (!o || !s || s.time === undefined) return { ok: false, error: GONE };
      if (missed) {
        if (o.status !== "ACCEPTED" && o.status !== "READY") return { ok: false, error: "Esta consulta já foi finalizada ou ainda espera a sua resposta." };
        if (!slotPassed(s, now, storeZone(o.store.state))) return { ok: false, error: "A hora desta consulta ainda não chegou." };
        if (o.paidAt || o.pixClaimedAt || o.loyaltyDiscount > 0 || JSON.stringify(o.items).includes('"stocked":true')) return { ok: false, error: "Este pedido tem Pix, prêmio ou produto do estoque. Resolva em Abrir pedido." };
      } else {
        if (o.status !== "CANCELLED" || o.cancelledBy !== "STORE" || o.cancelReason !== NO_SHOW) return { ok: false, error: GONE };
        if (await taken(tx, storeId, { day: s.day, start: toMinutes(s.time), minutes: o.slotMinutes || DEFAULT_SLOT_MINUTES, proId: o.professionalId })) return { ok: false, error: TAKEN };
      }
      if (o.couponId) await tx.coupon.updateMany({ where: { id: o.couponId, ...(missed ? { uses: { gt: 0 } } : {}) }, data: { uses: { increment: missed ? -1 : 1 } } });
      await tx.order.update({
        where: { id },
        data: missed ? { status: "CANCELLED", cancelledAt: now, cancelledBy: "STORE", cancelReason: NO_SHOW } : { status: o.readyAt ? "READY" : "ACCEPTED", cancelledAt: null, cancelledBy: null, cancelReason: null },
      });
      return { ok: true, id };
    }),
  );
}

/** Avaliou pela ficha: a consulta marcada deste dia, quando não há dúvida de qual é e a hora dela já chegou */
export async function onlyVisit(storeId: string, clientId: string, day: string, now = new Date()): Promise<string | undefined> {
  return quiet("ver a consulta do dia", async () => {
    const slot = { gte: day, lt: addDays(day, 1) };
    const [visits, orders] = await Promise.all([
      db.storeVisit.findMany({ where: { storeId, clientId, status: "BOOKED", slot }, select: { id: true, slot: true, store: { select: { state: true } } }, take: 2 }),
      db.order.count({ where: { storeId, clientId, status: { not: "CANCELLED" }, preferredSlot: slot } }),
    ]);
    if (visits.length !== 1 || orders) return undefined;
    const [v] = visits;
    return slotPassed(parseSlot(v.slot)!, now, storeZone(v.store.state)) ? v.id : undefined;
  });
}

/**
 * Liga a consulta do app à ficha (null desliga: "Não é esta pessoa"). `fillPhone`: a ficha sem telefone fica com o do pedido.
 * `phoneGone`: o WhatsApp que veio dela saiu da ficha de antes. Depois, quem chama passa por syncPlan (clients/auto-link.ts)
 */
export async function linkOrder(storeId: string, orderId: string, clientId: string | null, fillPhone = true): Promise<SaveResult & { phoneGone?: true }> {
  return quiet("ligar a consulta à ficha", () =>
    db.$transaction(async (tx) => {
      // a loja travada, como na ligação sozinha (auto-link.ts)
      await lockStore(tx, storeId);
      if (clientId !== null && !(await tx.storeClient.count({ where: { id: clientId, storeId, light: false } }))) return { ok: false as const, error: "Não achei essa ficha." };
      await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
      const o = await tx.order.findFirst({ where: { id: orderId, storeId }, select: { id: true, clientId: true, customerPhone: true } });
      if (!o) return { ok: false as const, error: GONE };
      await tx.order.update({ where: { id: orderId }, data: { clientId } });
      const gone = o.clientId !== null && o.clientId !== clientId && (await orderUnlinked(tx, storeId, o.clientId, o));
      if (clientId !== null) await orderLinked(tx, storeId, clientId, o, fillPhone);
      await moveAnswers(tx, storeId, orderId, clientId);
      return { ok: true as const, id: orderId, ...(gone && { phoneGone: true as const }) };
    }),
  );
}

/** A próxima consulta da pessoa, marcada pela loja ou pelo app */
export async function nextVisit(storeId: string, clientId: string, now = new Date(), tx: Prisma.TransactionClient = db): Promise<{ slot: string; minutes: number } | null> {
  return quiet("ver a próxima consulta", async () => {
    const store = await tx.store.findUnique({ where: { id: storeId }, select: { state: true } });
    if (!store) return null;
    const tz = storeZone(store.state);
    const slot = { gte: slotDay(now, 0, tz) };
    const [visits, orders] = await Promise.all([
      tx.storeVisit.findMany({ where: { storeId, clientId, status: "BOOKED", slot }, select: { slot: true, minutes: true } }),
      tx.order.findMany({ where: { storeId, clientId, status: { in: ["NEW", "ACCEPTED", "READY"] }, preferredSlot: slot }, select: { preferredSlot: true, slotMinutes: true } }),
    ]);
    const all = [...visits, ...orders.map((o) => ({ slot: o.preferredSlot!, minutes: o.slotMinutes || DEFAULT_SLOT_MINUTES }))];
    return (
      all
        .filter((v) => {
          const s = parseSlot(v.slot);
          return s?.time !== undefined && !slotPassed(s, now, tz);
        })
        .sort((a, b) => a.slot.localeCompare(b.slot))[0] ?? null
    );
  });
}

/** Consulta do app ainda sem ficha: as fichas que podem ser da pessoa (nearClients). Só id e nome vão para a tela */
export async function clientMatches(storeId: string, items: readonly Pick<AgendaItem, "id" | "kind" | "clientId" | "name" | "phone">[]): Promise<Record<string, { id: string; name: string }[]>> {
  const open = items.filter((i) => i.kind === "order" && !i.clientId);
  const near = await nearClients(db, storeId, open);
  return Object.fromEntries(open.flatMap((o, n) => (near[n].length ? [[o.id, near[n].slice(0, 3).map(({ id, name }) => ({ id, name }))]] : [])));
}
