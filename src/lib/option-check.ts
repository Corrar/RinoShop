import { MAX_OPTION_PRICE } from "@/lib/cart";
import { money } from "@/lib/format";

const list = (v: unknown) => (Array.isArray(v) ? (v as (Record<string, unknown> | null)[]) : []);
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/**
 * Primeira opção com preço extra que o app não aceita. parseOptionGroups tira essa opção sem avisar, e a loja lia
 * "Produto atualizado" com uma escolha a menos. Grupo ou opção sem nome não é salvo de propósito (a tela avisa).
 */
export function optionPriceError(groups: unknown): string | null {
  for (const g of list(groups)) {
    if (!text(g?.name)) continue;
    for (const c of list(g?.choices)) {
      const name = text(c?.name);
      if (!c || !name) continue;
      const price = c.price;
      // a tela manda vazio quando não entende o que foi digitado
      if (typeof price !== "number" || !Number.isInteger(price) || price < 0) return `Opção “${name}”: preço extra inválido. Use o formato 12,50.`;
      if (price > MAX_OPTION_PRICE) return `Opção “${name}”: o preço extra passa de ${money(MAX_OPTION_PRICE)}.`;
    }
  }
  return null;
}
