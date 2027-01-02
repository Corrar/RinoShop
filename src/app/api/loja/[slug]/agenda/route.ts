import { storeZone } from "@/lib/store-zone";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { visibleStoreWhere } from "@/lib/billing";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { storeKindOf } from "@/lib/verticals";
import { availability, hasAgenda, parseAgenda } from "@/lib/service-agenda";
import { closedPeriods, countSlots } from "@/lib/service-agenda-server";
import { freeTimes, MAX_BOOKING_MINUTES as MAX_MINUTES, parseBooking, timeBookingOn } from "@/lib/booking";
import { busyBlocks } from "@/lib/booking-server";
import { BOOKING_DAYS_AHEAD, slotDays } from "@/lib/preferred-slot";

const noStore = { headers: { "Cache-Control": "no-store" } };

/**
 * Vagas da agenda do prestador nos próximos dias, para o seletor da sacola.
 * Sem agenda (ou loja que não presta serviço): { agenda: false, days: [] } e o
 * cliente escolhe qualquer dia. O envio do pedido confere tudo de novo no servidor.
 * Agenda por período (14 dias): { agenda: true, days: [{ day, label, periods: { MORNING, AFTERNOON, EVENING, ANY } }] }
 * Horário marcado (?min=<duração da sacola>&pro=<profissional>), 60 dias seguidos, também os sem horário (times: []):
 *   { agenda: true, mode: "time", pros: [{ id, name }], days: [{ day, label, times: ["09:00", ...] }] }
 * Por período, `closed` ("AAAA-MM-DD|PERÍODO") traz o que a loja fechou na Agenda, também quando o dia é opcional.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/loja/[slug]/agenda">) {
  const { slug } = await ctx.params;
  if (!(await rateLimit(`agenda:${await clientIp()}`, 60, 60)).ok) return NextResponse.json({ agenda: false, days: [] }, { status: 429, ...noStore });
  const store = await db.store.findFirst({
    where: { AND: [await visibleStoreWhere(), { slug }] },
    select: { id: true, offersServices: true, serviceAgenda: true, booking: true, openingHours: true, state: true, clientsTermsAt: true, category: { select: { slug: true } } },
  });
  if (!store) return NextResponse.json({ agenda: false, days: [] }, { status: 404, ...noStore });
  const tz = storeZone(store.state);
  const isService = storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices }) === "service";

  const booking = parseBooking(isService ? store.booking : null);
  const timed = timeBookingOn(booking, store.openingHours);
  const shut = () => closedPeriods(db, { id: store.id, openingHours: store.openingHours, byHour: isService && (timed || store.clientsTermsAt !== null) }, undefined, tz);
  const say = (closed: ReadonlySet<string>) => (closed.size ? { closed: [...closed] } : {});
  if (timed) {
    const params = new URL(req.url).searchParams;
    const raw = Number(params.get("min"));
    const minutes = Number.isInteger(raw) && raw > 0 ? Math.min(raw, MAX_MINUTES + 1) : 0;
    const pros = booking.pros.map(({ id, name }) => ({ id, name }));
    if (!minutes) return NextResponse.json({ agenda: false, mode: "time", pros, days: [], ...say(await shut()) }, noStore);
    const pro = params.get("pro")?.slice(0, 40) || null;
    const busy = await busyBlocks(db, store.id, undefined, tz);
    const days = slotDays(undefined, tz, BOOKING_DAYS_AHEAD).map(({ day, label }) => ({
      day,
      label,
      times:
        minutes > MAX_MINUTES
          ? []
          : freeTimes({ day, openingHours: store.openingHours, step: booking.step, minutes, busy, pros: booking.pros, pro, tz }),
    }));
    return NextResponse.json({ agenda: true, mode: "time", pros, days }, noStore);
  }

  const agenda = isService ? parseAgenda(store.serviceAgenda) : {};
  const closed = await shut();
  if (!hasAgenda(agenda)) return NextResponse.json({ agenda: false, days: [], ...say(closed) }, noStore);
  return NextResponse.json({ agenda: true, days: availability(agenda, await countSlots(db, store.id, undefined, tz), undefined, tz, closed), ...say(closed) }, noStore);
}
