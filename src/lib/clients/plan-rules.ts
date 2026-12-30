import { addDays, diffDays, shiftMonth } from "@/lib/calendar-grid";
import { firstName, helloName } from "@/lib/first-name";
import { CONSULT, type VisitWord } from "@/lib/monthly";
import { whenText } from "./forms";
import type { Contact } from "./return-text";

/** Acompanhamento por mês na ficha: contas e textos. Puro; os dias são "AAAA-MM-DD" da cidade da loja */

export type PlanRow = {
  id: string;
  orderId: string | null;
  name: string;
  months: number;
  /** consultas do período inteiro; null = sem número combinado */
  visits: number | null;
  /** os dois dias contam */
  startsOn: string;
  endsOn: string;
};
/** Uma consulta que aconteceu ou está marcada. Falta e cancelada não vêm para cá */
export type Consult = { day: string; done: boolean; orderId?: string; /** dia e hora, como na agenda */ slot?: string };
export type PlanView = PlanRow & {
  done: number;
  booked: number;
  /** ainda por marcar; null = sem número combinado */
  left: number | null;
  /** os dias das consultas que contaram, em ordem */
  days: string[];
};

/** Faltando estes dias, a pessoa entra em "Para voltar" */
export const ENDING_DAYS = 7;
/** Acabou e ninguém renovou: continua na fila por estes dias */
export const ENDED_DAYS = 30;

/** Mês de calendário: 31 de janeiro + 1 = 28 de fevereiro */
export const endsOn = (startsOn: string, months: number) => shiftMonth(startsOn, months);

/**
 * Quantas cada acompanhamento já usou. Cada consulta conta num só: a do pedido no que nasceu dele, mesmo remarcada para
 * fora do período, e as outras no primeiro que está valendo no dia e ainda tem lugar.
 */
export function tally(plans: readonly PlanRow[], consults: readonly Consult[]): PlanView[] {
  const views = [...plans].sort((a, b) => a.startsOn.localeCompare(b.startsOn)).map((p) => ({ plan: p, got: [] as Consult[] }));
  const own = (c: Consult) => views.find((v) => c.orderId !== undefined && v.plan.orderId === c.orderId);
  const byDay = [...consults].sort((a, b) => a.day.localeCompare(b.day));
  for (const c of [...byDay.filter(own), ...byDay.filter((x) => !own(x))])
    (own(c) ?? views.find(({ plan: p, got }) => p.startsOn <= c.day && c.day <= p.endsOn && (p.visits === null || got.length < p.visits)))?.got.push(c);
  return views.map(({ plan, got }) => {
    const done = got.filter((c) => c.done).length;
    return { ...plan, done, booked: got.length - done, left: plan.visits === null ? null : Math.max(0, plan.visits - got.length), days: got.map((c) => c.day).sort() };
  });
}

/** Todas as consultas já aconteceram */
export const used = (p: PlanView) => p.visits !== null && p.done >= p.visits;

/** O que a ficha mostra: o que vale hoje e ainda tem consulta por fazer; sem nenhum, o último. `plans` como saem de tally */
export const currentPlan = (plans: readonly PlanView[], today: string): PlanView | null => plans.find((p) => p.endsOn >= today && !used(p)) ?? plans.at(-1) ?? null;

/** O acompanhamento que põe a pessoa em "Para voltar": perto do fim ou sem consulta sobrando, e sem outro depois dele */
export function endingPlan(plans: readonly PlanView[], today: string): PlanView | null {
  const p = currentPlan(plans, today);
  // um mais longo, mas já todo usado, não é renovação: quem renovou antes da hora tem os dois
  if (!p || plans.some((x) => x.endsOn > p.endsOn && !used(x)) || today > addDays(p.endsOn, ENDED_DAYS)) return null;
  return used(p) || today >= addDays(p.endsOn, -ENDING_DAYS) ? p : null;
}

/* ------------------------------ os dias certos ------------------------------ */

