/**
 * Detalhes que precisam chegar à loja com o pedido.
 *
 * Muita loja escreve "Consultar sabores" na descrição em vez de cadastrar as opções: o
 * cliente pedia "1× Crepes no palito" e a loja ficava sem saber qual. Aqui está o que a
 * vitrine usa para perguntar o sabor nesses casos e o que o aviso do lojista mostra.
 */
import { NOTE_MAX } from "./cart";

export type FlavorAsk = { label: string; placeholder: string; plural: boolean };

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** "sabor"/"sabores" como palavra (não "saborosa") */
const FLAVOR_WORD = /\bsabor(es)?\b/;
/** a descrição deixa a escolha para o cliente */
const ASKS = /\b(consult|escolh|pergunt|temos|mesmos|quais|qual|varios|diversos|outros|confira)/;
/** "crepes salgados e doces": tem mais de um tipo e o cliente precisa dizer qual */
const SWEET_SAVORY = /\bsalgad[oa]s? e doces?\b|\bdoces? e salgad[oa]s?\b/;
const MANY = /\b(\d+|dois|duas|tres)\s+sabores\b/;

/** Pergunta "Qual sabor?" quando o produto pede sabor mas a loja não cadastrou a opção */
export function flavorAsk(p: { description?: string | null; options: readonly { name: string }[] }): FlavorAsk | null {
  if (p.options.some((g) => FLAVOR_WORD.test(fold(g.name)))) return null;
  const d = fold(p.description ?? "");
  if (!d.trim()) return null;
  const needs = (FLAVOR_WORD.test(d) && ASKS.test(d)) || SWEET_SAVORY.test(d);
  if (!needs) return null;
  const plural = MANY.test(d);
  return plural
    ? { label: "Quais sabores?", placeholder: "Ex.: carne e queijo", plural }
    : { label: "Qual sabor?", placeholder: "Ex.: frango com catupiry", plural };
}

/** Sabor vai na frente da observação, que é o que chega na loja (painel, aviso, WhatsApp) */
export function flavorNote(flavor: string, note: string): string {
  const f = flavor.replace(/\s+/g, " ").trim();
  const n = note.replace(/\s+/g, " ").trim();
  if (!f) return n.slice(0, NOTE_MAX);
  return (n ? `Sabor: ${f} · ${n}` : `Sabor: ${f}`).slice(0, NOTE_MAX);
}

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
