import { MAX_OPTION_PRICE } from "@/lib/cart";
import { money } from "@/lib/format";

const list = (v: unknown) => (Array.isArray(v) ? (v as (Record<string, unknown> | null)[]) : []);
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/**
 * Primeira opção com preço extra que o app não aceita. parseOptionGroups tira essa opção sem avisar, e a loja lia
 * "Produto atualizado" com uma escolha a menos. Grupo ou opção sem nome não é salvo de propósito (a tela avisa).
 */
export function optionPriceError(groups: unknown): string | null {
  const packs = list(list(groups).find((g) => g?.role === "pack")?.choices).filter((c) => typeof c?.id === "string" && text(c?.name));
  for (const g of list(groups)) {
    if (!text(g?.name)) continue;
    for (const c of list(g?.choices)) {
      const name = text(c?.name);
      if (!c || !name) continue;
      // sabor com um preço para cada quantidade: nenhum pode faltar, senão sairia pelo valor mais barato
      if (g?.role === "flavor" && packs.length && c.by != null) {
        const by = (typeof c.by === "object" ? c.by : {}) as Record<string, unknown>;
        for (const q of packs) {
          const v = by[q!.id as string];
          if (typeof v !== "number" || !Number.isInteger(v) || v < 0) return `Opção “${name}”: preço inválido em ${text(q!.name)}. Use o formato 12,50.`;
          if (v > MAX_OPTION_PRICE) return `Opção “${name}”: o preço em ${text(q!.name)} passa de ${money(MAX_OPTION_PRICE)}.`;
        }
      }
      const price = c.price;
      // a tela manda vazio quando não entende o que foi digitado
      if (typeof price !== "number" || !Number.isInteger(price) || price < 0) return `Opção “${name}”: preço extra inválido. Use o formato 12,50.`;
      if (price > MAX_OPTION_PRICE) return `Opção “${name}”: o preço extra passa de ${money(MAX_OPTION_PRICE)}.`;
    }
  }
  return null;
}
