import { z } from "zod";
import { cleanMultiline } from "@/lib/multiline";
import type { AssessmentView } from "@/lib/nutrition/calc";
import { NOTE_MAX } from "./report-text";
import { planCore } from "./types";

/**
 * A folha do relatório, já calculada. É isto que fica congelado: mudar uma conta ou uma tabela depois não muda o
 * que o paciente recebeu. Só entra aqui o que pode ser lido por ele. Puro.
 */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const n = z.number();
const maybe = n.nullable();

const viewSchema = z.object({
  day,
  age: maybe,
  weightKg: n,
  heightCm: n,
  bmi: n,
  fatPct: maybe,
  fatMethod: z.enum(["BIO", "JP3"]).nullable(),
  leanKg: maybe,
  waistCm: maybe,
  hipCm: maybe,
  measures: z.array(z.object({ label: z.string(), cm: n })),
  readings: z.array(
    z.object({
      key: z.enum(["bmi", "waist", "whr", "whtr"]),
      label: z.string(),
      value: n,
      unit: z.string(),
      bands: z.array(z.object({ label: z.string(), from: maybe, to: maybe })),
      band: maybe,
      source: z.string(),
    }),
  ),
}) satisfies z.ZodType<Omit<AssessmentView, "fatKg" | "healthyKg">>;

export const sheetSchema = z.object({
  store: z.object({ name: z.string(), logo: z.string().nullable(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).catch("#646260") }),
  pro: z.object({ name: z.string().min(1), council: z.string().min(1) }),
  patient: z.object({ name: z.string() }),
  /** quantas avaliações a pessoa já fez, contando esta */
  number: z.number().int().min(1),
  /** as três últimas, da mais antiga para a mais nova: a última é a deste relatório */
  history: z.array(viewSchema).min(1).max(3),
  weights: z.array(z.object({ day, kg: n })),
  note: z.string(),
  plan: planCore.extend({ day }).nullable(),
  next: z.object({ day, time: z.string().nullable() }).nullable(),
});
export type Sheet = z.infer<typeof sheetSchema>;
export type SheetView = Sheet["history"][number];

/** `lock`: dia e mês do nascimento ("05-10"), que a página do paciente confere. Nunca sai do servidor */
export const sealedSchema = z.object({ v: z.literal(1), sheet: sheetSchema, lock: z.string().regex(/^\d{2}-\d{2}$/).nullable() });

export const reportInputSchema = z.object({
  note: z.string().max(NOTE_MAX, "O recado ficou grande demais.").transform(cleanMultiline),
  withPlan: z.boolean(),
});
export type ReportInput = z.input<typeof reportInputSchema>;
