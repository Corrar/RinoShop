import "server-only";
import type { Prisma } from "@prisma/client";
import { addDays, dayName } from "@/lib/calendar-grid";
import { db } from "@/lib/db";
import { date } from "@/lib/format";
import { MINUTES_PER_DAY, etaDate } from "@/lib/made-to-order";
import { isMeasurePart } from "@/lib/measure";
import { unitLinesOf } from "@/lib/order-units";
import { readOrderItems, type OrderItem } from "@/lib/orders";
import { parseSlot, slotDay } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";
import { nameWithAmount } from "@/lib/weigh-order";
import type { RowAct } from "./row-act";
import { rowActs } from "./row-acts";
import { NO_LEAD, type HomeCtx, type Lead } from "./types";

export type PreorderSource = {
  id: string;
  customerName: string;
  status: string;
  mode: string | null;
  acceptedAt: Date | null;
  createdAt: Date;
  etaMinutes: number | null;
  leadTimeDays: number | null;
  preferredSlot: string | null;
  items: OrderItem[];
  imageUrl: string | null;
};
/** `late` passou do dia; `todo` é para hoje e não está pronta; `later` é de outro dia; `ready` só espera o cliente buscar */
export type PreorderRow = { id: string; name: string; items: string; imageUrl: string | null; mode: string | null; time: string | null; state: "late" | "todo" | "later" | "ready"; /** o que a linha resolve aqui mesmo */ act?: RowAct | null };
/** `first`: quantas já aparecem; as outras abrem com um toque. `total` conta também o que não coube em `rows` */
export type PreorderGroup = { id: string; title: string; total: number; first: number; rows: PreorderRow[] };
export type Todo = { title: string; lines: { qty: number; text: string }[]; more: number };

/** Entregas de hoje, de amanhã e da semana (grupo preorder) */
export type PreorderLeadData = { groups: PreorderGroup[]; todo: Todo | null };

/** pedidos à vista */
const MAX_ROWS = 4;
/** o que passou do dia pode ser só pedido que ninguém concluiu: não empurra o de hoje para fora */
const MAX_PAST = 2;
/** pedidos que ninguém concluiu se juntam por meses: a tela fica com os mais recentes, e o total diz quantos são */
const MAX_LATE = 100;
const MAX_TODO = 4;

/** Para quando é, no relógio da loja. Encomenda tem prazo em dias: a hora ninguém combinou, e aqui não se inventa */
export function dueOf(o: Pick<PreorderSource, "acceptedAt" | "createdAt" | "etaMinutes" | "leadTimeDays" | "preferredSlot">, tz: StoreZone): { day: string; time: string | null } {
  const from = o.acceptedAt ?? o.createdAt;
  const eta = etaDate(from, o.etaMinutes ?? (o.leadTimeDays ?? 0) * MINUTES_PER_DAY);
  if (o.leadTimeDays && eta) return { day: slotDay(eta, 0, tz), time: null };
  const slot = parseSlot(o.preferredSlot);
  if (slot) return { day: slot.day, time: slot.time ?? null };
  return eta ? { day: slotDay(eta, 0, tz), time: date(eta, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }) } : { day: slotDay(from, 0, tz), time: null };
}

/** Como o item se faz: só soma com outro igual em tudo, do sabor à medida. Observação do cliente fica separada, para ninguém fazer sem ler */
function recipe(i: OrderItem): string {
  const how = [...unitLinesOf({ options: i.options.filter((o) => !isMeasurePart(o.id)), units: i.units }), i.note.trim() && "ver observação"].filter(Boolean).join("; ");
  return how ? `${nameWithAmount(i)} (${how})` : nameWithAmount(i);
}

/** O que preparar, somado. null = nenhum item se repete, e a soma só diria de novo o que os pedidos já dizem */
export function todoOf(orders: readonly { items: OrderItem[] }[], max = MAX_TODO): Omit<Todo, "title"> | null {
  const sum = new Map<string, number>();
  const all = orders.flatMap((o) => o.items);
  for (const i of all) sum.set(recipe(i), (sum.get(recipe(i)) ?? 0) + i.qty);
  if (sum.size === all.length) return null;
  const lines = [...sum].map(([text, qty]) => ({ qty, text })).sort((a, b) => b.qty - a.qty);
  return { lines: lines.slice(0, max), more: Math.max(0, lines.length - max) };
}

/**
 * `today`, `tomorrow` e `week` (sete dias, com hoje) contam tudo o que a lista mostra, confirmado ou pronto. O que passou do dia
 * entra em `today`: ainda é para hoje. `late`: alguma atrasada; `pending`: algo para fazer hoje.
 */
