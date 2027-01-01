"use server";

import { storeZone } from "@/lib/store-zone";
import { removeDeletedOrderFromGoogle, syncOrderToGoogle } from "@/lib/google-calendar-sync";
import { ETA_MAX_MINUTES } from "@/lib/made-to-order";
import { pushSubscriptionSchema } from "@/lib/push-endpoint";
import { rememberPushDevice } from "@/lib/push-device";
import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireMerchant, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ORDER_STATUS } from "@/lib/constants";
import { MAX_LINES } from "@/lib/cart";
import { money } from "@/lib/format";
import { orderTotalText } from "@/lib/price-type";
import { WEIGHT_MAX } from "@/lib/weigh-order";
import { totalLabel } from "@/lib/weigh-view";
import { OrderError, advanceOrder, cancelOrderByStore, deleteOrderByStore, finishOrder, getBoardOrder, setOrderPixPaid, weighOrder } from "@/lib/orders";
import { OfferError, setPacked, locateOffer } from "@/lib/courier/offer";
import { FailError, answerFail } from "@/lib/delivery-fail";
import { FAIL_ANSWERS } from "@/lib/delivery-fail-text";
import { orderIdSchema } from "@/lib/order-id";
import { after } from "next/server";
import { cleanPauseMinutes, pauseUntil, resumeText } from "@/lib/order-pause";
import { notifyCourier, notifyFailAnswer, notifyOrderStatus, sendPushToUser } from "@/lib/push";
import { queueReminder } from "@/lib/scheduled-queue";
import { pausedNote } from "@/lib/courier/break";
import { assignCourier, deskOfOrder, memberOf, membershipsOf } from "@/lib/staff";
import { rateLimit, waitText } from "@/lib/rate-limit";
import type { OrderReach } from "@/lib/order-reach";
import { reachNow } from "@/lib/whatsapp/reach";
import { activeStaff } from "@/lib/store-team";

type Result = { ok: boolean; message: string; status?: string };
/** `told`: por onde o cliente é avisado desta mudança; null = não chega nada, a loja avisa */
type ToldResult = Result & { told?: OrderReach };

/*
 * Aceitar, avançar, cancelar, conferir o Pix e escolher o entregador: dono ou atendente da equipe
 * (deskOfOrder confere no banco, pela loja do pedido). Apagar pedido e o resumo do dia: só o dono.
 */
const NO_ACCESS: Result = { ok: false, message: "Você não tem acesso a este pedido. Entre de novo na sua conta." };

/** Loja da tela de pedidos: a do dono ou, na página da equipe (`team` = endereço da loja), a do atendente */
async function deskStore(team?: string) {
  if (typeof team !== "string" || !team) return requireMerchant();
  const user = await requireUser(undefined, "/equipe");
  const m = await memberOf(user.id, team, "ATTENDANT");
  return m && { user, store: m.store };
}

/** Entregador escolhido antes do aceite e com o prazo já acabado: a entrega nunca apareceu para ele, e não aparece agora */
const dropEndedCourier = async (orderId: string) =>
  (await db.order.updateMany({ where: { id: orderId, courierId: { not: null }, courier: { NOT: activeStaff() } }, data: { courierId: null } })).count > 0;

const advanceSchema = z.object({
  orderId: z.string().min(8).max(40),
  from: z.enum(ORDER_STATUS),
  // minutos (pronta entrega) ou dias × 1440 (encomenda, até 60 dias)
  eta: z.number().int().min(5).max(ETA_MAX_MINUTES).nullable().optional(),
  // o horário e a profissional que a tela mostrava: se o cliente trocou, a loja confere antes
  seen: z.object({ slot: z.string().max(40).nullable(), pro: z.string().max(200).nullable() }).optional(),
});

