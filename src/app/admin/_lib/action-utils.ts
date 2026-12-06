import "server-only";
import { z } from "zod";
import type { ActionState } from "@/components/admin/action-state";

export const ok = (message: string): ActionState => ({ ok: true, message });
export const fail = (message: string, errors?: Record<string, string[]>): ActionState => ({ ok: false, message, errors });

/** Converte erro do zod em ActionState com erros por campo */
export function invalid(error: z.ZodError): ActionState {
  const fieldErrors = z.flattenError(error).fieldErrors as Record<string, string[]>;
  const first = Object.values(fieldErrors).flat()[0];
  return { ok: false, message: first ?? "Confira os campos destacados.", errors: fieldErrors };
}

/** FormData -> objeto simples (último valor vence; checkboxes viram "on") */
export const formObject = (fd: FormData) => Object.fromEntries(fd.entries()) as Record<string, string>;

/** checkbox HTML: presente = true */
export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

/** inteiro opcional: "" => null */
export const optionalInt = z.preprocess(
  (v) => (v === "" || v == null ? null : Number(v)),
  z.number().int("Use um número inteiro").min(0, "Não pode ser negativo").nullable(),
);

export const idSchema = z.object({ id: z.string().min(1) });
