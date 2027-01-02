import "server-only";
import { isTimedSlot, orderSlotDateText, orderSlotText, slotDay } from "./preferred-slot";
import { isScheduled, reminderOpen, SCHEDULE_PREP_MIN, slotLead } from "./scheduled-order";
import { storeClosedMessage } from "./orders";
import { etaText } from "./made-to-order";
import { DEFAULT_ZONE, storeZone, type StoreZone } from "./store-zone";
import { isPushEndpoint } from "./push-endpoint";
import webpush, { WebPushError } from "web-push";
import { after } from "next/server";
import { db } from "./db";
import { discreetSelect, discreetStore } from "./discreet-store";
import { ORDER_WAIT_ALERT_MIN, orderNumber } from "./constants";
import { isPayWay, payChangeText } from "./door-payment-text";
import { orderToken, readOrderItems } from "./orders";
import { orderTotalText } from "./price-type";
import { orderPixView } from "./order-pix";
import { weighedText } from "./weigh-order";
import { siteUrl } from "./site";
import { STAFF_GRACE_H, activeStaff, workingStaff } from "./store-team";
import { loyaltyRules, progressText, rewardLabel } from "./loyalty";
import { getRewardProduct, loyaltyStoreSelect } from "./loyalty-server";
import { elapsedText, money } from "./format";
import { buttonEmail, emailEnabled, sendEmail } from "./email";
import { newOrderItemText, newOrderItemsText, orderPanelUrl } from "./order-details";
import { memoryRateLimit, rateLimit, resetRateLimit } from "./rate-limit";
import { askText, type AskReason } from "./handoff-text";
import { failText, type FailReason } from "./delivery-fail-text";
import { sendOrderStatusWhatsApp } from "./whatsapp/status";
import { emailOrderStatus, markUndelivered } from "./order-status-email";
import { touchReach } from "./order-touch";
import { storeKindOf, type StoreKind } from "./verticals";

/**
 * Notificação push (Web Push) para o celular do lojista, mesmo com a tela bloqueada.
 * As chaves VAPID vêm de VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY ou, sem elas, são geradas
 * uma única vez e guardadas no banco: nada para configurar no deploy.
 */

type Keys = { publicKey: string; privateKey: string };
let cached: Keys | null = null;

async function vapidKeys(): Promise<Keys> {
  if (cached) return cached;
  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPub && envPriv) return (cached = { publicKey: envPub, privateKey: envPriv });

  const found = await db.appSecret.findUnique({ where: { id: "vapid" } });
  if (found) return (cached = JSON.parse(found.value) as Keys);
  const fresh = webpush.generateVAPIDKeys();
  // corrida entre duas instâncias, ou dois avisos juntos: quem gravar primeiro vence, os outros leem a gravada.
  // Não é upsert: o do Prisma lê antes de gravar e, na corrida, um dos dois caía com P2002 e o aviso se perdia
  await db.appSecret.createMany({ data: [{ id: "vapid", value: JSON.stringify(fresh) }], skipDuplicates: true });
  const saved = await db.appSecret.findUniqueOrThrow({ where: { id: "vapid" } });
  return (cached = JSON.parse(saved.value) as Keys);
}

/** Chave pública que o navegador usa para se inscrever */
export async function pushPublicKey(): Promise<string | null> {
  try {
    return (await vapidKeys()).publicKey;
  } catch (e) {
    console.error("push: chaves", e);
    return null;
  }
}

/** O serviço de push exige um contato https: ou mailto: (localhost em http não serve) */
function vapidSubject() {
  const explicit = process.env.VAPID_SUBJECT?.trim();
  if (explicit) return explicit;
  const site = siteUrl();
  if (site.startsWith("https://")) return site;
  const render = process.env.RENDER_EXTERNAL_URL?.trim();
  return render?.startsWith("https://") ? render : "https://pederino.onrender.com";
}

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  /** some como aviso comum (não fica fixo na tela como o de pedido novo) */
  quiet?: boolean;
  /** aviso de rotina (lembrete semanal): vibra pouco e não toca de novo ao substituir */
  calm?: boolean;
};
export type PushTarget = { id: string; endpoint: string; p256dh: string; auth: string };
type Target = PushTarget;
/** Pedido: urgente e vale 30 min. Aviso de rotina (lembrete semanal): normal e vale mais. */
export type DeliveryOptions = { ttl?: number; urgency?: "low" | "normal" | "high" };

/** um serviço de push que não responde não pode prender quem chamou (cron, pedido) */
const SEND_TIMEOUT_MS = 10_000;

/**
 * Entrega a mensagem em cada aparelho; devolve quantos receberam, os que venceram e quantos
 * falharam por outro motivo (serviço fora do ar, rede): esses podem dar certo numa nova tentativa.
 */
export async function deliverPush(targets: Target[], payload: PushPayload, opts: DeliveryOptions = {}) {
  const keys = await vapidKeys();
  const subject = vapidSubject();
  const body = JSON.stringify(payload);
  let sent = 0;
  let errors = 0;
  const dead: string[] = [];
  await Promise.all(
    targets.map(async (s) => {
      // inscrição gravada antes da lista de serviços: não envia e descarta
      if (!isPushEndpoint(s.endpoint)) {
        dead.push(s.id);
        return;
      }
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
          TTL: opts.ttl ?? 60 * 30,
          urgency: opts.urgency ?? "high",
          timeout: SEND_TIMEOUT_MS,
          topic: payload.tag?.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined,
        });
        sent++;
      } catch (e) {
        // 404/410: o aparelho cancelou ou a inscrição venceu
        if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) dead.push(s.id);
        else {
          errors++;
          console.error("push: envio", e instanceof WebPushError ? `${e.statusCode} ${e.body}` : e);
        }
      }
    }),
  );
  return { sent, dead, errors };
}

/** Envia para todos os aparelhos do usuário; remove inscrições que expiraram */
export async function sendPushToUser(userId: string, payload: PushPayload, opts?: DeliveryOptions) {
  const subs = await db.pushSubscription.findMany({ where: { userId } });
  if (!subs.length) return { sent: 0, removed: 0, errors: 0 };
  const { sent, dead, errors } = await deliverPush(subs, payload, opts);
  // faxina das inscrições depois da entrega: se falhar, o aviso já chegou e quem chamou não
  // deve achar que deu errado (o lembrete semanal tentaria de novo e mandaria duas vezes)
  try {
    if (dead.length) await db.pushSubscription.deleteMany({ where: { id: { in: dead } } });
    if (sent) await db.pushSubscription.updateMany({ where: { userId, id: { notIn: dead } }, data: { lastUsedAt: new Date() } });
  } catch (e) {
    console.error("push: inscrições", e);
  }
  return { sent, removed: dead.length, errors };
}

