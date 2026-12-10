"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { ORDER_STATUS } from "@/lib/constants";
import { OrderError, advanceOrder, cancelOrderByStore } from "@/lib/orders";

type Result = { ok: boolean; message: string; status?: string };

const advanceSchema = z.object({
  orderId: z.string().min(8).max(40),
  from: z.enum(ORDER_STATUS),
  eta: z.number().int().min(5).max(240).nullable().optional(),
});

/** Avança o pedido um passo (aceitar → pronto/saiu → concluído) */
export async function advanceOrderAction(raw: unknown): Promise<Result> {
  const { store } = await requireMerchant();
  const p = advanceSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Pedido inválido." };
  try {
    const status = await advanceOrder(store.id, p.data.orderId, p.data.from, p.data.eta ?? null);
    revalidatePath("/painel", "layout");
    return { ok: true, message: "Pedido atualizado.", status };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
}

const cancelSchema = z.object({
  orderId: z.string().min(8).max(40),
  reason: z.string().trim().min(3, "Diga o motivo para o cliente.").max(160),
});

export async function cancelOrderAction(raw: unknown): Promise<Result> {
  const { store } = await requireMerchant();
  const p = cancelSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Motivo inválido." };
  try {
    await cancelOrderByStore(store.id, p.data.orderId, p.data.reason);
    revalidatePath("/painel", "layout");
    return { ok: true, message: "Pedido cancelado. O cliente vê o motivo na tela do pedido.", status: "CANCELLED" };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Pausa ou retoma os pedidos pelo app */
export async function setAcceptingOrders(accepting: boolean): Promise<Result> {
  const { store } = await requireMerchant();
  if (typeof accepting !== "boolean") return { ok: false, message: "Valor inválido." };
  await db.store.update({ where: { id: store.id }, data: { acceptingOrders: accepting } });
  revalidatePath("/painel", "layout");
  revalidatePath(`/loja/${store.slug}`);
  return {
    ok: true,
    message: accepting ? "Pedidos retomados: sua loja já recebe pedidos pelo app." : "Pedidos pausados. Os clientes veem o aviso na sua loja.",
  };
}
