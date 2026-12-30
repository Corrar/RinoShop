import type { OptionGroup } from "@/lib/cart";
import type { ChargeTrade } from "@/lib/charge-mode";
import { canUseVariants, cleanVariants, withAxes, type FashionStore, type Variant } from "@/lib/variants";
import type { PickedProduct } from "./pick";
import type { GuideItem } from "./types";

/* ==========================================================================
   Loja de roupa: o item do Assistente com tamanho ou cor já nasce com a
   quantidade de cada um. Sem saber quantas há, entra 1: é o comum na loja
   pequena, e assim ninguém compra três P quando só há um. A tela diz isso.
   ========================================================================== */

/** As opções com o eixo e 1 unidade de cada combinação; null = item sem tamanho nem cor, que fica como está */
export function pieceGrid(store: FashionStore, p: PickedProduct): { options: OptionGroup[]; variants: Variant[] } | null {
  if (!canUseVariants(store, p)) return null;
  const options = withAxes(p.options);
  const variants = cleanVariants([], options).map((v) => ({ ...v, q: 1 }));
  return variants.length ? { options, variants } : null;
}

/** Este item da sugestão entra com 1 unidade de cada tamanho? A mesma regra de `pieceGrid`, antes de gravar */
export const entersCounted = (i: Pick<GuideItem, "fix" | "leadDays" | "exists">, trade: ChargeTrade): boolean =>
  trade === "fashion" && !i.exists && !i.leadDays && !i.fix.build && (i.fix.mode === "fixed" || i.fix.mode === "from") && i.fix.flavors?.max === 1 && i.fix.flavors.items.length > 0 && /^(?:tamanho|cor)$/i.test(i.fix.flavors.title);
