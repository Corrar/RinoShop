import { fromMinutes, toMinutes } from "@/lib/booking";
import { diffDays, WEEK_HEAD, weekdayOf } from "@/lib/calendar-grid";
import { minutesNow, parseSlot, slotDay, slotText } from "@/lib/preferred-slot";
import { slotInstant } from "@/lib/scheduled-order";
import { changeOpen, MAX_SLOT_MOVES, type SlotChange } from "@/lib/slot-change";
import type { StoreZone } from "@/lib/store-zone";
import { normalize } from "@/lib/utils";

/** O que o cartão do horário e a folha de remarcar dizem. Puro: a tela só desenha. */

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "hoje, às 21:30": o prazo no relógio da loja, escrito como o resto da tela */
export function untilText(iso: string, now: Date, tz: StoreZone): string {
  const at = new Date(iso);
  return slotText(`${slotDay(at, 0, tz)}|${fromMinutes(minutesNow(at, tz))}`, now, { tz });
}

/** "Manicure, 2x Esmaltação e mais 1" */
export function servicesText(items: readonly { name: string; qty: number }[]): string {
  const names = items.map((i) => (i.qty > 1 ? `${i.qty}x ${i.name}` : i.name));
  return names.slice(0, 2).join(", ") + (names.length > 2 ? ` e mais ${names.length - 2}` : "");
}

/** "Hoje", "Amanhã" ou "Qua, 30/12" */
export function shortDay(day: string, today: string): string {
  const n = diffDays(today, day);
  return n === 0 ? "Hoje" : n === 1 ? "Amanhã" : `${WEEK_HEAD[weekdayOf(day)].short}, ${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

/** "11:00 às 12:00"; sem duração, "às 11:00" */
const hoursText = (time: string, minutes?: number | null) => (minutes ? `${time} às ${fromMinutes((toMinutes(time) + minutes) % (24 * 60))}` : `às ${time}`);

/** O horário escolhido numa linha: "Qua, 30/12 · 11:00 às 12:00 · com Ana" (vazio sem hora marcada) */
export function slotLine(raw: string | null | undefined, o: { now: Date; tz: StoreZone; minutes?: number | null; professional?: string | null }): string {
  const s = parseSlot(raw);
  if (!s?.time) return "";
  const who = o.professional?.trim();
  return [shortDay(s.day, slotDay(o.now, 0, o.tz)), hoursText(s.time, o.minutes), who && `com ${who}`].filter(Boolean).join(" · ");
}

export type SlotView = {
  /** folhinha: "18" e "dez" */
  day: string;
  month: string;
  /** "Hoje", "Amanhã", "Quinta, 18/12" */
  title: string;
  /** "09:30 às 10:30" */
  hours: string;
  canMove: boolean;
  canCancel: boolean;
  /** só a loja resolve: o WhatsApp entra no lugar dos botões */
  contact: boolean;
  note: string | null;
};

type Slotted = { slot: string; minutes?: number | null; status: string; change?: SlotChange | null; tz: StoreZone };

export function slotView(o: Slotted, now: Date): SlotView {
  const { day, time = "" } = parseSlot(o.slot)!;
  const look = {
    day: String(Number(day.slice(8, 10))),
    month: MONTHS[Number(day.slice(5, 7)) - 1],
    title: upper(slotText(o.slot, now, { tz: o.tz }).split(", às ")[0]),
    hours: hoursText(time, o.minutes),
  };
  // a loja ainda não aceitou: cancelar vale sempre, como em todo pedido
  const waiting = o.status === "NEW";
  const none = { ...look, canMove: false, canCancel: waiting, contact: false, note: null };
  if ((!waiting && o.status !== "ACCEPTED") || slotInstant(o.slot, o.tz)! <= now) return none;
  if (o.change && changeOpen(o.change, now)) {
    const until = untilText(o.change.until, now, o.tz);
    return o.change.movesLeft > 0
      ? { ...none, canMove: true, canCancel: true, note: `Dá para mudar até ${until}.` }
      : { ...none, canCancel: true, note: `Você já remarcou ${MAX_SLOT_MOVES} vezes. Agora só dá para cancelar, até ${until}.` };
  }
  const ask = waiting ? "Para trocar o horário, fale com a loja." : "Para remarcar ou cancelar, fale com a loja.";
  return { ...none, contact: true, note: o.change ? `O prazo para ${waiting ? "remarcar" : "mudar"} por aqui terminou. ${ask}` : ask };
}

/** Quando a loja recebeu o que falta confirmar: o pedido ou, se o cliente remarcou, o novo horário */
export const waitingSince = (o: { createdAt: string; updatedAt: string; change?: SlotChange | null }) =>
  o.change && o.change.movesLeft < MAX_SLOT_MOVES ? { at: o.updatedAt, moved: true } : { at: o.createdAt, moved: false };

type Day = { day: string; times: string[] };

/** O dia aberto na folha: o tocado, enquanto tiver vaga; senão, o do horário de agora ou o primeiro com vaga */
export function openDay(days: readonly Day[] | null, picked: string | null, current: string): string | null {
  const free = (d: string | null) => days?.find((x) => x.day === d && x.times.length > 0)?.day;
  return free(picked) ?? free(parseSlot(current)?.day ?? null) ?? days?.find((d) => d.times.length > 0)?.day ?? null;
}

/** O primeiro horário livre da lista: um toque marca dia e hora */
export function firstFree(days: readonly Day[] | null): { day: string; time: string } | null {
  const d = days?.find((x) => x.times.length > 0);
  return d ? { day: d.day, time: d.times[0] } : null;
}

/** Quem atende hoje já vem escolhida (o pedido guarda só o nome). Nome repetido não dá para saber qual é */
export function sameProfessional(pros: readonly { id: string; name: string }[], name: string | null | undefined): string | null {
  const key = normalize(name ?? "");
  const same = key ? pros.filter((p) => normalize(p.name) === key) : [];
  return same.length === 1 ? same[0].id : null;
}