/** O dia de cada consulta do pacote, espalhadas por igual e contando do começo */
function evenDays(p: PlanRow & { visits: number }): string[] {
  return Array.from({ length: p.visits }, (_, k) => {
    const month = Math.floor((k * p.months) / p.visits);
    const from = shiftMonth(p.startsOn, month);
    const part = ((k * p.months) % p.visits) / p.visits;
    return addDays(from, Math.floor(part * diffDays(from, shiftMonth(p.startsOn, month + 1))));
  });
}

/**
 * Os dias das que faltam marcar, de amanhã até o fim. `taken`: os dias das que já aconteceram ou estão marcadas. O dia
 * certo que já passou vai para o meio do maior espaço que sobrou. Se não couber tudo, vêm menos do que faltam.
 */
export function nextDays(p: PlanRow, taken: readonly string[], today: string): string[] {
  const tomorrow = addDays(today, 1);
  if (p.visits === null || tomorrow > p.endsOn) return [];
  const days = evenDays({ ...p, visits: p.visits });
  // cada uma que já existe ocupa o dia certo mais perto dela
  for (const t of taken) days.splice(days.reduce((best, d, i) => (Math.abs(diffDays(d, t)) < Math.abs(diffDays(days[best], t)) ? i : best), 0), 1);
  if (!taken.length && days[0] < tomorrow) days[0] = tomorrow;
  const busy = new Set(taken);
  const out = new Set(days.filter((d) => d >= tomorrow && d <= p.endsOn && !busy.has(d)));
  const start = today < p.startsOn ? addDays(p.startsOn, -1) : today;
  while (out.size < days.length) {
    const marks = [start, ...[...busy, ...out].filter((d) => d > start && d <= p.endsOn), addDays(p.endsOn, 1)].sort();
    const gaps = marks.slice(1).map((d, i) => ({ from: marks[i], size: diffDays(marks[i], d) }));
    const wide = gaps.reduce((a, b) => (b.size > a.size ? b : a));
    if (wide.size < 2) break;
    out.add(addDays(wide.from, Math.floor(wide.size / 2)));
  }
  return [...out].sort();
}

/* ---------------------------------- textos --------------------------------- */

const ddmm = (day: string) => day.slice(5).split("-").reverse().join("/");
const count = (n: number, [one, many]: VisitWord) => `${n} ${n === 1 ? one : many}`;

/** "2 consultas marcadas." */
export const countText = (n: number, word: VisitWord, was?: VisitWord, end = ".") => `${count(n, word)}${was ? ` ${was[n === 1 ? 0 : 1]}` : ""}${end}`;
/** "12/04, 10/05, 08/06 e mais 2". `max`: quantos cabem. Sem o ano: a agenda abre até 1 ano à frente, e eles vêm em ordem */
export function daysText(days: readonly string[], today: string, max = 4): string {
  const said = days.slice(0, days.length > max ? max - 1 : max).map((d) => whenText(d, today).replace(/\/\d{4}$/, ""));
  const rest = days.length - said.length;
  if (rest) return `${said.join(", ")} e mais ${rest}`;
  return said.length > 1 ? `${said.slice(0, -1).join(", ")} e ${said.at(-1)}` : (said[0] ?? "");
}

/** "1 de 3 consultas" e "até 30/03": em tela estreita, cada parte numa linha */
export function planStatus(p: PlanView, today: string, word: VisitWord = CONSULT): [got: string, until: string] {
  const got = p.done + p.booked;
  return [p.visits === null ? count(got, word) : `${got} de ${count(p.visits, word)}`, `${p.endsOn < today ? "acabou" : "até"} ${whenText(p.endsOn, today)}`];
}

/** "Acompanhamento · 1 de 3 consultas · até 30/03" */
export const planLine = (p: PlanView, today: string, word: VisitWord = CONSULT) => [p.name, ...planStatus(p, today, word)].join(" · ");

