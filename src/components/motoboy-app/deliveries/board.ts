import { orderNumber } from "@/lib/constants";
import type { RiderBoard, RiderStore } from "@/lib/courier/app-deliveries";
import type { DeliveryAsk } from "@/lib/courier/offer-text";
import type { Delivery, DoneDelivery } from "@/lib/staff";
import type { RiderPin } from "../rider-map";

/* Contas da tela inicial, sem nada de servidor nem de tela */

export type Offer = Delivery & { ask: DeliveryAsk };
type Row<D> = { d: D; store: RiderStore };

const rows = (b: RiderBoard): Row<Delivery>[] => b.stores.flatMap(({ store, open }) => open.map((d) => ({ d, store })));
const isOffer = (x: Row<Delivery>): x is Row<Offer> => x.d.status === "ACCEPTED" && Boolean(x.d.ask && !x.d.ask.accepted);

/** Pedidos novos, à espera de "Aceitar pedido" */
export const offersOf = (b: RiderBoard): Row<Offer>[] => rows(b).filter(isOffer);

/** As que já são dele, numa lista só: a caminho primeiro, depois as que ainda estão na loja */
export function flatten(b: RiderBoard): Row<Delivery>[] {
  const all = rows(b).filter((x) => !isOffer(x));
  return [...all.filter((x) => x.d.status === "READY"), ...all.filter((x) => x.d.status !== "READY")];
}

export type Focus = Row<Delivery> & { offer: boolean };
/** O pedido que está no mapa: o que a pessoa escolheu, ou o do alto da lista */
export function focusOf(b: RiderBoard, pick: string | null): Focus | null {
  const all = [...offersOf(b).map((x) => ({ ...x, offer: true })), ...flatten(b).map((x) => ({ ...x, offer: false }))];
  return all.find((x) => x.d.id === pick) ?? all[0] ?? null;
}

/** "2 a caminho, 1 na loja"; null = nenhuma */
export function summary(b: RiderBoard): string | null {
  const all = flatten(b);
  const road = all.filter((x) => x.d.status === "READY").length;
  const shop = all.length - road;
  return [road && `${road} a caminho`, shop && `${shop} na loja`].filter(Boolean).join(", ") || null;
}

/** Feitas nas últimas 24 horas, de todas as lojas, da mais nova */
export const doneOf = (b: RiderBoard): Row<DoneDelivery>[] =>
  b.stores.flatMap(({ store, done }) => done.map((d) => ({ d, store }))).sort((x, y) => y.d.completedAt.localeCompare(x.d.completedAt));

/** Por que a lista está vazia. none: tem loja, falta pedido. door: a loja ainda não conferiu na porta. away: nenhuma loja hoje */
export function emptyOf(b: RiderBoard): "none" | "door" | "away" | null {
  if (b.stores.length) return b.stores.some((s) => s.open.length) ? null : "none";
  return b.days.some((d) => d.stage === "BOOKED" || d.stage === "ARRIVED") ? "door" : "away";
}

/** O valor do pedido novo. `hired`: contratado do dia pela rede. null = entregador fixo, que acerta por fora: a tela não fala de valor */
export function payText(ask: DeliveryAsk, hired: boolean): { lead: string | null; cents: number | null; text: string } | null {
  if (ask.cents !== null) return { lead: ask.from ? "A partir de" : null, cents: ask.cents, text: "por esta entrega" };
  return hired ? { lead: null, cents: null, text: "Na sua diária" } : null;
}

/** O pedido escolhido; sem escolha, o primeiro pedido novo; sem ele, todas as entregas; sem nenhuma, as lojas de hoje */
export function pinsOf(b: RiderBoard, pick: string | null = null): RiderPin[] {
  const shop = (s: RiderStore, at: DeliveryAsk["store"], label: string): RiderPin[] => (at ? [{ id: `loja-${s.slug}`, kind: "store", label, ...at }] : []);
  const one = focusOf(b, pick);
  if (one && (one.offer || one.d.id === pick)) {
    const { d, store } = one;
    return [...shop(store, d.ask?.store ?? store.point, "Coleta"), ...(d.ask?.door ? [{ id: d.id, kind: "door" as const, label: "Entrega", ...d.ask.door }] : [])];
  }
  const open = flatten(b);
  if (open.length) {
    const busy = b.stores.filter((s) => s.open.length);
    return [
      ...busy.flatMap(({ store }) => shop(store, store.point ?? open.find((x) => x.store.slug === store.slug && x.d.ask?.store)?.d.ask?.store ?? null, store.name)),
      ...open.flatMap(({ d }) => (d.ask?.door ? [{ id: d.id, kind: "door" as const, label: orderNumber(d.number), ...d.ask.door }] : [])),
    ];
  }
  if (b.stores.length) return b.stores.flatMap(({ store }) => shop(store, store.point, store.name));
  return b.days.flatMap((d) => (d.point ? [{ id: `loja-${d.id}`, kind: "store" as const, label: d.storeName, ...d.point }] : []));
}