/**
 * Aviso de pedido para quem cuida dos pedidos da loja: o dono e os atendentes da equipe. O atendente
 * não abre o painel do dono: o link dele vai para a página da equipe.
 */
export async function sendPushToDesk(storeId: string, payload: PushPayload, opts?: DeliveryOptions) {
  const s = await db.store.findUnique({
    where: { id: storeId },
    select: { ownerId: true, slug: true, staff: { where: { role: "ATTENDANT", userId: { not: null }, ...activeStaff() }, select: { userId: true } } },
  });
  if (!s) return { sent: 0, errors: 0 };
  const url = payload.url?.replace(/^\/painel\/pedidos/, `/equipe/${s.slug}`);
  const all = await Promise.all([
    sendPushToUser(s.ownerId, payload, opts),
    ...s.staff.map((m) => sendPushToUser(m.userId!, { ...payload, url }, opts).catch(() => ({ sent: 0, errors: 1 }))),
  ]);
  return { sent: all.reduce((n, r) => n + r.sent, 0), errors: all.reduce((n, r) => n + r.errors, 0) };
}

/**
 * Avisa o entregador: entrega nova para ele, ou a que estava com ele foi cancelada. Antes de a loja
 * aceitar, o pedido não aparece para ele, e nada é avisado. Com o acesso já acabado, não recebe entrega
 * nova; o cancelamento da que ficou na mão ele ainda recebe, por STAFF_GRACE_H. Nunca lança.
 */
export async function notifyCourier(orderId: string, kind: "ASSIGNED" | "CANCELLED" | "PACKED") {
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: { number: true, address: true, status: true, acceptedAt: true, store: { select: { name: true } }, courier: { select: { userId: true, removedAt: true, endsAt: true } }, offer: { select: { packedAt: true } } },
    });
    const c = o?.courier;
    if (!c?.userId || c.removedAt || !o?.acceptedAt || (kind === "CANCELLED") !== (o.status === "CANCELLED")) return;
    // saiu ou a loja desfez enquanto o aviso ia
    if (kind === "PACKED" && (o.status !== "ACCEPTED" || !o.offer?.packedAt)) return;
    // aqui não serve workingStaff: ele pede um pedido aberto, e este acabou de ser cancelado
    const grace = kind === "CANCELLED" ? STAFF_GRACE_H * 3_600_000 : 0;
    if (c.endsAt && c.endsAt.getTime() + grace <= Date.now()) return;
    await sendPushToUser(c.userId, {
      title: kind === "ASSIGNED" ? `Pedido novo ${orderNumber(o.number)} · ${o.store.name}` : kind === "PACKED" ? `Pronto para buscar ${orderNumber(o.number)} · ${o.store.name}` : `Entrega ${orderNumber(o.number)} cancelada · ${o.store.name}`,
      body: kind === "ASSIGNED" ? `${o.address}\nToque para ver.` : kind === "PACKED" ? "A loja avisou que o pedido está pronto." : "Não precisa mais entregar este pedido.",
      // a página do app junta todas as lojas dele, e abre mesmo com a loja fora do Vitraa
      url: `/motoboy/entregas${kind === "CANCELLED" ? "" : `?pedido=${orderId}`}`,
      tag: `rinoshop-entrega-${orderId}`,
      quiet: true,
    });
  } catch (e) {
    console.error("push: entregador", e);
  }
}

/** O entregador está sem o código do cliente: avisa o dono e os atendentes para confirmarem. Nunca lança. */
export async function notifyDeskToConfirm(orderId: string) {
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: { number: true, storeId: true, status: true, courier: { select: { name: true } }, handoff: { select: { askReason: true, leftWith: true } } },
    });
    if (o?.status !== "READY" || !o.handoff?.askReason) return;
    await sendPushToDesk(o.storeId, {
      title: `Confirme a entrega ${orderNumber(o.number)}`,
      body: askText(o.courier?.name ?? "O entregador", o.handoff.askReason as AskReason, o.handoff.leftWith),
      url: `/painel/pedidos?pedido=${orderId}`,
      tag: `rinoshop-confirmar-${orderId}`,
    });
  } catch (e) {
    console.error("push: confirmar entrega", e);
  }
}

/** O cliente mudou a forma na porta: a loja sabe na hora. Sem nome nem telefone dele. Nunca lança */
export async function notifyPaymentChanged(orderId: string) {
  try {
    const o = await db.order.findUnique({ where: { id: orderId }, select: { number: true, storeId: true, payment: true, payFrom: true } });
    if (!o || !isPayWay(o.payment) || !isPayWay(o.payFrom)) return;
    await sendPushToDesk(o.storeId, {
      title: "Pagamento mudou",
      body: `${orderNumber(o.number)}: ${payChangeText(o.payFrom, o.payment)}.${o.payment === "PIX" ? " Confira se caiu." : ""}`,
      url: `/painel/pedidos?pedido=${orderId}`,
      tag: `rinoshop-pagamento-${orderId}`,
    });
  } catch (e) {
    console.error("push: pagamento mudou", e);
  }
}

/** Quem entrega chegou para buscar: avisa a loja. Nunca lança. */
export async function notifyAtStore(orderId: string) {
  try {
    const o = await db.order.findUnique({ where: { id: orderId }, select: { number: true, storeId: true, status: true, courier: { select: { name: true } }, offer: { select: { arrivedAt: true } } } });
    if (o?.status !== "ACCEPTED" || !o.courier || !o.offer?.arrivedAt) return;
    await sendPushToDesk(o.storeId, { title: `${o.courier.name} chegou para buscar`, body: `Pedido ${orderNumber(o.number)}. Toque para ver.`, url: `/painel/pedidos?pedido=${orderId}`, tag: `rinoshop-chegou-${orderId}` });
  } catch (e) {
    console.error("push: chegou na loja", e);
  }
}

/** Quem ia entregar disse que não pode: avisa a loja para escolher outra pessoa. Nunca lança. */
export async function notifyRefused(orderId: string) {
  try {
    const o = await db.order.findUnique({ where: { id: orderId }, select: { number: true, storeId: true, status: true, courierId: true, offer: { select: { staffId: true, refusedAt: true } } } });
    // a loja já escolheu outra pessoa, ou o pedido acabou
    if (!o?.offer?.refusedAt || o.courierId || (o.status !== "ACCEPTED" && o.status !== "READY")) return;
    const who = await db.storeStaff.findUnique({ where: { id: o.offer.staffId }, select: { name: true } });
    await sendPushToDesk(o.storeId, {
      title: `Escolha quem leva o pedido ${orderNumber(o.number)}`,
      body: `${who?.name ?? "O entregador"} não pode levar este pedido.`,
      url: `/painel/pedidos?pedido=${orderId}`,
      tag: `rinoshop-sem-entregador-${orderId}`,
    });
  } catch (e) {
    console.error("push: não pode levar", e);
  }
}

