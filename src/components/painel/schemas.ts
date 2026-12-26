// Pedaços de validação (zod) reutilizados pelas server actions do painel e do cadastro.
import { z } from "zod";
import { phoneDigits } from "@/lib/utils";
import { MAX_MONEY_CENTS, money, parseMoney } from "@/lib/format";
import { CLOSED_WEEK } from "@/lib/hours";
import { typedMoneyError } from "@/lib/typed-money";
import { isOwnImage } from "@/lib/images";
import { WEEKDAYS } from "@/lib/constants";
import { cleanMultiline } from "@/lib/multiline";

/** Texto opcional: "" vira null */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max} caracteres.`)
    .optional()
    .transform((v) => (v ? v : null));

/** Texto em linhas. O navegador envia cada Enter como dois caracteres (\r\n): limpa antes de conferir o limite */
export const multilineText = (max: number) =>
  z
    .string()
    .transform(cleanMultiline)
    .pipe(z.string().max(max, `Use no máximo ${max} caracteres.`));

/** Telefone/WhatsApp brasileiro opcional, guardado só com dígitos (DDD + número) */
export const optionalPhone = z
  .string()
  .optional()
  .transform((v) => phoneDigits(v) || null)
  .refine((d) => !d || (d.length >= 10 && d.length <= 11), "Informe DDD + número, ex.: (18) 99876-5432.");

export const requiredPhone = optionalPhone.refine((d) => Boolean(d), "Informe um número com DDD.");

/** URL de imagem enviada pelo ImageInput: só o nosso storage (nada de link de outro site) */
export const imageUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => !v || isOwnImage(v), "Envie a imagem pelo botão de foto.");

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
  .transform((rec, ctx) => {
    const out: Record<string, [string, string][]> = {};
    for (const [k, slots] of Object.entries(rec)) {
      const sorted = [...(slots ?? [])].sort((x, y) => x[0].localeCompare(y[0]));
      // abre e fecha no mesmo horário (00:00–00:00) = aberto 24 horas: só vale sozinho no dia.
      // Com outro turno ao lado, avisa em vez de escolher um e apagar o outro
      const same = sorted.length > 1 ? sorted.find(([a, b]) => a === b) : undefined;
      if (same) {
        ctx.addIssue({
          code: "custom",
          message: `${WEEKDAYS[Number(k)]}: um dos horários abre e fecha às ${same[0]}. Corrija ou apague esse horário. Para abrir 24 horas, deixe só ele no dia.`,
        });
        return z.NEVER;
      }
      if (sorted.length) out[k] = sorted;
    }
    // os sete dias desligados de propósito: guarda assim, porque {} quer dizer "não informado"
    return Object.keys(rec).length === 7 && !Object.keys(out).length ? CLOSED_WEEK : out;
  });

/**
 * Campo de dinheiro digitado ("12,50", "1.500") -> centavos.
 * required=false: vazio vira null. Sempre recusa texto inválido, negativo e valor absurdo.
 */
export const moneyField = ({
  required = false,
  min = 0,
  max = MAX_MONEY_CENTS,
  label = "o valor",
}: { required?: boolean; min?: number; max?: number; label?: string } = {}) =>
  z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    // .optional(): no zod 4 a chave pode faltar no FormData (campo escondido ou desabilitado);
    // o transform roda mesmo assim com undefined (vira null, ou "Informe…" quando é obrigatório)
    .optional()
    .transform((v, ctx): number | null => {
      const text = v == null ? "" : String(v).trim();
      if (!text) {
        if (required) {
          ctx.addIssue({ code: "custom", message: `Informe ${label}.` });
          return z.NEVER;
        }
        return null;
      }
      const cents = parseMoney(text);
      if (cents < min) {
        ctx.addIssue({ code: "custom", message: min > 0 ? `Informe ${label} maior que ${money(min - 1)}.` : "O valor não pode ser negativo." });
        return z.NEVER;
      }
      const wrong = typedMoneyError(text, max);
      if (wrong) {
        ctx.addIssue({ code: "custom", message: wrong });
        return z.NEVER;
      }
      return cents;
    });

/** Número inteiro digitado ("1.000", "30") — recusa decimais e texto. */
export const intField = ({ min = 0, max, label = "um número" }: { min?: number; max: number; label?: string }) =>
  z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    // .optional(): no zod 4 a chave pode faltar no FormData (campo escondido ou desabilitado);
    // o transform roda mesmo assim com undefined (vira null, ou "Informe…" quando é obrigatório)
    .optional()
    .transform((v, ctx): number | null => {
      const text = v == null ? "" : String(v).trim().replace(/\.(?=\d{3}(\D|$))/g, "");
      if (!text) return null;
      if (!/^\d+$/.test(text)) {
        ctx.addIssue({ code: "custom", message: `Informe ${label} inteiro, sem vírgula.` });
        return z.NEVER;
      }
      const n = Number(text);
      if (n < min || n > max) {
        ctx.addIssue({ code: "custom", message: `Use um valor entre ${min} e ${max.toLocaleString("pt-BR")}.` });
        return z.NEVER;
      }
      return n;
    });

/** moneyField obrigatório: sempre devolve centavos (número) */
export const requiredMoney = (opts: { min?: number; label?: string } = {}) =>
  moneyField({ ...opts, required: true }).transform((v) => v as number);
