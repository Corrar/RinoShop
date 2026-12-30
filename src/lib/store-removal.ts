import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { OPEN_ORDER_STATUS } from "./constants";
import { cancelFutureDays } from "./courier/day";
import { deliver } from "./courier/notify";
import { pacedMailer, queuedMailer } from "./email-pace";
import { LIVE_ENROLL_STATUS } from "./enrollment";
import { notifyEnrollmentCustomer } from "./enrollment-notify";
import { closeOpenEnrollments } from "./enrollments";
import { markHashes, saveMarks, storeMarkSelect, storeWho } from "./erased-marks";
import { money } from "./format";
import { disconnectStore as disconnectGoogleCalendar, syncOrderToGoogle } from "./google-calendar-sync";
import { deactivateWalletCards, inBackground } from "./google-wallet-sync";
import { disconnectInstagram } from "./instagram/sync";
import { CLIENTS_KEEP_DAYS } from "./legal";
import { retryLockConflict } from "./lock-retry";
import { cancelOrderWhere } from "./orders";
import { notifyAdmins, notifyCourier, notifyOrderStatus } from "./push";
import { notifyQuoteCustomer } from "./quote-notify";
import { closeOpenQuotes } from "./quotes";
import { OPEN_QUOTE_STATUS } from "./quote";
import { disconnectStoreWhatsApp } from "./whatsapp/connect";

const LEFT = "A loja saiu do Vitraa.";

/**
 * Loja suspensa ou recusada que sai deixa uma marca de 12 meses, sem dado legível: quem volta com o mesmo documento,
 * WhatsApp ou e-mail espera uma pessoa (cadastro/empresa e store-verification/checks.ts). Os dados do dono entram mesmo
 * que ele tenha outra loja no ar: a marca nunca mexe em loja aprovada, só pede um olhar num cadastro novo.
 * Roda com a loja travada e antes de ela virar DELETED: vale a situação deste instante, não a que quem chamou leu.
 */
async function markIfBanned(tx: Prisma.TransactionClient, storeId: string, now: Date): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
  const s = await tx.store.findUniqueOrThrow({
    where: { id: storeId },
    select: { status: true, isTest: true, ...storeMarkSelect },
  });
  if (s.isTest || (s.status !== "SUSPENDED" && s.status !== "REJECTED")) return;
  await saveMarks(tx, markHashes("BANNED", "", storeWho(s)), now);
}

/**
 * Exclusão lógica da loja: ela some do app, do painel e das listas, mas pedidos, avaliações
 * e o livro-caixa continuam inteiros. O endereço (slug) fica livre para outra loja.
 * Primeiro a loja sai (não entra pedido novo) e os destaques dela acabam, depois os dias marcados com motoboy
 * são desmarcados e cada pedido aberto é cancelado devolvendo cupom, prêmio do cartão e estoque. Devolve os pedidos
 * cancelados: quem chama passa para finishStoreRemoval depois da resposta.
 */