const failSelect = { reason: true, note: true, tries: true, answer: true } as const;

/** Quem entrega disse que levou o dinheiro: a loja confere. Sem o valor na tela bloqueada. Nunca lança */
export async function notifyCashSaid(dropId: string) {
  try {
    const d = await db.cashDrop.findFirst({ where: { id: dropId, answeredAt: null }, select: { staff: { select: { storeId: true, name: true } } } });
    if (d) await sendPushToDesk(d.staff.storeId, { title: "Confira o dinheiro das entregas", body: `${d.staff.name} marcou que entregou o dinheiro à loja. Confira e responda.`, url: "/painel/pedidos#dinheiro", tag: `rinoshop-dinheiro-${dropId}` });
  } catch (e) {
    console.error("push: dinheiro das entregas", e);
  }
}

/** A loja respondeu, ou marcou direto que recebeu. Nunca lança */
export async function notifyCashAnswer(dropId: string) {
  try {
    const d = await db.cashDrop.findFirst({ where: { id: dropId, answeredAt: { not: null } }, select: { okAt: true, staff: { select: { userId: true, store: { select: { name: true } } } } } });
    if (!d?.staff.userId) return;
    await sendPushToUser(d.staff.userId, {
      title: d.okAt ? "Dinheiro conferido" : "A loja contou outro valor",
      body: d.okAt ? `${d.staff.store.name} confirmou que recebeu o dinheiro.` : `Fale com ${d.staff.store.name} e confira juntos.`,
      url: "/motoboy/dinheiro",
      tag: `rinoshop-dinheiro-${dropId}`,
      quiet: Boolean(d.okAt),
    });
  } catch (e) {
    console.error("push: resposta do dinheiro", e);
  }
}

/** Quem entrega não conseguiu: a loja decide o que fazer, e o cliente sabe se pode ajudar. Nunca lança */
export async function notifyFailed(orderId: string) {
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: { number: true, storeId: true, status: true, idemKey: true, store: { select: { name: true } }, courier: { select: { name: true } }, fail: { select: failSelect }, watches: { select: { id: true, endpoint: true, p256dh: true, auth: true } } },
    });
    // a loja já respondeu, ou o pedido andou
    if (o?.status !== "READY" || !o.fail || o.fail.answer) return;
    const reason = o.fail.reason as FailReason;
    await sendPushToDesk(o.storeId, {
      title: `Entrega ${orderNumber(o.number)}: responda ao entregador`,
      body: failText(o.courier?.name ?? "O entregador", { ...o.fail, reason }),
      url: `/painel/pedidos?pedido=${orderId}`,
      tag: `rinoshop-nao-entregue-${orderId}`,
    });
    if ((reason !== "NO_ANSWER" && reason !== "ADDRESS") || !o.watches.length) return;
    const token = o.idemKey ? orderToken(o.idemKey) : null;
    const { dead } = await deliverPush(o.watches, {
      title: reason === "ADDRESS" ? "Quem entrega não achou o endereço" : "Quem entrega não conseguiu falar com você",
      body: `Atenda o telefone ou fale com a loja.\nPedido ${orderNumber(o.number)} · ${o.store.name}`,
      url: `/pedido/${orderId}${token ? `?t=${encodeURIComponent(token)}` : ""}`,
      tag: `order-${orderId}`,
    });
    if (dead.length) await db.orderWatch.deleteMany({ where: { id: { in: dead } } });
  } catch (e) {
    console.error("push: não conseguiu entregar", e);
  }
}

/** A loja respondeu a quem não conseguiu entregar. Nunca lança */
export async function notifyFailAnswer(orderId: string) {
  try {
    const o = await db.order.findFirst({ where: { id: orderId, status: "READY", courier: workingStaff() }, select: { number: true, store: { select: { name: true } }, courier: { select: { userId: true } }, fail: { select: failSelect } } });
    const answer = o?.fail?.answer;
    if (!o?.courier?.userId || (answer !== "RETRY" && answer !== "RETURN")) return;
    await sendPushToUser(o.courier.userId, {
      title: answer === "RETRY" ? `Tente entregar de novo ${orderNumber(o.number)}` : `Volte com o pedido ${orderNumber(o.number)}`,
      body: `${o.store.name} respondeu. Toque para ver.`,
      url: `/motoboy/entregas?pedido=${orderId}`,
      tag: `rinoshop-entrega-${orderId}`,
      quiet: true,
    });
  } catch (e) {
    console.error("push: resposta da loja", e);
  }
}

/** "Estou chegando": avisa os aparelhos do cliente que pediram aviso. Só push, uma vez por entrega (quem chama garante). Nunca lança. */
export async function notifyArriving(orderId: string) {
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: { number: true, status: true, idemKey: true, store: { select: { name: true } }, handoff: { select: { code: true } }, track: { select: { arrivingAt: true } }, watches: { select: { id: true, endpoint: true, p256dh: true, auth: true } } },
    });
    if (o?.status !== "READY" || !o.track?.arrivingAt || !o.watches.length) return;
    const token = o.idemKey ? orderToken(o.idemKey) : null;
    const about = `Pedido ${orderNumber(o.number)} · ${o.store.name}`;
    const { dead } = await deliverPush(o.watches, {
      title: "Quem entrega está chegando",
      // toma o lugar do aviso "saiu para entrega": leva o código de novo
      body: o.handoff?.code ? `Código de entrega: ${o.handoff.code}. Diga só com o pedido na mão.\n${about}` : about,
      url: `/pedido/${orderId}${token ? `?t=${encodeURIComponent(token)}` : ""}`,
      tag: `order-${orderId}`,
      quiet: true,
    });
    if (dead.length) await db.orderWatch.deleteMany({ where: { id: { in: dead } } });
  } catch (e) {
    console.error("push: chegando", e);
  }
}

