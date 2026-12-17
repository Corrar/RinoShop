import "server-only";
import { db } from "./db";
import { OPEN_ORDER_STATUS } from "./constants";
import { cancelOrderWhere } from "./orders";
import { deactivateWalletCards, inBackground } from "./google-wallet-sync";

/**
 * Exclusão lógica da loja: ela some do app, do painel e das listas, mas pedidos, avaliações
 * e o livro-caixa continuam inteiros. O endereço (slug) fica livre para outra loja.
 * Primeiro a loja sai (não entra pedido novo), depois cada pedido aberto é cancelado
 * devolvendo cupom, prêmio do cartão e estoque. Devolve os pedidos cancelados: quem chama
 * avisa o cliente e tira da agenda do Google depois da resposta.
 */
export async function closeStore(store: { id: string; slug: string }, cancelReason = "A loja saiu do Vitraa."): Promise<string[]> {
  await db.store.update({
    where: { id: store.id },
    data: {
      status: "DELETED",
      deletedAt: new Date(),
      acceptingOrders: false,
      slug: `${store.slug}-removida-${store.id.slice(-6)}`.slice(0, 120),
    },
  });
  // cartões da loja na Carteira do Google ficam inativos (em segundo plano)
  inBackground(() => deactivateWalletCards({ storeId: store.id }));
  const open = await db.order.findMany({ where: { storeId: store.id, status: { in: OPEN_ORDER_STATUS } }, select: { id: true } });
  const cancelled: string[] = [];
  for (const o of open)
    if (await cancelOrderWhere({ id: o.id, status: { in: OPEN_ORDER_STATUS } }, { cancelledBy: "STORE", cancelReason })) cancelled.push(o.id);
  return cancelled;
}