export function preorderView(orders: readonly PreorderSource[], { today, tz, discreet }: { today: string; tz: StoreZone; discreet: boolean }): PreorderLeadData & { today: number; tomorrow: number; week: number; late: boolean; pending: boolean } {
  const open = orders
    // já saiu para entrega: falta só confirmar que chegou
    .filter((o) => !(o.status === "READY" && o.mode === "DELIVERY"))
    .map((o) => ({ ...o, ...dueOf(o, tz), ready: o.status === "READY" }));
  type Due = (typeof open)[number];
  const byHour = (a: Due, b: Due) => (a.time ?? "99").localeCompare(b.time ?? "99") || Number(a.ready) - Number(b.ready) || a.createdAt.getTime() - b.createdAt.getTime();
  const past = open.filter((o) => o.day < today).sort((a, b) => Number(a.ready) - Number(b.ready) || b.day.localeCompare(a.day));
  const days = [...new Set(open.filter((o) => o.day >= today).map((o) => o.day))].sort();

  let room = MAX_ROWS;
  const weekEnd = addDays(today, 7);
  /** `max`: quantas entram na lista. Zero = o dia fica para "Ver todas" */
  const group = (id: string, title: string, list: Due[], show: number, max: number): PreorderGroup[] => {
    const first = Math.min(show, room, list.length);
    room -= first;
    const rows = list.slice(0, max).map(
      (o): PreorderRow => ({
        id: o.id,
        name: o.customerName.trim() || "Cliente",
        // saúde: só nome e hora
        items: discreet ? "" : o.items.map((i) => `${i.qty}× ${nameWithAmount(i)}`).join(", "),
        imageUrl: discreet ? null : o.imageUrl,
        mode: o.mode,
        time: o.time,
        state: o.ready ? "ready" : o.day < today ? "late" : o.day === today ? "todo" : "later",
      }),
    );
    return rows.length ? [{ id, title, total: list.length, first, rows }] : [];
  };
  const on = (day: string) => open.filter((o) => o.day === day).sort(byHour);
  const groups = [
    ...group("antes", "Antes de hoje", past, MAX_PAST, MAX_LATE),
    // os sete dias aparecem sempre; depois deles, só o que ainda cabe
    ...days.flatMap((day) => group(day, dayName(day, today), on(day), MAX_ROWS, day < weekEnd ? Infinity : room)),
  ];

  const tomorrow = addDays(today, 1);
  const now = open.filter((o) => !o.ready && o.day <= today);
  const sum = discreet ? null : todoOf(now.length ? now : open.filter((o) => !o.ready && o.day === tomorrow));
  return {
    groups,
    todo: sum && { title: now.length ? "Para fazer hoje" : "Para fazer amanhã", ...sum },
    today: past.length + on(today).length,
    tomorrow: on(tomorrow).length,
    week: open.filter((o) => o.day < weekEnd).length,
    late: past.some((o) => !o.ready),
    pending: now.length > 0,
  };
}

const dates = { id: true, acceptedAt: true, createdAt: true, etaMinutes: true, leadTimeDays: true, preferredSlot: true } satisfies Prisma.OrderSelect;

/** Números: dueToday (com as atrasadas), dueTomorrow, dueWeek. Pedido novo sem aceite continua no bloco "Esperando", logo abaixo */
export async function loadPreorderLead(ctx: HomeCtx): Promise<Lead<PreorderLeadData>> {
  const open: Prisma.OrderWhereInput = { storeId: ctx.store.id, channel: "APP", status: { in: ["ACCEPTED", "READY"] } };
  // primeiro só as datas, sem limite: a encomenda que vence hoje pode ser a mais antiga de todas
  const all = (await db.order.findMany({ where: open, select: dates })).map((o) => ({ id: o.id, day: dueOf(o, ctx.tz).day })).sort((a, b) => a.day.localeCompare(b.day));
  // atrasadas e sete dias, inteiros. Depois, dias inteiros até encher a lista: o total de cada dia é de verdade
  const weekEnd = addDays(ctx.today, 7);
  const last = all.filter((o) => o.day >= weekEnd)[MAX_ROWS - 1]?.day;
  const ids = all.filter((o) => !last || o.day <= last).map((o) => o.id);
  const rows = ids.length
    ? await db.order.findMany({
        where: { ...open, id: { in: ids } },
        select: { ...dates, customerName: true, status: true, mode: true, items: true, lines: { select: { product: { select: { imageUrl: true } } } } },
      })
    : [];
  const { groups, todo, today, tomorrow, week, late, pending } = preorderView(
    rows.map(({ lines, ...o }) => ({ ...o, items: readOrderItems(o.items), imageUrl: lines.find((l) => l.product?.imageUrl)?.product?.imageUrl ?? null })),
    ctx,
  );
  const acts = await rowActs(ctx, groups.flatMap((g) => g.rows.map((r) => r.id)), "Entreguei", new Map(all.map((o) => [o.id, o.day])));
  for (const g of groups) for (const r of g.rows) r.act = acts.get(r.id) ?? null;
  // o número abre a lista dele, aqui mesmo: no quadro do celular, confirmados e prontos ficam em abas separadas
  const to = (day: string) => (!groups.length ? "/painel/pedidos" : `/painel#${groups.some((g) => g.id === day) ? `dia-${day}` : "encomendas"}`);
  const before = groups[0]?.id === "antes";
  return {
    ...NO_LEAD,
    data: groups.length ? { groups, todo } : null,
    cells: {
      dueToday: { value: today, href: to(before ? "" : ctx.today), ...(late && { alert: true }) },
      dueTomorrow: { value: tomorrow, href: to(addDays(ctx.today, 1)) },
      dueWeek: { value: week, href: to("") },
    },
    pending,
  };
}
