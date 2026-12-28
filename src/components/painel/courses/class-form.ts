import { fromMinutes } from "@/lib/booking";
import { MAX_SEATS, type Course } from "@/lib/course";
import type { ClassInput, PanelClass } from "@/lib/courses-server";

/* Turmas do curso no painel: o que a folha guarda, o que falta nela e os textos da lista. Puro. */

export type ClassForm = {
  /** ausente = turma nova */
  id?: string;
  name: string;
  days: number[];
  start: string;
  end: string;
  seats: string;
  teacher: string;
  startsOn: string;
  open: boolean;
};
export type ClassErrors = Partial<Record<"name" | "days" | "start" | "end" | "seats" | "teacher" | "startsOn", string>>;

/** A semana começa na segunda, como nos outros campos de dia do painel */
export const WEEK = [
  { day: 1, short: "Seg", long: "segunda" },
  { day: 2, short: "Ter", long: "terça" },
  { day: 3, short: "Qua", long: "quarta" },
  { day: 4, short: "Qui", long: "quinta" },
  { day: 5, short: "Sex", long: "sexta" },
  { day: 6, short: "Sáb", long: "sábado" },
  { day: 0, short: "Dom", long: "domingo" },
] as const;

export const emptyClass = (): ClassForm => ({ name: "", days: [], start: "", end: "", seats: "", teacher: "", startsOn: "", open: true });

export const readClass = (c: PanelClass): ClassForm => ({
  id: c.id,
  name: c.name,
  days: c.days,
  start: fromMinutes(c.start),
  end: fromMinutes(c.end),
  seats: String(c.seats),
  teacher: c.teacher,
  startsOn: c.startsOn ?? "",
  open: c.open,
});

/** Diz o que falta antes de ir ao servidor, que confere tudo de novo */
export function checkClass(f: ClassForm): { ok: true; input: ClassInput } | { ok: false; errors: ClassErrors } {
  const errors: ClassErrors = {};
  const seats = Number(f.seats);
  if (!f.name.trim()) errors.name = "Dê um nome para a turma.";
  if (!f.days.length) errors.days = "Escolha pelo menos um dia.";
  if (!f.start) errors.start = "Informe a hora de início.";
  if (!f.end) errors.end = "Informe a hora de término.";
  else if (f.start && f.end <= f.start) errors.end = "A aula precisa terminar depois de começar.";
  if (!Number.isInteger(seats) || seats < 1 || seats > MAX_SEATS) errors.seats = `Use um número de 1 a ${MAX_SEATS}.`;
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    input: { ...(f.id ? { id: f.id } : {}), name: f.name.trim(), days: [...f.days].sort((a, b) => a - b), start: f.start, end: f.end, seats, teacher: f.teacher.trim(), startsOn: f.startsOn || null, open: f.open },
  };
}

/** "12 de 15 vagas" */
export const seatsUsed = (c: Pick<PanelClass, "taken" | "seats">) => `${c.taken} de ${c.seats} ${c.seats === 1 ? "vaga" : "vagas"}`;
/** "2 na espera" ("" = ninguém) */
export const waitingText = (c: Pick<PanelClass, "waiting">) => (c.waiting ? `${c.waiting} na espera` : "");

/** Na lista de produtos: "3 turmas", ou "8 aulas por mês" no horário flexível */
export function courseSummary(c: Course, classes: number): string {
  if (c.format === "FLEX") return `${c.lessonsMonth} ${c.lessonsMonth === 1 ? "aula" : "aulas"} por mês`;
  if (!classes) return "Sem turma";
  return `${classes} ${classes === 1 ? "turma" : "turmas"}`;
}
