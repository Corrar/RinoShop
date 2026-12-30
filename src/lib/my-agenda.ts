import type { TimelineEvent } from "@/components/agenda/timeline";
import type { ShownOrder } from "@/components/site/order-live";
import type { AgendaTone } from "@/lib/agenda-colors";
import { DEFAULT_SLOT_MINUTES, fromMinutes, toMinutes } from "@/lib/booking";
import { diffDays, spanText } from "@/lib/calendar-grid";
import { orderStatusLabel } from "@/lib/constants";
import { enrollHref } from "@/lib/enrollment";
import { periodOver, SLOT_PERIODS, slotDay, slotText, type SlotPeriod } from "@/lib/preferred-slot";
import { DEFAULT_ZONE, ZONE_UTC_HOURS, type StoreZone } from "@/lib/store-zone";

/** Minha agenda: os atendimentos e as aulas que a pessoa marcou, de várias lojas. Puro: cada horário é lido no relógio da loja dele */
export type MyAgendaItem = {
  /** consulta que a loja marcou pelo pacote deste pedido; sem ela, a linha é o próprio pedido */
  visitId?: string;
  /** "2 de 6", no pacote por mês */
  pack?: { n: number; of: number };
  /** o pedido; numa aula, a própria aula (uma matrícula tem várias) */
  orderId: string;
  /** a matrícula da aula, que é o que o toque abre; null = atendimento */
  enrollmentId: string | null;
  /** "AAAA-MM-DD" */
  day: string;
  /** "HH:MM"; null = só o período combinado */
  time: string | null;
  period: SlotPeriod | null;
  minutes: number | null;
  tz: StoreZone;
  /** `open`: a página da loja está no ar */
  store: { id: string; slug: string; name: string; logoUrl: string | null; brandColor: string; address: string; open: boolean };
  /** "Manicure, 2x Esmaltação e mais 1"; na aula, o curso */
  services: string;
  /** o primeiro serviço, para marcar de novo */
  productId: string | null;
  /** quantos serviços diferentes */
  lines: number;
  professional: string | null;
  status: string;
  /** DELIVERY = no endereço do cliente */
  mode: string | null;
};

/** A chave de cada linha: o pacote tem várias consultas no mesmo pedido */
export const itemKey = (i: Pick<MyAgendaItem, "orderId" | "visitId">): string => i.visitId ?? i.orderId;

const MIN = 60_000;
/** hora em que cada período começa, só para pôr na ordem */
const PERIOD_START: Record<SlotPeriod, number> = { ANY: 0, MORNING: 480, AFTERNOON: 780, EVENING: 1080 };
/** quanto antes a tela passa a dizer "em 45 min" */
const SOON_MIN = 120;

/** O início, em ms */
export function startsAt(i: MyAgendaItem): number {
  const [y, m, d] = i.day.split("-").map(Number);
  return Date.UTC(y, m - 1, d, ZONE_UTC_HOURS[i.tz], i.time ? toMinutes(i.time) : PERIOD_START[i.period ?? "ANY"]);
}
const endsAt = (i: MyAgendaItem) => startsAt(i) + (i.minutes ?? 0) * MIN;

/** Já acabou? (concluído pela loja também conta) */
export const isOver = (i: MyAgendaItem, now: Date): boolean => i.status === "COMPLETED" || (i.time ? endsAt(i) <= now.getTime() : periodOver(i.day, i.period ?? "ANY", now, i.tz));

const inOrder = (a: MyAgendaItem, b: MyAgendaItem) => startsAt(a) - startsAt(b) || (itemKey(a) < itemKey(b) ? -1 : 1);

/** `past`: do mais novo ao mais antigo */
export function splitAgenda(items: readonly MyAgendaItem[], now: Date): { next: MyAgendaItem | null; upcoming: MyAgendaItem[]; past: MyAgendaItem[] } {
  const all = [...items].sort(inOrder);
  const upcoming = all.filter((i) => !isOver(i, now));
  return { next: upcoming[0] ?? null, upcoming, past: all.filter((i) => isOver(i, now)).reverse() };
}

/** Um grupo por dia (o da loja), na ordem em que os dias aparecem */
export function byDay(items: readonly MyAgendaItem[]): { day: string; items: MyAgendaItem[] }[] {
  const days = new Map<string, MyAgendaItem[]>();
  for (const i of items) days.set(i.day, [...(days.get(i.day) ?? []), i]);
  return [...days].map(([day, list]) => ({ day, items: list }));
}

/** O relógio do calendário: o da loja do próximo horário (quase sempre todas estão no mesmo fuso) */
export const zoneFor = (items: readonly MyAgendaItem[], now: Date): StoreZone => (splitAgenda(items, now).next ?? items[0])?.tz ?? DEFAULT_ZONE;
export const todayFor = (items: readonly MyAgendaItem[], now: Date): string => slotDay(now, 0, zoneFor(items, now));

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "11:00 às 12:00" ou "De manhã" */
export function hoursText(i: MyAgendaItem): string {
  if (!i.time) return upper(SLOT_PERIODS.find((p) => p.id === (i.period ?? "ANY"))!.text);
  return i.minutes ? `${i.time} às ${fromMinutes((toMinutes(i.time) + i.minutes) % 1440)}` : `Às ${i.time}`;
}

/** "em 45 min", "Agora" ou null (falta mais de 2 horas) */
export function soonText(i: MyAgendaItem, now: Date): string | null {
  if (!i.time || isOver(i, now)) return null;
  const left = Math.ceil((startsAt(i) - now.getTime()) / MIN);
  return left <= 0 ? "Agora" : left <= SOON_MIN ? `em ${spanText(left)}` : null;
}

