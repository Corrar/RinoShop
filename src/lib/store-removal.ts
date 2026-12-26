import "server-only";
import { db } from "./db";
import { OPEN_ORDER_STATUS } from "./constants";
import { pacedMailer } from "./email-pace";
import { money } from "./format";
import { disconnectStore as disconnectGoogleCalendar, syncOrderToGoogle } from "./google-calendar-sync";
import { deactivateWalletCards, inBackground } from "./google-wallet-sync";
import { disconnectInstagram } from "./instagram/sync";
import { cancelOrderWhere } from "./orders";
import { notifyAdmins, notifyCourier, notifyOrderStatus } from "./push";
import { notifyQuoteCustomer } from "./quote-notify";
import { closeOpenQuotes } from "./quotes";
import { OPEN_QUOTE_STATUS } from "./quote";
import { disconnectStoreWhatsApp } from "./whatsapp/connect";

const LEFT = "A loja saiu do Vitraa.";

/**
 * Exclusão lógica da loja: ela some do app, do painel e das listas, mas pedidos, avaliações
 * e o livro-caixa continuam inteiros. O endereço (slug) fica livre para outra loja.
 * Primeiro a loja sai (não entra pedido novo) e os destaques dela acabam, depois cada pedido
 * aberto é cancelado devolvendo cupom, prêmio do cartão e estoque. Devolve os pedidos
 * cancelados: quem chama passa para finishStoreRemoval depois da resposta.
 */
export async function closeStore(store: { id: string; slug: string }, cancelReason = LEFT): Promise<string[]> {
  const now = new Date();
  const [{ name }, , refunded] = await db.$transaction([
    db.store.update({
      where: { id: store.id },
      data: {
        status: "DELETED",
        deletedAt: now,
        acceptingOrders: false,
        slug: `${store.slug}-removida-${store.id.slice(-6)}`.slice(0, 120),
      },
      select: { name: true },
    }),
    // cobrança aberta não vale mais. A que a loja avisou que pagou fica: o dinheiro pode ter
    // caído, e só o admin sabe (confirma e estorna, ou cancela). Vem antes dos destaques: um Pix
    // confirmado neste instante já levou o destaque para a análise, e ele não é cancelado abaixo
    db.transaction.updateMany({ where: { storeId: store.id, status: "PENDING", claimedAt: null }, data: { status: "CANCELLED" } }),
    // pago e ainda não começou: não vai rodar, então é estornado (mesma regra do cancelar no admin)
    db.transaction.updateManyAndReturn({
      where: { storeId: store.id, status: "PAID", promotion: { status: "ACTIVE", startsAt: { gt: now } } },
      data: { status: "REFUNDED" },
      select: { amount: true },
    }),
    // a vaga do destaque volta para as outras lojas (mesma regra do encerrar no admin). O que está
    // em análise já foi pago: continua na fila para o admin recusar, que é o que estorna
    db.promotion.updateMany({ where: { storeId: store.id, status: "ACTIVE", startsAt: { lte: now }, endsAt: { gt: now } }, data: { status: "EXPIRED", endsAt: now } }),
    db.promotion.updateMany({
      where: { storeId: store.id, OR: [{ status: "ACTIVE", startsAt: { gt: now } }, { status: "PENDING_PAYMENT" }] },
      data: { status: "CANCELLED" },
    }),
  ]);
  // o estorno só acerta o caixa: o Pix é devolvido à mão, e a loja pode ter saído sem o admin (conta excluída pelo dono)
  const due = refunded.reduce((sum, t) => sum + t.amount, 0);
  if (due > 0)
    inBackground(() =>
      notifyAdmins(
        {
          title: `Devolva ${money(due)} para ${name}`,
          body: "A loja saiu do Vitraa com destaque pago que ainda não tinha começado. No Financeiro o pagamento já está como estornado: falta devolver o Pix pelo banco.",
          url: `/admin/lojas/${store.id}`,
          tag: `refund-${store.id}`,
        },
        "Aviso automático do Vitraa.",
      ),
    );
  // cartões da loja na Carteira do Google ficam inativos (em segundo plano)
  inBackground(() => deactivateWalletCards({ storeId: store.id }));
  return cancelOpenOrders(store.id, cancelReason);
}

