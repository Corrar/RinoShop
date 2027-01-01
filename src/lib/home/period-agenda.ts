import "server-only";
import type { OrderStatus, Prisma } from "@prisma/client";
import { isNote } from "@/lib/agenda-views";
import { fromMinutes, toMinutes } from "@/lib/booking";
import { addDays, dayName } from "@/lib/calendar-grid";
import { cartItemsText } from "@/lib/cart-reminder-rules";
import { db } from "@/lib/db";
import { ACCEPTED, keepsSecret } from "@/lib/home-kit";
import { parseHours } from "@/lib/hours";
import { orderPanelUrl } from "@/lib/order-details";
import { readOrderItems } from "@/lib/orders";
import { parseSlot, PERIOD_HOURS, SLOT_PERIODS, type ParsedSlot } from "@/lib/preferred-slot";
import { invitesHour } from "./hour-invite";
import { wholePart } from "./note-span";
import type { RowAct } from "./row-act";
import { rowActs } from "./row-acts";
import { workToShow } from "./show-work";
import { NO_LEAD, type HomeCtx, type Lead } from "./types";

export type PeriodSource = { id: string; customerName: string; status: OrderStatus; preferredSlot: string | null; createdAt: Date; /** nomes do que a pessoa pediu */ items: string[]; /** a loja anotou: não é pedido */ note?: PeriodNote };
/** combinado por fora (WhatsApp, balcão): um compromisso da agenda, com nome */
export type PeriodNote = { day: string; start: number; end: number };
export type PeriodPerson = { id: string; name: string; /** a hora, se houver, e o serviço (nunca na saúde nem na advocacia) */ detail: string; href: string; /** a loja ainda não respondeu */ waiting: boolean; /** o que a linha resolve aqui mesmo */ act?: RowAct | null; done?: boolean; note?: PeriodNote };
/** uma parte do dia, ou o próximo dia com gente */
export type PeriodPart = { title: string; people: PeriodPerson[] };

/** A agenda de quem atende por período (grupo period) */
export type PeriodAgendaData = {
  today: PeriodPart[];
  /** quantos de hoje não couberam */
  more: number;
  /** os que não couberam: abrem ali mesmo */
  rest?: PeriodPart[];
  /** ninguém hoje: o próximo dia com gente, ou um passo só */
  empty: { title: string; next: PeriodPart | null; step: { label: string; href: string } | null } | null;
  /** convite pequeno para a hora marcada */
  invite: boolean;
};

const PARTS = ["Manhã", "Tarde", "Noite", "A combinar"] as const;
/** pessoas à vista */
const ROWS = 4;
const NEXT_ROWS = 3;
/** aceito sem dia: depois disso é pedido que ninguém concluiu, e fica em "Para resolver" */
export const LOOSE_FOR = 14 * 86_400_000;
const OPEN: OrderStatus[] = ["ACCEPTED", "READY"];

/** Os aceitos que este bloco não mostra: passaram do dia, ou estão sem dia há muito tempo */
export const offPeriod = (today: string, now: Date): Prisma.OrderWhereInput => ({ OR: [{ preferredSlot: { lt: today } }, { preferredSlot: null, createdAt: { lt: new Date(now.getTime() - LOOSE_FOR) } }] });

/** a parte do dia de cada pedido. "Qualquer horário" e sem dia ainda precisam de um combinado */
function partOf(slot: ParsedSlot | null): (typeof PARTS)[number] {
  if (!slot || slot.period === "ANY") return "A combinar";
  const hour = slot.time === undefined ? PERIOD_HOURS[slot.period][0] : toMinutes(slot.time) / 60;
  return hour < 12 ? "Manhã" : hour < 18 ? "Tarde" : "Noite";
}

