import { isTimedSlot } from "./preferred-slot";

/**
 * Por onde o cliente é avisado sozinho do que falta no pedido: o aparelho que ligou os avisos, a conversa
 * aberta no WhatsApp ligado da loja, ou o e-mail da conta. null = não chega nada, a loja precisa avisar.
 */
export type OrderReach = "device" | "whatsapp" | "email" | null;

/** Na ordem em que o aviso sai: o e-mail só vale quando nenhum dos outros chega */
export const pickReach = (by: { device: boolean; whatsapp: boolean; email: boolean }): OrderReach => (by.device ? "device" : by.whatsapp ? "whatsapp" : by.email ? "email" : null);

export type StatusNews = { status: string; leadTimeDays: number | null; preferredSlot: string | null; cancelledBy: string | null };

/**
 * Esta mudança vale um e-mail? Pronto (ou saiu para entrega) e cancelado pela loja, sempre. O aceite, só quando o
 * pedido é para outro dia ou hora (encomenda e agendado): no pedido de agora ele seria mais um e-mail por nada.
 */
export function mailsStatus(o: StatusNews): boolean {
  if (o.status === "READY") return true;
  if (o.status === "CANCELLED") return o.cancelledBy !== "CUSTOMER";
  return o.status === "ACCEPTED" && (Boolean(o.leadTimeDays) || isTimedSlot(o.preferredSlot));
}

/** O aviso de que o cliente de um pedido aberto não pode ficar sem: o Pronto. No que já está pronto, o que interessa é se chegou */
export const nextStatus = (status: string): string | null => (["NEW", "ACCEPTED", "READY"].includes(status) ? "READY" : null);
