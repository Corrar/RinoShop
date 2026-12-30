import "server-only";
import type { Prisma } from "@prisma/client";
import {
  BOOKING_GONE_MESSAGE,
  BOOKING_MISSING_MESSAGE,
  BOOKING_TAKEN_MESSAGE,
  busyPros,
  freeTimes,
  pickProfessional,
  timeBookingOn,
  type Booking,
} from "./booking";
import { busyBlocks } from "./booking-server";
import { orderNumber, type OrderStatus } from "./constants";
import { autoLinkLater, planLater } from "./clients/auto-link";
import { db } from "./db";
import { dealLiveFor, parseDeal } from "./deal";
import { discreetSelect, discreetStore } from "./discreet-store";
import { retryLockConflict } from "./lock-retry";
import { orderPanelUrl } from "./order-details";
import { bookingOf, OrderError, readOrderItems, tokenMatches } from "./orders";
import { BOOKING_DAYS_AHEAD, cleanSlot, orderSlotDateText, orderSlotText, parseSlot, slotDays } from "./preferred-slot";
import { emailStoreOwner, sendPushToDesk } from "./push";
import { autoConfirms, changeOpen, MAX_SLOT_MOVES, slotChange } from "./slot-change";
import { storeZone, type StoreZone } from "./store-zone";

/**
 * O cliente troca o próprio horário marcado. Confere tudo com a loja travada, como o pedido novo, e o horário antigo
 * fica livre na mesma transação.
 */

export const ORDER_GONE = "Pedido não encontrado.";

type Asker = { orderId: string; token: string | null; viewerId: string | null };

const moveSelect = {
  id: true,
  storeId: true,
  userId: true,
  tokenHash: true,
  channel: true,
  status: true,
  mode: true,
  items: true,
  leadTimeDays: true,
  preferredSlot: true,
  slotMinutes: true,
  slotMoves: true,
  professionalId: true,
  professionalName: true,
  pixClaimedAt: true,
  paidAt: true,
  deal: true,
  store: { select: { status: true, deletedAt: true, state: true, openingHours: true, offersServices: true, booking: true, category: { select: { slug: true } } } },
} satisfies Prisma.OrderSelect;
type MoveRow = Prisma.OrderGetPayload<{ select: typeof moveSelect }>;

/** O pedido, se quem pede é a conta dele ou tem o link, e se ainda dá para remarcar. Senão, explica */
function movable(o: MoveRow | null, who: Asker, now: Date): { o: MoveRow & { slotMinutes: number; preferredSlot: string }; booking: Booking; tz: StoreZone } {
  if (!o || o.channel !== "APP" || !((who.viewerId && o.userId === who.viewerId) || tokenMatches(o.tokenHash, who.token))) throw new OrderError(ORDER_GONE);
  if (o.store.deletedAt || o.store.status !== "ACTIVE") throw new OrderError("Esta loja não está mais disponível no app.");
  if (["COMPLETED", "CANCELLED"].includes(o.status)) throw new OrderError("Este pedido já foi finalizado.");
  const tz = storeZone(o.store.state);
  const booking = bookingOf(o.store);
  const change = slotChange({ ...o, tz }, booking);
  if (!change || !timeBookingOn(booking, o.store.openingHours))
    throw new OrderError(
      o.pixClaimedAt || o.paidAt ? "Este pedido já tem pagamento. Para trocar o horário, fale com a loja pelo WhatsApp." : "Para trocar o horário, fale com a loja pelo WhatsApp.",
    );
  if (!changeOpen(change, now)) throw new OrderError(`O horário só podia ser trocado por aqui até ${change.hours} horas antes. Fale com a loja pelo WhatsApp.`);
  if (change.movesLeft === 0) throw new OrderError(`Este horário já foi trocado ${MAX_SLOT_MOVES} vezes. Para trocar de novo, fale com a loja pelo WhatsApp.`);
  return { o: o as MoveRow & { slotMinutes: number; preferredSlot: string }, booking, tz };
}

/** O novo horário já entra confirmado, ou volta a esperar a loja? */
const staysConfirmed = (o: MoveRow, booking: Booking) => autoConfirms({ booking, timed: true, mode: o.mode, leadTimeDays: o.leadTimeDays, items: readOrderItems(o.items) });

