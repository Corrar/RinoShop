import { orderNumber } from "@/lib/constants";
import type { RiderBoard, RiderStore } from "@/lib/courier/app-deliveries";
import type { DeliveryAsk } from "@/lib/courier/offer-text";
import { distanceKm, type Point } from "@/lib/distance";
import type { Delivery, DoneDelivery } from "@/lib/staff";
import type { RiderPin } from "../rider-map";
import type { Stop } from "../nav/nav-map";
import { isReturning } from "@/components/equipe/fail-state";

/* Contas da tela inicial, sem nada de servidor nem de tela */

export type Offer = Delivery & { ask: DeliveryAsk };
type Row<D> = { d: D; store: RiderStore };

const rows = (b: RiderBoard): Row<Delivery>[] => b.stores.flatMap(({ store, open }) => open.map((d) => ({ d, store })));
const isOffer = (x: Row<Delivery>): x is Row<Offer> => x.d.status === "ACCEPTED" && Boolean(x.d.ask && !x.d.ask.accepted);

/** Pedidos novos, à espera de "Aceitar pedido" */
export const offersOf = (b: RiderBoard): Row<Offer>[] => rows(b).filter(isOffer);

/** As que já são dele, numa lista só, na ordem que a pessoa montou; as outras depois, a caminho primeiro */
export function flatten(b: RiderBoard, order: string[] = []): Row<Delivery>[] {
  const all = rows(b).filter((x) => !isOffer(x));
  const usual = [...all.filter((x) => x.d.status === "READY"), ...all.filter((x) => x.d.status !== "READY")];
  return [...order.flatMap((id) => usual.filter((x) => x.d.id === id)), ...usual.filter((x) => !order.includes(x.d.id))];
}

/** A lista com esta parada uma posição antes (-1) ou depois (1) */
export function moveStop(ids: string[], id: string, by: -1 | 1): string[] {
  const i = ids.indexOf(id);
  const other = ids[i + by];
  return i < 0 || !other ? ids : ids.map((x) => (x === id ? other : x === other ? id : x));
}

/** As paradas por proximidade, em linha reta: a caminho primeiro, e cada uma é a mais perto da anterior. null = falta o ponto de algum endereço, ou já está assim */
export function nearOrder(b: RiderBoard, order: string[], from: Point): string[] | null {
  const now = flatten(b, order).filter((x) => !isReturning(x.d));
  const door = (x: Row<Delivery>) => x.d.ask?.door ?? null;
  if (now.length < 2 || !now.every(door)) return null;
  const ids: string[] = [];
  let at = from;
  for (const going of [true, false]) {
    const left = now.filter((x) => (x.d.status === "READY") === going);
    // o que ainda vai buscar começa da loja
    if (!going) at = left[0]?.store.point ?? at;
    while (left.length) {
      const next = left.reduce((a, x) => (distanceKm(at, door(x)!) < distanceKm(at, door(a)!) ? x : a));
      ids.push(next.d.id);
      at = door(next)!;
      left.splice(left.indexOf(next), 1);
    }
  }
  return ids.join() === now.map((x) => x.d.id).join() ? null : ids;
}

/** O número de cada parada, o mesmo na lista e no mapa. Com uma entrega só, nenhum */
export function numbersOf(b: RiderBoard, order: string[]): Map<string, number> {
  const all = flatten(b, order);
  return new Map(all.length > 1 ? all.map((x, i) => [x.d.id, i + 1]) : []);
}

/** Para onde a pessoa vai agora: a loja, enquanto não saiu dela ou quando volta com o pedido; no meio, o cliente */
export const placeOf = ({ d, store }: Row<Delivery>): { kind: "store" | "door"; title: string } => (d.status === "READY" && !isReturning(d) ? { kind: "door", title: d.address } : { kind: "store", title: store.name });

export type Step = { does: "arrive" | "advance" | "code"; label: string };
/** O botão grande de quem está navegando. "arrive" avisa a loja; sair sem tocar nele também vale na lista */
export function stepOf(d: Delivery, arrived: boolean): Step | null {
  // voltando com o pedido: quem encerra é a loja
  if (isReturning(d)) return null;
  if (d.status !== "READY") return arrived ? { does: "advance", label: "Saí para entregar" } : { does: "arrive", label: "Cheguei na loja" };
  if (!d.handoff) return { does: "advance", label: "Marcar como entregue" };
  if (d.handoff.triesLeft > 0) return { does: "code", label: "Digitar o código" };
  return { does: "code", label: d.handoff.asked ? "Esperando a loja confirmar" : "Pedir para a loja confirmar" };
}

