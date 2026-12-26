import { CANCEL_REASONS } from "./constants";

/** O que o aviso de pedido novo mostra ao lojista (as escolhas do cliente estão em choice-ask.ts). */

type ItemLike = { name: string; qty: number; note?: string | null; options?: readonly { name: string }[] };

/** "2× Crepes no palito (Sabor: frango) · 1× Batata frita (Cheddar)": vai no aviso do pedido novo */
export function newOrderItemsText(items: readonly ItemLike[], max = 4): string {
  const shown = items.length > max + 1 ? items.slice(0, max) : items;
  const parts = shown.map((i) => {
    const extra = [...(i.options ?? []).map((o) => o.name), (i.note ?? "").trim()].filter(Boolean).join(", ");
    return `${i.qty}× ${i.name}${extra ? ` (${extra})` : ""}`;
  });
  const rest = items.length - shown.length;
  if (rest > 0) parts.push(`+${rest} ${rest === 1 ? "item" : "itens"}`);
  return parts.join(" · ");
}

/** Link que abre o pedido direto no quadro do painel */
export const orderPanelUrl = (orderId: string) => `/painel/pedidos?pedido=${encodeURIComponent(orderId)}`;

const SERVICE_CANCEL_REASONS = [
  "Sem horário disponível",
  "Profissional indisponível",
  "Endereço fora da área de atendimento",
  "Loja fechada ou sem atendimento agora",
  "Não conseguimos falar com o cliente",
  "Pedido duplicado",
  "Cliente pediu para cancelar",
];
/** Motivos que a loja escolhe ao cancelar; o cliente lê o escolhido */
export const cancelReasons = (service: boolean): string[] => (service ? SERVICE_CANCEL_REASONS : [...CANCEL_REASONS]);
