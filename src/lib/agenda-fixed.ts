/**
 * O que ocupa a agenda toda semana: os horários fixos da escola (AgendaWeekly) e as turmas, no professor delas.
 * Puro: abre as regras nos dias pedidos ("AAAA-MM-DD", no relógio da loja). Quem lê do banco é busyBlocks.
 */
import type { AgendaBlock } from "./agenda-board";
import type { Busy, Professional } from "./booking";
import { weekdayOf } from "./calendar-grid";
import { normalize } from "./utils";

type Fixed = { /** 0 = domingo */ days: number[]; start: number; end: number; /** primeiro dia (null = já começou) */ startsOn: string | null };
export type WeeklyRow = Fixed & { /** null = a escola toda */ proId: string | null; /** último dia (null = sem fim) */ endsOn: string | null };
export type ClassRow = Fixed & { teacher: string };

const onDays = (r: Fixed & { endsOn?: string | null }, days: readonly string[]) => days.filter((d) => r.days.includes(weekdayOf(d)) && (!r.startsOn || d >= r.startsOn) && (!r.endsOn || d <= r.endsOn));

export const weeklyBusy = (rows: readonly WeeklyRow[], days: readonly string[]): Busy[] => rows.flatMap((r) => onDays(r, days).map((day) => ({ day, start: r.start, end: r.end, pro: r.proId })));

const nameKey = (s: string) => normalize(s).replace(/\s+/g, " ").trim();
/** O professor da turma na agenda: pelo nome. Nome igual em dois são os dois; fora da agenda, nenhum */
export const teacherPros = (teacher: string, pros: readonly Professional[]): Professional[] => (nameKey(teacher) ? pros.filter((p) => nameKey(p.name) === nameKey(teacher)) : []);

/**
 * O nome de um professor mudou na agenda: as turmas guardam só o nome, então o delas muda junto. Parte sempre do nome
 * que a turma tinha (dois que trocam de nome não se misturam); nome que era de dois não diz de quem é a turma
 */
export function renamedTeachers(classes: readonly { id: string; teacher: string }[], before: readonly Professional[], after: readonly Professional[]): { id: string; teacher: string }[] {
  return classes.flatMap(({ id, teacher }) => {
    const was = teacherPros(teacher, before);
    const now = was.length === 1 ? after.find((p) => p.id === was[0].id) : undefined;
    return now && now.name !== was[0].name ? [{ id, teacher: now.name }] : [];
  });
}

/**
 * Turma fechada para matrícula continua tendo aula: ocupa igual. Escola sem professores na agenda atende um por vez:
 * a turma ocupa ela toda, senão uma aula individual cairia em cima
 */
export const classBusy = (rows: readonly ClassRow[], pros: readonly Professional[], days: readonly string[]): Busy[] =>
  rows.flatMap((r) => (pros.length ? teacherPros(r.teacher, pros).map((p) => p.id) : [null]).flatMap((pro) => onDays(r, days).map((day) => ({ day, start: r.start, end: r.end, pro }))));

/**
 * As mesmas horas na tela da agenda: um bloco por dia, com o nome da aula. Sai das duas funções de cima, então a loja
 * vê exatamente o que tira horário da vitrine. Muda só onde foi cadastrado (`fixed.href`).
 */
export function fixedBlocks(
  weekly: readonly (WeeklyRow & { id: string; note: string })[],
  classes: readonly (ClassRow & { id: string; name: string; productId: string; course: string })[],
  pros: readonly Professional[],
  days: readonly string[],
): AgendaBlock[] {
  const at = (id: string, note: string, fixed: NonNullable<AgendaBlock["fixed"]>, list: Busy[]) =>
    list.map((b): AgendaBlock => ({ id: `${id}:${b.day}:${b.pro ?? ""}`, day: b.day, endDay: b.day, start: b.start, end: b.end, proId: b.pro, note, fixed }));
  return [
    ...weekly.flatMap((w) => at(`fixo:${w.id}`, w.note || "Ocupado", { kind: "weekly", href: "/painel/aulas#ocupado" }, weeklyBusy([w], days))),
    ...classes.flatMap((c) => at(`turma:${c.id}`, [c.course, c.name].filter(Boolean).join(", "), { kind: "class", href: `/painel/produtos/${c.productId}#turmas` }, classBusy([c], pros, days))),
  ];
}
