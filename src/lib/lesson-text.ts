/** Como as aulas são ditas nos avisos, no quadro e na conversa pronta do WhatsApp. Puro. */
import { addDays, weekdayOf } from "./calendar-grid";
import { helloName } from "./first-name";
import { planText } from "./lesson-plan";
import { availabilityText, countText, type Availability } from "./lesson-rules";
import { orderSlotDateText } from "./preferred-slot";

const SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** "Ter 05/01" */
export const shortDate = (day: string): string => `${SHORT[weekdayOf(day)]} ${day.slice(8, 10)}/${day.slice(5, 7)}`;
/** "Hoje", "Amanhã", "Ter 05/01" */
export const dayLabel = (day: string, today: string): string => (day === today ? "Hoje" : day === addDays(today, 1) ? "Amanhã" : shortDate(day));

type Said = { slot: string; professionalName?: string | null };
/** "terça, 05/01, às 19:00 · com Bia": sempre com a data, porque o aviso pode ser lido no dia seguinte */
export const lessonDateText = (l: Said) => orderSlotDateText({ preferredSlot: l.slot, professionalName: l.professionalName });

/** Uma aula vai inteira; várias, a rotina e a primeira. Em ordem de data ("" = nenhuma) */
export function lessonsText(lessons: readonly Said[]): string {
  if (lessons.length < 2) return lessons.length ? lessonDateText(lessons[0]) : "";
  const routine = planText(lessons);
  return `${countText(lessons.length, "aula", "aulas")}: ${routine.charAt(0).toLowerCase()}${routine.slice(1)}. A primeira: ${lessonDateText(lessons[0])}`;
}

/** "Ter à noite · 2 por semana" e o recado do aluno */
export const askText = (a: { availability: readonly Availability[]; perWeek: number | null; availabilityNote: string }): string =>
  [[availabilityText(a.availability), a.perWeek && `${a.perWeek} por semana`].filter(Boolean).join(" · "), a.availabilityNote && `“${a.availabilityNote}”`].filter(Boolean).join("\n");

/** WhatsApp da escola para o aluno, com a sugestão. Leva até 6 datas: o resto a pessoa vê no app */
export function suggestMessage(o: { name: string; storeName: string; courseName: string; trial: boolean; lessons: readonly Said[] }): string {
  const hello = `${helloName(o.name)} Aqui é ${o.storeName}.`;
  const what = `aulas ${o.trial ? "experimentais " : ""}de ${o.courseName}`;
  if (!o.lessons.length) return `${hello}\nQuero combinar os horários das suas ${what}. Que dias e horas são bons para você?`;
  const more = o.lessons.length - 6;
  return [hello, `Para as suas ${what}, tenho ${o.lessons.length > 1 ? "estes horários" : "este horário"}:`, ...o.lessons.slice(0, 6).map((l) => `• ${lessonDateText(l)}`), ...(more > 0 ? [`e mais ${more}, no mesmo ritmo.`] : []), "Serve para você?"].join("\n");
}
