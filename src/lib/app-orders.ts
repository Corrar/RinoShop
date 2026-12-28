/**
 * A loja recebe pedido pelo app? Precisa de um produto cadastrado que possa ir para a sacola (remédio
 * com receita e curso nunca vão; esgotado conta, porque volta). Sem isso ninguém junta selo nem vira
 * "quem comprou aqui".
 */
export const takesAppOrders = (items: readonly { requiresPrescription: boolean; course?: unknown }[]) => items.some((p) => !p.requiresPrescription && p.course == null);