/** "Acompanhamento · 2 de 6 · com Ana" */
export const whatText = (i: MyAgendaItem): string => [i.services, i.pack && `${i.pack.n} de ${i.pack.of}`, i.professional && `com ${i.professional}`].filter(Boolean).join(" · ");

export type ItemNote = { text: string; tone: "wait" | "ok" | "quiet" };
/** A situação, quando ela não é "Confirmado" */
export function stateOf(i: MyAgendaItem, now: Date): ItemNote | null {
  const over = isOver(i, now);
  if (i.status === "NEW") return over ? { text: "Sem resposta da loja", tone: "quiet" } : { text: "A confirmar", tone: "wait" };
  if (i.status === "COMPLETED") return { text: orderStatusLabel(i.status, i.mode, true), tone: "quiet" };
  return i.status === "READY" && !over ? { text: orderStatusLabel(i.status, i.mode, true), tone: "ok" } : null;
}

/** O que a tela consulta de tempos em tempos, um por pedido: os que vêm e os de pacote, que ganham consulta depois da primeira */
export function followed(items: readonly MyAgendaItem[], now: Date): ShownOrder[] {
  const orders = new Map<string, MyAgendaItem[]>();
  for (const i of items) if (!i.enrollmentId) orders.set(i.orderId, [...(orders.get(i.orderId) ?? []), i]);
  const slotOf = (i: MyAgendaItem) => i.time && `${i.day}|${i.time}`;
  return [...orders].flatMap(([id, list]) => {
    if (!list.some((i) => i.pack || !isOver(i, now))) return [];
    const own = list.find((i) => !i.visitId);
    return [{ id, ...(own && { status: own.status, slot: slotOf(own) }), scheduledAhead: false, visits: list.flatMap((i) => (i.visitId && !isOver(i, now) ? [{ id: i.visitId, slot: slotOf(i)! }] : [])) }];
  });
}

/** Uma linha para as entradas da agenda: "Amanhã, às 11:00 · Studio Exemplo" */
export function nextHint(items: readonly MyAgendaItem[], now: Date): string {
  const { next } = splitAgenda(items, now);
  if (!next) return "Nenhum horário marcado";
  return `${upper(slotText(`${next.day}|${next.time ?? next.period}`, now, { tz: next.tz }))} · ${next.store.name}`;
}

/** `token`: a chave do pedido ou da matrícula feita sem conta neste aparelho */
export const orderHref = (i: Pick<MyAgendaItem, "orderId" | "enrollmentId">, token: string | null): string =>
  i.enrollmentId ? enrollHref(i.enrollmentId, token) : `/pedido/${i.orderId}${token ? `?t=${encodeURIComponent(token)}` : ""}`;

/** Marcar de novo: um serviço abre nele; vários voltam juntos à sacola, o que a loja só faz para quem é dono do pedido. Aula se marca na matrícula */
export function againHref(i: MyAgendaItem, mine: boolean): string | null {
  // do pacote: a próxima já está nele, e "Marcar de novo" compraria outro
  if (!i.store.open || i.enrollmentId || i.visitId || i.pack) return null;
  const shop = `/loja/${i.store.slug}`;
  if (mine && i.lines > 1) return `${shop}?pedido=${i.orderId}`;
  return i.productId ? `${shop}?produto=${i.productId}` : shop;
}

/* ----------------------------- mês e semana ----------------------------- */

export const MY_VIEWS = [
  { key: "mes", label: "Mês" },
  { key: "semana", label: "Semana" },
  { key: "lista", label: "Lista" },
] as const;
export type MyAgendaView = (typeof MY_VIEWS)[number]["key"];
export const readMyView = (ver: unknown): MyAgendaView => MY_VIEWS.find((v) => v.key === ver)?.key ?? "mes";

/** Na etiqueta do calendário: "18:00" ou "Tarde" */
export const chipTime = (i: MyAgendaItem): string => i.time ?? (i.period === null || i.period === "ANY" ? "Dia" : SLOT_PERIODS.find((p) => p.id === i.period)!.label);

/** Onde a Semana abre: em hoje, se o próximo horário aparece dali; senão, no dia dele */
export const weekStart = (next: MyAgendaItem | null, today: string, days: number): string => (next && next.day > today && diffDays(today, next.day) >= days ? next.day : today);

/** Os blocos da linha do tempo, na cor da loja. Sem hora marcada não vira bloco: fica escrito no alto do dia */
export function myEvents(items: readonly MyAgendaItem[], tones: Record<string, AgendaTone>, now: Date): TimelineEvent[] {
  return items.flatMap((i) => {
    if (!i.time) return [];
    const start = toMinutes(i.time);
    const over = isOver(i, now);
    const state = over ? "done" : i.status === "NEW" ? "wait" : startsAt(i) <= now.getTime() ? "now" : "ok";
    return [{ id: itemKey(i), columns: [i.day], kind: "item", title: i.services, text: i.store.name, tone: tones[i.store.id], start, end: Math.min(1440, start + (i.minutes || DEFAULT_SLOT_MINUTES)), state, stateText: stateOf(i, now)?.text ?? (state === "now" ? "Agora" : undefined) } satisfies TimelineEvent];
  });
}

/** Da primeira à última hora da Semana: das 8h às 19h, ou mais se houver algo marcado fora disso */
export function myHours(events: readonly TimelineEvent[]): [number, number] {
  const from = Math.min(480, ...events.map((e) => e.start));
  const to = Math.max(1140, ...events.map((e) => e.end));
  return [Math.floor(from / 60) * 60, Math.ceil(to / 60) * 60];
}