/** Texto do aviso ao cliente para cada status (null = não avisa). Sem artigo antes do nome da loja: "na Mercado São José" soaria errado */
export function orderStatusPush(o: {
  status: string;
  mode: string | null;
  storeName: string;
  /** tipo da loja: "Bom apetite" só para comida, e serviço não é "retirado" */
  kind?: StoreKind;
  etaMinutes: number | null;
  /** encomenda: prazo em dias (null = pronta entrega) */
  leadTimeDays?: number | null;
  /** dia e hora combinados (agendado ou atendimento marcado): "amanhã, às 18:30" */
  scheduledWhen?: string | null;
  acceptedAt?: Date | null;
  /** fuso da cidade da loja */
  tz?: StoreZone;
  cancelledBy: string | null;
  cancelReason: string | null;
  /** texto do cartão fidelidade quando este pedido deu selo */
  loyalty?: string | null;
  /** por kg ou medida, já pesado: "2,15 kg, total R$ 218,50" (vai no aviso de Pronto) */
  weighed?: string | null;
  /** o Pix pelo app esperava a pesagem e agora já dá para pagar */
  pixOpen?: boolean;
  /** a loja corrigiu o peso de um pedido que já estava pronto */
  corrected?: boolean;
}): { title: string; body: string } | null {
  if (o.status === "READY" && o.weighed) {
    const pix = o.pixOpen ? " O Pix já pode ser pago na tela do pedido." : "";
    if (o.corrected) return { title: "A loja corrigiu o valor do seu pedido", body: `${o.weighed}. ${o.storeName} conferiu a quantidade de novo.${pix}` };
    const msg = orderStatusPush({ ...o, weighed: null });
    return msg && { title: msg.title === "Seu pedido está pronto" ? "Seu pedido ficou pronto" : msg.title, body: `${o.weighed}. ${msg.body}${pix}` };
  }
  const delivery = o.mode === "DELIVERY";
  // serviço: as mesmas palavras da página do pedido (ninguém "entrega" nem "retira" um atendimento)
  const service = o.kind === "service";
  switch (o.status) {
    case "ACCEPTED": {
      if (o.leadTimeDays) {
        const eta = etaText(o.acceptedAt, o.etaMinutes, o.tz);
        return {
          title: `${o.storeName} confirmou sua encomenda`,
          body: `A loja já está preparando.${eta ? ` Previsão: ${eta}.` : ""} Avisamos quando ficar pronta.`,
        };
      }
      if (o.scheduledWhen)
        return {
          title: `${o.storeName} confirmou seu pedido agendado`,
          body: `Combinado para ${o.scheduledWhen}. Avisamos quando ${service ? (delivery ? "o profissional estiver a caminho" : "for a sua vez") : delivery ? "sair para entrega" : "ficar pronto"}.`,
        };
      if (service)
        return {
          title: `${o.storeName} confirmou seu pedido`,
          body: `${o.etaMinutes ? `Previsão: cerca de ${o.etaMinutes} min. ` : ""}Avisamos quando ${delivery ? "o profissional estiver a caminho" : "for a sua vez"}.`,
        };
      return {
        title: `${o.storeName} aceitou seu pedido`,
        body: o.etaMinutes ? `Já está sendo preparado. Previsão: cerca de ${o.etaMinutes} min.` : "Já está sendo preparado.",
      };
    }
    case "READY":
      if (o.leadTimeDays)
        return delivery
          ? { title: "Sua encomenda saiu para entrega", body: `${o.storeName} já mandou a sua encomenda. Fique de olho na porta!` }
          : { title: "Sua encomenda está pronta", body: `${o.storeName}: já pode retirar.` };
      if (service)
        return delivery
          ? { title: "Profissional a caminho", body: `${o.storeName} está indo até você.` }
          : { title: "Pronto para atender você", body: `${o.storeName} está à sua espera.` };
      return delivery
        ? { title: "Seu pedido saiu para entrega", body: `${o.storeName} já mandou o seu pedido. Fique de olho na porta!` }
        : { title: "Seu pedido está pronto", body: `${o.storeName}: já pode retirar.` };
    case "COMPLETED":
      return {
        title: service ? "Atendimento concluído" : delivery ? "Pedido entregue" : "Pedido retirado",
        body: o.loyalty ? `+1 selo no cartão fidelidade. ${o.loyalty}.` : `${o.kind === "food" ? "Bom apetite! " : ""}${o.storeName} quer saber como foi.`,
      };
    case "CANCELLED":
      if (o.cancelledBy === "CUSTOMER") return null;
      return { title: `${o.storeName} cancelou o pedido`, body: o.cancelReason || "Toque para ver os detalhes." };
    default:
      return null;
  }
}

/** Farmácia e saúde: a tela bloqueada é vista por outras pessoas, então o aviso não diz a loja, o motivo nem o que é */
export function discreetStatusPush(o: { status: string; mode: string | null; service: boolean; /** hora marcada */ visit: boolean; corrected: boolean }): { title: string; body: string } {
  const delivery = o.mode === "DELIVERY";
  const it = o.visit ? { name: "Sua consulta foi", end: "a" } : { name: "Seu pedido foi", end: "o" };
  const ready = o.service ? (delivery ? "O profissional está a caminho." : "Já é a sua vez.") : delivery ? "Seu pedido saiu para entrega." : "Seu pedido está pronto.";
  const body = o.corrected
    ? "O valor do seu pedido mudou."
    : o.status === "READY"
      ? ready
      : o.status === "CANCELLED"
        ? `${it.name} cancelad${it.end}. Toque para ver.`
        : `${it.name} ${o.status === "COMPLETED" ? "concluíd" : "confirmad"}${it.end}.`;
  return { title: "Vitraa", body };
}

/**
 * Pedido mudou de status: avisa os aparelhos do cliente que pediram aviso e o WhatsApp da loja ligada. Não chegou
 * por nenhum dos dois: vai para o e-mail da conta (as mudanças que valem um e-mail, em order-reach.ts).
 * O link leva o segredo do acompanhamento (refeito a partir da chave do pedido),
 * então funciona mesmo para quem pediu sem conta. Pedido encerrado apaga as inscrições (menos as que
 * esperam o "Hora de voltar", que lib/return-reminder.ts apaga).
 * `corrected`: o status é o mesmo, a loja só corrigiu o peso.
 */