export async function closeStore(store: { id: string; slug: string }, cancelReason = LEFT): Promise<string[]> {
  const now = new Date();
  const { name, refunded } = await db.$transaction(
    async (tx) => {
      await markIfBanned(tx, store.id, now);
      const { name } = await tx.store.update({
        where: { id: store.id },
        data: {
          status: "DELETED",
          deletedAt: now,
          acceptingOrders: false,
          slug: `${store.slug}-removida-${store.id.slice(-6)}`.slice(0, 120),
        },
        select: { name: true },
      });
      // cobrança aberta não vale mais. A que a loja avisou que pagou fica: o dinheiro pode ter
      // caído, e só o admin sabe (confirma e estorna, ou cancela). Vem antes dos destaques: um Pix
      // confirmado neste instante já levou o destaque para a análise, e ele não é cancelado abaixo
      await tx.transaction.updateMany({ where: { storeId: store.id, status: "PENDING", claimedAt: null }, data: { status: "CANCELLED" } });
      // pago e ainda não começou: não vai rodar, então é estornado (mesma regra do cancelar no admin)
      const refunded = await tx.transaction.updateManyAndReturn({
        where: { storeId: store.id, status: "PAID", promotion: { status: "ACTIVE", startsAt: { gt: now } } },
        data: { status: "REFUNDED" },
        select: { amount: true },
      });
      // a vaga do destaque volta para as outras lojas (mesma regra do encerrar no admin). O que está
      // em análise já foi pago: continua na fila para o admin recusar, que é o que estorna
      await tx.promotion.updateMany({ where: { storeId: store.id, status: "ACTIVE", startsAt: { lte: now }, endsAt: { gt: now } }, data: { status: "EXPIRED", endsAt: now } });
      await tx.promotion.updateMany({
        where: { storeId: store.id, OR: [{ status: "ACTIVE", startsAt: { gt: now } }, { status: "PENDING_PAYMENT" }] },
        data: { status: "CANCELLED" },
      });
      // a página de adicionais não existe mais; o cardápio guardado já tem a cópia de cada grupo
      await tx.addonGroup.deleteMany({ where: { storeId: store.id } });
      return { name, refunded };
    },
    // uma importação grande segura a trava da loja por alguns segundos
    { timeout: 20_000, maxWait: 10_000 },
  );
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
  await leaveCourierNetwork(store.id);
  return cancelOpenOrders(store.id, cancelReason);
}

/**
 * A loja sai da rede de motoboys: dias futuros desmarcados, acessos cortados, vaga e proposta encerradas, e sai a
 * ficha de entrada, que guarda o CPF de quem assinava. Contratos fechados e acertos continuam (os dois lados ainda
 * precisam deles). Nunca lança: o que falhar, a faxina diária repete. O aviso sai em finishStoreRemoval.
 */