/** Avança o pedido um passo (aceitar → pronto/saiu → concluído) */
export async function advanceOrderAction(raw: unknown): Promise<ToldResult> {
  const p = advanceSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Pedido inválido." };
  const desk = await deskOfOrder(p.data.orderId);
  if (!desk) return NO_ACCESS;
  try {
    const status = await advanceOrder(desk.storeId, p.data.orderId, p.data.from, p.data.eta ?? null, null, { via: "STORE", userId: desk.userId }, p.data.seen);
    const told = await reachNow(p.data.orderId);
    after(() => notifyOrderStatus(p.data.orderId));
    let message = "Pedido atualizado.";
    if (status === "ACCEPTED") {
      if (await dropEndedCourier(p.data.orderId)) message = "Pedido aceito. O acesso do entregador escolhido já acabou: escolha outro.";
      // pedido agendado: deixa marcado o lembrete de preparar, que chega mesmo com o painel fechado
      after(() => queueReminder(p.data.orderId).then(() => undefined));
      // entregador escolhido antes do aceite: a entrega aparece para ele agora
      after(() => notifyCourier(p.data.orderId, "ASSIGNED"));
    }
    // Google Agenda conectado: o atendimento aceito aparece lá na hora
    after(() => syncOrderToGoogle(p.data.orderId).then(() => undefined));
    revalidatePath("/painel", "layout");
    return { ok: true, message, status, told };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Conclui direto do aceito, sem passar por "pronto": o cliente já foi atendido, e um aviso só chega a ele */
export async function completeOrderAction(raw: unknown): Promise<ToldResult> {
  const p = advanceSchema.safeParse(raw);
  if (!p.success || p.data.from !== "ACCEPTED") return { ok: false, message: "Pedido inválido." };
  const { orderId, seen } = p.data;
  const desk = await deskOfOrder(orderId);
  if (!desk) return NO_ACCESS;
  try {
    const status = await finishOrder(desk.storeId, orderId, { via: "STORE", userId: desk.userId }, seen);
    after(() => notifyOrderStatus(orderId));
    after(() => syncOrderToGoogle(orderId).then(() => undefined));
    revalidatePath("/painel", "layout");
    return { ok: true, message: "Pedido concluído.", status };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
}

const weighSchema = z.object({
  orderId: z.string().min(8).max(40),
  /** `index` = posição do item no pedido; `amount` em milésimos da unidade (2,15 kg = 2150) */
  weights: z.array(z.object({ index: z.number().int().min(0).max(MAX_LINES), amount: z.number().int().min(1).max(WEIGHT_MAX) })).min(1).max(MAX_LINES),
  /** segundo toque: já combinou com o cliente que passou de 15% do pedido */
  confirmed: z.boolean().optional(),
  /** a etapa que a tela mostrava (ACCEPTED = pesar e marcar Pronto; READY = corrigir) */
  from: z.enum(["ACCEPTED", "READY"]).optional(),
});
export type WeighActionResult = Result & { code?: "TOO_MUCH" | "PAID" | "CHANGED" | "INVALID"; total?: number; /** ficou pronto (ou mudou o valor): saiu aviso para o cliente? */ told?: boolean; /** "total R$ 218,50" */ totalText?: string };

/** Confirma quanto pesou (ou mediu): fecha o valor, marca Pronto e avisa o cliente; no Pronto, corrige */
export async function weighOrderAction(raw: unknown): Promise<WeighActionResult> {
  const p = weighSchema.safeParse(raw);
  if (!p.success) return { ok: false, code: "INVALID", message: "Confira a quantidade e tente de novo." };
  const { orderId, weights, confirmed, from } = p.data;
  const desk = await deskOfOrder(orderId);
  if (!desk) return NO_ACCESS;
  const res = await weighOrder(desk.storeId, orderId, weights, { confirmed, from });
  if (!res.ok) return res;
  const news = res.changed && res.status === "READY";
  const [now, by] = await Promise.all([getBoardOrder(desk.storeId, orderId), news ? reachNow(orderId, res.corrected) : null]);
  const told = by !== null;
  if (news) after(() => notifyOrderStatus(orderId, { corrected: res.corrected }));
  if (res.changed) after(() => syncOrderToGoogle(orderId).then(() => undefined));
  revalidatePath("/painel", "layout");
  const change = res.changeShort === null ? "" : ` O troco para ${money(res.changeShort)} não cobre mais o total: combine de novo com o cliente.`;
  // com item a combinar (ou a entrega) o total ainda não fechou
  const totalText = now ? `${totalLabel(now).replace(" final", "").replace(/^T/, "t")} ${orderTotalText({ ...now, total: res.total })}` : `total ${money(res.total)}`;
  return {
    ok: true,
    status: res.status,
    total: res.total,
    ...(news ? { told, totalText } : {}),
    message: res.status === "READY" ? `${res.corrected ? "Valor corrigido" : "Pedido pronto"}: ${totalText}.${news ? (told ? " O cliente foi avisado." : " Avise o cliente pelo WhatsApp.") : ""}${change}` : `Quantidade gravada. Falta pesar o resto do pedido.${change}`,
  };
}

const cancelSchema = z.object({
  orderId: z.string().min(8).max(40),
  reason: z.string().trim().min(3, "Diga o motivo para o cliente.").max(160),
});

export async function cancelOrderAction(raw: unknown): Promise<ToldResult> {
  const p = cancelSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Motivo inválido." };
  const desk = await deskOfOrder(p.data.orderId);
  if (!desk) return NO_ACCESS;
  try {
    await cancelOrderByStore(desk.storeId, p.data.orderId, p.data.reason);
    const told = await reachNow(p.data.orderId);
    after(() => notifyCourier(p.data.orderId, "CANCELLED"));
    after(() => notifyOrderStatus(p.data.orderId));
    after(() => syncOrderToGoogle(p.data.orderId).then(() => undefined));
    revalidatePath("/painel", "layout");
    return { ok: true, message: "Pedido cancelado. O cliente vê o motivo na tela do pedido.", status: "CANCELLED", told };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
}

const failSchema = z.object({ orderId: orderIdSchema, answer: z.enum(FAIL_ANSWERS) });
const FAIL_DONE = { RETRY: "Pronto: pedimos para tentar de novo.", RETURN: "Pronto: pedimos para voltar com o pedido.", BACK: "O pedido está de volta na loja. Escolha quem leva ou cancele." };

/** Quem entrega não conseguiu: tentar de novo, voltar com o pedido, ou "recebi de volta" */
export async function answerFailAction(raw: unknown): Promise<Result> {
  const p = failSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Pedido inválido." };
  const { orderId, answer } = p.data;
  const desk = await deskOfOrder(orderId);
  if (!desk) return NO_ACCESS;
  try {
    const { changed } = await answerFail(desk.storeId, orderId, answer);
    if (changed && answer !== "BACK") after(() => notifyFailAnswer(orderId));
    revalidatePath("/painel", "layout");
    revalidatePath("/equipe", "layout");
    return { ok: true, message: FAIL_DONE[answer], ...(answer === "BACK" ? { status: "ACCEPTED" } : {}) };
  } catch (e) {
    if (e instanceof FailError) return { ok: false, message: e.message };
    throw e;
  }
}

const deleteSchema = z.object({ orderId: z.string().min(8).max(40) });

/**
 * Loja apaga o pedido de vez (para limpar os pedidos de teste): some do painel, do histórico
 * e dos relatórios, e o que ele segurava (estoque, cupom, prêmio) volta.
 */
export async function deleteOrderAction(raw: unknown): Promise<Result> {
  const { store } = await requireMerchant();
  const p = deleteSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Pedido inválido." };
  try {
    const deleted = await deleteOrderByStore(store.id, p.data.orderId);
    if (!deleted) return { ok: false, message: "Esse pedido não está mais aqui." };
    after(() => removeDeletedOrderFromGoogle(deleted));
    revalidatePath("/painel", "layout");
    return { ok: true, message: "Pedido apagado." };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
}

const pixPaidSchema = z.object({ orderId: z.string().min(8).max(40), paid: z.boolean() });

/** Loja confirma (ou desfaz) que o Pix do pedido caiu na conta */
export async function setPixPaidAction(raw: unknown): Promise<Result> {
  const p = pixPaidSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Pedido inválido." };
  const desk = await deskOfOrder(p.data.orderId);
  if (!desk) return NO_ACCESS;
  try {
    await setOrderPixPaid(desk.storeId, p.data.orderId, p.data.paid);
    revalidatePath("/painel", "layout");
    return { ok: true, message: p.data.paid ? "Pix recebido. O cliente já vê o pagamento confirmado." : "Confirmação desfeita." };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
}

const courierSchema = z.object({ orderId: orderIdSchema, courierId: z.string().regex(/^[\w-]{8,40}$/).nullable() });

const packedSchema = z.object({ orderId: orderIdSchema, packed: z.boolean() });

/** Pronto para buscar: quem entrega recebe o aviso */
export async function packedAction(raw: unknown): Promise<Result> {
  const p = packedSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Pedido inválido." };
  const desk = await deskOfOrder(p.data.orderId);
  if (!desk) return NO_ACCESS;
  try {
    const { first } = await setPacked(desk.storeId, p.data.orderId, p.data.packed);
    if (first) after(() => notifyCourier(p.data.orderId, "PACKED"));
    revalidatePath("/equipe", "layout");
    return { ok: true, message: p.data.packed ? "Avisamos que está pronto para buscar." : "Desfeito." };
  } catch (e) {
    if (e instanceof OfferError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Escolhe quem leva o pedido (null = ninguém); o entregador recebe o aviso */
export async function assignCourierAction(raw: unknown): Promise<Result> {
  const p = courierSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Pedido inválido." };
  const desk = await deskOfOrder(p.data.orderId);
  if (!desk) return NO_ACCESS;
  try {
    const accepted = await assignCourier(desk.storeId, p.data.orderId, p.data.courierId);
    if (p.data.courierId) {
      after(() => notifyCourier(p.data.orderId, "ASSIGNED"));
      // o ponto no mapa do entregador: depois da resposta, e a loja não espera nem vê se falhar
      after(() => locateOffer(p.data.orderId));
    }
    revalidatePath("/equipe", "layout");
    if (!p.data.courierId) return { ok: true, message: "Pedido sem entregador." };
    const paused = await pausedNote(p.data.courierId);
    return { ok: true, message: `Entregador escolhido. ${paused ? `${paused} ` : ""}${accepted ? "A entrega já aparece para ele." : "Ele recebe a entrega quando você aceitar o pedido."}` };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
}

/**
 * Pausa ou retoma os pedidos pelo app. `minutes` (30, 60 ou 120) marca a hora de voltar
 * sozinha; sem ele, a pausa fica até o lojista retomar.
 */
export async function setAcceptingOrders(accepting: boolean, minutes?: number | null, team?: string): Promise<Result & { pausedUntil?: string | null }> {
  const desk = await deskStore(team);
  if (!desk) return NO_ACCESS;
  const { store } = desk;
  if (typeof accepting !== "boolean") return { ok: false, message: "Valor inválido." };
  const until = accepting ? null : pauseUntil(cleanPauseMinutes(minutes));
  await db.store.update({ where: { id: store.id }, data: { acceptingOrders: accepting, pausedUntil: until } });
  revalidatePath("/painel", "layout");
  revalidatePath(`/loja/${store.slug}`);
  const back = until ? resumeText({ acceptingOrders: false, pausedUntil: until }, undefined, storeZone(store.state)) : null;
  return {
    ok: true,
    pausedUntil: until?.toISOString() ?? null,
    message: accepting
      ? "Pedidos retomados: sua loja já recebe pedidos pelo app."
      : back
        ? `Pedidos pausados. A loja ${back} sozinha.`
        : "Pedidos pausados. Os clientes veem o aviso na sua loja.",
  };
}

/* ------------------------------ avisos no celular ------------------------------ */

/** Liga ou desliga o resumo de ontem por push (cron de manhã) */
export async function setDailySummary(on: boolean): Promise<Result> {
  const { store } = await requireMerchant();
  if (typeof on !== "boolean") return { ok: false, message: "Valor inválido." };
  await db.store.update({ where: { id: store.id }, data: { dailySummary: on } });
  revalidatePath("/painel/pedidos/relatorio");
  return { ok: true, message: on ? "Resumo ligado." : "Resumo desligado." };
}

// só serviços de push dos navegadores (evita o servidor chamar endereços arbitrários)
const subSchema = pushSubscriptionSchema;

/** Guarda a inscrição de push deste aparelho (pedido novo avisa mesmo com a tela bloqueada) */
export async function savePushSubscription(raw: unknown, userAgent = ""): Promise<Result> {
  // dono, alguém da equipe (atendente recebe pedido novo; entregador, as entregas dele) ou quem tem cadastro
  // de motoboy: entre um dia e outro ele não é de loja nenhuma, e é aí que chegam os convites
  const user = await requireUser(undefined, "/equipe");
  if (user.role === "CUSTOMER" && !(await membershipsOf(user.id)).length && !(await db.courierProfile.count({ where: { userId: user.id } }))) return { ok: false, message: "Os avisos de pedido são para a loja e a equipe dela." };
  const p = subSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Não deu para ativar os avisos neste aparelho." };
  const { endpoint, keys } = p.data;
  const ua = String(userAgent).slice(0, 300);
  await db.pushSubscription.upsert({
    where: { endpoint },
    update: { userId: user.id, p256dh: keys.p256dh, auth: keys.auth, userAgent: ua, lastUsedAt: new Date() },
    create: { userId: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth, userAgent: ua },
  });
  // sair da conta neste aparelho apaga esta inscrição
  await rememberPushDevice(endpoint);
  // limite de aparelhos por conta: mantém os 10 mais recentes
  const extra = await db.pushSubscription.findMany({
    where: { userId: user.id },
    orderBy: { lastUsedAt: "desc" },
    skip: 10,
    select: { id: true },
  });
  if (extra.length) await db.pushSubscription.deleteMany({ where: { id: { in: extra.map((e) => e.id) } } });
  return { ok: true, message: "Avisos ativados neste aparelho." };
}

/** Desliga os avisos deste aparelho */
export async function removePushSubscription(endpoint: string): Promise<Result> {
  const user = await requireUser(undefined, "/equipe");
  if (typeof endpoint !== "string" || !endpoint) return { ok: false, message: "Aparelho inválido." };
  await db.pushSubscription.deleteMany({ where: { userId: user.id, endpoint } });
  return { ok: true, message: "Avisos desligados neste aparelho." };
}

/** Manda um aviso de teste para os aparelhos do lojista */
export async function sendTestPush(team?: string): Promise<Result> {
  const desk = await deskStore(team);
  if (!desk) return NO_ACCESS;
  const { user, store } = desk;
  const limit = await rateLimit(`push-test:${user.id}`, 5, 10 * 60);
  if (!limit.ok) return { ok: false, message: `Espere um pouco para testar de novo (${waitText(limit.retryAfterSec)}).` };
  const r = await sendPushToUser(user.id, {
    title: `Teste · ${store.name}`,
    body: "É assim que chega o aviso de pedido novo. Toque para abrir os pedidos.",
    url: team ? `/equipe/${store.slug}` : "/painel/pedidos",
    tag: "rinoshop-test",
  });
  return r.sent > 0
    ? { ok: true, message: r.sent === 1 ? "Aviso de teste enviado." : `Aviso de teste enviado para ${r.sent} aparelhos.` }
    : { ok: false, message: "Nenhum aparelho com avisos ativos. Ative os avisos de novo." };
}
