import { optionsText } from "./cart";
import { CANCEL_REASONS } from "./constants";
import { NO_CHOICE, unitLinesOf, unitParts } from "./order-units";

/** O que o aviso de pedido novo mostra ao lojista (as escolhas do cliente estão em choice-ask.ts). */

type ItemLike = { name: string; qty: number; note?: string | null; options?: readonly { name: string; id?: string; unit?: string }[]; units?: readonly string[] };

/** letras do aviso para as escolhas de um item que vem mais de um, divididas entre as unidades: a tela do celular mostra poucas linhas */
const UNITS_ROOM = 160;
/** nome comprido demais para o aviso (um só não pode tomar o lugar das outras unidades) */
const NAME_ROOM = 30;

/** "Granola, Morango +3": as primeiras que couberem, e quantas faltam. Sempre mostra pelo menos uma */
export function shortNames(names: readonly string[], room: number): string {
  const said = names.map((n) => (n.length > NAME_ROOM ? `${[...n].slice(0, NAME_ROOM - 1).join("").trimEnd()}…` : n));
  let n = said.length;
  while (n > 1 && said.slice(0, n).join(", ").length > room) n--;
  return `${said.slice(0, n).join(", ")}${n < said.length ? ` +${said.length - n}` : ""}`;
}

/** "2× Crepes no palito (Sabor: frango) · 1× Batata frita (Cheddar)": vai no aviso do pedido novo */
export function newOrderItemsText(items: readonly ItemLike[], max = 4): string {
  const shown = items.length > max + 1 ? items.slice(0, max) : items;
  const parts = shown.map((i) => {
    const { general, units } = unitParts(i);
    const note = (i.note ?? "").trim();
    const room = Math.floor(UNITS_ROOM / units.length);
    // a loja sempre lê o nome de todas as unidades: o que se corta são as escolhas
    const extra = units.length
      ? [shortNames(general.map((o) => o.name), UNITS_ROOM), ...units.map((u) => `${u.name}: ${shortNames(u.options.map((o) => o.name), room - u.name.length - 2) || NO_CHOICE}`), note].filter(Boolean).join("; ")
      : [optionsText(general), note].filter(Boolean).join(", ");
    return `${i.qty}× ${i.name}${extra ? ` (${extra})` : ""}`;
  });
  const rest = items.length - shown.length;
  if (rest > 0) parts.push(`+${rest} ${rest === 1 ? "item" : "itens"}`);
  return parts.join(" · ");
}

/** Um item no e-mail do pedido novo, inteiro: com unidades, uma linha para cada ("Açaí 1: Tradicional, Granola") */
export function newOrderItemText(i: ItemLike): string {
  if (!unitParts(i).units.length) return newOrderItemsText([i]);
  const note = (i.note ?? "").trim();
  return [`${i.qty}× ${i.name}`, ...unitLinesOf(i), ...(note ? [`Obs.: ${note}`] : [])].join("\n");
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
/** O motivo que o "Faltou" da agenda grava no pedido (setOrderMissed) */
export const NO_SHOW = "Não compareceu";
/** Cancelado porque a pessoa não foi: para ela, é uma falta, e não a loja que cancelou */
export const wasNoShow = (o: { status: string; cancelledBy: string | null; cancelReason?: string | null }): boolean => o.status === "CANCELLED" && o.cancelledBy === "STORE" && o.cancelReason === NO_SHOW;

/** Motivos que a loja escolhe ao cancelar; o cliente lê o escolhido */
export const cancelReasons = (service: boolean): string[] => (service ? SERVICE_CANCEL_REASONS : [...CANCEL_REASONS]);
