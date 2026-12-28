/** O que as telas mandam sobre aulas, conferido igual no aparelho e no servidor. */
import { z } from "zod";
import { DAY_MINUTES } from "./calendar-grid";
import type { LessonChoice } from "./lesson-plan";
import { MAX_AVAILABILITY, parseAvailability } from "./lesson-rules";
import { isTimedSlot } from "./preferred-slot";

const minute = z.number().int().min(0).max(DAY_MINUTES);
export const NOTE_MAX = 200;

/** Faixas em que o aluno pode, já juntas e em ordem */
const ranges = z.array(z.object({ day: z.number().int().min(0).max(6), start: minute, end: minute })).max(MAX_AVAILABILITY * 3);
const weekly = z.number().int().min(1).max(7).nullable();
const pro = z.string().min(1).max(40).nullable();
export const availabilityInput = ranges.default([]).transform(parseAvailability);
export const perWeekInput = weekly.default(null);
export const proInput = pro.default(null);

export const lessonChoiceInput: z.ZodType<LessonChoice, unknown> = z.object({
  slot: z.string().max(20).refine(isTimedSlot, "Escolha o dia e o horário da aula."),
  professionalId: proInput,
});
/** Em ordem de data, sem horário repetido */
export const lessonChoicesInput = (max: number) =>
  z
    .array(lessonChoiceInput)
    .max(max, `Escolha até ${max} aulas.`)
    .default([])
    .refine((l) => new Set(l.map((x) => x.slot)).size === l.length, "Há duas aulas no mesmo horário.")
    .transform((l) => [...l].sort((a, b) => a.slot.localeCompare(b.slot)));

/** Quando o aluno pode, para montar ou para pedir à escola */
export const wishInput = z.object({ availability: availabilityInput, perWeek: perWeekInput, professionalId: proInput });
export type LessonWish = z.output<typeof wishInput>;
/** Só o que veio muda; o que faltar continua como o aluno disse (wishInput.partial() traria os padrões por cima) */
export const partialWish = z.object({ availability: ranges.transform(parseAvailability).optional(), perWeek: weekly.optional(), professionalId: pro.optional() });
export const askInput = wishInput
  .extend({ note: z.string().trim().max(NOTE_MAX, `Use até ${NOTE_MAX} letras.`).default("") })
  .refine((v) => v.availability.length > 0, { path: ["availability"], message: "Marque os dias em que você pode." });
export type LessonAsk = z.output<typeof askInput>;

/** Horário fixo da semana. `id` ausente = novo */
export const WEEKLY_NOTE_MAX = 60;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha uma data.").nullable().default(null);
export const weeklyInput = z
  .object({
    id: z.string().min(1).max(40).nullish(),
    days: z
      .array(z.number().int().min(0).max(6))
      .max(20)
      .transform((d) => [...new Set(d)].sort((a, b) => a - b))
      .refine((d) => d.length > 0, "Escolha pelo menos um dia."),
    start: minute,
    end: minute,
    proId: proInput,
    startsOn: day,
    endsOn: day,
    note: z
      .string()
      .max(400)
      .transform((s) => s.replace(/\s+/g, " ").trim())
      .pipe(z.string().max(WEEKLY_NOTE_MAX, `Use até ${WEEKLY_NOTE_MAX} letras.`))
      .default(""),
  })
  .refine((w) => w.start < w.end, { path: ["end"], message: "O fim precisa ser depois do começo." })
  .refine((w) => !w.startsOn || !w.endsOn || w.startsOn <= w.endsOn, { path: ["endsOn"], message: "O último dia precisa ser depois do primeiro." });
export type WeeklyInput = z.output<typeof weeklyInput>;
