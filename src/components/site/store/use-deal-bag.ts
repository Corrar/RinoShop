import { useMemo } from "react";
import { useStorePage } from "@/components/site/cart/cart-context";
import { dealNames } from "@/lib/deal";

/** A sacola como as promoções precisam ver: o que tem nela, e como a pessoa paga e recebe (`buying`) */
export function useDealBag() {
  const { deals, todayDeals, lines, totals, mode, payment, store, products } = useStorePage();
  const names = useMemo(() => dealNames(products ?? []), [products]);
  const buying = useMemo(() => ({ mode, payment, kind: store.kind, names }), [mode, payment, store.kind, names]);
  return { deals, todayDeals, lines, totals, products, names, buying };
}