export async function notifyOrderStatus(orderId: string, { corrected = false, mailer = sendEmail } = {}) {
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        number: true,
        status: true,
        mode: true,
        idemKey: true,
        etaMinutes: true,
        leadTimeDays: true,
        preferredSlot: true,
        slotMinutes: true,
        professionalName: true,
        acceptedAt: true,
        readyAt: true,
        cancelledBy: true,
        cancelReason: true,
        userId: true,
        storeId: true,
        clientId: true,
        completedAt: true,
        loyaltyStamped: true,
        items: true,
        total: true,
        deliveryCharged: true,
        pixKey: true,
        pixClaimedAt: true,
        paidAt: true,
        store: {
          select: { city: true, state: true, ...discreetSelect, ...loyaltyStoreSelect },
        },
        watches: { select: { id: true, endpoint: true, p256dh: true, auth: true } },
        lines: { select: { product: { select: { returnDays: true } } } },
        handoff: { select: { code: true } },
      },
    });
    if (!o) return;
    // o selo deste pedido grava lastStampAt = completedAt: assim sabemos que ele contou
    let loyalty: string | null = null;
    if (o.status === "COMPLETED" && o.loyaltyStamped && o.userId && o.completedAt) {
      const card = await db.loyaltyCard.findUnique({
        where: { storeId_userId: { storeId: o.storeId, userId: o.userId } },
        select: { stamps: true, rewards: true, lastStampAt: true },
      });
      if (card?.lastStampAt?.getTime() === o.completedAt.getTime()) {
        const rules = loyaltyRules(o.store);
        const product = rules.rewardType === "PRODUCT" ? await getRewardProduct(o.storeId, rules.rewardProductId) : null;
        loyalty = progressText(card, rules, rewardLabel(rules, product, money));
      }
    }
    const tz = storeZone(o.store.state);
    const kind = storeKindOf({ categorySlug: o.store.category?.slug, offersServices: o.store.offersServices });
    const items = readOrderItems(o.items);
    const weighed = weighedText({ ...o, items });
    // mudou de novo enquanto o aviso saía (cancelado, concluído): a correção já não interessa
    if (corrected && (o.status !== "READY" || !weighed)) return;
    const msg = orderStatusPush({
      ...o,
      tz,
      storeName: o.store.name,
      kind,
      loyalty,
      scheduledWhen: isTimedSlot(o.preferredSlot) ? orderSlotText({ ...o, tz }) : null,
      weighed,
      pixOpen: weighed !== null && orderPixView({ ...o, items })?.state === "PAY",
      corrected,
    });
    if (msg) {
      const token = o.idemKey ? orderToken(o.idemKey) : null;
      const url = `/pedido/${o.id}${token ? `?t=${encodeURIComponent(token)}` : ""}`;
      // WhatsApp da loja conectada (só dentro da janela grátis de 24 h; não depende do push)
      const talked = await sendOrderStatusWhatsApp(o.id, msg);
      const discreet = discreetStore(o.store);
      const shown = discreet ? discreetStatusPush({ status: o.status, mode: o.mode, service: kind === "service", visit: kind === "service" && isTimedSlot(o.preferredSlot), corrected }) : msg;
      const { sent, dead } = o.watches.length
        ? await deliverPush(o.watches, {
            ...shown,
            // só no aparelho de quem comprou, e serve mesmo sem internet na porta. No WhatsApp não vai: a conversa é da loja
            body: o.status === "READY" && o.handoff?.code ? `Código de entrega: ${o.handoff.code}. Diga só com o pedido na mão.\n${shown.body}` : shown.body,
            url,
            tag: `order-${o.id}`,
            quiet: true,
          })
        : { sent: 0, dead: [] };
      if (dead.length) await db.orderWatch.deleteMany({ where: { id: { in: dead } } });
      const mailed = talked || sent ? null : await emailOrderStatus({ ...o, storeName: o.store.name, hasCode: Boolean(o.handoff?.code), discreet }, discreet ? { title: shown.body.replace(/ Toque para ver\.$/, "").replace(/\.$/, ""), body: "Abra o pedido para ver os detalhes." } : msg, url, { corrected, mailer });
      // havia aparelho inscrito e o push não chegou (serviço fora do ar): o painel passa a dizer o e-mail, ou que ninguém avisou
      const lost = o.watches.length > 0 && !talked && !sent;
      if (lost && o.status === "READY" && !corrected) await markUndelivered(o);
      if (mailed !== null || dead.length || lost) await touchReach({ id: o.id });
    }
    // quem tem ficha também espera: a data de voltar é a que a profissional marca nela
    const waits = o.status === "COMPLETED" && (o.clientId !== null || o.lines.some((l) => l.product?.returnDays));
    if ((o.status === "COMPLETED" && !waits) || o.status === "CANCELLED") await db.orderWatch.deleteMany({ where: { orderId: o.id } });
  } catch (e) {
    console.error("push: status do pedido", e);
  }
}

/** Aviso que não chegou a nenhum aparelho da loja: vai por e-mail para o dono */
export async function emailStoreOwner(
  store: { name: string; owner: { email: string | null; active: boolean } },
  m: { title: string; intro: string; button: string; url: string; key: string },
): Promise<boolean> {
  if (!store.owner.active || !store.owner.email) return false;
  const mail = buttonEmail({
    eyebrow: store.name,
    title: m.title,
    intro: m.intro,
    button: m.button,
    url: `${siteUrl()}${m.url}`,
    outro: "Dica: ligue os avisos no início do painel para saber na hora, mesmo com a tela apagada.",
  });
  return sendEmail(store.owner.email, `${m.title} · ${store.name}`.replace(/\s+/g, " ").slice(0, 150), mail.html, mail.text, m.key);
}

/**
 * Cliente cancelou: encerra as inscrições de acompanhamento do pedido (o cliente não recebe
 * aviso do próprio cancelamento) e avisa o dono da loja, que pode estar com o aviso de
 * pedido novo fixo na tela. Tag própria: não esconde o aviso de outro pedido novo. Nunca lança.
 */
export async function notifyCustomerCancelled(orderId: string) {
  await notifyOrderStatus(orderId);
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: {
        number: true,
        status: true,
        cancelledBy: true,
        customerName: true,
        acceptedAt: true,
        preferredSlot: true,
        slotMinutes: true,
        professionalName: true,
        storeId: true,
        store: { select: { state: true, ...discreetSelect, owner: { select: { email: true, active: true } } } },
      },
    });
    if (!o || o.status !== "CANCELLED" || o.cancelledBy !== "CUSTOMER") return;
    const booked = Boolean(o.slotMinutes) && isTimedSlot(o.preferredSlot);
    const free = (when: string) => `O horário de ${when} ficou livre.`;
    const title = booked ? `Horário ${orderNumber(o.number)} cancelado pelo cliente` : `Pedido ${orderNumber(o.number)} cancelado pelo cliente`;
    const discreet = discreetStore(o.store);
    const when = { preferredSlot: o.preferredSlot, professionalName: discreet ? null : o.professionalName, tz: storeZone(o.store.state) };
    const left = discreet ? "" : `${o.customerName} desistiu. `;
    const push = await sendPushToDesk(o.storeId, {
      title: discreet ? title : `${title} · ${o.store.name}`,
      body: booked ? `${left}${free(orderSlotText(when))}` : discreet ? "Não precisa aceitar." : `${o.customerName} desistiu do pedido. Não precisa aceitar.`,
      url: "/painel/pedidos",
      tag: "rinoshop-order-cancel",
    });
    // atendimento já confirmado: sem aparelho inscrito, a loja ficaria esperando quem não vem
    if (booked && o.acceptedAt && push.sent === 0)
      await emailStoreOwner(o.store, { title, intro: `${left}${free(orderSlotDateText(when))}`, url: "/painel/pedidos", button: "Abrir o painel", key: `desistiu-${orderId}` });
  } catch (e) {
    console.error("push: pedido cancelado pelo cliente", e);
  }
}

