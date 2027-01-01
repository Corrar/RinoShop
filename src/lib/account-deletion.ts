import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { hashPassword } from "./auth";
import { dropWaiting } from "./clients/intake";
import { dropCardsOf } from "./clients/light";
import { OPEN_ORDER_STATUS } from "./constants";
import { announce } from "./courier/notify";
import { closeOffer } from "./courier/offer";
import { eraseCourier } from "./courier/purge";
import { LIVE_ENROLL_STATUS } from "./enrollment";
import { goodbyeEnrollments } from "./enrollment-notify";
import { markHashes, saveMarks } from "./erased-marks";
import { deactivateWalletCards, inBackground } from "./google-wallet-sync";
import { seatFreed } from "./lesson-pilot";
import { retryLockConflict } from "./lock-retry";
import { recalcStoreRating } from "./ratings";
import { deleteUpload } from "./storage";
import { notifyCourier } from "./push";
import { cancelOpenOrders, closeStore, finishStoreRemoval, leaveCourierNetwork } from "./store-removal";
import { closeTrack } from "./track";

/** nome que fica no histórico da loja depois que o cliente apaga a conta */
export const REMOVED_CUSTOMER = "Cliente removido";
/** nome que fica na conta de lojista apagada (a linha fica: a loja e os pedidos dela apontam para ela) */
export const ERASED_USER_NAME = "Conta excluída";
/** domínio que nunca recebe e-mail (RFC 2606): a conta apagada não entra nem recupera senha */
const ERASED_DOMAIN = "excluida.vitraa.invalid";

export const isErasedEmail = (email: string) => email.endsWith(`@${ERASED_DOMAIN}`);

export type EraseResult =
  | { ok: false; message: string }
  | {
      ok: true;
      /** pedidos feitos como cliente que ficaram sem nome, telefone e endereço */
      anonymizedOrders: string[];
      /** pedidos abertos da loja cancelados (só quando o admin força) */
      cancelledOrders: string[];
      /** lojas que estavam no ar e foram fechadas agora */
      closedStores: string[];
      /** todas as lojas da pessoa, também as que já tinham saído: as contas ligadas a elas são desconectadas */
      storeIds: string[];
      /** refresh tokens (selados) do "Entrar com a Apple", para revogar depois */
      appleTokens: string[];
      reviews: number;
      /** deleted = a linha do usuário saiu; anonymized = ficou sem dados pessoais (tinha loja) */
      mode: "deleted" | "anonymized";
    };

const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

type Bought = { storeId: string; status: string; customerPhone: string; couponId: string | null; coupon: { oncePerCustomer: boolean; userId: string | null } | null };

/** Marcas de quem comprou: de cada loja e de cada cupom de uma vez por cliente, com o que orders.ts confere. Cancelado não conta */
function buyerMarks(user: { email: string; phone: string | null }, orders: readonly Bought[]): string[] {
  const phones = { CUSTOMER: new Map<string, Set<string | null>>(), COUPON: new Map<string, Set<string | null>>() };
  const add = (kind: keyof typeof phones, id: string, phone: string) => phones[kind].set(id, (phones[kind].get(id) ?? new Set([user.phone])).add(phone));
  for (const o of orders) {
    if (o.status === "CANCELLED") continue;
    add("CUSTOMER", o.storeId, o.customerPhone);
    // cupom pessoal (indicação) some com a conta: não há o que repetir
    if (o.couponId && o.coupon?.oncePerCustomer && !o.coupon.userId) add("COUPON", o.couponId, o.customerPhone);
  }
  return (["CUSTOMER", "COUPON"] as const).flatMap((kind) => [...phones[kind]].flatMap(([id, set]) => markHashes(kind, id, { emails: [user.email], phones: [...set] })));
}

/**
 * LGPD e Play Store: apaga a conta. Serve ao próprio cliente, ao lojista e ao admin.
 *
 * - Pedidos feitos como cliente continuam no histórico da loja (relatórios, financeiro), mas
 *   sem nome, telefone, endereço, observações, respostas às perguntas do serviço nem link de
 *   acompanhamento. As respostas também saem do link da agenda (.ics), que lê o mesmo JSON.
 * - Fica por 12 meses um código embaralhado (lib/erased-marks.ts) do e-mail e do WhatsApp, por loja em que a pessoa
 *   comprou e por cupom de uma vez que usou: refazer a conta não repete o cupom. Ele não mostra o dado.
 * - Matrículas e aulas saem inteiras. As da loja que sai também: quem estava em andamento é avisado antes.
 * - Fichas de pacientes saem inteiras com a loja da profissional. Quando quem sai é o cliente, a ficha fica com a
 *   profissional (é ela quem guarda) e o pedido deixa de apontar para ela.
 * - As fichas curtas da área Clientes (StoreClient.light) saem junto, nas lojas em que a pessoa pediu: ninguém tem dever
 *   de guardar aquilo.
 * - Favoritas, avaliações, cartões fidelidade, aparelhos de aviso, logins com Google/Apple
 *   e links de senha vão embora.
 * - Motoboy da rede: dias futuros desmarcados (a loja é avisada), cadastro, foto e CPF apagados. Contrato fechado
 *   fica cifrado até o prazo dele, para o outro lado (lib/courier/purge.ts).
 * - Quem tem (ou teve) loja: a loja é fechada (exclusão lógica, como faz o admin), perde
 *   CNPJ/CPF, razão social, chave Pix, contatos e endereço, e a conta fica anonimizada e desativada.
 *   A linha não é apagada porque os pedidos da loja apontam para ela (caixa e histórico).
 *
 * `endpoint`: o aparelho em que a pessoa está, quando é ela mesma que apaga (ver os avisos sem conta, abaixo).
 *
 * Recusa: conta de admin, pedido em andamento como cliente e, a não ser que
 * `cancelStoreOrders` (admin), pedido em andamento na loja.
 */
