import type { ComboItem } from "@/lib/combo";

/**
 * Separa os itens do combo que não podem mais entrar nele (produto apagado, com pergunta, sob
 * encomenda…): eles não estão em `choices`, então o editor precisa mostrar à parte para a loja
 * tirar. Ficam fora da conta de "separado sai por" e do limite de itens.
 */
export function splitCombo(value: readonly ComboItem[], choices: readonly { id: string; price: number }[]) {
  const price = new Map(choices.map((c) => [c.id, c.price]));
  const valid = value.filter((i) => price.has(i.productId));
  return {
    valid,
    lost: value.filter((i) => !price.has(i.productId)),
    /** soma dos itens comprados separados (centavos) */
    apart: valid.reduce((s, i) => s + (price.get(i.productId) ?? 0) * i.qty, 0),
  };
}