/** no máximo este tanto de e-mails de pedido novo por loja por hora */
const ORDER_EMAILS_PER_HOUR = 20;
/** por quanto tempo o reenvio do mesmo pedido (conexão ruim, toque repetido) não manda outro e-mail */
const ORDER_EMAIL_ONCE_SEC = 7 * 86_400;

/**
 * E-mail de pedido novo para o dono, quando o aviso não chegou a nenhum aparelho da loja. Um por pedido.
 * Leva só o primeiro nome do cliente; telefone e endereço ficam no painel. Em loja de saúde e farmácia, nem isso:
 * o assunto e o texto já dizem dia e hora, e o resto fica no painel.
 */
async function emailNewOrder(
  orderId: string,
  o: {
    title: string;
    storeId: string;
    storeName: string;
    ownerEmail: string;
    customerName: string;
    modeText: string;
    totalText: string;
    /** "Agendado para sábado, 26/12, às 10:00" */
    when: string | null;
    preorder: boolean;
    /** horário marcado que entrou confirmado sozinho */
    confirmed: boolean;
    items: Parameters<typeof newOrderItemsText>[0];
    discreet: boolean;
  },
) {
  if (!emailEnabled()) return;
  // antes do limite da loja: o pedido repetido não gasta os e-mails dos outros
  const once = `order-email-once:${orderId}`;
  if (!(await rateLimit(once, 1, ORDER_EMAIL_ONCE_SEC)).ok) return;
  if (!(await rateLimit(`order-email:${o.storeId}`, ORDER_EMAILS_PER_HOUR, 3600)).ok) return;
  const name = o.customerName.trim().split(/\s+/)[0] || "Um cliente";
  const mail = buttonEmail({
    eyebrow: o.storeName,
    title: o.title,
    intro: o.discreet
      ? `${o.when ? `${o.when}. ` : ""}${o.confirmed ? "Já está confirmado. " : ""}Os detalhes estão no painel.`
      : `${name} ${o.confirmed ? "marcou um horário" : "fez um pedido"}${o.modeText}. ${o.when ? `${o.when}. ` : ""}${o.confirmed ? "Já está confirmado. " : ""}${o.preorder ? "É uma encomenda: abra e confirme o prazo. " : ""}Total: ${o.totalText}.`,
    ...(o.items.length && !o.discreet ? { list: { title: "Itens do pedido", items: o.items.map((i) => ({ text: newOrderItemText(i) })) } } : {}),
    button: "Abrir o pedido",
    url: `${siteUrl()}${orderPanelUrl(orderId)}`,
    outro: "Dica: ligue os avisos no início do painel para saber de cada pedido novo na hora, mesmo com a tela apagada.",
  });
  const subject = `${o.title} · ${o.storeName}`.replace(/\s+/g, " ").slice(0, 150);
  // não saiu: o reenvio do pedido pode tentar de novo
  if (!(await sendEmail(o.ownerEmail, subject, mail.html, mail.text, `pedido-${orderId}`))) await resetRateLimit(once);
}

/** Pedido novo: avisa a loja, por push ou, se ele não chegou a ninguém, por e-mail (erro de envio não afeta o pedido) */
export async function notifyNewOrder(orderId: string) {
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: {
        number: true,
        status: true,
        total: true,
        items: true,
        mode: true,
        customerName: true,
        leadTimeDays: true,
        preferredSlot: true,
        slotMinutes: true,
        professionalName: true,
        storeId: true,
        store: {
          select: { state: true, ...discreetSelect, owner: { select: { email: true, active: true } } },
        },
      },
    });
    if (!o) return;
    const service = storeKindOf({ categorySlug: o.store.category?.slug, offersServices: o.store.offersServices }) === "service";
    const mode = o.mode === "DELIVERY" ? (service ? "No endereço" : "Entrega") : o.mode === "PICKUP" ? (service ? "No local" : "Retirada") : "Pedido";
    const items = readOrderItems(o.items);
    // os itens vão no aviso: a loja já sabe o que preparar antes de abrir o app
    const what = newOrderItemsText(items);
    // a tela bloqueada e a caixa de e-mail outros leem: loja de saúde e farmácia recebem só o número, o dia e a hora
    const discreet = discreetStore(o.store);
    const slot = discreet ? { preferredSlot: o.preferredSlot } : o;
    // vazio = o cliente não escolheu dia
    const when = orderSlotText({ ...slot, tz: storeZone(o.store.state) });
    const scheduled = isScheduled(o);
    // a loja confirma sozinha os horários: não há o que aceitar
    const confirmed = o.status === "ACCEPTED" && Boolean(o.slotMinutes);
    const title = `${o.leadTimeDays ? "Encomenda nova" : confirmed ? "Horário marcado" : scheduled ? "Pedido agendado" : "Pedido novo"} ${orderNumber(o.number)}`;
    const push = await sendPushToDesk(o.storeId, {
      title: discreet ? title : `${title} · ${o.store.name}`,
      body: discreet ? `${when ? `${scheduled ? "Para" : slotLead(o)} ${when}\n` : ""}Toque para ver.` : `${when ? `${scheduled ? "Para" : slotLead(o)} ${when}\n` : ""}${o.customerName} · ${mode} · ${orderTotalText({ total: o.total, items }, true)}${what ? `\n${what}` : ""}\n${o.leadTimeDays ? "Toque para confirmar o prazo." : confirmed ? "Já está confirmado. Toque para ver." : "Toque para ver e aceitar."}`,
      url: orderPanelUrl(orderId),
      // o confirmado não troca de lugar com um pedido que ainda espera o aceite, nem fica fixo na tela
      ...(confirmed ? { tag: `marcou-${orderId}`, quiet: true } : { tag: "rinoshop-order" }),
    }).catch((e) => {
      console.error("push: pedido novo", e);
      return { sent: 0 };
    });
    if (push.sent === 0 && o.store.owner.active && o.store.owner.email) {
      const place = o.mode === "DELIVERY" ? (service ? " para atendimento no endereço" : " para entrega") : o.mode === "PICKUP" ? (service ? " para atendimento no local" : " para retirada") : "";
      await emailNewOrder(orderId, {
        title,
        storeId: o.storeId,
        storeName: o.store.name,
        ownerEmail: o.store.owner.email,
        customerName: o.customerName,
        modeText: place,
        totalText: orderTotalText({ total: o.total, items }),
        when: when ? `${slotLead(o)} ${orderSlotDateText(slot)}` : null,
        preorder: Boolean(o.leadTimeDays),
        confirmed,
        items,
        discreet,
      });
    }
  } catch (e) {
    console.error("push: pedido novo", e);
  }
}

