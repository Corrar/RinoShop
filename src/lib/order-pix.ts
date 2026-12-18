/**
 * Pix da loja dentro do pedido: o cliente paga direto para a chave da loja (sem intermediador).
 * Puro: recebe o pedido já lido do banco e diz o que mostrar. Regras em
 * docs/superpowers/specs/2026-12-18-pix-da-loja-design.md.
 */
import type { OrderStatus } from "@prisma/client";
import { buildPixPayload } from "./pix-code";
import { normalizePixKey } from "./pix-key";

/**
 * WAITING: pedido ainda não aceito (o código só aparece depois do aceite)
 * PAY: mostra o código · CLAIMED: o cliente avisou que pagou (o código continua à mão)
 * PAID: a loja confirmou · CANCELLED: cancelado depois que o código apareceu (se pagou, a loja devolve)
 */
export type OrderPixState = "WAITING" | "PAY" | "CLAIMED" | "PAID" | "CANCELLED";

export type OrderPixView = {
  state: OrderPixState;
  /** copia-e-cola (só em PAY e CLAIMED) */
  payload: string | null;
  /** centavos; null = valor a combinar (o app do banco pede o valor) */
  amount: number | null;
  storeName: string;
};

type PricedLines = { total: number; mode: string | null; deliveryCharged: number | null; items: readonly { priceType?: string | null }[] };

/** Valor exato do Pix, ou null quando algo ainda está a combinar (taxa de entrega, "a partir de", orçamento). */
export function orderPixAmount(o: PricedLines): number | null {
  if (o.items.some((i) => i.priceType === "FROM" || i.priceType === "QUOTE")) return null;
  if (o.mode === "DELIVERY" && o.deliveryCharged === null) return null;
  return o.total;
}

export function orderPixView(
  o: PricedLines & {
    pixKey: string | null;
    status: OrderStatus;
    number: number | null;
    pixClaimedAt: Date | string | null;
    paidAt: Date | string | null;
    /** aceito = o cliente já viu o código e pode ter pago sem avisar */
    acceptedAt?: Date | string | null;
    store: { name: string; city: string };
  },
): OrderPixView | null {
  if (!o.pixKey) return null;
  const amount = orderPixAmount(o);
  // preço fechado e nada a pagar (prêmio ou brinde cobriu tudo)
  if (amount !== null && amount <= 0) return null;
  const view = (state: OrderPixState, payload: string | null = null): OrderPixView => ({ state, payload, amount, storeName: o.store.name });
  if (o.status === "CANCELLED") return o.pixClaimedAt || o.paidAt || o.acceptedAt ? view("CANCELLED") : null;
  if (o.paidAt) return view("PAID");
  if (o.status === "NEW") return view("WAITING");
  const payload = buildPixPayload({
    key: o.pixKey,
    amount,
    txid: `PED${o.number ?? ""}`,
    merchantName: o.store.name,
    city: o.store.city,
    info: o.number ? `Pedido ${o.number}` : undefined,
  });
  return view(o.pixClaimedAt ? "CLAIMED" : "PAY", payload);
}

/** Campo "Chave Pix para receber pelo app" do painel: vazio desliga o recurso. */
export function storePixKeyInput(raw: string): { ok: true; key: string | null } | { ok: false; error: string } {
  if (!raw.trim()) return { ok: true, key: null };
  const r = normalizePixKey(raw);
  return r.ok ? { ok: true, key: r.key } : { ok: false, error: r.error };
}
