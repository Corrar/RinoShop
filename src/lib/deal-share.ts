/** Textos para a loja divulgar a promoção. Puro, para a tela e os testes. */
import { dealNote, dealRule, dealWhen, type Deal, type DealNames } from "./deal";
import { oneLine } from "./multiline";
import type { StoreKind } from "./verticals";

const phrase = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);
const clean = (s: string) => oneLine(s).replace(/\s+/g, " ").trim();

/**
 * Mensagem pronta para o WhatsApp ou a legenda: nome em negrito, a regra, quando vale e o link.
 * `items`: nomes dos itens escolhidos um a um, quando são poucos (a regra só diz "itens da promoção")
 */
export function dealShareText(d: Deal, storeName: string, url: string, o: { kind?: StoreKind; items?: readonly string[]; /** dealNames(itens da loja) */ names?: DealNames } = {}): string {
  const rule = dealRule(d, o.kind, o.names) + (o.items?.length ? `: ${o.items.map(clean).join(", ")}` : "");
  const lines = [phrase(rule), dealNote(d), clean(d.description) && phrase(clean(d.description)), phrase(dealWhen(d))].filter(Boolean);
  // asterisco do nome quebraria o negrito do WhatsApp
  return `*${clean(d.title).replace(/\*/g, "")}*\n${clean(storeName)}\n\n${lines.join("\n")}\n\n${o.kind === "service" ? "Agende" : "Peça"} pelo app: ${url}`;
}

/** Os nomes dos itens escolhidos um a um, quando cabem na mensagem e na imagem (até 3); [] = a regra já basta */
export function dealItemNames(d: Pick<Deal, "productIds" | "discountType">, items: readonly { id: string; name: string }[]): string[] {
  // compre e leve: a frase já diz os dois lados, e a lista embaralharia o que se compra com o que se leva
  if (d.discountType === "BUY") return [];
  const names = items.filter((i) => d.productIds.includes(i.id)).map((i) => i.name);
  return names.length <= 3 ? names : [];
}