/** Cliente avisou que pagou o Pix do pedido: o dono da loja confere no banco e confirma no painel */
export async function notifyPixClaimed(orderId: string) {
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: { number: true, customerName: true, storeId: true, store: { select: discreetSelect } },
    });
    if (!o) return;
    const discreet = discreetStore(o.store);
    await sendPushToDesk(o.storeId, {
      title: `Cliente avisou que pagou${discreet ? "" : ` · ${o.store.name}`}`,
      body: `Pedido ${orderNumber(o.number)}${o.customerName && !discreet ? ` (${o.customerName})` : ""}: confira o Pix no app do banco e confirme no Vitraa.`,
      url: orderPanelUrl(orderId),
      tag: `rinoshop-pix-${orderId}`,
    });
  } catch (e) {
    console.error("push: pix avisado", e);
  }
}

/**
 * Pedido agendado já aceito que chegou na hora de preparar: lembra a loja uma vez. A marca é a mesma
 * do pedido parado; uma marca de antes do aceite não conta. Sem aparelho inscrito, vai por e-mail.
 * `retry`: se nada saiu, desfaz a marca e lança, para a fila ou a próxima consulta da tela tentar de novo.
 */
export async function remindScheduledDue(orderId: string, now: Date, { retry = false } = {}): Promise<boolean> {
  const o = await db.order.findUnique({
    where: { id: orderId },
    select: {
      number: true,
      customerName: true,
      status: true,
      acceptedAt: true,
      storeRemindedAt: true,
      preferredSlot: true,
      slotMinutes: true,
      items: true,
      storeId: true,
      store: { select: { state: true, ...discreetSelect, owner: { select: { email: true } } } },
    },
  });
  const tz = storeZone(o?.store.state);
  if (!o || o.status !== "ACCEPTED" || !reminderOpen({ ...o, tz }, now)) return false;
  const claimed = await db.order.updateMany({
    where: { id: orderId, status: "ACCEPTED", OR: [{ storeRemindedAt: null }, { storeRemindedAt: { lt: db.order.fields.acceptedAt } }] },
    data: { storeRemindedAt: now },
  });
  if (claimed.count === 0) return false;
  try {
    const what = newOrderItemsText(readOrderItems(o.items));
    const discreet = discreetStore(o.store);
    const slot = discreet ? { preferredSlot: o.preferredSlot } : o;
    const when = orderSlotText({ ...slot, tz }, now);
    const title = `Hora de preparar o pedido ${orderNumber(o.number)}`;
    const push = await sendPushToDesk(o.storeId, {
      title: discreet ? title : `${title} · ${o.store.name}`,
      body: discreet ? `Agendado para ${when}` : `${o.customerName} · agendado para ${when}${what ? `\n${what}` : ""}`,
      url: orderPanelUrl(orderId),
      // um por pedido: dois agendados para a mesma hora não podem se substituir na tela do celular
      tag: `hora-${orderId}`,
    });
    if (push.sent === 0 && o.store.owner.email) {
      const mail = buttonEmail({
        eyebrow: o.store.name,
        title,
        intro: `${discreet ? "Pedido agendado" : `${o.customerName} agendou este pedido`} para ${orderSlotDateText(slot)}. Abra o painel para ver os itens e começar a preparar.`,
        button: "Abrir pedidos",
        url: `${siteUrl()}/painel/pedidos`,
        outro: "Dica: ative os avisos no celular em Painel → Pedidos para ser lembrado por lá.",
      });
      const mailed = await sendEmail(o.store.owner.email, title, mail.html, mail.text, `hora-${orderId}`);
      if (!mailed && retry && (push.errors > 0 || emailEnabled())) throw new Error("lembrete de pedido agendado: nenhum aviso saiu");
    }
  } catch (e) {
    if (retry) await db.order.updateMany({ where: { id: orderId, storeRemindedAt: now }, data: { storeRemindedAt: o.storeRemindedAt } });
    throw e;
  }
  return true;
}

/** "Pedido #0007 esperando há 10 h 5 min": o tempo se lê como na tela do cliente */
export const waitingTitle = (number: number | null, mins: number) => `Pedido ${orderNumber(number)} esperando há ${elapsedText(mins)}`;

/**
 * Pedido parado sem aceite há ORDER_WAIT_ALERT_MIN minutos: lembra o dono da loja uma vez
 * (push e, sem aparelho inscrito, e-mail). A marca é gravada antes do envio, então duas
 * consultas ao mesmo tempo não mandam dois lembretes; se nada saiu, ela é desfeita e a próxima
 * consulta tenta de novo. Devolve true se lembrou agora.
 */
