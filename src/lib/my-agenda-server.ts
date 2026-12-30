import "server-only";
import type { Prisma } from "@prisma/client";
import { servicesText } from "@/components/site/slot/view";
import { visibleStoreWhere } from "@/lib/billing";
import { CLASS_FORMAT } from "@/lib/class-format";
import { openSessions } from "@/lib/courses-server";
import { packsOf, type Pack } from "@/lib/clients/pack-visits";
import { db } from "@/lib/db";
import type { MyAgendaItem } from "@/lib/my-agenda";
import { NO_SHOW } from "@/lib/order-details";
import { readOrderItems, tokenMatches } from "@/lib/orders";
import { BOOKING_DAYS_AHEAD, parseSlot, slotDay, slotPassed } from "@/lib/preferred-slot";
import { isScheduled, slotInstant } from "@/lib/scheduled-order";
import { storeZone } from "@/lib/store-zone";
import { storeKindOf } from "@/lib/verticals";

/** os mais recentes primeiro: todo horário por vir entra, e o que sobra é passado */
const MAX = 200;
/** pedidos guardados num aparelho (my-orders.ts guarda até 20), e matrículas também (my-enrollments.ts) */
export const MAX_DEVICE_ORDERS = 20;

const storeSelect = { id: true, slug: true, name: true, logoUrl: true, brandColor: true, address: true, neighborhood: true, city: true, state: true } satisfies Prisma.StoreSelect;
type StoreRow = Prisma.StoreGetPayload<{ select: typeof storeSelect }>;

const select = {
  id: true,
  userId: true,
  tokenHash: true,
  status: true,
  mode: true,
  items: true,
  preferredSlot: true,
  slotMinutes: true,
  professionalName: true,
  storeId: true,
  clientId: true,
  cancelledBy: true,
  cancelReason: true,
  hiddenAt: true,
  store: { select: { ...storeSelect, offersServices: true, category: { select: { slug: true } } } },
} satisfies Prisma.OrderSelect;
type Row = Prisma.OrderGetPayload<{ select: typeof select }>;

/** cancelado e o que a pessoa tirou do histórico não entram */
const isShown = (o: Row) => o.hiddenAt === null && o.status !== "CANCELLED";
/** e os que podem ter pacote: as outras consultas continuam depois da falta na primeira e fora do histórico */
const shown = {
  channel: "APP",
  OR: [
    { hiddenAt: null, status: { not: "CANCELLED" }, preferredSlot: { not: null } },
    { clientId: { not: null }, OR: [{ status: { not: "CANCELLED" } }, { cancelledBy: "STORE", cancelReason: NO_SHOW }] },
  ],
} satisfies Prisma.OrderWhereInput;

/** `store.address` é o da rua; o bairro só entra se ainda não estiver escrito nela */
function addressOf(s: StoreRow): string {
  const street = s.address.trim();
  if (!street) return "";
  const hood = s.neighborhood.trim();
  return [street, hood && !street.toLowerCase().includes(hood.toLowerCase()) && hood, `${s.city}/${s.state}`].filter(Boolean).join(", ");
}

const storeOf = (s: StoreRow, open: ReadonlySet<string>): MyAgendaItem["store"] => ({ id: s.id, slug: s.slug, name: s.name, logoUrl: s.logoUrl, brandColor: s.brandColor, address: addressOf(s), open: open.has(s.id) });

/** null = não é atendimento: pedido agendado de loja de produto fica em Meus pedidos */
function toItem(o: Row, open: ReadonlySet<string>): MyAgendaItem | null {
  const slot = parseSlot(o.preferredSlot);
  const s = o.store;
  if (!slot || isScheduled(o) || storeKindOf({ categorySlug: s.category?.slug, offersServices: s.offersServices }) !== "service") return null;
  return itemOf(o, slot, open);
}

function itemOf(o: Row, slot: NonNullable<ReturnType<typeof parseSlot>>, open: ReadonlySet<string>): MyAgendaItem {
  const s = o.store;
  const items = readOrderItems(o.items);
  return {
    orderId: o.id,
    enrollmentId: null,
    day: slot.day,
    time: slot.time ?? null,
    period: slot.period ?? null,
    minutes: o.slotMinutes,
    tz: storeZone(s.state),
    store: storeOf(s, open),
    services: servicesText(items) || "Atendimento",
    productId: items[0]?.productId || null,
    lines: items.length,
    professional: o.professionalName,
    status: o.status,
    mode: o.mode,
  };
}

