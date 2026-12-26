/** O que está na tela do produto: estoque digitado ("" = sem controle) e prazo de encomenda (null = pronta entrega) */
export type StockChoice = { typed: string; lead: number | null };

const sells = ({ typed, lead }: StockChoice) => Boolean(lead) || typed.trim() === "" || Number(typed) > 0;

/**
 * Chave "À venda" depois que a loja mexe no estoque ou no modo de venda. O produto que saiu de venda
 * porque o estoque zerou volta quando chega estoque novo. Só a passagem de "sem" para "com" estoque mexe
 * na chave: se a loja desligar na mão, continuar digitando não liga de novo.
 */
export function availableAfterStock(saved: { available: boolean; stock: number | null }, before: StockChoice, after: StockChoice, current: boolean): boolean {
  // à venda, ou fora de venda por escolha da loja (ainda tinha estoque): fica como está
  if (saved.available || saved.stock !== 0) return current;
  return sells(before) === sells(after) ? current : sells(after);
}

/**
 * "À venda" ao salvar. Se a loja não mexeu na chave, vale o que está no banco agora: com a tela aberta, um
 * pedido pode ter esgotado o item, um cancelamento devolvido, ou a equipe marcado Esgotado. `next` é o estoque
 * que está sendo gravado (sem ele, a loja não mexeu no estoque).
 */
export function availableNow(
  { chosen, opened }: { chosen: boolean; opened: boolean | null },
  now: { available: boolean; stock: number | null },
  next: { stock: number | null } = now,
): boolean {
  if (next.stock === 0) return false;
  // estava esgotado pelo estoque e chegou mais: vale a chave, que a tela já ligou
  if (now.stock === 0) return chosen;
  return chosen === opened ? now.available : chosen;
}