export async function remindStoreIfWaiting(orderId: string, now = new Date()): Promise<boolean> {
  let claimedHere = false;
  /** no remarcado, updatedAt diz desde quando o cliente espera: marcar e desmarcar não pode zerar isso */
  let movedSince: { updatedAt?: Date } = {};
  try {
    const cutoff = new Date(now.getTime() - ORDER_WAIT_ALERT_MIN * 60_000);
    if (await remindScheduledDue(orderId, now, { retry: true })) return true;
    // encomenda feita com a loja fechada: não lembra de madrugada; o lembrete vale quando ela abrir
    const shop = await db.order.findUnique({ where: { id: orderId }, select: { slotMoves: true, updatedAt: true, store: { select: { openingHours: true, state: true } } } });
    if (!shop || storeClosedMessage(shop.store.openingHours, now, storeZone(shop.store.state))) return false;
    // 1 ms a mais: o bastante para as telas notarem que o pedido mudou
    if (shop.slotMoves) movedSince = { updatedAt: new Date(shop.updatedAt.getTime() + 1) };
    const claimed = await db.order.updateMany({
      // horário remarcado volta a esperar o aceite: conta da troca, não de quando o pedido nasceu
      where: { id: orderId, status: "NEW", storeRemindedAt: null, slotMoves: shop.slotMoves, createdAt: { lte: cutoff }, ...(shop.slotMoves ? { updatedAt: { lte: cutoff } } : {}) },
      data: { storeRemindedAt: now, ...movedSince },
    });
    if (claimed.count === 0) return false;
    claimedHere = true;
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: {
        number: true,
        customerName: true,
        createdAt: true,
        storeId: true,
        store: { select: { ...discreetSelect, owner: { select: { email: true } } } },
      },
    });
    if (!o) return false;
    const discreet = discreetStore(o.store);
    const since = shop.slotMoves ? shop.updatedAt : o.createdAt;
    const mins = Math.max(ORDER_WAIT_ALERT_MIN, Math.round((now.getTime() - since.getTime()) / 60_000));
    const n = orderNumber(o.number);
    const title = waitingTitle(o.number, mins);
    const body = `${discreet ? "O cliente" : o.customerName} ainda aguarda a loja aceitar. Toque para abrir o pedido.`;
    const push = await sendPushToDesk(o.storeId, { title, body, url: orderPanelUrl(orderId), tag: "rinoshop-order-wait" });
    if (push.sent === 0 && o.store.owner.email) {
      const mail = buttonEmail({
        eyebrow: o.store.name,
        title,
        intro: `${discreet ? "O cliente" : o.customerName} fez o pedido ${n} pelo Vitraa e está acompanhando pela tela do pedido. Aceite no painel: a tela mostra na hora que a loja já está preparando.`,
        button: "Abrir pedidos",
        url: `${siteUrl()}/painel/pedidos`,
        outro: "Dica: ative os avisos no celular em Painel → Pedidos para saber na hora de cada pedido novo.",
      });
      const mailed = await sendEmail(o.store.owner.email, title, mail.html, mail.text, `parado-${orderId}`);
      if (!mailed && (push.errors > 0 || emailEnabled())) throw new Error("lembrete de pedido parado: nenhum aviso saiu");
    }
    return true;
  } catch (e) {
    console.error("push: lembrete de pedido parado", e);
    if (claimedHere) await db.order.updateMany({ where: { id: orderId, storeRemindedAt: now }, data: { storeRemindedAt: null, ...movedSince } }).catch(() => {});
    return false;
  }
}

/** As telas perguntam a cada poucos segundos: com o aviso falhando, tenta de novo uma vez por minuto (conta por servidor) */
const reminderTurn = (orderId: string) => memoryRateLimit(`lembrete-loja:${orderId}`, 1, 60).ok;

/**
 * Pedidos agendados já aceitos desta loja que chegaram na hora de preparar: lembra cada um uma vez.
 * Só os de hoje (e os de logo depois da meia-noite): pedido esquecido de outro dia não toca.
 * Devolve quantos lembrou agora. Nunca lança.
 */
export async function remindDueScheduled(store: { id: string; state: string }, now = new Date()): Promise<number> {
  try {
    const tz = storeZone(store.state);
    const days = new Set([slotDay(now, 0, tz), slotDay(new Date(now.getTime() + SCHEDULE_PREP_MIN * 60_000), 0, tz)]);
    const rows = await db.order.findMany({
      where: {
        storeId: store.id,
        channel: "APP",
        status: "ACCEPTED",
        slotMinutes: null,
        AND: [
          { OR: [...days].map((d) => ({ preferredSlot: { startsWith: `${d}|` } })) },
          { OR: [{ storeRemindedAt: null }, { storeRemindedAt: { lt: db.order.fields.acceptedAt } }] },
        ],
      },
      take: 50,
      select: { id: true, preferredSlot: true, slotMinutes: true, acceptedAt: true },
    });
    let sent = 0;
    // um por vez: a marca no banco garante um lembrete só, mesmo com dois aparelhos consultando juntos
    for (const o of rows) {
      if (!reminderOpen({ ...o, tz }, now)) continue;
      if (reminderTurn(o.id) && (await remindStoreIfWaiting(o.id, now))) sent++;
    }
    return sent;
  } catch (e) {
    console.error("push: agendados na hora de preparar", e);
    return 0;
  }
}

/**
 * Chamado quando o cliente abre ou atualiza a tela do pedido: se o pedido passou do tempo
 * sem aceite e a loja ainda não foi lembrada, lembra depois da resposta (não atrasa a tela).
 */
export function remindStoreLater(o: {
  id: string;
  status: string;
  storeRemindedAt: Date | null;
  createdAt: Date;
  acceptedAt?: Date | null;
  preferredSlot?: string | null;
  slotMinutes?: number | null;
  tz: StoreZone;
}) {
  if (o.status === "ACCEPTED") {
    if (!reminderOpen({ preferredSlot: o.preferredSlot ?? null, slotMinutes: o.slotMinutes, tz: o.tz, acceptedAt: o.acceptedAt ?? null })) return;
    if ((!o.storeRemindedAt || (o.acceptedAt && o.storeRemindedAt < o.acceptedAt)) && reminderTurn(o.id)) after(() => remindStoreIfWaiting(o.id));
    return;
  }
  if (o.status !== "NEW" || o.storeRemindedAt) return;
  if (Date.now() - o.createdAt.getTime() < ORDER_WAIT_ALERT_MIN * 60_000) return;
  if (reminderTurn(o.id)) after(() => remindStoreIfWaiting(o.id));
}

/**
 * Avisa todos os administradores (loja nova, resultado da verificação…) sem ninguém precisar
 * ligar nada: e-mail sempre (quando o Resend está configurado) e push nos aparelhos que já
 * permitiram avisos. Erro de envio não atrapalha quem chamou.
 */
export async function notifyAdmins(payload: PushPayload, outro = "Aviso automático da verificação de lojas do Vitraa.") {
  try {
    const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true, email: true } });
    const url = payload.url ? `${siteUrl()}${payload.url}` : siteUrl();
    const mail = buttonEmail({
      eyebrow: "Admin",
      title: payload.title,
      intro: payload.body,
      button: "Abrir no admin",
      url,
      outro,
    });
    await Promise.all(
      admins.flatMap((a) => [
        sendPushToUser(a.id, payload).catch((e) => console.error("push: admin", e)),
        a.email ? sendEmail(a.email, payload.title.replace(/\s+/g, " ").slice(0, 150), mail.html, mail.text) : Promise.resolve(false),
      ]),
    );
  } catch (e) {
    console.error("push: admins", e);
  }
}
