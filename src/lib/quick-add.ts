import type { StoreKind } from "./verticals";

/**
 * O "+" do cardápio: produto simples vai direto para a sacola (1 unidade), sem abrir a ficha.
 * Com adicionais, perguntas, sabor a dizer, medida (kg, metro), receita ou em loja de serviço, a ficha abre para escolher.
 * "full" = todas as unidades do estoque já estão na sacola.
 */
export type QuickAdd = "add" | "open" | "full" | "none";

export function quickAdd(
  p: { available: boolean; requiresPrescription: boolean; options: readonly unknown[]; questions: readonly unknown[]; asks?: readonly unknown[]; measure?: unknown; stock: number | null },
  ctx: { storeKind: StoreKind; inCart: number },
): QuickAdd {
  if (!p.available) return "none";
  if (p.requiresPrescription || p.options.length || p.questions.length || p.asks?.length || p.measure || ctx.storeKind === "service") return "open";
  if (p.stock != null && ctx.inCart >= p.stock) return "full";
  return "add";
}