/** as lojas com a página no ar */
async function openStores(rows: readonly { store: { id: string } }[]): Promise<ReadonlySet<string>> {
  if (!rows.length) return new Set();
  const ids = [...new Set(rows.map((r) => r.store.id))];
  return new Set((await db.store.findMany({ where: { AND: [{ id: { in: ids } }, await visibleStoreWhere()] }, select: { id: true } })).map((s) => s.id));
}
async function toItems(rows: Row[], now = new Date()): Promise<MyAgendaItem[]> {
  const [open, packs] = await Promise.all([openStores(rows), packsOf(rows)]);
  return rows.flatMap((o) => {
    const pack = packs.get(o.id);
    const own = isShown(o) ? toItem(o, open) : null;
    if (own && pack?.own && pack.of) own.pack = { n: pack.own, of: pack.of };
    return [...(own ? [own] : []), ...(pack ? packItems(o, pack, open, now) : [])];
  });
}

/** As consultas que a loja marcou pelo pacote. Só o que é do pedido: nada da ficha (pack-visits.ts) */
function packItems(o: Row, pack: Pack, open: ReadonlySet<string>, now: Date): MyAgendaItem[] {
  return pack.visits.flatMap((v) => {
    const slot = parseSlot(v.slot)!;
    const tz = storeZone(o.store.state);
    // tirou o pedido do histórico: o que passou sai junto, o que vem continua marcado na loja
    if (o.hiddenAt !== null && (v.done || slotPassed(slot, now, tz))) return [];
    const item = itemOf(o, slot, open);
    return [{ ...item, visitId: v.id, ...(v.n && pack.of && { pack: { n: v.n, of: pack.of } }), minutes: v.minutes, professional: v.professionalName, status: v.done ? "COMPLETED" : "ACCEPTED", mode: null }];
  });
}

/* aula tirada (pela pessoa, pela escola ou porque a matrícula acabou) fica CANCELLED: as outras aconteceram ou vão acontecer */
const lessonSelect = {
  id: true,
  slot: true,
  minutes: true,
  professionalName: true,
  status: true,
  enrollment: { select: { id: true, userId: true, tokenHash: true, status: true, courseName: true } },
  store: { select: storeSelect },
} satisfies Prisma.CourseLessonSelect;
const lessonStatus = (l: { status: string; enrollment: { status: string } }) => (l.status === "DONE" ? "COMPLETED" : l.status === "BOOKED" && l.enrollment.status === "NEW" ? "NEW" : "CONFIRMED");

async function lessonItems(rows: Prisma.CourseLessonGetPayload<{ select: typeof lessonSelect }>[]): Promise<MyAgendaItem[]> {
  const open = await openStores(rows);
  return rows.flatMap((l) => {
    const slot = parseSlot(l.slot);
    if (!slot) return [];
    return [{ orderId: l.id, enrollmentId: l.enrollment.id, day: slot.day, time: slot.time ?? null, period: slot.period ?? null, minutes: l.minutes, tz: storeZone(l.store.state), store: storeOf(l.store, open), services: l.enrollment.courseName, productId: null, lines: 1, professional: l.professionalName, status: lessonStatus(l), mode: null }];
  });
}

/* quem já é aluno de uma turma: as aulas saem do dia e da hora dela, não ficam gravadas uma a uma */
const classSelect = {
  id: true,
  userId: true,
  tokenHash: true,
  courseName: true,
  class: { select: { days: true, start: true, end: true, startsOn: true, teacher: true } },
  store: { select: storeSelect },
} satisfies Prisma.EnrollmentSelect;
const inClass = { kind: "ENROLL", status: "CONFIRMED", class: { is: CLASS_FORMAT } } satisfies Prisma.EnrollmentWhereInput;