export async function leaveCourierNetwork(storeId: string): Promise<void> {
  try {
    const mine = { where: { storeId } };
    // quase nenhuma loja usa a rede: sem travas à toa
    if (!(await db.courierDeal.count(mine)) && !(await db.courierStore.count(mine)) && !(await db.courierJob.count(mine))) return;
    await retryLockConflict(() =>
      db.$transaction(async (tx) => {
        const now = new Date();
        // a ordem das travas da rede: loja, vagas, cadastros (por id), combinados
        await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR NO KEY UPDATE`;
        await tx.courierJob.updateMany({ where: { storeId, closedAt: null }, data: { closedAt: now } });
        await tx.$queryRaw`
          SELECT 1 FROM "CourierProfile" WHERE "id" IN (SELECT "profileId" FROM "CourierDeal" WHERE "storeId" = ${storeId} AND "status" IN ('PROPOSED', 'ACCEPTED', 'DONE'))
          ORDER BY "id" FOR NO KEY UPDATE`;
        await cancelFutureDays(tx, { storeId }, "STORE", now);
        await tx.courierDeal.updateMany({ where: { storeId, status: "PROPOSED" }, data: { status: "NOT_CHOSEN", cancelledBy: "STORE" } });
        await tx.courierStore.deleteMany({ where: { storeId } });
      }),
    );
  } catch (e) {
    // sem a mensagem: a do banco pode repetir a linha
    console.error("loja fechada: rede de motoboys", storeId, (e as { code?: string })?.code ?? (e instanceof Error ? e.name : "erro"));
  }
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
 * e entregador ficam sabendo do cancelamento, o motoboy sabe que o dia caiu, os orçamentos e as matrículas em andamento são encerrados com aviso, o atendimento sai do Google Agenda e, por último, as
 * contas ligadas (Google, WhatsApp e Instagram) são desconectadas: não fica acesso guardado de
 * ex-lojista, o robô para de responder e o número serve para outra loja. A ordem importa: o aviso
 * pelo WhatsApp usa a conexão da loja. Nunca lança.
 */
export async function finishStoreRemoval(storeIds: string[], cancelledOrders: string[]): Promise<void> {
  const queue = queuedMailer(2);
  await Promise.all(cancelledOrders.flatMap((id) => [notifyOrderStatus(id, { mailer: queue }), notifyCourier(id, "CANCELLED")]));
  for (const id of cancelledOrders) await syncOrderToGoogle(id);
  for (const id of await daysLost(storeIds)) await deliver({ kind: "DAY_CANCELLED", dayId: id }).catch((e) => console.error("loja fechada: avisar motoboy", id, e instanceof Error ? e.name : "erro"));
  // um cliente por vez. O orçamento já fica encerrado e nenhuma rotina volta nele: o e-mail recusado vai de novo aqui
  const mailer = pacedMailer(2);
  for (const storeId of storeIds) {
    const quotes = await closeOpenQuotes(storeId, LEFT).catch((e) => {
      console.error("loja fechada: orçamentos abertos", storeId, e);
      return [];
    });
    for (const id of quotes) await notifyQuoteCustomer(id, mailer);
    const enrolled = await closeOpenEnrollments(storeId, LEFT).catch((e) => {
      console.error("loja fechada: matrículas em andamento", storeId, e);
      return [];
    });
    for (const id of enrolled) await notifyEnrollmentCustomer(id, mailer);
  }
  for (const id of storeIds)
    for (const disconnect of [disconnectGoogleCalendar, disconnectStoreWhatsApp, disconnectInstagram])
      await disconnect(id).catch((e) => console.error("loja fechada: desconectar", id, e));
}

/** Dias desmarcados pela saída da loja. Cada motoboy é avisado uma vez, mesmo que isto rode de novo (notify.ts) */
async function daysLost(storeIds: string[]): Promise<string[]> {
  try {
    const stores = await db.store.findMany({ where: { id: { in: storeIds }, deletedAt: { not: null }, courierDeals: { some: {} } }, select: { id: true, deletedAt: true } });
    if (!stores.length) return [];
    const days = await db.courierDay.findMany({
      where: { cancelledBy: "STORE", OR: stores.map((s) => ({ deal: { storeId: s.id }, cancelledAt: { gte: s.deletedAt! } })) },
      select: { id: true },
    });
    return days.map((d) => d.id);
  } catch (e) {
    console.error("loja fechada: dias de motoboy", e instanceof Error ? e.name : "erro");
    return [];
  }
}

/** Faxina diária: fichas de pacientes (com avaliações, consultas e relatórios) da loja que saiu há mais de CLIENTS_KEEP_DAYS */
export const purgeClosedClients = async (now = new Date()): Promise<number> =>
  (await db.storeClient.deleteMany({ where: { store: { deletedAt: { lt: new Date(now.getTime() - CLIENTS_KEEP_DAYS * 86_400_000) } } } })).count;

/** a loja que acabou de sair ainda está mandando os avisos dela: a faxina espera */
const SWEEP_AFTER_MS = 60 * 60 * 1000;

/**
 * Faxina diária: loja excluída que ainda tem pedido, orçamento ou matrícula em aberto, dia marcado com motoboy ou conta conectada (o passo depois da
 * resposta não rodou, ou um cancelamento falhou). Devolve quantas lojas precisaram.
 */
export async function sweepClosedStores(now = new Date()): Promise<number> {
  const stores = await db.store.findMany({
    where: {
      deletedAt: { lt: new Date(now.getTime() - SWEEP_AFTER_MS) },
      OR: [
        { orders: { some: { status: { in: OPEN_ORDER_STATUS } } } },
        { quotes: { some: { status: { in: OPEN_QUOTE_STATUS } } } },
        { enrollments: { some: { status: { in: LIVE_ENROLL_STATUS } } } },
        { courierEntry: { isNot: null } },
        { courierDeals: { some: { days: { some: { cancelledAt: null, doorOkAt: null, noShowAt: null, endsAt: { gt: now } } } } } },
        { googleCalendar: { isNot: null } },
        { whatsappApi: { isNot: null } },
        { instagramConnection: { isNot: null } },
      ],
    },
    select: { id: true },
  });
  for (const s of stores) {
    await leaveCourierNetwork(s.id);
    await finishStoreRemoval([s.id], await cancelOpenOrders(s.id));
  }
  return stores.length;
}
