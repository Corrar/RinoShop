import { z } from "zod";
import { planCore, type PlanInput } from "@/lib/clients/types";
import { cleanMultiline } from "@/lib/multiline";
import { MEAL_MAX, MEALS_MAX } from "./meals";

const long = (max: number, message: string) => z.string().max(max * 2, message).transform(cleanMultiline).pipe(z.string().max(max, message));
const mealsSchema = z.array(
  z.object({
    time: z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)], "Confira a hora."),
    name: z.string().trim().max(MEAL_MAX.name),
    text: long(MEAL_MAX.text, `Até ${MEAL_MAX.text} letras em cada refeição.`),
    swap: long(MEAL_MAX.swap, `Até ${MEAL_MAX.swap} letras em cada troca.`),
  }),
).max(MEALS_MAX, `Até ${MEALS_MAX} refeições.`);

/** `mealsJson` vem do campo escondido da tela. Refeição sem nada escrito fica de fora */
export function readPlan(mealsJson: string, notesText: string): { ok: true; input: PlanInput } | { ok: false; message: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(mealsJson);
  } catch {
    raw = null;
  }
  const all = mealsSchema.safeParse(raw);
  if (!all.success) return { ok: false, message: raw === null ? "Confira as refeições." : all.error.issues[0].message };
  const meals = all.data.filter((m) => m.text || m.swap);
  if (meals.some((m) => !m.name)) return { ok: false, message: "Dê um nome a cada refeição." };
  const notes = cleanMultiline(notesText);
  if (notes.length > MEAL_MAX.notes) return { ok: false, message: `Até ${MEAL_MAX.notes} letras nas orientações.` };
  if (!meals.length && !notes) return { ok: false, message: "Escreva pelo menos uma refeição." };
  const plan = planCore.safeParse({ meals, notes });
  return plan.success ? { ok: true, input: plan.data } : { ok: false, message: "Confira as refeições." };
}
