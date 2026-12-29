/** Os cartões de tipo do formulário da promoção e o que a tela decide sozinha (busca, condições, próximo passo). Puro, para a tela e os testes. */
import type { DealType } from "@/lib/deal";
import type { PaymentMethod } from "@/lib/cart";
import { normalize } from "@/lib/utils";
import type { StoreKind } from "@/lib/verticals";
import type { DealItem } from "./deal-utils";
import { canCap, pickType, settled, type DealValues } from "./deal-values";

/** O que a loja escolhe. Brinde e "2º com desconto" são Compre e leve (BUY) com outro nome: assim a loja acha sem pensar na regra */
export const SHAPES = ["FIXED", "PERCENT", "PRICE", "PAY", "BUY", "GIFT", "SECOND", "TIERS", "DELIVERY"] as const satisfies readonly (DealType | "GIFT" | "SECOND")[];
export type DealShape = (typeof SHAPES)[number];

export const SHAPE_NAME: Record<Exclude<DealShape, "DELIVERY">, string> = {
  FIXED: "R$ OFF", PERCENT: "% OFF", PRICE: "Preço especial", PAY: "Leve e pague", BUY: "Compre e leve", GIFT: "Brinde", SECOND: "2º com desconto", TIERS: "Mais por menos",
};

/** O exemplo do cartão: [antes, a vantagem, depois] */
type Example = [string, string, string?];
const COMMON: Record<DealShape, Example> = {
  FIXED: ["", "R$ 5", " no pedido"],
  PERCENT: ["", "10%", " no pedido"],
  PRICE: ["2 peças por ", "R$ 70"],
  PAY: ["Leve 3, ", "pague 2"],
  BUY: ["Cinto por ", "R$ 19"],
  GIFT: ["Meia ", "grátis"],
  SECOND: ["O 2º sai com ", "50%"],
  TIERS: ["10%, 15%, ", "20%"],
  DELIVERY: ["Taxa de entrega ", "R$ 0"],
};
const BY_KIND: Partial<Record<StoreKind, Partial<Record<DealShape, Example>>>> = {
  food: { PRICE: ["2 pizzas por ", "R$ 70"], BUY: ["Suco por ", "R$ 2,99"], GIFT: ["Refri ", "grátis"] },
  service: { PRICE: ["Corte por ", "R$ 30"], PAY: ["Faça 3, ", "pague 2"], BUY: ["Barba por ", "R$ 15"], GIFT: ["Barba ", "grátis"], DELIVERY: ["Taxa de ida ", "R$ 0"] },
};
export const shapeExample = (shape: DealShape, kind: StoreKind): Example => BY_KIND[kind]?.[shape] ?? COMMON[shape];

export const shapeOf = (v: Pick<DealValues, "type" | "getKind" | "getScope">): DealShape | "" =>
  v.type !== "BUY" ? v.type : v.getKind === "FREE" ? "GIFT" : v.getScope === "SAME" ? "SECOND" : "BUY";

type Kept = Pick<DealValues, "type" | "value" | "minQty" | "payQty" | "each" | "getKind" | "getScope" | "getQty" | "tiers" | "receive">;
const KIND = { BUY: "PRICE", GIFT: "FREE", SECOND: "PERCENT" } as const;

/** Toque num cartão: o que ainda serve fica, e voltar devolve o que estava escrito. `kept` vive enquanto a tela está aberta */
export function pickShape(v: DealValues, shape: DealShape, kept: Map<string, Kept>): Partial<DealValues> {
  const from = shapeOf(v);
  if (from === shape) return {};
  kept.set(from, { type: v.type, value: v.value, minQty: v.minQty, payQty: v.payQty, each: v.each, getKind: v.getKind, getScope: v.getScope, getQty: v.getQty, tiers: v.tiers, receive: v.receive });
  const before = kept.get(shape);
  // entrega grátis só na retirada não existe
  const receive = shape === "DELIVERY" ? "" : v.type === "DELIVERY" && before ? before.receive : v.receive;
  // o que se compra precisa ser dito: "loja toda" marcada de saída daria o suco a quem levou uma água
  const scope = shape === "BUY" || shape === "GIFT" ? (v.type !== "BUY" && v.scope === "ALL" ? "" : v.scope) : v.scope || "ALL";
  if (shape !== "BUY" && shape !== "GIFT" && shape !== "SECOND") return { ...(before ?? pickType(v, shape, new Map())), receive, scope };
  const own = v.getScope && v.getScope !== "SAME" ? v.getScope : before?.getScope && before.getScope !== "SAME" ? before.getScope : v.getSections.length ? "SECTIONS" : v.getProductIds.length ? "ITEMS" : "";
  return {
    ...(v.type === "BUY" ? { value: "" } : pickType(v, "BUY", new Map())),
    ...before,
    // entre os três, a compra e a quantidade são as mesmas
    ...(v.type === "BUY" ? { minQty: v.minQty, getQty: v.getQty, each: v.each } : {}),
    getKind: before?.getKind ?? KIND[shape],
    getScope: shape === "SECOND" ? "SAME" : own,
    receive,
    scope,
  };
}

/** A busca do seletor: todas as palavras, em qualquer ordem ("suco 500" acha "Suco de uva 500 ml") */
export function findItems<T extends Pick<DealItem, "name" | "section">>(items: readonly T[], q: string): T[] {
  const words = normalize(q).split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    const text = normalize(`${i.name} ${i.section}`);
    return words.every((w) => text.includes(w));
  });
}

const PAYS: PaymentMethod[] = ["PIX", "CARD", "CASH"];
/** Marca ou desmarca uma forma. Todas as que a loja aceita marcadas = vale em qualquer uma */
export function togglePay(list: readonly PaymentMethod[], p: PaymentMethod, accepted: readonly PaymentMethod[]): PaymentMethod[] {
  const next = PAYS.filter((x) => (x === p ? !list.includes(x) : list.includes(x)));
  return accepted.every((a) => next.includes(a)) ? [] : next;
}

/** Alguma condição de "Mais opções" já está valendo? */
export const moreOn = (v: DealValues): boolean => Boolean(v.minTotal.trim() || (canCap(v) && v.maxOff.trim()) || v.payWith.length || (v.receive && v.type !== "DELIVERY"));

/** O que falta para dizer a regra ao cliente, na ordem da tela; null = nada */
export function nextStep(v: DealValues): string | null {
  if (!v.type) return "Escolha o tipo de promoção";
  const buy = v.type === "BUY";
  if (!settled("scope", v)) return buy ? "Escolha o que o cliente compra" : "Escolha o que participa";
  if (!settled("minQty", v)) return "Diga quantos itens";
  if (buy && !(v.getScope === "SAME" || (v.getScope === "SECTIONS" && v.getSections.length) || (v.getScope === "ITEMS" && v.getProductIds.length))) return "Escolha o que ele leva";
  // sem as condições, o desconto já está completo?
  if (settled("discount", { ...v, minTotal: "", maxOff: "" })) return settled("discount", v) ? null : "Confira as condições";
  if (v.type === "TIERS") return "Complete as faixas";
  if (v.type === "PRICE") return "Diga o preço";
  return buy && v.getKind === "PRICE" ? "Diga por quanto ele leva" : "Diga o desconto";
}

