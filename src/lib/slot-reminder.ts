import "server-only";
import { cartItemsText, isDiscreetStore } from "./cart-reminder-rules";
import { db } from "./db";
import { buttonEmail, emailEnabled, sendEmail } from "./email";
import { touchReach } from "./order-touch";
import { bookingOf, orderToken, readOrderItems } from "./orders";
import { orderSlotDateText, parseSlot, slotDay } from "./preferred-slot";
import { deliverPush } from "./push";
import { slotInstant } from "./scheduled-order";
import { siteUrl } from "./site";
import { changeOpen, dueSlotReminder, slotChange } from "./slot-change";
import { storeZone, type StoreZone } from "./store-zone";

/** "Hoje às 15:00", "Amanhã às 15:00" ou, mais longe, "Sexta, 18/12, às 15:00" */
export function slotSoonText(slot: string, now: Date, tz: StoreZone): string {
  const s = parseSlot(slot);
  if (s?.time === undefined) return "";
  if (s.day === slotDay(now, 0, tz)) return `Hoje às ${s.time}`;
  if (s.day === slotDay(now, 1, tz)) return `Amanhã às ${s.time}`;
  const text = orderSlotDateText({ preferredSlot: slot, tz });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Lembra o cliente do horário marcado, na véspera ou 2 horas antes: aparelhos que pediram aviso do pedido ou, sem
 * nenhum, o e-mail da conta. A marca é gravada antes do envio, só se o horário ainda for o mesmo. Se o envio falhou
 * ela sai e, com `retry`, lança para a fila tentar de novo. Sem aparelho e sem e-mail não é erro: a marca também sai,
 * porque é por ela que a Agenda da loja sabe quem já foi lembrado.
 */
export async function remindCustomerSlot(orderId: string, now = new Date(), { retry = false } = {}): Promise<boolean> {
  const o = await db.order.findUnique({
    where: { id: orderId },
    select: {
      status: true,
      idemKey: true,
      items: true,
      acceptedAt: true,
      preferredSlot: true,
      slotMinutes: true,
      slotMoves: true,
      slotDayRemindedAt: true,
      slotHourRemindedAt: true,
      professionalName: true,
      pixClaimedAt: true,
      paidAt: true,
      user: { select: { email: true, active: true } },
      watches: { select: { id: true, endpoint: true, p256dh: true, auth: true } },
      store: {
        select: {
          name: true,
          state: true,
          deletedAt: true,
          offersServices: true,
          booking: true,
          serviceKind: true,
          category: { select: { slug: true } },
          extraCategory: { select: { slug: true } },
        },
      },
    },
  });
  if (!o || o.store.deletedAt) return false;
  const tz = storeZone(o.store.state);
  const kind = dueSlotReminder({ ...o, tz }, now);
  if (!kind) return false;

  const mark = kind === "day" ? "slotDayRemindedAt" : "slotHourRemindedAt";
  const claimed = await db.order.updateMany({ where: { id: orderId, status: "ACCEPTED", preferredSlot: o.preferredSlot, [mark]: null }, data: { [mark]: now } });
  if (!claimed.count) return false;
  const unmark = () => db.order.updateMany({ where: { id: orderId, [mark]: now }, data: { [mark]: null } });

  try {
    const slot = o.preferredSlot!;
    const token = o.idemKey ? orderToken(o.idemKey) : null;
    const url = `/pedido/${orderId}${token ? `?t=${encodeURIComponent(token)}` : ""}`;
    // farmácia e saúde: a tela bloqueada é vista por outras pessoas
    const discreet = isDiscreetStore({ categorySlug: o.store.category.slug, extraCategorySlug: o.store.extraCategory?.slug ?? null, serviceKind: o.store.serviceKind });
    const what = `${cartItemsText([...new Set(readOrderItems(o.items).map((i) => i.name))])}${o.professionalName ? ` com ${o.professionalName}` : ""}`;
    const change = slotChange({ ...o, tz }, bookingOf(o.store));
    const swap = change && change.movesLeft > 0 && changeOpen(change, now) ? "Precisa trocar? Toque para remarcar." : "";

    let sent = 0;
    let errors = 0;
    if (o.watches.length) {
      const left = Math.max(60, Math.floor((slotInstant(slot, tz)!.getTime() - now.getTime()) / 1000));
      const push = await deliverPush(
        o.watches,
        {
          title: discreet ? `${slotSoonText(slot, now, tz)} você tem um horário` : `${slotSoonText(slot, now, tz)} · ${o.store.name}`,
          body: [discreet ? "" : what && `${what}.`, swap].filter(Boolean).join("\n") || "Toque para ver os detalhes.",
          url,
          tag: `lembra-${orderId}`,
          quiet: true,
        },
        // depois da hora marcada o lembrete não serve para nada
        { ttl: Math.min(left, kind === "day" ? 12 * 3600 : 2 * 3600) },
      );
      sent = push.sent;
      errors = push.errors;
      if (push.dead.length) {
        await db.orderWatch.deleteMany({ where: { id: { in: push.dead } } }).catch((e) => console.error("lembrete do horário: inscrições", e));
        await touchReach({ id: orderId });
      }
    }
    if (sent) return true;

    const email = o.user?.active ? o.user.email : null;
    if (email && emailEnabled()) {
      const when = orderSlotDateText({ preferredSlot: slot, tz });
      const mail = buttonEmail({
        eyebrow: o.store.name,
        title: "Lembrete do seu horário",
        intro: `Seu horário é ${when}.${what ? ` ${what}.` : ""}${swap ? " Precisa trocar? Abra o pedido para remarcar." : ""}`,
        button: "Ver meu horário",
        url: `${siteUrl()}${url}`,
        outro: "Para receber o lembrete no celular, ligue os avisos na tela do pedido.",
      });
      const subject = `Seu horário: ${when} · ${o.store.name}`.replace(/\s+/g, " ").slice(0, 150);
      if (await sendEmail(email, subject, mail.html, mail.text, `horario-${kind}-${orderId}-${slot}`)) return true;
      errors++;
    }
    if (errors && retry) throw new Error("lembrete do horário marcado: nenhum aviso saiu");
    await unmark();
    return false;
  } catch (e) {
    await unmark();
    throw e;
  }
}
