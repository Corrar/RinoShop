/* Ficha do produto com a loja sem receber agora: a sacola já avisa e trava o envio, e a ficha diz o mesmo antes. */

/** O item só fica guardado para enviar depois? `goesClosed`: a loja recebe este fechada (orçamento, encomenda, hora marcada) */
export const savesForLater = (store: { acceptingOrders: boolean; closed: boolean }, { goesClosed }: { goesClosed: boolean }) =>
  !store.acceptingOrders || (store.closed && !goesClosed);

/** Segunda frase do aviso "Pedidos pausados". null = a loja está recebendo. A pausa vale mais que o horário */
export function pausedNotice(store: { acceptingOrders: boolean; pausedLabel: string | null }): string | null {
  if (store.acceptingOrders) return null;
  return store.pausedLabel ? `A loja ${store.pausedLabel}. Guarde na sacola e envie depois.` : "Guarde na sacola e envie quando a loja voltar.";
}