/**
 * Cancela os pedidos abertos de uma loja que saiu. Nunca lança: a loja já está fechada e não dá
 * para repetir a exclusão, então um pedido com problema não pode esconder os que já foram
 * cancelados (o cliente ficaria sem aviso). O que sobrar, a faxina diária tenta de novo.
 */
export async function cancelOpenOrders(storeId: string, cancelReason = LEFT): Promise<string[]> {
  const cancelled: string[] = [];
  try {
    const open = await db.order.findMany({ where: { storeId, status: { in: OPEN_ORDER_STATUS } }, select: { id: true } });
    for (const { id } of open) {
      const cancel = () => cancelOrderWhere({ id, status: { in: OPEN_ORDER_STATUS } }, { cancelledBy: "STORE", cancelReason });
      try {
        // uma segunda tentativa: falhar aqui costuma ser trava do banco, e a primeira foi desfeita inteira
        if (await cancel().catch(cancel)) cancelled.push(id);
      } catch (e) {
        console.error("loja fechada: cancelar pedido", id, e);
      }
    }
  } catch (e) {
    console.error("loja fechada: pedidos abertos", storeId, e);
  }
  return cancelled;
}

/**
 * O que vai para fora do banco quando a loja sai (depois da resposta, ou na faxina diária): cliente
 * e entregador ficam sabendo do cancelamento, os orçamentos abertos são encerrados com aviso, o atendimento sai do Google Agenda e, por último, as
 * contas ligadas (Google, WhatsApp e Instagram) são desconectadas: não fica acesso guardado de
 * ex-lojista, o robô para de responder e o número serve para outra loja. A ordem importa: o aviso
 * pelo WhatsApp usa a conexão da loja. Nunca lança.
 */
export async function finishStoreRemoval(storeIds: string[], cancelledOrders: string[]): Promise<void> {
  await Promise.all(cancelledOrders.flatMap((id) => [notifyOrderStatus(id), notifyCourier(id, "CANCELLED")]));
  for (const id of cancelledOrders) await syncOrderToGoogle(id);
  // um cliente por vez. O orçamento já fica encerrado e nenhuma rotina volta nele: o e-mail recusado vai de novo aqui
  const mailer = pacedMailer(2);
  for (const storeId of storeIds) {
    const quotes = await closeOpenQuotes(storeId, LEFT).catch((e) => {
      console.error("loja fechada: orçamentos abertos", storeId, e);
      return [];
    });
    for (const id of quotes) await notifyQuoteCustomer(id, mailer);
  }
  for (const id of storeIds)
    for (const disconnect of [disconnectGoogleCalendar, disconnectStoreWhatsApp, disconnectInstagram])
      await disconnect(id).catch((e) => console.error("loja fechada: desconectar", id, e));
}

/** a loja que acabou de sair ainda está mandando os avisos dela: a faxina espera */
const SWEEP_AFTER_MS = 60 * 60 * 1000;

/**
 * Faxina diária: loja excluída que ainda tem pedido ou orçamento aberto, ou conta conectada (o passo depois da
 * resposta não rodou, ou um cancelamento falhou). Devolve quantas lojas precisaram.
 */
export async function sweepClosedStores(now = new Date()): Promise<number> {
  const stores = await db.store.findMany({
    where: {
      deletedAt: { lt: new Date(now.getTime() - SWEEP_AFTER_MS) },
      OR: [
        { orders: { some: { status: { in: OPEN_ORDER_STATUS } } } },
        { quotes: { some: { status: { in: OPEN_QUOTE_STATUS } } } },
        { googleCalendar: { isNot: null } },
        { whatsappApi: { isNot: null } },
        { instagramConnection: { isNot: null } },
      ],
    },
    select: { id: true },
  });
  for (const s of stores) await finishStoreRemoval([s.id], await cancelOpenOrders(s.id));
  return stores.length;
}