/** "Acaba 30/03", na fila */
export const endingText = (p: { endsOn: string }, today: string) => `${p.endsOn < today ? "Acabou" : "Acaba"} ${whenText(p.endsOn, today)}`;

/** Para o WhatsApp. Sem o nome do acompanhamento: ele pode dizer do que a pessoa se trata */
export function renewMessage(c: Contact, p: { endsOn: string }, today: string, link: string | null): string {
  const first = c.of && firstName(c.of);
  return `${helloName(c.name)} ${first ? `O pacote de ${first}` : "Seu pacote"} ${p.endsOn < today ? "foi" : "vai"} até ${ddmm(p.endsOn)}. Quer continuar?${link ? ` Escolha aqui: ${link}` : ""}`;
}

export type Marked = {
  booked: { id: string; slot: string; minutes: number }[];
  /** dias certos sem horário livre por perto */
  missed: string[];
  /** as que não têm nem dia até o fim do período */
  short: number;
  /** as que caem depois de até onde a agenda abre (1 ano) */
  far: number;
  /** ficaram para o próximo toque */
  later: number;
};

export type Slotted = { id: string; slot: string };
/** cancelado pelo pedido; encerrado por ela; o pedido é de outra ficha; fora do período novo; além do número novo */
export type LeftWhy = "cancelled" | "ended" | "moved" | "outside" | "extra";
/** Consultas marcadas que nenhum acompanhamento conta mais */
export type LeftVisits = { planId: string; why: LeftWhy; booked: Slotted[] };

/** O quadro que pergunta delas: título e "Ainda há 2 consultas marcadas: 10/02 e 10/03." */
export function leftText({ why, booked }: LeftVisits, today: string, word: VisitWord = CONSULT): { title: string; body: string } {
  const one = booked.length === 1;
  const title = {
    cancelled: "O pacote foi cancelado",
    ended: "O acompanhamento foi encerrado",
    moved: "O pacote saiu desta ficha",
    outside: "O começo do pacote mudou de dia",
    extra: `Há ${one ? `${word[0]} marcada` : `${word[1]} marcadas`} além do pacote`,
  }[why];
  const days = daysText(booked.map((b) => b.slot.slice(0, 10)), today);
  const marked = countText(booked.length, word, ["marcada", "marcadas"], "");
  return { title, body: why === "outside" || why === "extra" ? `${marked} ${one ? "ficou" : "ficaram"} de fora: ${days}.` : `Ainda há ${marked}: ${days}.` };
}

export const farText = (n: number) => `${n === 1 ? "Falta 1 que ainda não dá" : `Faltam ${n} que ainda não dá`} para marcar: a agenda abre até 1 ano à frente.`;

/** O aviso de "Marcar as próximas": "5 consultas marcadas: 15/01, 01/02, 15/02, 01/03 e 15/03." */
export const bookedToast = (booked: readonly { slot: string }[], today: string, word: VisitWord = CONSULT) =>
  `${countText(booked.length, word, ["marcada", "marcadas"], ":")} ${daysText(booked.map((b) => b.slot.slice(0, 10)), today, 6)}.`;

/** O que "Marcar as próximas" fez, com o que ficou de fora */
export function bookedText({ booked, missed, short, far, later }: Marked, word: VisitWord = CONSULT): string {
  if (!booked.length && !missed.length && !short && !far && !later) return "Todas já estão marcadas.";
  const near = missed.map(ddmm);
  return [
    booked.length > 0 && countText(booked.length, word, ["marcada", "marcadas"]),
    near.length > 0 && `Não achei horário livre perto de ${near.length > 1 ? `${near.slice(0, -1).join(", ")} e ${near.at(-1)}` : near[0]}.`,
    short > 0 && `${short === 1 ? "Falta 1 que não cabe" : `Faltam ${short} que não cabem`} até o fim.`,
    far > 0 && farText(far),
    later > 0 && `${later === 1 ? "Falta" : "Faltam"} ${later}: toque de novo para marcar.`,
  ]
    .filter(Boolean)
    .join(" ");
}
