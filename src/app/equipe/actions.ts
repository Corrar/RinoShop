"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AddonError, setAddonOff } from "@/lib/addons-server";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { ORDER_STATUS } from "@/lib/constants";
import { syncOrderToGoogle } from "@/lib/google-calendar-sync";
import { orderIdSchema } from "@/lib/order-id";
import { OrderError } from "@/lib/orders";
import { setProductAvailable } from "@/lib/product-availability";
import { addonsChanged } from "@/lib/addons-refresh";
import { revalidatePath } from "@/lib/public-cache";
import { ASK_REASONS } from "@/lib/handoff-text";
import { notifyDeskToConfirm, notifyOrderStatus } from "@/lib/push";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { CodeError, DeliveredAlready, StaffError, acceptInvite, advanceDelivery, askStoreToConfirm, memberOf } from "@/lib/staff";
import { removeMember } from "./remove-member";

/* Página da equipe. Cada ação confere no banco quem está logado e o papel da pessoa na loja. */

type Result = { ok: boolean; message: string };
const NO_ACCESS: Result = { ok: false, message: "Você não tem mais acesso a esta loja." };

/** Botão "Entrar na equipe" do convite (nunca ao abrir o link) */
export async function acceptInviteAction(token: string): Promise<Result> {
  const user = await requireUser(undefined, `/equipe/entrar/${encodeURIComponent(String(token).slice(0, 64))}`);
  const limit = await rateLimit(`staff-join:${user.id}`, 20, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  let slug: string;
  try {
    slug = await acceptInvite(String(token), user.id);
  } catch (e) {
    if (e instanceof StaffError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/painel/equipe");
  redirect(`/equipe/${slug}`);
}

/** A própria pessoa sai da equipe; motoboy com o dia aberto passa antes pelo cancelamento do combinado */
export async function leaveTeamAction(slug: string): Promise<Result> {
  const user = await getCurrentUser();
  const m = user && (await memberOf(user.id, String(slug)));
  if (!m) return NO_ACCESS;
  const { toSettle } = await removeMember(m.store.id, m.id, { userId: user.id, side: "COURIER" });
  revalidatePath("/painel/equipe");
  revalidatePath("/equipe", "layout");
  return { ok: true, message: `Você saiu da equipe de ${m.store.name}.${toSettle ? " Falta o acerto do que você já fez: ele continua no seu combinado." : ""}` };
}

/** Atendente: "acabou" e "voltou" */
export async function toggleStaffProduct(slug: string, productId: string, next: boolean) {
  const user = await getCurrentUser();
  const m = user && (await memberOf(user.id, String(slug), "ATTENDANT"));
  if (!m) return NO_ACCESS;
  const res = await setProductAvailable(m.store, productId, next === true);
  // quantidade é só com o dono: a página da equipe não tem a tela do produto
  return res.code === "NO_STOCK" ? { ok: false, message: "O estoque está zerado. Peça ao dono da loja para informar a quantidade." } : res;
}

/** Atendente: adicional que acabou ou voltou (o preço é só com o dono). `code: "CONFIRM"` = perguntar e mandar de novo com `sure` */
export async function toggleStaffAddon(slug: string, groupId: string, choiceId: string, off: boolean, sure = false): Promise<Result & { code?: "CHANGED" | "CONFIRM" }> {
  const user = await getCurrentUser();
  const m = user && (await memberOf(user.id, String(slug), "ATTENDANT"));
  if (!m) return NO_ACCESS;
  try {
    const { back } = await setAddonOff(m.store.id, groupId, choiceId, off === true, sure === true);
    addonsChanged(m.store.slug, back);
    return { ok: true, message: "" };
  } catch (e) {
    if (e instanceof AddonError) return { ok: false, message: e.message, ...(e.extra.code ? { code: e.extra.code } : {}) };
    throw e;
  }
}

const deliverySchema = z.object({ orderId: orderIdSchema, from: z.enum(ORDER_STATUS), code: z.string().max(20).nullish() });

/** Entregador: saiu para entrega → entregue (com o código do cliente), só nos pedidos dele */
export async function advanceDeliveryAction(raw: unknown): Promise<Result & { triesLeft?: number }> {
  const user = await getCurrentUser();
  const p = deliverySchema.safeParse(raw);
  if (!user || !p.success) return NO_ACCESS;
  try {
    const status = await advanceDelivery(user.id, p.data.orderId, p.data.from, p.data.code);
    after(() => notifyOrderStatus(p.data.orderId));
    after(() => syncOrderToGoogle(p.data.orderId).then(() => undefined));
    revalidatePath("/painel", "layout");
    revalidatePath("/equipe", "layout");
    return { ok: true, message: status === "COMPLETED" ? "Entrega concluída." : "Pronto: o cliente vê que o pedido está a caminho." };
  } catch (e) {
    if (e instanceof DeliveredAlready) return { ok: true, message: "Entrega concluída." };
    if (e instanceof CodeError) return { ok: false, message: e.message, triesLeft: e.triesLeft };
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
}

const askSchema = z.object({ orderId: orderIdSchema, reason: z.enum(ASK_REASONS), leftWith: z.string().max(200).default("") });

/** Entregador sem o código (cliente não tem, ou deixou com outra pessoa): pede para a loja confirmar */
export async function askStoreAction(raw: unknown): Promise<Result> {
  const user = await getCurrentUser();
  const p = askSchema.safeParse(raw);
  if (!user || !p.success) return NO_ACCESS;
  try {
    const { first } = await askStoreToConfirm(user.id, p.data.orderId, p.data.reason, p.data.leftWith);
    if (first) after(() => notifyDeskToConfirm(p.data.orderId));
    revalidatePath("/painel", "layout");
    revalidatePath("/equipe", "layout");
    return { ok: true, message: "Pedimos para a loja confirmar." };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
}
