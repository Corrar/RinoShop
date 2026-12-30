import { money } from "@/lib/format";
import { packName } from "@/lib/item-check/build";
import { checkDeed, monthsText, packsText, priceText } from "./deeds/check";
import type { Deed, DeedItem, DeedPlace, MonthPack } from "./deeds/types";
import { monthlyOn } from "./months";
import type { GuideItem, GuideReply, ItemChange } from "./types";

/* ==========================================================================
   A sugestão trouxe um item que a loja já tem: os valores que a pessoa
   escreveu não somem. Viram um toque ("Mudar os preços"), com a mesma
   conferência e o mesmo Desfazer das ordens. Puro.
   ========================================================================== */

type Price = { name: string; price: number };
/** O que ela escreveu para este item, com o nome de cada valor */
function told({ fix }: GuideItem): Price[] {
  if (fix.packs?.length) return fix.packs.flatMap((p) => (p.price == null ? [] : [{ name: p.name.toLocaleLowerCase("pt-BR"), price: p.price }]));
  const options = fix.flavors?.items.flatMap((o) => (o.price == null ? [] : [{ name: o.name, price: o.price }])) ?? [];
  return options.length ? options : fix.price == null ? [] : [{ name: "", price: fix.price }];
}
const saidText = (list: readonly Price[]) => `Você escreveu ${list.map((p) => `${p.name} ${money(p.price)}`.trim()).join(" · ")}.`;

/** As durações escritas por cima das que o item já tem */
function monthsDeed(guide: GuideItem, item: DeedItem): Deed | null {
  if (!item.months || !monthlyOn(guide)) return null;
  const fresh = (guide.fix.packs ?? []).flatMap((p): MonthPack[] => (p.price == null ? [] : [{ months: p.units, price: p.price }]));
  const to = [...item.months.filter((m) => !fresh.some((f) => f.months === m.months)), ...fresh].sort((a, b) => a.months - b.months);
  return { kind: "months", id: item.id, from: item.months, to };
}

/** As quantidades escritas por cima das que o item já tem: "2,50 e o cento 200" */
function packsDeed({ fix, monthly }: GuideItem, item: DeedItem): Deed | null {
  if (!item.packs || monthly || fix.mode !== "qty" || fix.flavors || !fix.packs?.length || !fix.packs.every((p) => p.name === packName(p.units))) return null;
  const fresh = fix.packs.flatMap((p) => (p.price == null ? [] : [{ units: p.units, price: p.price }]));
  const to = [...item.packs.filter((p) => !fresh.some((f) => f.units === p.units)), ...fresh].sort((a, b) => a.units - b.units);
  return { kind: "packs", id: item.id, from: item.packs, to };
}

function changeOf(guide: GuideItem, place: DeedPlace): ItemChange | null {
  const item = place.items.find((i) => i.id === guide.existsId);
  const prices = told(guide);
  if (!item || !prices.length) return null;
  const [first] = prices;
  const single = prices.length === 1 && !first.name;
  const deed: Deed | null = monthsDeed(guide, item) ?? packsDeed(guide, item) ?? (single && !item.lock ? { kind: "price", id: item.id, from: item.price, to: first.price, sure: true } : null);
  const seen = deed && checkDeed(deed, place);
  // já está com este preço: não há o que mudar
  if (seen && !seen.ok && "already" in seen) return null;
  const now = deed?.kind === "months" ? ` Hoje: ${monthsText(deed.from)}.` : deed?.kind === "packs" ? ` Hoje: ${packsText(deed.from)}.` : deed ? ` Hoje: ${priceText(item.price)}.` : "";
  return { label: single ? "Mudar o preço" : "Mudar os preços", text: saidText(prices), now: now.trim(), ...(deed && seen?.ok ? { deeds: [deed] } : {}) };
}

/** Só acrescenta: sem item repetido, ou sem a loja à mão, a resposta passa igual */
export function withChanges(reply: GuideReply, place: DeedPlace | null): GuideReply {
  if (!place || !("items" in reply) || !reply.items.some((i) => i.exists)) return reply;
  return { ...reply, items: reply.items.map((i) => (i.exists ? { ...i, change: changeOf(i, place) } : i)) };
}
export const hasKnown = (reply: GuideReply) => "items" in reply && reply.items.some((i) => i.exists);
