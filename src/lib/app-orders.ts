/**
 * A loja recebe pedido pelo app? Precisa de um produto cadastrado que possa ir para a sacola (remédio
 * com receita nunca vai; esgotado conta, porque volta). Sem isso ninguém junta selo nem vira
 * "quem comprou aqui".
 */
export const takesAppOrders = (items: readonly { requiresPrescription: boolean }[]) => items.some((p) => !p.requiresPrescription);
