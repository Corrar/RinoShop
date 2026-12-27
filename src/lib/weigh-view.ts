import { money } from "@/lib/format";
import { orderDiscounts } from "@/lib/cart";
import { UNIT, amountText, isMeasurePart, measuredPrice, needsWeighing, perAmount, weighsTooLittle, weighsTooMuch, type ItemMeasure, type MeasureUnit } from "@/lib/measure";
import { priceEstimate } from "@/lib/price-type";
import { repriceOrder, type AgreedOff } from "@/lib/weigh-order";

/* ==========================================================================
   Pesar o pedido: as contas da tela "Quanto pesou?" e como a quantidade é lida
   pela loja e pelo cliente. Puro: quem grava e cobra é o servidor (weighOrder).
   ========================================================================== */

type Option = { id: string; group: string; name: string; price: number; per?: boolean; role?: string };
/** o que estas contas leem de um item do pedido (OrderItem) */
export type WeighLine = { name: string; qty: number; unitPrice: number; priceType?: string | null; options: readonly Option[]; measure?: ItemMeasure | null };
/** peso digitado por posição do item no pedido (milésimos); null = ainda não deu para ler */
export type Weights = Readonly<Record<number, number | null>>;

/** grupo dos materiais montado no cadastro (charge-mode): soma por kg, mas não é o sabor */
const FINISH_GROUP = "Acabamento";

/** Itens que a loja pesa ou mede, com a posição deles no pedido */
export const weighItems = <T extends WeighLine>(items: readonly T[]) =>
  items.flatMap((item, index) => (item.measure?.weigh ? [{ index, item, measure: item.measure }] : []));

/** Tudo o que se confere neste pedido é peso? (senão é medida: m², litro…) */
export const byWeight = (items: readonly WeighLine[]) => weighItems(items).every((x) => UNIT[x.measure.unit].group === "Peso");

/** Dá para corrigir o peso: pronto, e o cliente ainda não pagou nem avisou que pagou */
export const canReweigh = (o: { status: string; items: readonly WeighLine[]; pix?: { state: string } | null }) =>
  o.status === "READY" && o.pix?.state !== "CLAIMED" && o.pix?.state !== "PAID" && weighItems(o.items).length > 0;

/** escolhas do item sem a que diz a quantidade ("2 kg") */
export const choicesOf = <T extends { id: string }>(options: readonly T[]) => options.filter((o) => !isMeasurePart(o.id));

/** Cada parte do valor neste peso. O preço do kg vai junto com o sabor: "Leitinho · R$ 75,00 /kg" */
export function weighLines(item: WeighLine, amount: number): { label: string; value: number }[] {
  const m = item.measure!;
  const short = UNIT[m.unit].short;
  const options = choicesOf(item.options);
  const flavor = options.find((o) => o.per && o.group !== FINISH_GROUP);
  return [
    { label: `${flavor?.name ?? item.name} · ${money(m.rate + (flavor?.price ?? 0))} ${short}`, value: perAmount(m.rate, amount) + (flavor ? perAmount(flavor.price, amount) : 0) },
    ...options
      .filter((o) => o !== flavor && o.price > 0)
      .map((o) => (o.per ? { label: `${o.name} · ${money(o.price)} ${short}`, value: perAmount(o.price, amount) } : { label: o.name, value: o.price })),
  ];
}

/** Valor do item neste peso (a mesma conta do servidor) */
export const weighPrice = (item: WeighLine, amount: number) => measuredPrice(item.measure!.rate, item.options, amount);

type Totals = {
  items: readonly WeighLine[];
  subtotal: number;
  discount: number;
  deliveryCharged: number | null;
  total: number;
  loyaltyDiscount?: number | null;
  /** o desconto combinado no pedido (AgreedOff); ausente = não veio, e com desconto nos itens o total só fecha no servidor */
  off?: AgreedOff | null;
};

/**
 * O pedido com estes pesos, pela mesma conta do servidor (repriceOrder). `total` null: falta um peso, ou há desconto
 * nos itens e não se sabe a regra dele. `seen`: o que o cliente viu ao pedir (null = não dá para saber). `others`: o que não se pesa
 */
export function weighTotals(o: Totals, weights: Weights): { items: number | null; total: number | null; seen: number | null; others: number } {
  const weighed = weighItems(o.items);
  const now = weighed.reduce((s, { item }) => s + item.qty * item.unitPrice, 0);
  const asked = weighed.reduce((s, { item, measure }) => s + weighPrice(item, measure.asked), 0);
  const others = o.subtotal - now;
  const off = orderDiscounts(o);
  const known = o.off !== undefined || off.items + off.loyalty === 0;
  const total = (items: number) => (known ? repriceOrder({ ...o, loyaltyDiscount: o.loyaltyDiscount ?? 0 }, items, o.off ?? null).total : null);
  const seen = asked === now ? o.total : total(others + asked);
  if (weighed.some(({ index }) => weights[index] == null)) return { items: null, total: null, seen, others };
  const items = others + weighed.reduce((s, { item, index }) => s + weighPrice(item, weights[index]!), 0);
  return { items, total: total(items), seen, others };
}

