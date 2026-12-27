"use server";

import { rememberWatchDevice } from "@/lib/push-device";
import { pushSubscriptionSchema } from "@/lib/push-endpoint";
import { revalidatePath } from "@/lib/public-cache";
import { getCurrentUser } from "@/lib/auth";
import { z } from "zod";
import { OrderError, cancelOrderByCustomer, claimOrderPix, isWatchingOrder, unwatchOrder, watchOrder } from "@/lib/orders";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { after } from "next/server";
import { syncOrderToGoogle } from "@/lib/google-calendar-sync";
import { notifyCourier, notifyCustomerCancelled, notifyPixClaimed, pushPublicKey } from "@/lib/push";

export async function cancelMyOrder(orderId: string, token: string | null): Promise<{ ok: boolean; message: string }> {
  if (typeof orderId !== "string" || orderId.length > 40) return { ok: false, message: "Pedido inválido." };
  if (token != null && (typeof token !== "string" || token.length > 64)) return { ok: false, message: "Pedido inválido." };
  const user = await getCurrentUser();
  const limit = await rateLimit(`order-cancel:${user?.id ?? await clientIp()}`, 20, 60 * 60);
  if (!limit.ok) return { ok: false, message: "Muitas tentativas. Tente daqui a pouco." };
  try {
    await cancelOrderByCustomer(orderId, token, user?.id ?? null);
    // o cliente desistiu: o evento sai do Google Agenda da loja, a loja recebe o aviso e as
    // inscrições de acompanhamento do pedido somem
    after(() => Promise.all([syncOrderToGoogle(orderId), notifyCustomerCancelled(orderId), notifyCourier(orderId, "CANCELLED")]).then(() => undefined));
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/pedidos");
  revalidatePath(`/pedido/${orderId}`);
  return { ok: true, message: "Pedido cancelado. A loja foi avisada no painel." };
}

/** "Já paguei" do Pix da loja: só avisa a loja (uma vez); quem confirma é ela. `seen`: o valor na tela (null = a combinar) */
export async function claimMyPix(orderId: string, token: string | null, seen?: number | null): Promise<{ ok: boolean; message: string }> {
  if (typeof orderId !== "string" || orderId.length > 40) return { ok: false, message: "Pedido inválido." };
  if (token != null && (typeof token !== "string" || token.length > 64)) return { ok: false, message: "Pedido inválido." };
  const user = await getCurrentUser();
  if (seen != null && !Number.isInteger(seen)) return { ok: false, message: "Pedido inválido." };
  const limit = await rateLimit(`order-pix:${user?.id ?? await clientIp()}`, 20, 60 * 60);
  if (!limit.ok) return { ok: false, message: "Muitas tentativas. Tente daqui a pouco." };
  try {
    const { first } = await claimOrderPix(orderId, token, user?.id ?? null, seen);
    if (first) after(() => notifyPixClaimed(orderId));
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath(`/pedido/${orderId}`);
  return { ok: true, message: "Você avisou que pagou. A loja confere e confirma." };
}

/* ------------------------- aviso no celular (Web Push) ------------------------- */

// só serviços de push dos navegadores (evita o servidor chamar endereços arbitrários)
const subSchema = pushSubscriptionSchema;
const validId = (id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 40;
const validToken = (t: unknown) => t == null || (typeof t === "string" && t.length <= 64);

/** Chave pública do push: a tela de "pedido enviado" só busca no toque em "Avisar no celular" */
export async function orderPushKey(): Promise<string | null> {
  return pushPublicKey();
}

/** Avisa este aparelho quando a loja aceitar, despachar ou cancelar o pedido */
export async function watchMyOrder(orderId: string, token: string | null, raw: unknown): Promise<{ ok: boolean; message: string }> {
  if (!validId(orderId) || !validToken(token)) return { ok: false, message: "Pedido inválido." };
  const p = subSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Não deu para ativar os avisos neste aparelho." };
  const user = await getCurrentUser();
  const limit = await rateLimit(`order-watch:${user?.id ?? await clientIp()}`, 30, 60 * 60);
  if (!limit.ok) return { ok: false, message: "Muitas tentativas. Tente daqui a pouco." };
  try {
    await watchOrder(orderId, token, user?.id ?? null, { endpoint: p.data.endpoint, ...p.data.keys });
    // ao sair da conta, o aviso dos pedidos dela sai deste aparelho
    if (user) await rememberWatchDevice(p.data.endpoint);
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
  return { ok: true, message: "Pronto! Avisamos aqui quando o pedido andar." };
}

export async function unwatchMyOrder(orderId: string, endpoint: string): Promise<{ ok: boolean }> {
  if (!validId(orderId) || typeof endpoint !== "string" || endpoint.length > 1000) return { ok: false };
  await unwatchOrder(orderId, endpoint);
  return { ok: true };
}

export async function amIWatching(orderId: string, endpoint: string): Promise<boolean> {
  if (!validId(orderId) || typeof endpoint !== "string" || endpoint.length > 1000) return false;
  return isWatchingOrder(orderId, endpoint);
}
