// Tipos/utilitários compartilhados entre server actions e formulários do painel.
// (Sem "server-only": também é importado por client components.)
import type { ZodError } from "zod";

export type ActionResult = {
  ok: boolean;
  message?: string;
  errors?: Record<string, string[]>;
  /** dados extras de retorno (ex.: passo do formulário com erro) */
  data?: Record<string, string | number | boolean | null>;
};
export type ActionState = ActionResult | null;

/** Converte um ZodError em { campo: [mensagens] } */
export function zodErrors(error: ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export const invalid = (error: ZodError, message = "Confira os campos destacados."): ActionResult => ({
  ok: false,
  message,
  errors: zodErrors(error),
});

/** FormData -> objeto simples só com os valores de texto */
export function formToObject(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$ACTION")) out[k] = v;
  return out;
}

export const checked = (fd: FormData, name: string) => {
  const v = fd.get(name);
  return v === "on" || v === "true" || v === "1";
};
