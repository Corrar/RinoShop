import { dayStart, localDayKey } from "./dates";
import { money, number } from "./format";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import type { PushPayload } from "./push";

/**
 * Resumo de ontem para o lojista (push de manhã, só para quem teve pedido): quantos pedidos,
 * quanto vendeu e o item mais pedido. Funções puras; o envio fica em queries/daily-summary.ts.
 */
const DAY = 86_400_000;

/** O dia local anterior ao envio: [ontem 00:00, hoje 00:00) no relógio da loja */
export function summaryDay(now = new Date(), tz: StoreZone = DEFAULT_ZONE) {
  const until = dayStart(localDayKey(now, tz), tz);
  return { since: new Date(until.getTime() - DAY), until };
}

type Line = { productId: string; name: string; qty: number };

export function topItem(orders: readonly (readonly Line[])[]): { name: string; qty: number } | null {
  const sum = new Map<string, { name: string; qty: number }>();
  for (const lines of orders)
    for (const l of lines) {
      const cur = sum.get(l.productId) ?? { name: l.name, qty: 0 };
      cur.qty += l.qty;
      sum.set(l.productId, cur);
    }
  let best: { name: string; qty: number } | null = null;
  for (const v of sum.values()) if (!best || v.qty > best.qty) best = v;
  return best ? { ...best } : null;
}

export function dailySummaryPush(o: {
  storeId: string;
  storeName: string;
  orders: number;
  /** centavos (pedidos sob orçamento contam 0) */
  total: number;
  top: { name: string; qty: number } | null;
}): PushPayload {
  const count = `${number(o.orders)} ${o.orders === 1 ? "pedido" : "pedidos"}`;
  const value = o.total > 0 ? ` · ${money(o.total)}` : "";
  const top = o.top ? ` Mais pedido: ${o.top.name} (${number(o.top.qty)}).` : "";
  return {
    // sem artigo antes do nome: "na Mercado São José" soaria errado
    title: `Ontem · ${o.storeName}`,
    body: `${count}${value}.${top}`,
    url: "/painel/pedidos/historico",
    // tag própria por loja: não esconde o aviso de pedido novo
    tag: `vitraa-dia-${o.storeId}`,
    quiet: true,
    calm: true,
  };
}