/** O que a loja anotou entre os dois dias, no mesmo formato dos pedidos */
export async function periodNotes(storeId: string, from: string, to: string): Promise<PeriodSource[]> {
  const list = await db.agendaBlock.findMany({ where: { storeId, note: { not: "" }, day: { gte: from, lte: to } }, orderBy: [{ day: "desc" }, { createdAt: "desc" }], take: 1000 });
  return list.filter(isNote).map(({ id, day, start, end, note, createdAt }) => ({ id, customerName: note, status: "ACCEPTED", preferredSlot: `${day}|${fromMinutes(start)}`, createdAt, items: [], note: { day, start, end } }));
}

type Row = { o: PeriodSource; slot: ParsedSlot | null };
/** Quem tem hora vem na ordem da hora, e os outros na ordem em que pediram */
function rowsOf(orders: readonly PeriodSource[]): Row[] {
  const time = (r: Row) => (r.o.note && wholePart(r.o.note) ? "99" : (r.slot?.time ?? "99"));
  return orders.map((o) => ({ o, slot: parseSlot(o.preferredSlot) })).sort((a, b) => time(a).localeCompare(time(b)) || a.o.createdAt.getTime() - b.o.createdAt.getTime());
}
/** `day`: o dia escrito na frente, quando a lista mistura dias */
function shapeRow({ o, slot }: Row, secret: boolean, { withPart = false, day }: { withPart?: boolean; day?: string } = {}): PeriodPerson {
  const hour = slot?.time && !(o.note && wholePart(o.note)) ? `às ${slot.time}` : withPart && slot && SLOT_PERIODS.find((p) => p.id === (slot.time === undefined ? slot.period : partId(slot)))?.text;
  return {
    id: o.id,
    name: o.customerName.trim() || "Cliente",
    detail: [day, hour, o.note ? "Anotado por você" : !secret && cartItemsText([...new Set(o.items)])].filter(Boolean).join(" · "),
    href: o.note ? `/painel/agenda?dia=${o.note.day}` : orderPanelUrl(o.id),
    waiting: o.status === "NEW",
    ...(o.status === "COMPLETED" && { done: true }),
    ...(o.note && { note: o.note }),
  };
}
const partId = (slot: ParsedSlot) => ({ Manhã: "MORNING", Tarde: "AFTERNOON", Noite: "EVENING", "A combinar": "ANY" })[partOf(slot)];
const inParts = (rows: readonly Row[], secret: boolean): PeriodPart[] => PARTS.map((title) => ({ title, people: rows.filter((r) => partOf(r.slot) === title).map((r) => shapeRow(r, secret)) }));
/** As pessoas de um dia em Manhã, Tarde, Noite e A combinar (parte vazia não aparece) */
export const dayParts = (orders: readonly PeriodSource[], secret: boolean): PeriodPart[] => inParts(rowsOf(orders), secret).filter((p) => p.people.length);
/** Em lista corrida, com o dia escrito */
export const datedRows = (orders: readonly PeriodSource[], secret: boolean, today: string): PeriodPerson[] =>
  [...orders].sort((a, b) => (b.preferredSlot ?? "").localeCompare(a.preferredSlot ?? "")).map((o) => ({ o, slot: parseSlot(o.preferredSlot) })).map((r) => shapeRow(r, secret, { day: r.slot ? dayName(r.slot.day, today) : undefined }));

/**
 * Quem vem hoje, por parte do dia, até a loja concluir: o período que passou não tira ninguém da lista.
 */
export function periodView(orders: readonly PeriodSource[], { today, secret }: { today: string; secret: boolean }): { today: PeriodPart[]; rest: PeriodPart[]; more: number; next: PeriodPart | null } {
  const rows = rowsOf(orders);
  // sem dia só entra o que a loja já aceitou: o novo espera resposta no cartão de baixo
  const now = rows.filter(({ o, slot }) => (slot ? slot.day === today : OPEN.includes(o.status)));
  const parts = inParts(now, secret);
  let room = ROWS;
  const cut = parts.map((p) => {
    const n = Math.min(room, p.people.length);
    room -= n;
    return [{ title: p.title, people: p.people.slice(0, n) }, { title: p.title, people: p.people.slice(n) }];
  });
  const [shown, rest] = [0, 1].map((i) => cut.map((c) => c[i]).filter((p) => p.people.length));
  const day = rows.map((r) => r.slot?.day ?? "").filter((d) => d > today).sort()[0];
  const next = rows.filter((r) => day && r.slot?.day === day).sort((a, b) => PARTS.indexOf(partOf(a.slot)) - PARTS.indexOf(partOf(b.slot)));
  return { today: shown, rest, more: now.length - (ROWS - room), next: next.length ? { title: dayName(day, today), people: next.slice(0, NEXT_ROWS).map((r) => shapeRow(r, secret, { withPart: true })) } : null };
}

