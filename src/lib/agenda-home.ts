import "server-only";
import type { AgendaBlock } from "./agenda-board";
import { agendaDay, type AgendaDay, type AgendaItem } from "./agenda-blocks";
import { toMinutes } from "./booking";
import { db } from "./db";
import { minutesNow, slotDay } from "./preferred-slot";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";

/** O atendimento de agora ou o próximo de hoje, e quantos ainda vêm depois dele (cartão do Início). `agenda`: a de hoje, se já foi pedida */
export async function nextToday(storeId: string, now = new Date(), tz: StoreZone = DEFAULT_ZONE, agenda?: Promise<AgendaDay>): Promise<{ next: AgendaItem | null; after: number }> {
  const at = minutesNow(now, tz);
  const { items } = await (agenda ?? agendaDay(storeId, slotDay(now, 0, tz), now));
  const left = items.filter((i) => !["COMPLETED", "DONE", "MISSED"].includes(i.status) && toMinutes(i.time) + i.minutes > at);
  return { next: left[0] ?? null, after: Math.max(0, left.length - 1) };
}

/** Folgas que a faixa de 14 dias não mostra inteiras: de vários dias ou depois de `lastDay` */
export const longBlocks = (storeId: string, today: string, lastDay: string): Promise<AgendaBlock[]> =>
  db.agendaBlock
    .findMany({ where: { storeId, endDay: { gte: today } }, orderBy: [{ day: "asc" }, { start: "asc" }], select: { id: true, day: true, endDay: true, start: true, end: true, proId: true, note: true } })
    .then((list) => list.filter((b) => b.day !== b.endDay || b.day > lastDay));
