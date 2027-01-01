"use server";

import { z } from "zod";
import { advanceOrderAction, completeOrderAction } from "@/app/painel/pedidos/actions";
import { tellHref, toldText } from "@/components/painel/order-board-text";
import { requireMerchant } from "@/lib/auth";
import { ORDER_STATUS } from "@/lib/constants";
import { needsCheck, stepsTo } from "@/lib/home/row-act";
import { orderIdSchema } from "@/lib/order-id";
import { getBoardOrder } from "@/lib/orders";
import { storeKindOf } from "@/lib/verticals";

const schema = z.object({
  orderId: orderIdSchema,
  from: z.enum(ORDER_STATUS),
  to: z.enum(["ACCEPTED", "READY", "COMPLETED"]),
  seen: z.object({ slot: z.string().max(40).nullable(), pro: z.string().max(200).nullable() }),
});
export type RowStepResult = { ok: boolean; message: string; /** o cliente não recebe sozinho: a mensagem pronta */ tell?: string | null };

/**
 * O toque de uma linha do Início. É o botão do quadro de pedidos: mesma conferência, aviso, estoque e fidelidade.
 * De "aceito" direto a "concluído" passa por "pronto" sem avisar: "já podemos atender você" chegaria depois do atendimento.
 */
export async function stepRow(raw: unknown): Promise<RowStepResult> {
  const p = schema.safeParse(raw);
  const steps = p.success ? stepsTo(p.data.from, p.data.to) : null;
  if (!p.success || !steps) return { ok: false, message: "Pedido inválido." };
  const { orderId, to, seen } = p.data;
  const { store } = await requireMerchant();
  const o = await getBoardOrder(store.id, orderId);
  if (!o) return { ok: false, message: "Não achei este pedido." };
  // mudou depois que a tela abriu: a linha não resolve, a tela completa sim
  const claimed = o.pix?.state === "CLAIMED";
  if (claimed || needsCheck({ pixClaimedAt: null, paidAt: null, items: o.items })) return { ok: false, message: claimed ? "O cliente avisou que pagou o Pix. Abra o pedido e confira antes." : "Falta pesar ou medir. Abra o pedido para continuar." };
  if (to === "COMPLETED" && o.courier) return { ok: false, message: "Um entregador está com este pedido. Abra o pedido para concluir." };
  const res = await (steps.length > 1 ? completeOrderAction : advanceOrderAction)({ orderId, from: steps[0], eta: null, seen });
  if (!res.ok || to === "COMPLETED") return { ok: res.ok, message: res.message };
  const now = (await getBoardOrder(store.id, orderId)) ?? o;
  const service = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service";
  const told = res.told ?? null;
  const later = !told && to === "ACCEPTED" && o.reach === "email";
  return { ok: true, message: toldText(now, told, { service, later }), tell: told || later ? null : tellHref(now, store.name, { service }) };
}
