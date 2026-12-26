import { normalize } from "./utils";

/**
 * Opções marcadas com o item escrito à mão e ainda não confirmado no "+": quem salva sem confirmar não o perde.
 * O que já existe (com outro acento ou maiúscula) só fica marcado.
 */
export function withTypedItem(value: string[], typed: string, options: { value: string; label: string }[], max: number): string[] {
  const text = typed.trim().replace(/\s+/g, " ").slice(0, 40);
  if (!text || value.length >= max) return value;
  const key = normalize(text);
  const same = options.find((o) => normalize(o.label) === key)?.value ?? value.find((v) => normalize(v) === key) ?? text;
  return value.includes(same) ? value : [...value, same];
}
