/**
 * Remédio de venda sob prescrição: não é vendido pelo app (RDC 44/2009 e política da Play).
 * A ficha mostra o preço e manda falar com a farmácia pelo WhatsApp; o servidor recusa o
 * pedido mesmo que o item chegue (lib/orders.ts).
 */
export function rxOrderable(p: { requiresPrescription: boolean }, storeTakesOrders: boolean) {
  return storeTakesOrders && !p.requiresPrescription;
}

export function rxContactText(productName: string, storeName: string) {
  return `Olá, ${storeName}! Vi no Vitraa o ${productName}. Tenho a receita: vocês têm? Qual o valor?`;
}
