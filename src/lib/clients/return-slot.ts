import "server-only";
import { busyPros, DEFAULT_SLOT_MINUTES, freeTimes, openIntervals, parseBooking, pickProfessional, toMinutes, type Busy } from "@/lib/booking";
import { busyBlocks } from "@/lib/booking-server";
import { addDays, windowOf } from "@/lib/calendar-grid";
import { db } from "@/lib/db";
import { readOrderItems } from "@/lib/orders";
import { parseSlot, slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { normalize } from "@/lib/utils";
import { isPlanKind } from "./plan-mark";
import { quiet } from "./server";

const AFTER = 10;
const BEFORE = 3;
const DAYS = [0, 1, 2, 3, 4, 5, 6];
/** loja sem horário cadastrado: o dia inteiro, e só vale a hora da última consulta */
const ALL_DAY = JSON.stringify(Object.fromEntries(DAYS.map((d) => [d, [["00:00", "00:00"]]])));

/** Pronto para bookVisit. `kind`: é uma das consultas do pacote */
export type ReturnSlot = { day: string; time: string; minutes: number; proId: string | null; kind?: "PLAN" };

/** A última consulta que aconteceu, marcada pela loja ou pelo app */
async function lastVisit(storeId: string, clientId: string, today: string) {
  const who = { professionalId: true, professionalName: true } as const;
  const [visits, orders] = await Promise.all([
    db.storeVisit.findMany({ where: { storeId, clientId, status: { in: ["BOOKED", "DONE"] }, slot: { lt: addDays(today, 1) } }, orderBy: { slot: "desc" }, take: 1, select: { slot: true, minutes: true, kind: true, ...who } }),
    // por período ("de manhã") não diz a hora: procura até achar um com hora
    db.order.findMany({ where: { storeId, clientId, status: { not: "CANCELLED" }, preferredSlot: { lt: addDays(today, 1) } }, orderBy: { preferredSlot: "desc" }, take: 5, select: { preferredSlot: true, slotMinutes: true, items: true, ...who } }),
  ]);
  // `kind` null: o pedido do app não diz se foi a primeira ou um retorno
  return [...visits, ...orders.map(({ items, ...o }) => ({ ...o, slot: o.preferredSlot!, minutes: o.slotMinutes ?? 0, kind: readOrderItems(items).some((i) => isReturn(i.name)) ? "RETURN" : null }))]
    .flatMap((v) => {
      const time = parseSlot(v.slot)?.time;
      return time ? [{ ...v, time }] : [];
    })
    .sort((a, b) => b.slot.localeCompare(a.slot))[0];
}

const isReturn = (service: string) => /\bretorno\b/.test(normalize(service));

/** Quanto dura o retorno: o tempo da última consulta só vale se ela já foi um retorno; senão, o do serviço Retorno */
async function returnMinutes(storeId: string, last?: { kind: string | null; minutes: number }): Promise<number> {
  if (last?.kind === "RETURN" && last.minutes) return last.minutes;
  const services = await db.product.findMany({ where: { storeId, available: true, durationMin: { gt: 0 } }, select: { name: true, durationMin: true } });
  // a do pacote também não é um retorno: só vale quando a loja não disse quanto ele dura
  return services.find((s) => isReturn(s.name))?.durationMin ?? (((last?.kind === null || isPlanKind(last?.kind)) && last?.minutes) || DEFAULT_SLOT_MINUTES);
}

/**
 * O horário livre para a pessoa voltar: do dia do retorno até 10 dias depois e, só então, até 3 antes. Atrasado, de
 * amanhã em diante: ninguém falou com ela ainda. Primeiro a mesma hora da última consulta; sem ela livre em nenhum
 * dia, a mais perto dela. Sempre com quem já a atende. `minutes`: o tempo do pacote (null = o do retorno).
 */
export async function suggestReturn(storeId: string, client: { id: string; returnOn: string | null }, now = new Date(), minutes: number | null = null): Promise<ReturnSlot | null> {
  const { returnOn } = client;
  if (!returnOn) return null;
  return quiet("sugerir o horário", async () => {
    const store = await db.store.findUnique({ where: { id: storeId }, select: { state: true, openingHours: true, booking: true } });
    if (!store) return null;
    const tz = storeZone(store.state);
    const today = slotDay(now, 0, tz);
    const first = returnOn < today ? addDays(today, 1) : today;
    const start = returnOn < first ? first : returnOn;
    const after = windowOf(start, AFTER + 1);
    const before = Array.from({ length: BEFORE }, (_, i) => addDays(start, -1 - i)).filter((d) => d >= first);
    const { pros, step } = parseBooking(store.booking);
    const last = await lastVisit(storeId, client.id, today);
    const from = before.at(-1) ?? start;
    // a conta começa no primeiro dia que interessa: a agenda é lida só dali para a frente
    const busy: Busy[] = await busyBlocks(db, storeId, new Date(`${from}T12:00:00-03:00`), undefined, { days: AFTER + BEFORE + 1 });
    const known = last ? busyPros(last.professionalId, last.professionalName, pros)[0] : null;
    const open = DAYS.some((d) => openIntervals(store.openingHours, d).length > 0);
    const base = {
      openingHours: open ? store.openingHours : ALL_DAY,
      minutes: minutes ?? (await returnMinutes(storeId, last)),
      busy,
      pros,
      // quem atendia saiu da loja: qualquer uma
      pro: pros.some((p) => p.id === known) ? known : null,
      now,
      tz,
    };
    const at = (day: string, time: string, every: number): ReturnSlot | null => {
      const who = pickProfessional({ ...base, day, time, step: every });
      return who && { day, time, minutes: base.minutes, proId: who === "none" ? null : who.id };
    };
    const pick = (days: string[], find: (day: string) => ReturnSlot | null) => days.reduce<ReturnSlot | null>((got, day) => got ?? find(day), null);
    // de minuto em minuto: a hora de sempre pode não cair no passo da agenda
    const same = (day: string) => (last ? at(day, last.time, 1) : null);
    const near = (day: string) => {
      const far = (t: string) => (last ? Math.abs(toMinutes(t) - toMinutes(last.time)) : 0);
      const [time] = open ? freeTimes({ ...base, day, step }).sort((a, b) => far(a) - far(b) || a.localeCompare(b)) : [];
      return time ? at(day, time, step) : null;
    };
    return pick(after, same) ?? pick(after, near) ?? pick(before, same) ?? pick(before, near);
  });
}
