import { dayStart, localDayKey } from "./dates";
import { money, number } from "./format";
import { amountText, type ItemMeasure, type MeasureUnit } from "./measure";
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

type Line = { productId: string; name: string; qty: number; unitPrice?: number; measure?: Pick<ItemMeasure, "unit" | "amount"> | null };
/** `amount`: quanto saiu do item por kg ou medida ("6,5 kg"; "" = trocou de medida no dia e não dá para somar) */
export type TopItem = { name: string; qty: number; amount?: string };

/**
 * O item mais pedido. Por kg cada linha tem quantidade 1, e 30 salgados num pedido só ganhariam do bolo pedido
 * por cinco pessoas: se a loja vendeu algum por medida, conta em quantos pedidos cada item apareceu (empate: valor vendido).
 */
export function topItem(orders: readonly (readonly Line[])[]): TopItem | null {
  const sum = new Map<string, { name: string; qty: number; orders: number; value: number; units: Map<MeasureUnit | null, number> }>();
  let measured = false;
  for (const lines of orders) {
    const seen = new Set<string>();
    for (const l of lines) {
      const cur = sum.get(l.productId) ?? { name: l.name, qty: 0, orders: 0, value: 0, units: new Map() };
      cur.qty += l.qty;
      cur.value += l.qty * (l.unitPrice ?? 0);
      if (!seen.has(l.productId)) cur.orders++;
      seen.add(l.productId);
      const unit = l.measure?.unit ?? null;
      cur.units.set(unit, (cur.units.get(unit) ?? 0) + (l.measure?.amount ?? 0));
      if (unit) measured = true;
      sum.set(l.productId, cur);
    }
  }
  const [best] = [...sum.values()].sort((a, b) => (measured ? b.orders - a.orders || b.value - a.value : 0) || b.qty - a.qty);
  if (!best) return null;
  const [[unit, amount], ...others] = best.units;
  if (!unit && !others.length) return { name: best.name, qty: best.qty };
  return { name: best.name, qty: best.qty, amount: unit && !others.length ? amountText(unit, amount) : "" };
}

export function dailySummaryPush(o: {
  storeId: string;
  storeName: string;
  orders: number;
  /** centavos (pedidos sob orçamento contam 0) */
  total: number;
  top: TopItem | null;
}): PushPayload {
  const count = `${number(o.orders)} ${o.orders === 1 ? "pedido" : "pedidos"}`;
  const value = o.total > 0 ? ` · ${money(o.total)}` : "";
  const much = o.top?.amount ?? (o.top ? number(o.top.qty) : "");
  const top = o.top ? ` Mais pedido: ${o.top.name}${much ? ` (${much})` : ""}.` : "";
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

/** O dia de quem tem fichas de pacientes: só números, nunca um nome. Sem nada hoje, null */
export function clientsTodayPush(o: { storeId: string; storeName: string; visits: number; back: number }): PushPayload | null {
  if (!o.visits && !o.back) return null;
  const visits = o.visits ? `Hoje: ${number(o.visits)} ${o.visits === 1 ? "consulta" : "consultas"}.` : "";
  const back = o.back ? `${number(o.back)} para chamar de volta.` : "";
  return {
    title: o.storeName,
    body: [visits, back].filter(Boolean).join(" "),
    url: o.back ? "/painel/pacientes?filtro=voltar" : "/painel/agenda",
    tag: `vitraa-dia-${o.storeId}`,
    quiet: true,
    calm: true,
  };
}