/** As aulas da turma, de hoje até onde a agenda vai. Dia em que a escola fecha não tem aula */
async function classItems(rows: Prisma.EnrollmentGetPayload<{ select: typeof classSelect }>[], now: Date): Promise<MyAgendaItem[]> {
  const open = await openStores(rows);
  const list = await Promise.all(
    rows.map(async ({ class: c, ...e }) => {
      if (!c) return [];
      const tz = storeZone(e.store.state);
      // desde a meia-noite: a aula que está acontecendo continua na tela
      const days = await openSessions(db, e.store.id, c, tz, slotInstant(`${slotDay(now, 0, tz)}|00:00`, tz)!, BOOKING_DAYS_AHEAD);
      return days.map((slot): MyAgendaItem => {
        const { day, time } = parseSlot(slot)!;
        return { orderId: `turma-${e.id}-${day}`, enrollmentId: e.id, day, time: time ?? null, period: null, minutes: c.end - c.start, tz, store: storeOf(e.store, open), services: e.courseName, productId: null, lines: 1, professional: c.teacher || null, status: "CONFIRMED", mode: null };
      });
    }),
  );
  return list.flat();
}

/** Os atendimentos e as aulas desta conta, por vir e passados */
export async function myAgenda(userId: string, now = new Date()): Promise<MyAgendaItem[]> {
  const [orders, lessons, classes] = await Promise.all([
    db.order.findMany({ where: { ...shown, userId }, orderBy: { preferredSlot: { sort: "desc", nulls: "last" } }, take: MAX, select }),
    db.courseLesson.findMany({ where: { status: { not: "CANCELLED" }, enrollment: { userId } }, orderBy: { slot: "desc" }, take: MAX, select: lessonSelect }),
    db.enrollment.findMany({ where: { ...inClass, userId }, orderBy: { createdAt: "desc" }, take: MAX_DEVICE_ORDERS, select: classSelect }),
  ]);
  return (await Promise.all([toItems(orders, now), lessonItems(lessons), classItems(classes, now)])).flat();
}

/**
 * Os pedidos feitos sem conta que este aparelho guarda, cada um com a sua chave. O que já foi guardado numa conta só
 * aparece para ela: num celular dividido, a chave antiga não mostra a agenda de quem saiu.
 */
export async function deviceAgenda(list: readonly { id: string; token: string }[], viewerId: string | null): Promise<MyAgendaItem[]> {
  const keys = new Map(list.slice(0, MAX_DEVICE_ORDERS).map((o) => [o.id, o.token]));
  if (!keys.size) return [];
  const rows = await db.order.findMany({ where: { ...shown, id: { in: [...keys.keys()] } }, select });
  return toItems(rows.filter((o) => (o.userId === null || o.userId === viewerId) && tokenMatches(o.tokenHash, keys.get(o.id))));
}

/** As aulas das matrículas pedidas sem conta que este aparelho guarda, pela mesma regra dos pedidos */
export async function deviceLessons(list: readonly { id: string; token: string }[], viewerId: string | null, now = new Date()): Promise<MyAgendaItem[]> {
  const keys = new Map(list.slice(0, MAX_DEVICE_ORDERS).map((e) => [e.id, e.token]));
  if (!keys.size) return [];
  const ids = [...keys.keys()];
  const theirs = (e: { id: string; userId: string | null; tokenHash: string }) => (e.userId === null || e.userId === viewerId) && tokenMatches(e.tokenHash, keys.get(e.id));
  const [lessons, classes] = await Promise.all([
    db.courseLesson.findMany({ where: { status: { not: "CANCELLED" }, enrollmentId: { in: ids } }, orderBy: { slot: "desc" }, take: MAX, select: lessonSelect }),
    db.enrollment.findMany({ where: { ...inClass, id: { in: ids } }, select: classSelect }),
  ]);
  return (await Promise.all([lessonItems(lessons.filter((l) => theirs(l.enrollment))), classItems(classes.filter(theirs), now)])).flat();
}

/** Um atendimento, para quem pediu na conta ou tem a chave. `visitId`: a consulta do pacote dele, em vez da primeira. `mine`: é da conta de quem está vendo */
export async function agendaItem(id: string, token: string | null, viewerId: string | null, visitId?: string): Promise<{ item: MyAgendaItem; mine: boolean } | null> {
  const o = await db.order.findFirst({ where: { ...shown, id }, select });
  if (!o) return null;
  const mine = viewerId !== null && o.userId === viewerId;
  if (!mine && !(o.userId === null && tokenMatches(o.tokenHash, token))) return null;
  const item = (await toItems([o])).find((i) => i.visitId === visitId);
  return item ? { item, mine } : null;
}