/** Números: clients (os de hoje, com os concluídos), dueTomorrow. Os novos a página já conta */
export async function loadPeriodAgenda(ctx: HomeCtx): Promise<Lead<PeriodAgendaData>> {
  const { store, today, now, home } = ctx;
  const mine = { storeId: store.id, channel: "APP" };
  const tomorrow = addDays(today, 1);
  const select = { id: true, customerName: true, status: true, preferredSlot: true, createdAt: true, items: true } satisfies Prisma.OrderSelect;
  const live = { in: ["NEW", ...OPEN] satisfies OrderStatus[] };
  const on = (day: string): Prisma.OrderWhereInput => ({ ...mine, status: { not: "CANCELLED" }, preferredSlot: { startsWith: `${day}|` } });
  const [open, ahead, came, due, invite, notes] = await Promise.all([
    db.order.findMany({ where: { ...mine, OR: [{ status: live, preferredSlot: { startsWith: `${today}|` } }, { status: { in: OPEN }, preferredSlot: null, createdAt: { gte: new Date(now.getTime() - LOOSE_FOR) } }] }, select }),
    // o dia vem primeiro no texto: a ordem já é a dos dias
    db.order.findMany({ where: { ...mine, status: live, preferredSlot: { gte: tomorrow } }, orderBy: { preferredSlot: "asc" }, take: 40, select }),
    db.order.count({ where: on(today) }),
    db.order.count({ where: on(tomorrow) }),
    invitesHour(ctx),
    periodNotes(store.id, today, addDays(today, 60)),
  ]);
  const view = periodView([...[...open, ...ahead].map((o) => ({ ...o, items: readOrderItems(o.items).map((i) => i.name) })), ...notes], { today, secret: keepsSecret(ctx) });
  const cells = { clients: { value: came, href: ACCEPTED }, dueTomorrow: { value: due, href: ACCEPTED } };
  const busy = view.today.length > 0;
  // quem não vive da agenda só ganha o bloco quando há alguém marcado
  if (!busy && !view.next && !home.byDay) return { ...NO_LEAD, cells };

  const step = async () => {
    if (store.status !== "ACTIVE") return null;
    const work = await workToShow(ctx);
    return work ? { label: `Mostre ${work}`, href: "/painel/trabalhos/novo" } : { label: "Divulgar a loja", href: "/painel/divulgar" };
  };
  const hours = parseHours(store.openingHours);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const closed = Object.values(hours).some((d) => d.length > 0) && !hours[String(weekday) as keyof typeof hours]?.length;
  const empty = busy ? null : { title: came ? "Por hoje é só" : closed ? "Fechado hoje" : "Ninguém marcado hoje", next: view.next, step: view.next ? null : await step() };
  const parts = [...view.today, ...view.rest, ...(empty?.next ? [empty.next] : [])];
  const acts = await rowActs(ctx, parts.flatMap((p) => p.people.flatMap((x) => (x.note ? [] : x.id))), "Atendi");
  for (const p of parts) for (const x of p.people) x.act = acts.get(x.id) ?? null;
  return {
    data: { today: view.today, rest: view.rest, more: view.more, empty, invite },
    cells,
    covers: [],
    pending: busy,
    advice: !busy && !view.next,
    answers: [...view.today, ...(empty?.next ? [empty.next] : [])].flatMap((p) => p.people.filter((x) => x.waiting).map((x) => x.id)),
  };
}
