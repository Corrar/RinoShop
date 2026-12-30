import { dealSaves, giftOff, inDeal, inGift, type DealHint, type DealLine } from "./deal";
import { shownPrice } from "./price-type";
import type { StoreKind } from "./verticals";

/* Sacola: os itens que completam a promoção do dia, para pôr com um toque. Puro, sem tela. */

export const MAX_PICKS = 3;
/** Compre e leve: a pessoa escolhe o sabor dela, então aparecem todos (até este tanto), num trilho */
export const GIFT_PICKS = 12;
/** Falta pouco: um item até este valor acima do que falta ainda não é exagero */
const SLACK = 1000;

type Pickable = Parameters<typeof shownPrice>[0] & {
  id: string;
  section: string;
  available: boolean;
  offHours: boolean;
  stock: number | null;
  leadTimeDays: number | null;
  topRank: number | null;
  requiresPrescription: boolean;
  course?: unknown;
  monthly?: unknown;
};

type Priced = Parameters<typeof shownPrice>[0] & Pick<DealLine, "section" | "measure" | "monthly"> & { id: string };

/** O que a pessoa paga por 1, pelo preço mostrado (com tamanho obrigatório, o menor) */
export function priceNow(p: Parameters<typeof shownPrice>[0]): number {
  const { price, promoPrice } = shownPrice(p);
  return promoPrice != null && promoPrice >= 0 && promoPrice < price ? promoPrice : price;
}

/**
 * Quanto a conta sobe com 1 deste item na sacola, em "compre e leve" (0 = grátis). É a conta da sacola com ele menos a de
 * agora: no 2º item pela metade, quem baixa é o mais barato dos dois; com o teto gasto ou o pedido mínimo longe, é o preço de sempre
 */
export function pickPrice(hint: Pick<DealHint, "deal" | "gift">, p: Priced, lines: readonly DealLine[]): number {
  const price = priceNow(p);
  if (hint.gift <= 0) return price;
  const line = { productId: p.id, qty: 1, lineTotal: price, section: p.section, priceType: p.priceType, measure: p.measure, monthly: p.monthly };
  return price - Math.max(0, dealSaves(hint.deal, [...lines, line]) - dealSaves(hint.deal, lines));
}

/**
 * Compra feita: o que dá para levar com vantagem.
 * Faltam itens: os que participam e fazem o desconto sair, o mais pedido antes e depois a ordem do cardápio.
 * Falta valor: os que fecham a conta gastando menos; se nenhum fecha sem exagero, os que mais ajudam.
 * O que já está na sacola fica por último.
 */
export function dealPicks<P extends Pickable>(hint: DealHint, products: readonly P[], lines: readonly DealLine[], o: { kind: StoreKind }): P[] {
  const { deal, missing, missingMoney: gap, gift } = hint;
  const inBag = new Map<string, number>();
  for (const l of lines) inBag.set(l.productId, (inBag.get(l.productId) ?? 0) + l.qty);
  const byId = new Map(products.map((p) => [p.id, p]));
  // item de encomenda atrasaria o pedido todo: só com prazo que a sacola já tem
  const lead = Math.max(0, ...lines.map((l) => byId.get(l.productId)?.leadTimeDays ?? 0));

  const list = products.flatMap((p, order) => {
    const have = inBag.get(p.id) ?? 0;
    const price = priceNow(p);
    if (!p.available || p.offHours || p.course || p.requiresPrescription || p.priceType === "QUOTE" || price <= 0) return [];
    if ((p.stock !== null && have >= p.stock) || (p.leadTimeDays ?? 0) > lead || (o.kind === "service" && have > 0)) return [];
    const item = { productId: p.id, section: p.section, priceType: p.priceType, measure: p.measure, monthly: p.monthly };
    if (gift > 0) {
      if (!inGift(deal, item) || giftOff(deal, price) <= 0) return [];
    } else if (deal.discountType === "BUY" && missing > 0) {
      // o que se leva pode ainda não estar na sacola: aqui basta completar a compra
      if (!inDeal(deal, item)) return [];
    } else if (deal.discountType === "TIERS" && !inDeal(deal, item)) return [];
    else if (missing > 0) {
      const line: DealLine = { productId: p.id, qty: missing, lineTotal: price * missing, section: p.section, priceType: p.priceType, measure: p.measure, monthly: p.monthly };
      // em conjunto com preço, o item barato demais completaria a quantidade sem baixar nada
      if (!inDeal(deal, line) || dealSaves({ ...deal, minTotal: 0 }, [...lines, line], 1) <= 0) return [];
    }
    return [{ p, price, order, held: have > 0 ? 1 : 0, rank: p.topRank ?? Infinity }];
  });
  type Pick = (typeof list)[number];
  const menu = (a: Pick, b: Pick) => a.held - b.held || (a.rank === b.rank ? 0 : a.rank - b.rank) || a.order - b.order;
  const cut = (l: Pick[], max = MAX_PICKS) => l.slice(0, max).map((x) => x.p);

  if (gift > 0) return cut(list.sort(menu), GIFT_PICKS);
  if (missing > 0) {
    const closes = (x: Pick) => (gap === 0 || x.price * missing >= gap ? 0 : 1);
    return cut(list.sort((a, b) => closes(a) - closes(b) || menu(a, b)));
  }
  const close = list.filter((x) => x.price >= gap && x.price <= gap + Math.max(gap, SLACK));
  return close.length ? cut(close.sort((a, b) => a.held - b.held || a.price - b.price || menu(a, b))) : cut(list.filter((x) => x.price < gap).sort((a, b) => a.held - b.held || b.price - a.price || menu(a, b)));
}
