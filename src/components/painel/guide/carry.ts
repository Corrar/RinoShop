import { parseGuide } from "./guide-state";
import { PREFIX } from "./use-guide";
import type { ChargeMode } from "@/lib/charge-mode";
import { parseMoney } from "@/lib/format";
import type { FormItem } from "@/lib/store-guide/carried";
import type { ChargeForm } from "../charge/form";

export { itemStory } from "@/lib/store-guide/carried";

/* "Explicar o meu caso": o item que está no cadastro vai junto, e a pessoa não escreve de novo. */

/** Como o item cobra na tela, para ir junto. Com um preço para cada opção, vai o menor, como "a partir de" */
export function chargeStory(mode: ChargeMode | "course" | null, { fixed, quote }: Pick<ChargeForm, "fixed" | "quote">): Pick<FormItem, "mode" | "price"> {
  // orçamento com valor de partida: o valor vai junto
  if (mode === "quote") return quote.on && quote.price.trim() ? { mode: "from", price: quote.price } : { mode, price: "" };
  if (mode !== "fixed" && mode !== "from") return { price: "" };
  if (!fixed.on) return { mode, price: fixed.price };
  const rows = fixed.rows.map((r) => r.price).filter((p) => parseMoney(p) > 0);
  const [low] = [...rows].sort((a, b) => parseMoney(a) - parseMoney(b));
  return { mode: new Set(rows.map(parseMoney)).size > 1 ? "from" : mode, price: low ?? "" };
}

/** O que o Assistente guarda, já na tela de contar com esta história. A sugestão que estava lá continua */
export const keptGuide = (raw: string | null, story: string): string => JSON.stringify({ ...parseGuide(raw ?? "{}"), stage: "tell", story });

export function carryToGuide(storeId: string, story: string) {
  if (!story) return;
  try {
    const key = PREFIX + storeId;
    // a linha de baixo é dela: o que escrever ali é a explicação, e não a descrição do item
    sessionStorage.setItem(key, keptGuide(sessionStorage.getItem(key), `${story}\n`));
  } catch {
    /* aba sem espaço ou sem permissão: ela conta lá */
  }
}
