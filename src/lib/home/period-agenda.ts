import "server-only";
import type { OrderStatus, Prisma } from "@prisma/client";
import { toMinutes } from "@/lib/booking";
import { addDays, dayName } from "@/lib/calendar-grid";
import { cartItemsText } from "@/lib/cart-reminder-rules";
import { db } from "@/lib/db";
import { ACCEPTED, keepsSecret } from "@/lib/home-kit";
import { parseHours } from "@/lib/hours";
import { orderPanelUrl } from "@/lib/order-details";
import { readOrderItems } from "@/lib/orders";
import { parseSlot, PERIOD_HOURS, SLOT_PERIODS, type ParsedSlot } from "@/lib/preferred-slot";
import { invitesHour } from "./hour-invite";
import { workToShow } from "./show-work";
import { NO_LEAD, type HomeCtx, type Lead } from "./types";

export type PeriodSource = { id: string; customerName: string; status: OrderStatus; preferredSlot: string | null; createdAt: Date; /** nomes do que a pessoa pediu */ items: string[] };
export type PeriodPerson = { id: string; name: string; /** a hora, se houver, e o serviço (nunca na saúde nem na advocacia) */ detail: string; href: string; /** a loja ainda não respondeu */ waiting: boolean };
/** uma parte do dia, ou o próximo dia com gente */
export type PeriodPart = { title: string; people: PeriodPerson[] };

/** A agenda de quem atende por período (grupo period) */
export type PeriodAgendaData = {
  today: PeriodPart[];
  /** quantos de hoje não couberam */
  more: number;
  /** ninguém hoje: o próximo dia com gente, ou um passo só */
  empty: { title: string; next: PeriodPart | null; step: { label: string; href: string } | null } | null;
  /** convite pequeno para a hora marcada */
  invite: boolean;
};

const PARTS = ["Manhã", "Tarde", "Noite", "A combinar"] as const;
const ROWS = 6;
const NEXT_ROWS = 3;
/** aceito sem dia: depois disso é pedido que ninguém concluiu, e fica em "Para resolver" */
const LOOSE_FOR = 14 * 86_400_000;
const OPEN: OrderStatus[] = ["ACCEPTED", "READY"];

/** Os aceitos que este bloco não mostra: passaram do dia, ou estão sem dia há muito tempo */
export const offPeriod = (today: string, now: Date): Prisma.OrderWhereInput => ({ OR: [{ preferredSlot: { lt: today } }, { preferredSlot: null, createdAt: { lt: new Date(now.getTime() - LOOSE_FOR) } }] });

/** a parte do dia de cada pedido. "Qualquer horário" e sem dia ainda precisam de um combinado */
function partOf(slot: ParsedSlot | null): (typeof PARTS)[number] {
  if (!slot || slot.period === "ANY") return "A combinar";
  const hour = slot.time === undefined ? PERIOD_HOURS[slot.period][0] : toMinutes(slot.time) / 60;
  return hour < 12 ? "Manhã" : hour < 18 ? "Tarde" : "Noite";
}

/**
 * Quem vem hoje, por parte do dia, até a loja concluir: o período que passou não tira ninguém da lista.
 * Dentro da parte, quem tem hora vem na ordem da hora, e os outros na ordem em que pediram.
 */
export function periodView(orders: readonly PeriodSource[], { today, secret }: { today: string; secret: boolean }): { today: PeriodPart[]; more: number; next: PeriodPart | null } {
  const rows = orders
    .map((o) => ({ o, slot: parseSlot(o.preferredSlot) }))
    .sort((a, b) => (a.slot?.time ?? "99").localeCompare(b.slot?.time ?? "99") || a.o.createdAt.getTime() - b.o.createdAt.getTime());
  const shape = ({ o, slot }: (typeof rows)[number], withPart: boolean): PeriodPerson => ({
    id: o.id,
    name: o.customerName.trim() || "Cliente",
    detail: [slot?.time ? `às ${slot.time}` : withPart && slot && SLOT_PERIODS.find((p) => p.id === slot.period)?.text, !secret && cartItemsText([...new Set(o.items)])].filter(Boolean).join(" · "),
    href: orderPanelUrl(o.id),
    waiting: o.status === "NEW",
  });
  // sem dia só entra o que a loja já aceitou: o novo espera resposta no cartão de baixo
  const now = rows.filter(({ o, slot }) => (slot ? slot.day === today : OPEN.includes(o.status)));
  const parts = PARTS.map((title) => ({ title, people: now.filter((r) => partOf(r.slot) === title).map((r) => shape(r, false)) }));
  let room = ROWS;
  const shown = parts.flatMap((p) => {
    const people = p.people.slice(0, room);
    room -= people.length;
    return people.length ? [{ title: p.title, people }] : [];
  });
  const day = rows.map((r) => r.slot?.day ?? "").filter((d) => d > today).sort()[0];
  const next = rows.filter((r) => day && r.slot?.day === day).sort((a, b) => PARTS.indexOf(partOf(a.slot)) - PARTS.indexOf(partOf(b.slot)));
  return { today: shown, more: now.length - (ROWS - room), next: next.length ? { title: dayName(day, today), people: next.slice(0, NEXT_ROWS).map((r) => shape(r, true)) } : null };
}

/** Números: clients (os de hoje, com os concluídos), dueTomorrow. Os novos a página já conta */
export async function loadPeriodAgenda(ctx: HomeCtx): Promise<Lead<PeriodAgendaData>> {
  const { store, today, now, home } = ctx;
  const mine = { storeId: store.id, channel: "APP" };
  const tomorrow = addDays(today, 1);
  const select = { id: true, customerName: true, status: true, preferredSlot: true, createdAt: true, items: true } satisfies Prisma.OrderSelect;
  const live = { in: ["NEW", ...OPEN] satisfies OrderStatus[] };
  const on = (day: string): Prisma.OrderWhereInput => ({ ...mine, status: { not: "CANCELLED" }, preferredSlot: { startsWith: `${day}|` } });
  const [open, ahead, came, due, invite] = await Promise.all([
    db.order.findMany({ where: { ...mine, OR: [{ status: live, preferredSlot: { startsWith: `${today}|` } }, { status: { in: OPEN }, preferredSlot: null, createdAt: { gte: new Date(now.getTime() - LOOSE_FOR) } }] }, select }),
    // o dia vem primeiro no texto: a ordem já é a dos dias
    db.order.findMany({ where: { ...mine, status: live, preferredSlot: { gte: tomorrow } }, orderBy: { preferredSlot: "asc" }, take: 40, select }),
    db.order.count({ where: on(today) }),
    db.order.count({ where: on(tomorrow) }),
    invitesHour(ctx),
  ]);
  const view = periodView([...open, ...ahead].map((o) => ({ ...o, items: readOrderItems(o.items).map((i) => i.name) })), { today, secret: keepsSecret(ctx) });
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
  return {
    data: { today: view.today, more: view.more, empty, invite },
    cells,
    covers: [],
    pending: busy,
    advice: !busy && !view.next,
    answers: [...view.today, ...(empty?.next ? [empty.next] : [])].flatMap((p) => p.people.filter((x) => x.waiting).map((x) => x.id)),
  };
}