export async function eraseAccount(userId: string, opts: { cancelStoreOrders?: boolean; endpoint?: string } = {}): Promise<EraseResult> {
  const row = await db.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      email: true,
      phone: true,
      stores: { select: { id: true, slug: true, status: true } },
      oauthAccounts: { where: { provider: "APPLE", refreshToken: { not: null } }, select: { refreshToken: true } },
    },
  });
  if (!row) return { ok: false, message: "Conta não encontrada." };
  if (row.role === "ADMIN") return { ok: false, message: "Conta de administrador não pode ser excluída. Mude o papel dela antes." };

  const mineOpen = { where: { userId, channel: "APP", status: { in: OPEN_ORDER_STATUS } } } as const;
  const stillOpen = (open: number) => ({
    ok: false as const,
    message: `Há ${plural(open, "um pedido", "pedidos")} em andamento feito${open === 1 ? "" : "s"} por esta conta. A loja ainda precisa do endereço e do telefone: espere concluir e tente de novo.`,
  });
  const open = await db.order.count(mineOpen);
  if (open > 0) return stillOpen(open);
  const live = row.stores.filter((s) => s.status !== "DELETED");
  if (live.length && !opts.cancelStoreOrders) {
    const storeOpen = await db.order.count({ where: { storeId: { in: live.map((s) => s.id) }, channel: "APP", status: { in: OPEN_ORDER_STATUS } } });
    if (storeOpen > 0) {
      return {
        ok: false,
        message: `Sua loja tem ${plural(storeOpen, "um pedido", "pedidos")} em andamento. Conclua ou cancele no painel e tente de novo.`,
      };
    }
  }

  // a loja sai do ar primeiro (não entra pedido novo enquanto a conta é apagada)
  const cancelledOrders: string[] = [];
  for (const s of live) cancelledOrders.push(...(await closeStore(s)));
  // loja que já tinha saído pode ter ficado com pedido aberto (o cancelamento falhou na hora)
  for (const s of row.stores)
    if (s.status === "DELETED") {
      await leaveCourierNetwork(s.id);
      cancelledOrders.push(...(await cancelOpenOrders(s.id)));
    }
  // o entregador fica sabendo já: abaixo a equipe é apagada e o pedido perde quem o levava
  await Promise.all(cancelledOrders.map((id) => notifyCourier(id, "CANCELLED")));

  const storeIds = row.stores.map((s) => s.id);
  const reviewed = await db.review.findMany({ where: { userId }, select: { storeId: true, photoUrl: true } });
  // conta sem loja some de vez; com loja, a linha fica sem nenhum dado pessoal
  const unusable = storeIds.length ? await hashPassword(randomUUID()) : "";

  // lido antes: as matrículas da loja somem junto com a conta, e o aviso sai depois
  const goodbye = await goodbyeEnrollments(storeIds);
  // cartões na Carteira do Google ficam inativos antes de os cartões sumirem do banco (nunca lança)
  await deactivateWalletCards({ userId });
  const erased = await retryLockConflict(() => db.$transaction(async (tx) => {
    // a conta primeiro: um pedido que está entrando agora termina antes e é contado aqui, e nenhum outro entra depois
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    const late = await tx.order.count(mineOpen);
    if (late > 0) return { late };
    // depois a rede de motoboys: a ordem das travas dela vem antes da equipe e dos pedidos
    const { dayIds } = await eraseCourier(tx, userId, new Date());
    const orders = await tx.order.findMany({
      where: { userId },
      select: { id: true, storeId: true, status: true, customerPhone: true, couponId: true, coupon: { select: { oncePerCustomer: true, userId: true } } },
    });
    const ids = orders.map((o) => o.id);
    // antes de os pedidos perderem a conta e o WhatsApp
    await saveMarks(tx, buyerMarks(row, orders));

    // "avise-me quando voltar" e o lembrete da sacola não guardam a conta, só o aparelho: saem os dos aparelhos que
    // esta conta já usou para algum aviso. Antes de apagar as linhas que dizem quais são
    const mine = { select: { endpoint: true } };
    const devices = [
      ...(await tx.pushSubscription.findMany({ where: { userId }, ...mine })),
      ...(await tx.orderWatch.findMany({ where: { orderId: { in: ids } }, ...mine })),
      ...(await tx.quoteWatch.findMany({ where: { quote: { userId } }, ...mine })),
      ...(await tx.enrollmentWatch.findMany({ where: { enrollment: { userId } }, ...mine })),
      ...(opts.endpoint ? [{ endpoint: opts.endpoint }] : []),
    ].map((d) => d.endpoint);
    if (devices.length) {
      await tx.stockAlert.deleteMany({ where: { endpoint: { in: devices } } });
      await tx.cartReminder.deleteMany({ where: { endpoint: { in: devices } } });
    }

    if (ids.length) {
      await tx.orderWatch.deleteMany({ where: { orderId: { in: ids } } });
      await tx.orderItem.updateMany({ where: { orderId: { in: ids } }, data: { note: "" } });
      await tx.orderHandoff.updateMany({ where: { orderId: { in: ids } }, data: { code: null, leftWith: null } });
      await tx.deliveryFail.updateMany({ where: { orderId: { in: ids } }, data: { note: null } });
      // a cópia dos itens no pedido também leva as observações e as respostas em texto livre
      // às perguntas do serviço (ex.: alergia); é dela que saem o quadro, o histórico e o .ics
      await tx.$executeRaw`
        UPDATE "Order" SET "items" = COALESCE((SELECT jsonb_agg(e - 'note' - 'answers') FROM jsonb_array_elements("items") e), '[]'::jsonb)
        WHERE "userId" = ${userId} AND jsonb_typeof("items") = 'array'`;
      await tx.order.updateMany({
        where: { id: { in: ids } },
        data: {
          userId: null,
          // a ficha é da profissional e fica com ela; o pedido deixa de dizer de quem é
          clientId: null,
          customerName: REMOVED_CUSTOMER,
          customerPhone: "",
          whatsappTo: null,
          address: "",
          neighborhood: "",
          reference: "",
          tokenHash: null,
          idemKey: null,
        },
      });
      // depois dos pedidos: uma ficha que estava sendo criada agora a partir de um deles já aparece aqui
      await dropCardsOf(tx, orders);
      // respostas de saúde que a agenda ainda não sabia de quem eram
      await dropWaiting(tx, [...new Set(orders.map((o) => o.storeId))], ids);
      // o motivo que a loja escreveu pode ter o nome da pessoa. O do cliente é um texto fixo, e fica
      await tx.order.updateMany({ where: { id: { in: ids }, cancelledBy: "STORE" }, data: { cancelReason: null } });
    }

    // indicação: cupons pessoais e o link dela somem (a conta de lojista só fica sem dados, não é apagada)
    await tx.coupon.deleteMany({ where: { userId } });
    await tx.referral.deleteMany({ where: { friendId: userId } });
    await tx.referralLink.deleteMany({ where: { userId } });

    // pedidos de orçamento: saem inteiros, com as fotos (não são venda, não há o que guardar)
    await tx.quote.deleteMany({ where: { userId } });
    // matrículas e experimentais também, com as aulas marcadas: a vaga abre para quem está na espera
    const seats = await tx.enrollment.findMany({ where: { userId, kind: "ENROLL", classId: { not: null }, status: { in: LIVE_ENROLL_STATUS } }, distinct: ["classId"], select: { classId: true } });
    await tx.enrollment.deleteMany({ where: { userId } });

    // equipe de loja: perde o acesso e o nome sai do histórico das entregas.
    // a pessoa é travada antes dos pedidos, na ordem de quem entrega um pedido a ela (assignCourier)
    const staff = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "StoreStaff" WHERE "userId" = ${userId} ORDER BY "id" FOR UPDATE`;
    await tx.order.updateMany({ where: { courier: { userId }, status: { in: ["NEW", "ACCEPTED", "READY"] } }, data: { courierId: null } });
    await closeTrack(tx, { staffId: { in: staff.map((s) => s.id) } });
    // as dele como entregador e a sobra dos pedidos que fez (tem o ponto do endereço)
    await closeOffer(tx, { OR: [{ staffId: { in: staff.map((s) => s.id) } }, { orderId: { in: ids } }] });
    await tx.storeStaff.updateMany({ where: { userId }, data: { userId: null, name: "Pessoa da equipe", removedAt: new Date() } });

    if (!storeIds.length) {
      // favoritos, avaliações, sessões de recuperação e aparelhos de aviso caem em cascata
      await tx.user.delete({ where: { id: userId } });
    } else {
      await tx.store.updateMany({
        where: { id: { in: storeIds } },
        data: {
          legalName: null,
          document: null,
          // a chave Pix costuma ser o CPF, o telefone ou o e-mail do dono; a agenda tem o nome de quem atende
          pixKey: null,
          booking: {},
          phone: null,
          whatsapp: null,
          email: null,
          instagram: null,
          facebook: null,
          tiktok: null,
          youtube: null,
          website: null,
          address: "",
          latitude: null,
          longitude: null,
          calendarToken: null,
          reviewCode: null,
          proName: null,
          councilId: null,
          acceptingOrders: false,
        },
      });
      // cada pedido pago por Pix guarda uma cópia da chave
      await tx.order.updateMany({ where: { storeId: { in: storeIds }, pixKey: { not: null } }, data: { pixKey: null } });
      // o parecer da verificação cita nome, documento e contatos do dono
      await tx.storeVerification.deleteMany({ where: { storeId: { in: storeIds } } });
      // o recado de um bloqueio ou de um horário fixo pode ter o nome de um cliente
      await tx.agendaBlock.deleteMany({ where: { storeId: { in: storeIds } } });
      await tx.agendaWeekly.deleteMany({ where: { storeId: { in: storeIds } } });
      // quem se matriculou na escola (nome, telefone, responsável) e quem dava as aulas
      await tx.enrollment.deleteMany({ where: { storeId: { in: storeIds } } });
      await tx.courseClass.updateMany({ where: { storeId: { in: storeIds } }, data: { teacher: "" } });
      // fichas de pacientes, com as consultas, avaliações, planos e relatórios (saem em cascata), e as curtas da área Clientes
      await tx.storeClient.deleteMany({ where: { storeId: { in: storeIds } } });
      // garagem: cada veículo guarda o nome e o WhatsApp de quem negocia
      await tx.vehicle.deleteMany({ where: { storeId: { in: storeIds } } });
      await tx.addonGroup.deleteMany({ where: { storeId: { in: storeIds } } });
      // caixa: o que o dono anotou é texto livre e pode ter nome de gente
      await tx.storeCashEntry.deleteMany({ where: { storeId: { in: storeIds } } });
      // a equipe da loja (nomes e convites) sai junto
      await tx.storeStaff.deleteMany({ where: { storeId: { in: storeIds } } });
      await tx.favorite.deleteMany({ where: { userId } });
      await tx.courierEntry.deleteMany({ where: { userId } });
      await tx.riderBike.deleteMany({ where: { userId } });
      await tx.savedAddress.deleteMany({ where: { userId } });
      await tx.review.deleteMany({ where: { userId } });
      await tx.loyaltyCard.deleteMany({ where: { userId } });
      await tx.pushSubscription.deleteMany({ where: { userId } });
      await tx.authToken.deleteMany({ where: { userId } });
      await tx.oAuthAccount.deleteMany({ where: { userId } });
      await tx.searchLog.updateMany({ where: { userId }, data: { userId: null } });
      await tx.user.update({
        where: { id: userId },
        data: {
          name: ERASED_USER_NAME,
          email: `${userId}@${ERASED_DOMAIN}`,
          phone: null,
          passwordHash: unusable,
          passwordSet: false,
          active: false,
          sessionVersion: { increment: 1 },
        },
      });
    }
    for (const storeId of new Set(reviewed.map((r) => r.storeId))) await recalcStoreRating(tx, storeId);
    return { late: 0, ids, dayIds, classIds: seats.map((e) => e.classId as string) };
  }));
  if (erased.late) {
    // a loja dela já saiu do ar: quem depende dela é avisado mesmo com a conta esperando o pedido
    if (storeIds.length) inBackground(() => finishStoreRemoval(storeIds, cancelledOrders));
    return stillOpen(erased.late);
  }
  const { ids: anonymizedOrders = [], dayIds = [], classIds = [] } = erased;
  if (storeIds.length) inBackground(goodbye);
  if (classIds.length) inBackground(async () => void (await Promise.all(classIds.map((id) => seatFreed(id)))));
  // a loja fica sabendo que o motoboy combinado saiu
  for (const dayId of dayIds) announce({ kind: "DAY_CANCELLED", dayId });
  // fotos das avaliações: os arquivos saem junto com elas
  for (const r of reviewed) if (r.photoUrl) await deleteUpload(r.photoUrl);

  return {
    ok: true,
    anonymizedOrders,
    cancelledOrders,
    closedStores: live.map((s) => s.id),
    storeIds,
    appleTokens: row.oauthAccounts.map((a) => a.refreshToken).filter((t): t is string => !!t),
    reviews: reviewed.length,
    mode: storeIds.length ? "anonymized" : "deleted",
  };
}
