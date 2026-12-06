// Pedaços de validação (zod) reutilizados pelas server actions do painel e do cadastro.
import { z } from "zod";
import { onlyDigits } from "@/lib/utils";

/** Texto opcional: "" vira null */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max} caracteres.`)
    .optional()
    .transform((v) => (v ? v : null));

/** Telefone/WhatsApp brasileiro opcional, guardado só com dígitos (DDD + número) */
export const optionalPhone = z
  .string()
  .optional()
  .transform((v) => {
    let d = onlyDigits(v);
    if (d.startsWith("55") && d.length > 11) d = d.slice(2);
    return d || null;
  })
  .refine((d) => !d || (d.length >= 10 && d.length <= 11), "Informe DDD + número, ex.: (18) 99876-5432.");

export const requiredPhone = optionalPhone.refine((d) => Boolean(d), "Informe um número com DDD.");

/** URL de imagem enviada pelo ImageInput (upload local) ou externa https */
export const imageUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => !v || v.startsWith("/api/uploads/") || /^https:\/\//.test(v), "Imagem inválida.");

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** JSON de horários { "0": [["08:00","12:00"]] } */
export const hoursSchema = z
  .string()
  .transform((raw, ctx) => {
    try {
      return JSON.parse(raw || "{}") as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "Horários inválidos." });
      return z.NEVER;
    }
  })
  .pipe(
    z.partialRecord(
      z.enum(["0", "1", "2", "3", "4", "5", "6"]),
      z
        .array(z.tuple([z.string().regex(HHMM, "Horário inválido."), z.string().regex(HHMM, "Horário inválido.")]))
        .max(3),
    ),
  )
  .transform((rec) => {
    const out: Record<string, [string, string][]> = {};
    for (const [k, slots] of Object.entries(rec)) {
      const clean = (slots ?? []).filter(([a, b]) => a !== b).sort((x, y) => x[0].localeCompare(y[0]));
      if (clean.length) out[k] = clean;
    }
    return out;
  });
