import "server-only";
import { listWeekly } from "@/lib/agenda-weekly";
import { openIntervals, parseBooking, timeBookingOn, type Professional } from "@/lib/booking";
import type { LessonRules } from "@/lib/lesson-rules";
import { getLessonRules } from "@/lib/lesson-rules-server";
import type { WeeklyItem } from "@/lib/agenda-weekly";
import { schoolClasses } from "./enrollment-board";

/** O que o painel precisa para as regras das aulas, os horários fixos e "Quem marca?" */
export type LessonSchool = {
  rules: LessonRules;
  /** horário marcado ligado: sem ele o aluno não tem onde marcar */
  agendaOn: boolean;
  /** pedido entra confirmado sem esperar a escola */
  auto: boolean;
  weekly: WeeklyItem[];
  classes: { id: string; name: string; course: string; days: number[]; start: number; end: number; teacher: string; when: string }[];
  pros: Professional[];
  open: [number, number][];
};

export async function lessonSchool(store: { id: string; booking: unknown; openingHours: string | null }): Promise<LessonSchool> {
  const booking = parseBooking(store.booking);
  const [rules, weekly, { classes }] = await Promise.all([getLessonRules(store.id), listWeekly(store.id), schoolClasses(store.id)]);
  return {
    rules,
    agendaOn: timeBookingOn(booking, store.openingHours),
    auto: booking.auto === true,
    weekly,
    classes: classes.map(({ id, name, course, days, start, end, teacher, when }) => ({ id, name, course, days, start, end, teacher, when })),
    pros: booking.pros,
    open: [0, 1, 2, 3, 4, 5, 6].flatMap((d) => openIntervals(store.openingHours, d)),
  };
}