const verb = (unit: MeasureUnit) => (UNIT[unit].group === "Peso" ? "pesou" : "deu");
const weighedText = (m: Pick<ItemMeasure, "unit" | "asked">, amount: number) => `pediu ${amountText(m.unit, m.asked)}, ${verb(m.unit)} ${amountText(m.unit, amount)}`;

/** Itens que passaram muito do pedido (mais de 15%): a loja combina com o cliente antes */
export const overAsked = (items: readonly WeighLine[], weights: Weights): string[] =>
  weighItems(items).flatMap(({ index, item, measure }) => {
    const amount = weights[index];
    return amount != null && weighsTooMuch(measure.asked, amount) ? [`${item.name}: ${weighedText(measure, amount)}`] : [];
  });

/** Itens que deram menos da metade do pedido: quase sempre faltou um número ("0,2" no lugar de "2") */
export const underAsked = (items: readonly WeighLine[], weights: Weights): string[] =>
  weighItems(items).flatMap(({ index, item, measure }) => {
    const amount = weights[index];
    return amount != null && weighsTooLittle(measure.asked, amount) ? [`${item.name}: ${weighedText(measure, amount)}`] : [];
  });

/** Pesos longe do que foi pedido, para mais ou para menos: o segundo toque que o servidor também exige (null = nada a perguntar) */
export function farFromAsked(items: readonly WeighLine[], weights: Weights): { title: string; lines: string[] } | null {
  const over = overAsked(items, weights);
  const lines = [...over, ...underAsked(items, weights)];
  return lines.length ? { title: over.length ? "Passou bastante do pedido" : "Deu bem menos que o pedido", lines } : null;
}

/** O nome do total depois de pesar: só é "final" quando não falta combinar outro item nem a entrega */
export function totalLabel(o: { mode: string | null; deliveryCharged: number | null; items: readonly { priceType?: string | null }[] }): string {
  const fee = o.mode === "DELIVERY" && o.deliveryCharged === null;
  if (priceEstimate(o.items.map((i) => (i.priceType === "ABOUT" ? null : i.priceType)))) return `Total até agora${fee ? ", sem a entrega" : ""}`;
  return fee ? "Total sem a entrega" : "Total final";
}

/** unidade que a loja digita, ao lado do campo */
export const FIELD_UNIT: Record<MeasureUnit, string> = { kg: "kg", "100g": "g", l: "litros", m: "metros", m2: "m²", hora: "horas", diaria: "diárias" };

/** Embaixo do campo que não deu para ler */
export const weighTypo = (unit: MeasureUnit) =>
  UNIT[unit].group === "Peso"
    ? `Escreva o peso em ${unit === "100g" ? "gramas, como 350" : "kg, como 2,15"}.`
    : `Escreva a ${UNIT[unit].group.toLowerCase() === "medida" ? "medida" : "quantidade"} em ${FIELD_UNIT[unit]}, como 2,5.`;

/** "2 kg"; depois de pesar, "Pediu 2 kg, pesou 2,15 kg" (peso igual ao pedido não repete) */
export function measureLine(m: ItemMeasure): string {
  if (!m.done || m.amount === m.asked) return amountText(m.unit, m.amount);
  const t = weighedText(m, m.amount);
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const lower = (t: string) => t.replace(/^P/, "p");

/** Item numa linha só: "2× Refrigerante", "Bolo de festa (2 kg)" */
export const itemLineText = (i: Pick<WeighLine, "name" | "qty" | "measure">) => (i.measure ? `${i.name} (${lower(measureLine(i.measure))})` : `${i.qty}× ${i.name}`);

/** Só as quantidades por medida do pedido ("2 kg"), para a lista que não mostra os itens; null = não tem */
export function measuredNote(items: readonly Pick<WeighLine, "measure">[]): string | null {
  return items.flatMap((i) => (i.measure ? [lower(measureLine(i.measure))] : [])).join(" + ") || null;
}

/**
 * Acréscimo de uma escolha: "+R$ 25,00" ou, por medida, "+R$ 15,00 /kg"; null = já incluso. Quantidade e sabor (`role`)
 * são o preço do item, guardado como diferença: mostrar "+R$ 55,00" ao lado do sabor seria uma conta que ninguém fez
 */
export const optionPriceText = (o: Pick<Option, "price" | "per" | "role">, measure?: ItemMeasure | null) =>
  o.price > 0 && !o.role ? `+${money(o.price)}${o.per && measure ? ` ${UNIT[measure.unit].short}` : ""}` : null;

/** Por que o total ainda não fechou, para a loja e para o cliente; null = fechado */
export function openValueText(items: readonly WeighLine[]): { store: string; customer: string } | null {
  const estimate = priceEstimate(items.map((i) => i.priceType));
  if (!estimate) return null;
  if (estimate !== "ABOUT" || !needsWeighing(items)) return { store: "Valor em aberto: combine o valor final com o cliente antes de fazer.", customer: "O valor final a loja confirma com você." };
  const weight = byWeight(items);
  return {
    store: `Valor aproximado: ao marcar pronto, você diz quanto ${weight ? "pesou" : "deu"} e o cliente recebe o total certo.`,
    customer: `Valor aproximado. A loja ${weight ? "pesa" : "mede"} quando ficar pronto, e o total certo aparece aqui.`,
  };
}