export type Focus = Row<Delivery> & { offer: boolean };
/** O pedido que está no mapa: o que a pessoa escolheu, ou o do alto da lista */
export function focusOf(b: RiderBoard, pick: string | null, order: string[] = [], /** navegando: pedido novo não toma o lugar da entrega */ riding = false): Focus | null {
  const all = [...(riding ? [] : offersOf(b)).map((x) => ({ ...x, offer: true })), ...flatten(b, order).map((x) => ({ ...x, offer: false }))];
  return all.find((x) => x.d.id === pick) ?? all[0] ?? null;
}

/** "2 a caminho, 1 voltando, 1 na loja"; null = nenhuma */
export function summary(b: RiderBoard): string | null {
  const all = flatten(b);
  const back = all.filter((x) => isReturning(x.d)).length;
  const road = all.filter((x) => x.d.status === "READY").length - back;
  const shop = all.length - road - back;
  return [road && `${road} a caminho`, back && `${back} voltando`, shop && `${shop} na loja`].filter(Boolean).join(", ") || null;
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
export function pinsOf(b: RiderBoard, pick: string | null = null, order: string[] = []): RiderPin[] {
  const shop = (s: RiderStore, at: DeliveryAsk["store"], label: string): RiderPin[] => (at ? [{ id: `loja-${s.slug}`, kind: "store", label, ...at }] : []);
  const n = numbersOf(b, order);
  const one = focusOf(b, pick, order);
  if (one && (one.offer || one.d.id === pick)) {
    const { d, store } = one;
    return [...shop(store, d.ask?.store ?? store.point, store.name), ...(d.ask?.door && !isReturning(d) ? [{ id: d.id, kind: "door" as const, label: "Entrega", n: n.get(d.id), ...d.ask.door }] : [])];
  }
  const open = flatten(b, order);
  if (open.length) {
    const busy = b.stores.filter((s) => s.open.length);
    return [
      ...busy.flatMap(({ store }) => shop(store, store.point ?? open.find((x) => x.store.slug === store.slug && x.d.ask?.store)?.d.ask?.store ?? null, store.name)),
      ...open.flatMap(({ d }) => (d.ask?.door && !isReturning(d) ? [{ id: d.id, kind: "door" as const, label: orderNumber(d.number), n: n.get(d.id), ...d.ask.door }] : [])),
    ];
  }
  if (b.stores.length) return b.stores.flatMap(({ store }) => shop(store, store.point, store.name));
  return b.days.flatMap((d) => (d.point ? [{ id: `loja-${d.id}`, kind: "store" as const, label: d.storeName, ...d.point }] : []));
}

/** Os pontos de quem navega: o destino de agora (`current`) e as outras casas, com o número de cada parada. Buscando, a casa do próprio pedido vem logo depois da loja */
export function stopsOf(b: RiderBoard, order: string[], focus: Focus): Stop[] {
  const n = numbersOf(b, order);
  const { d, store } = focus;
  const { kind } = placeOf(focus);
  const shop = store.point ?? d.ask?.store;
  const house = (x: Delivery, more: Partial<Stop> = {}): Stop[] => (x.ask?.door && !isReturning(x) ? [{ id: x.id, kind: "door", n: n.get(x.id), ...more, ...x.ask.door }] : []);
  return [
    ...(kind === "store" && shop ? [{ id: `loja-${store.slug}`, kind, label: store.name, current: true, ...shop }] : []),
    ...house(d, { label: "Entrega", ...(kind === "door" ? { current: true } : {}) }),
    ...flatten(b, order).flatMap((x) => (x.d.id === d.id ? [] : house(x.d))),
  ];
}

/** O trecho termina na loja? */
export const toStore = (leg: string | null | undefined): boolean => Boolean(leg) && !leg!.startsWith("door");

/** A ponta da rota é o ponto mais certo do lugar para onde ela vai: a loja ou a casa do pedido de agora */
export function aimed(stops: Stop[], to: Point | null, leg: string | null): Stop[] {
  const end = to && leg ? stops.find((s) => s.kind === (toStore(leg) ? "store" : "door")) : null;
  return end ? stops.map((s) => (s === end ? { ...s, lat: to!.lat, lng: to!.lng } : s)) : stops;
}
