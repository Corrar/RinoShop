import { closedByHours } from "@/lib/hours";
import { deliveryTimeText, type FeeRange } from "@/lib/delivery-text";
import { money } from "@/lib/format";
import { deliveryLabel, pickupLabel } from "@/lib/verticals";
import type { StoreBasics } from "./types";

/* Etiqueta da loja sobre a foto do item: "★ 4,8 (111) • 40–50 min • R$ 7,00". Só o que a loja preencheu, sem React. */

type TagStore = Pick<
  StoreBasics,
  "name" | "kind" | "garage" | "school" | "neighborhood" | "open" | "openLabel" | "acceptingOrders" | "deliveryAvailable" | "pickupAvailable" | "deliveryTimeMin" | "deliveryTimeMax" | "ratingAvg" | "ratingCount"
>;

/** A entrega como a página da loja já calcula */
export type TagDelivery = {
  /** o cliente escolheu buscar na loja */
  pickup: boolean;
  /** a loja cobra por bairro */
  zoned: boolean;
  /** bairro salvo no aparelho ("" = nenhum) e se a loja entrega nele */
  neighborhood: string;
  served: boolean;
  /** taxa para o bairro salvo, ou a única (null = a combinar) */
  fee: number | null;
  range: FeeRange;
};

/** `free`: em verde; `said`: o que o leitor de tela diz antes ("entrega R$ 7,00") */
export type TagFact = { text: string; free?: boolean; said?: string };
export type StoreTagInfo = {
  /** null = loja ainda sem avaliação ("Novo") */
  rating: { value: string; count: number } | null;
  facts: TagFact[];
};

/** Onde são as aulas. Só serviço vai até a pessoa: a entrega de uma papelaria não é aula em casa */
export const schoolPlace = (s: { kind: string; deliveryAvailable: boolean; pickupAvailable: boolean }) =>
  s.kind !== "service" || !s.deliveryAvailable ? "Aulas na escola" : s.pickupAvailable ? "Aulas na escola ou a domicílio" : "Aulas a domicílio";

/** Nota só com avaliação de verdade */
export function tagRating(s: Pick<StoreBasics, "ratingAvg" | "ratingCount">): StoreTagInfo["rating"] {
  return s.ratingAvg && s.ratingCount ? { value: s.ratingAvg.toFixed(1).replace(".", ","), count: s.ratingCount } : null;
}

const short = (cents: number) => money(cents).replace(/,00$/, "");

/** Taxa curta, para caber na etiqueta; null = nada a dizer */
export function tagFee(kind: StoreBasics["kind"], d: TagDelivery): TagFact | null {
  const free: TagFact = { text: kind === "service" ? "Sem taxa" : "Grátis", free: true };
  if (d.zoned && !(d.neighborhood && d.served)) {
    if (d.neighborhood) return { text: `Não ${kind === "service" ? "atende" : "entrega"} no seu bairro` };
    const { min, max } = d.range;
    if (min == null || max == null) return { text: "Taxa por bairro" };
    if (min === max) return min === 0 ? free : { text: money(min) };
    return { text: `${min === 0 ? "Grátis" : short(min)} a ${short(max)}` };
  }
  if (d.fee == null) return { text: "Taxa a combinar" };
  return d.fee === 0 ? free : { text: money(d.fee) };
}

export function storeTag(s: TagStore, d: TagDelivery): StoreTagInfo {
  const rating = tagRating(s);
  // parada agora: isso no lugar do tempo de entrega, que não vale
  const stopped = !s.acceptingOrders ? "Pausada" : closedByHours(s) ? "Fechada" : null;
  const facts: TagFact[] = [];
  if (s.garage) facts.push({ text: "Visite a loja" });
  else {
    if (stopped) facts.push({ text: stopped });
    if (s.school) facts.push({ text: schoolPlace(s) });
    else if (d.pickup || (!s.deliveryAvailable && s.pickupAvailable)) facts.push({ text: pickupLabel(s.kind) }, ...(stopped ? [] : [{ text: s.neighborhood }]));
    else if (s.deliveryAvailable) {
      const time = s.kind === "service" ? deliveryLabel(s.kind) : deliveryTimeText(s.deliveryTimeMin, s.deliveryTimeMax);
      if (!stopped && time) facts.push({ text: time });
      const fee = tagFee(s.kind, d);
      if (fee) facts.push(fee.free || fee.text.startsWith("R$") ? { ...fee, said: s.kind === "service" ? "deslocamento" : "entrega" } : fee);
    } else facts.push({ text: "Atendimento no local" });
  }
  return { rating, facts: facts.filter((f) => f.text) };
}

/** "Serve até 3 pessoas" (null = a loja não informou) */
export const servesUpTo = (n: number | null | undefined): string | null => (n && n > 0 ? (n === 1 ? "Serve 1 pessoa" : `Serve até ${n} pessoas`) : null);
