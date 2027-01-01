import "server-only";
import type { Category, Prisma, Store } from "@prisma/client";
import { addDays } from "@/lib/calendar-grid";
import { db } from "@/lib/db";
import { discreetStore } from "@/lib/discreet-store";
import { keepsSecret } from "@/lib/home-kit";
import { datedRows, dayParts, LOOSE_FOR, periodNotes, type PeriodPart, type PeriodPerson, type PeriodSource } from "@/lib/home/period-agenda";
import { rowActs } from "@/lib/home/row-acts";
import type { HomeCtx } from "@/lib/home/types";
import { readOrderItems } from "@/lib/orders";
import { parseSlot, slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { packOf } from "@/lib/trade-packs";
import { SERVICE_CATEGORY_SLUGS } from "@/lib/verticals";

/** quanto se vê para trás e para a frente, de uma vez: trocar de dia não espera o servidor */
const BACK = 31;
const AHEAD = 60;
const MAX = 600;
const WORKS: ReadonlySet<string> = new Set(["auto", "install", "project", "photo", "other"]);

export type PeriodDays = {
  /** só os dias com gente */
  days: Record<string, PeriodPart[]>;
  /** passou do dia e a loja não concluiu */
  behind: PeriodPerson[];
  today: string;
  min: string;
  max: string;
};

/** A agenda de quem atende sem hora marcada: os pedidos com dia e o que a loja anotou, por parte do dia */
export async function periodDays(store: Store & { category: Category; extraCategory?: Category | null }, now: Date): Promise<PeriodDays> {
  const tz = storeZone(store.state);
  const today = slotDay(now, 0, tz);
  const [min, max] = [addDays(today, -BACK), addDays(today, AHEAD)];
  const pack = packOf({ ...store, categorySlug: store.category.slug });
  const secret = keepsSecret({ discreet: discreetStore(store), pack });
  // na casa ou na oficina o trabalho termina; na cadeira a pessoa é atendida
  const sells = !pack && !store.offersServices && !SERVICE_CATEGORY_SLUGS.has(store.category.slug);
  const word = sells ? "Entreguei" : WORKS.has(pack?.kind ?? store.serviceKind ?? "") ? "Concluir" : "Atendi";
  const mine: Prisma.OrderWhereInput = { storeId: store.id, channel: "APP" };
  const select = { id: true, customerName: true, status: true, preferredSlot: true, createdAt: true, items: true } satisfies Prisma.OrderSelect;
  const [dated, loose, notes] = await Promise.all([
    db.order.findMany({ where: { ...mine, status: { not: "CANCELLED" }, preferredSlot: { gte: min, lt: addDays(max, 1) } }, orderBy: { preferredSlot: "desc" }, take: MAX, select }),
    db.order.findMany({ where: { ...mine, status: { in: ["ACCEPTED", "READY"] }, preferredSlot: null, createdAt: { gte: new Date(now.getTime() - LOOSE_FOR) } }, take: 50, select }),
    periodNotes(store.id, min, max),
  ]);
  const byDay = new Map<string, PeriodSource[]>();
  const put = (day: string, o: PeriodSource) => void byDay.set(day, [...(byDay.get(day) ?? []), o]);
  const source = (o: (typeof dated)[number]): PeriodSource => ({ ...o, items: readOrderItems(o.items).map((i) => i.name) });
  for (const o of [...dated.map(source), ...notes]) {
    const slot = parseSlot(o.preferredSlot);
    if (slot) put(slot.day, o);
  }
  // sem dia, ainda por combinar: fica em hoje até a loja resolver
  for (const o of loose) put(today, source(o));
  const days = Object.fromEntries([...byDay].map(([day, list]) => [day, dayParts(list, secret)]));
  const late = dated.filter((o) => o.preferredSlot! < today && (o.status === "ACCEPTED" || o.status === "READY")).map(source);
  const behind = datedRows(late, secret, today);
  const people = [...behind, ...Object.values(days).flatMap((parts) => parts.flatMap((p) => p.people))];
  const acts = await rowActs({ store, now, today, tz } as unknown as HomeCtx, [...new Set(people.flatMap((p) => (p.note || p.done ? [] : p.id)))], word);
  for (const p of people) p.act = acts.get(p.id) ?? null;
  return { days, behind, today, min, max };
}
