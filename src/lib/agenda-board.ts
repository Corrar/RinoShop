import type { AgendaItem } from "./agenda-blocks";
import { fromMinutes, toMinutes, type Professional } from "./booking";
import { dayTitle } from "./calendar-grid";
import { helloName } from "./first-name";
import { minutesNow, slotDay, slotPassed, slotText } from "./preferred-slot";
import type { StoreZone } from "./store-zone";

/**
 * As regras da Agenda do painel: quem atende no dia, dia fechado, o que cada bloqueio alcança e a situação de cada
 * atendimento. Puro: a tela usa as mesmas contas antes (na hora do toque) e depois da resposta do servidor.
 */
export const BLOCK_NOTE_MAX = 60;
export const BLOCK_DAYS_AHEAD = 365;

export type AgendaBlock = {
  id: string;
  day: string;
  endDay: string;
  start: number;
  end: number;
  proId: string | null;
  note: string;
  /** aula que se repete (turma ou horário fixo): não se libera aqui, só muda onde foi cadastrada */
  fixed?: { kind: "class" | "weekly"; href: string };
};
export type BoardDay = { day: string; open: [number, number][]; step: number; pros: Professional[]; items: AgendaItem[]; blocks: AgendaBlock[] };

const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const covers = (b: AgendaBlock, who: string | null) => b.proId === null || who === null || b.proId === who;
const holds = (i: AgendaItem, who: string | null) => i.proId === null || who === null || i.proId === who;

/** Quem atende no dia: as profissionais (ou a escolhida); [null] na loja que atende uma pessoa por vez */
export function workingPros(d: Pick<BoardDay, "day" | "pros">, pro: string | null): (string | null)[] {
  if (!d.pros.length) return [null];
  return d.pros.filter((p) => p.days.includes(weekdayOf(d.day)) && (!pro || p.id === pro)).map((p) => p.id);
}

const inOrder = (blocks: AgendaBlock[]) => [...blocks].sort((a, b) => a.start - b.start);

/** Os turnos inteiros estão bloqueados para todo mundo que atende no dia? */
export function dayClosed(d: BoardDay, pro: string | null): boolean {
  const who = workingPros(d, pro);
  return (
    d.open.length > 0 &&
    who.length > 0 &&
    who.every((w) =>
      d.open.every(([a, b]) => {
        let at = a;
        for (const x of inOrder(d.blocks)) if (!x.fixed && covers(x, w) && x.start <= at && x.end > at) at = x.end;
        return at >= b;
      }),
    )
  );
}

/** O que sai em "Abrir o dia": o bloqueio que fecha o dia. O almoço e a folga de outra pessoa continuam */
export function blocksToOpen(d: BoardDay, pro: string | null): AgendaBlock[] {
  const who = workingPros(d, pro);
  const mine = d.blocks.filter((b) => !b.fixed && who.some((w) => covers(b, w)));
  const whole = mine.filter((b) => d.open.every(([a, z]) => b.start <= a && b.end >= z));
  const store = whole.filter((b) => b.proId === null);
  if (!pro && store.length) return store;
  return whole.length ? whole : mine;
}

const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
export const blockHours = (b: Pick<AgendaBlock, "start" | "end">) => (b.start === 0 && b.end === 1440 ? "dia inteiro" : `das ${fromMinutes(b.start)} às ${b.end === 1440 ? "24:00" : fromMinutes(b.end)}`);
export const blockDays = (b: Pick<AgendaBlock, "day" | "endDay">) => (b.day === b.endDay ? ddmm(b.day) : `de ${ddmm(b.day)} a ${ddmm(b.endDay)}`);

/** De quem é o bloqueio, para a loja com equipe. Quem saiu do cadastro deixa a folga aqui, e ela não vale para os outros */
export function blockWho(b: Pick<AgendaBlock, "proId">, pros: readonly Professional[]): string | null {
  const pro = pros.find((p) => p.id === b.proId);
  if (b.proId !== null && !pro && pros.length) return "de quem saiu da agenda";
  return pros.length < 2 ? null : (pro?.name ?? "todas as pessoas");
}

/** "Férias, de 12/03 a 20/03, dia inteiro, Ana" */
export function blockText(b: AgendaBlock, pros: readonly Professional[]): string {
  return [b.note || "Bloqueio", blockDays(b), blockHours(b), blockWho(b, pros)].filter(Boolean).join(", ");
}

export const itemsOf = (items: AgendaItem[], pro: string | null) => (pro ? items.filter((i) => holds(i, pro)) : items);

const startsIn = (i: AgendaItem, now: Date, tz?: StoreZone) => {
  const today = slotDay(now, 0, tz);
  return i.day === today ? toMinutes(i.time) - minutesNow(now, tz) : i.day < today ? -Infinity : Infinity;
};
const DONE: Record<string, string> = { COMPLETED: "Concluído", DONE: "Concluído", MISSED: "Faltou" };

/** A situação do atendimento, como a loja lê */
export function itemState(i: AgendaItem, now: Date, tz?: StoreZone): { text: string; tone: "wait" | "ok" | "now" | "done" } {
  if (DONE[i.status]) return { text: DONE[i.status], tone: "done" };
  if (i.status === "NEW") return { text: "Esperando você", tone: "wait" };
  const wait = startsIn(i, now, tz);
  if (wait <= -i.minutes) return { text: "Falta concluir", tone: "wait" };
  if (wait <= 0) return { text: "Agora", tone: "now" };
  return { text: "Confirmado", tone: "ok" };
}

/** Ninguém avisa esta pessoa sozinho: a loja lembra pelo WhatsApp */
export const needsRemind = (i: AgendaItem, now: Date, tz?: StoreZone): boolean =>
  !i.canNotify && !i.reminded && i.phone !== "" && ["ACCEPTED", "CONFIRMED", "BOOKED"].includes(i.status) && !slotPassed({ day: i.day, time: i.time }, now, tz);

export const conflictText = (i: AgendaItem, storeName: string, now: Date, tz?: StoreZone): string =>
  `${helloName(i.name)} Aqui é ${storeName}. Sobre o seu horário ${i.part ? `de ${dayTitle(i.day).toLocaleLowerCase("pt-BR")}, ${i.part}` : slotText(`${i.day}|${i.time}`, now, { tz })}: não vou conseguir atender ${i.part ? "nesse dia" : "nessa hora"}. Podemos marcar ${i.part ? "outro" : "outra"}?`;