/** A escolha é a de agora? "Sem preferência" no mesmo horário também não muda nada */
const sameWho = (o: MoveRow, pros: Booking["pros"], pro: string | null) => !pro || busyPros(o.professionalId, o.professionalName, pros).includes(pro);

/**
 * O total não muda na troca: o pedido com promoção do dia só vai para quando ela vale. Pausada ou apagada depois, segue o
 * combinado. No mesmo horário (troca só de quem atende) não há o que conferir.
 */
const dealFits = (o: MoveRow, slot: string, now: Date, tz: StoreZone) =>
  !o.deal || slot === o.preferredSlot || dealLiveFor(parseDeal(o.deal), slot, now, tz, o.store.openingHours);

export type MovedSlot = { slot: string; professional: string | null };

export async function moveSlot({ slot: raw, professionalId, ...who }: Asker & { slot: string; professionalId: string | null }, now = new Date()): Promise<{ status: OrderStatus; storeId: string; tz: StoreZone; from: MovedSlot; to: MovedSlot }> {
  const first = await db.order.findUnique({ where: { id: who.orderId }, select: moveSelect });
  // recusa cedo, sem travar a loja para quem não pode mexer no pedido
  movable(first, who, now);
  const { linkable, ...moved } = await retryLockConflict(() =>
    db.$transaction(async (tx) => {
      // a loja primeiro, como no pedido novo: dois clientes não pegam o mesmo horário
      await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${first!.storeId} FOR UPDATE`;
      const { o, booking, tz } = movable(await tx.order.findUnique({ where: { id: who.orderId }, select: moveSelect }), who, now);
      const asked = parseSlot(raw);
      if (asked?.time === undefined) throw new OrderError(BOOKING_MISSING_MESSAGE);
      const slot = cleanSlot(raw, now, tz, BOOKING_DAYS_AHEAD);
      if (!slot) throw new OrderError(BOOKING_GONE_MESSAGE);
      const pro = professionalId?.trim() || null;
      if (pro && !booking.pros.some((p) => p.id === pro)) throw new OrderError("Essa profissional não está mais na agenda da loja. Atualize a página e escolha de novo.");
      if (slot === o.preferredSlot && sameWho(o, booking.pros, pro)) throw new OrderError("Esse já é o seu horário. Escolha outro para trocar.");
      if (!dealFits(o, slot, now, tz)) throw new OrderError("A promoção deste pedido não vale nesse dia ou horário. Escolha outro ou fale com a loja.");

      const query = { day: asked.day, time: asked.time, openingHours: o.store.openingHours, step: booking.step, minutes: o.slotMinutes, pros: booking.pros, pro, now, tz };
      if (!pickProfessional({ ...query, busy: [] })) throw new OrderError(BOOKING_GONE_MESSAGE);
      const picked = pickProfessional({ ...query, busy: await busyBlocks(tx, o.storeId, now, tz, { orderId: o.id }) });
      if (!picked) throw new OrderError(BOOKING_TAKEN_MESSAGE);
      const next = picked === "none" ? null : picked;

      const auto = staysConfirmed(o, booking);
      const status = auto ? ("ACCEPTED" as const) : ("NEW" as const);
      const saved = await tx.order.updateMany({
        // aceitar, cancelar e avisar o Pix não travam a loja: se um deles entrou no meio, não grava por cima
        where: { id: o.id, status: o.status, preferredSlot: o.preferredSlot, slotMoves: o.slotMoves, pixClaimedAt: null, paidAt: null },
        data: {
          preferredSlot: slot,
          professionalId: next?.id ?? null,
          professionalName: next?.name ?? null,
          slotMoves: { increment: 1 },
          status,
          acceptedAt: auto ? now : null,
          slotDayRemindedAt: null,
          slotHourRemindedAt: null,
          storeRemindedAt: null,
          etaMinutes: null,
        },
      });
      if (!saved.count) throw new OrderError("O pedido mudou agora há pouco. Atualize a página e tente de novo.");
      return {
        // a troca confirmou um pedido que esperava a loja: vale como o aceite
        linkable: auto && o.status === "NEW",
        status,
        storeId: o.storeId,
        tz,
        from: { slot: o.preferredSlot, professional: o.professionalName },
        to: { slot, professional: next?.name ?? null },
      };
    }),
  );
  if (linkable) autoLinkLater(who.orderId);
  else if (moved.status === "ACCEPTED") planLater(who.orderId);
  return moved;
}

export type MoveDay = { day: string; label: string; times: string[] };

/** O que o seletor de remarcar mostra. O horário do próprio pedido não ocupa a agenda, mas também não é opção */
export async function moveOptions(who: Asker, now = new Date()) {
  const { o, booking, tz } = movable(await db.order.findUnique({ where: { id: who.orderId }, select: moveSelect }), who, now);
  const busy = await busyBlocks(db, o.storeId, now, tz, { orderId: o.id });
  const current = parseSlot(o.preferredSlot)!;
  const free = (pro: string | null): MoveDay[] =>
    slotDays(now, tz, BOOKING_DAYS_AHEAD).map(({ day, label }) => ({
      day,
      label,
      times: freeTimes({ day, openingHours: o.store.openingHours, step: booking.step, minutes: o.slotMinutes, busy, pros: booking.pros, pro, now, tz }).filter(
        (t) => !(day === current.day && t === current.time && sameWho(o, booking.pros, pro)),
      ),
    }));
  const fits = (day: string, t: string) => dealFits(o, `${day}|${t}`, now, tz);
  return {
    pros: booking.pros.map(({ id, name }) => ({ id, name })),
    minutes: o.slotMinutes,
    auto: staysConfirmed(o, booking),
    days: (pro: string | null): MoveDay[] => free(pro).map((d) => ({ ...d, times: d.times.filter((t) => fits(d.day, t)) })),
    /** há horário livre que ficou de fora porque a promoção do pedido não vale nele: a tela explica */
    dealOnly: (pro: string | null): boolean => o.deal !== null && free(pro).some((d) => d.times.some((t) => !fits(d.day, t))),
  };
}

/** A loja fica sabendo da troca: notificação ou, sem aparelho inscrito, e-mail do dono. Nunca lança */
export async function notifySlotMoved(orderId: string, from: MovedSlot) {
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: {
        number: true,
        status: true,
        customerName: true,
        preferredSlot: true,
        professionalName: true,
        slotMoves: true,
        storeId: true,
        store: { select: { state: true, ...discreetSelect, owner: { select: { email: true, active: true } } } },
      },
    });
    if (!o || !["NEW", "ACCEPTED"].includes(o.status)) return;
    const tz = storeZone(o.store.state);
    const discreet = discreetStore(o.store);
    // quem atende só entra no texto quando mudou
    const other = !discreet && from.professional !== o.professionalName;
    const text = (say: typeof orderSlotText | typeof orderSlotDateText) =>
      `De ${say({ preferredSlot: from.slot, professionalName: other ? from.professional : null, tz })} para ${say({ preferredSlot: o.preferredSlot, professionalName: other ? o.professionalName : null, tz })}.`;
    const confirmed = o.status === "ACCEPTED";
    const title = discreet ? `Horário ${orderNumber(o.number)} remarcado pelo cliente` : `${o.customerName} remarcou ${orderNumber(o.number)}`;
    const push = await sendPushToDesk(o.storeId, {
      title: discreet ? title : `${title} · ${o.store.name}`,
      body: `${text(orderSlotText)}\n${confirmed ? "Já está confirmado." : "Toque para confirmar."}`,
      url: orderPanelUrl(orderId),
      tag: `trocou-${orderId}`,
      ...(confirmed ? { quiet: true } : {}),
    });
    if (push.sent === 0)
      await emailStoreOwner(o.store, {
        title,
        intro: `${text(orderSlotDateText)} ${confirmed ? "Já está confirmado." : "Abra o pedido para confirmar o novo horário."}`,
        button: "Abrir o pedido",
        url: orderPanelUrl(orderId),
        key: `trocou-${orderId}-${o.slotMoves}`,
      });
  } catch (e) {
    console.error("push: horário remarcado", e);
  }
}
