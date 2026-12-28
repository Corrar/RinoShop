/**
 * Piloto automático da escola, a parte pura: até quando a vaga fica guardada, quando as experimentais acabaram,
 * para onde vai a aula de quem está numa turma que mudou, e os textos. O banco e os avisos são de seat-queue.ts,
 * lesson-reminder.ts, trial-ended.ts e lesson-pilot.ts.
 */
import { addDays, diffDays } from "./calendar-grid";
import type { Course } from "./course";
import { trialUntil, trialUse } from "./lesson-rules";
import { minutesNow, slotDay, slotText } from "./preferred-slot";
import { slotInstant } from "./scheduled-order";
import type { StoreZone } from "./store-zone";

/* ------------------------------ vaga guardada ------------------------------ */

const DAY_START = "09:00";
const DAY_END_MIN = 21 * 60;

/** O prazo nunca acaba entre 21h e 9h: ninguém perde a vaga dormindo, e o próximo da fila é avisado de dia */
export function holdDeadline(now: Date, hours: number, tz: StoreZone): Date {
  const end = new Date(now.getTime() + hours * 3_600_000);
  const minute = minutesNow(end, tz);
  if (minute >= 9 * 60 && minute < DAY_END_MIN) return end;
  // 21h em ponto ainda é o fim do dia
  if (minute === DAY_END_MIN) return end;
  const day = slotDay(end, 0, tz);
  return slotInstant(`${minute < 9 * 60 ? day : addDays(day, 1)}|${DAY_START}`, tz)!;
}

/** "quarta, 30/12, às 10:15" */
export function holdText(until: Date, now: Date, tz: StoreZone): string {
  const m = minutesNow(until, tz);
  const hhmm = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return slotText(`${slotDay(until, 0, tz)}|${hhmm}`, now, { tz });
}

/* ------------------------------ depois das experimentais ------------------------------ */

/** Nada marcado, e nada mais para marcar: usou todas, ou o prazo passou. Quem não teve nenhuma aula não terminou */
export function trialOver(lessons: readonly { slot: string; status: string }[], t: { total: number; missCounts: boolean; trialDays: number | null }, today: string): boolean {
  const use = trialUse(lessons, t.total, t.missCounts);
  if (use.booked || !(use.done + use.missed)) return false;
  const until = trialUntil(lessons, t.trialDays);
  return use.left === 0 || (until !== null && until < today);
}

type Seats = { id: string; when: string; seatsLeft: number; open: boolean };
/** Turmas que recebem matrícula agora, a que a pessoa conheceu na frente */
export const vacancies = <T extends Seats>(classes: readonly T[], known: string | null): T[] =>
  classes.filter((c) => c.open && c.seatsLeft > 0).sort((a, b) => Number(b.id === known) - Number(a.id === known));

const SHOWN = 3;
export function inviteText(c: Pick<Course, "format" | "lessonsMonth">, open: readonly Pick<Seats, "when">[]): string {
  if (c.format === "FLEX") return `Continue com ${c.lessonsMonth === 1 ? "1 aula" : `${c.lessonsMonth ?? 4} aulas`} por mês, nos seus horários.`;
  if (!open.length) return "As turmas estão cheias. Entre na lista de espera e avisamos quando abrir vaga.";
  return `Tem vaga: ${[...open.slice(0, SHOWN).map((k) => k.when), ...(open.length > SHOWN ? [`+${open.length - SHOWN}`] : [])].join("; ")}.`;
}

/* ------------------------------ a turma mudou ------------------------------ */

export type ClassMoment = { /** classWhen */ when: string; startsOn: string | null };

/** O que a pessoa precisa saber (null = nada que mude o dia dela) */
export function classChangeText(before: ClassMoment, now: ClassMoment, today: string): string | null {
  const starts = now.startsOn !== before.startsOn && now.startsOn !== null && now.startsOn >= today ? `As aulas começam em ${now.startsOn.slice(8)}/${now.startsOn.slice(5, 7)}.` : "";
  const text = [before.when !== now.when ? `Agora: ${now.when}. Antes: ${before.when}.` : "", starts].filter(Boolean).join(" ");
  return text || null;
}

/**
 * Experimentais marcadas numa turma que mudou de dia ou hora: cada uma vai para a aula nova mais perto, na mesma
 * ordem e sem duas no mesmo dia. `sessions`: as próximas aulas da turma, em ordem. Sem aula nova, fica de fora.
 */
export function moveSessions(booked: readonly { id: string; slot: string }[], sessions: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  let from = 0;
  for (const l of [...booked].sort((a, b) => a.slot.localeCompare(b.slot))) {
    let best = -1;
    let gap = Infinity;
    for (let i = from; i < sessions.length; i++) {
      const d = Math.abs(diffDays(l.slot.slice(0, 10), sessions[i].slice(0, 10)));
      // empate: a de depois, para ninguém ser chamado antes do combinado
      if (d <= gap) [best, gap] = [i, d];
      else break;
    }
    if (best < 0) break;
    out.set(l.id, sessions[best]);
    from = best + 1;
  }
  return out;
}
