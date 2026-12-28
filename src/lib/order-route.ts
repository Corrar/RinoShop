import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { distanceKm, type Point } from "./distance";
import { doorQuery } from "./geo";
import { findPlace, findWay, geoapifyKey, knownPlace, MAX_KM, type Address, type Found } from "./geoapify";
import { reserveRoute } from "./map-use";
import { getTrackedOrder } from "./orders";
import type { RouteAnswer, RouteLeg, RouteMiss } from "./route-text";
import { servedCityByName } from "./served-cities";
import { workingStaff } from "./store-team";

/** Rota do pedido pelas ruas: quem pode ver, de onde até onde, e os limites. O trajeto só passa por aqui, não fica */

const no = (why: RouteMiss): RouteAnswer => ({ route: null, why });

const placeSelect = { address: true, store: { select: { id: true, address: true, city: true, state: true, latitude: true, longitude: true } } } satisfies Prisma.OrderSelect;
type Row = Prisma.OrderGetPayload<{ select: typeof placeSelect }>;

/** Só rua e número, com a cidade: complemento e recado não saem daqui */
export function addressOf(address: string, { city, state }: Pick<Row["store"], "city" | "state">, near: Point): Address | null {
  const [street, number = null] = doorQuery(address)?.split(", ") ?? [];
  return street ? { street, number, city, state, near } : null;
}

/** `userId`: quem entrega; null = quem pediu foi o cliente */
async function routeOf(orderId: string, userId: string | null, o: Row, leg: RouteLeg, from: Point | null): Promise<RouteAnswer> {
  if (!geoapifyKey()) return no("off");
  const { store } = o;
  const point = store.latitude !== null && store.longitude !== null ? { lat: store.latitude, lng: store.longitude } : null;
  const near = point ?? servedCityByName(store.city, store.state)?.center;
  if (!near || (from && distanceKm(near, from) > MAX_KM)) return no("unfound");
  const shop = point ?? addressOf(store.address, store, near);
  const ends = [from ?? shop, leg === "store" ? shop : addressOf(o.address, store, near)];
  /** o que já se sabe sem perguntar; undefined = falta buscar */
  const places = ends.map((e) => (!e ? null : "lat" in e ? { at: e, exact: true } : knownPlace(e)));
  if (places.includes(null)) return no("unfound");
  const full = await reserveRoute({ orderId, side: userId ? "RIDER" : "CUSTOMER", storeId: store.id, userId, credits: 1 + places.filter((p) => p === undefined).length });
  if (full) return no(full);
  const found: Found[] = [];
  for (const [i, end] of ends.entries()) {
    const p = places[i] ?? (await findPlace(end as Address));
    if (p === "error") return no("error");
    if (!p || distanceKm(near, p.at) > MAX_KM) return no("unfound");
    found.push(p);
  }
  const [a, b] = found;
  const way = await findWay(a.at, b.at, userId !== null);
  if (way === "error") return no("error");
  return way ? { route: { ...way, to: b.at, exact: b.exact } } : no("unfound");
}

/** null = o pedido não está com esta pessoa agora. `from`: onde ela está; não é guardado */
export async function riderRoute(userId: string, orderId: string, leg: RouteLeg, from: Point | null, now = new Date()): Promise<RouteAnswer | null> {
  const o = await db.order.findFirst({
    where: { id: orderId, channel: "APP", mode: "DELIVERY", status: { in: ["ACCEPTED", "READY"] }, courier: { userId, role: "COURIER", ...workingStaff(now) } },
    select: placeSelect,
  });
  return o && routeOf(orderId, userId, o, leg, from);
}

/** null = sem acesso ao pedido. Sai sempre da posição que o cliente já vê, e some junto com ela */
export async function customerRoute(orderId: string, token: string | null, viewerId: string | null): Promise<RouteAnswer | null> {
  const seen = await getTrackedOrder(orderId, token, viewerId);
  if (!seen) return null;
  const spot = seen.track?.spot;
  const o = spot && (await db.order.findUnique({ where: { id: orderId }, select: { ...placeSelect, offer: { select: { lat: true, lng: true } } } }));
  if (!o) return no("off");
  const answer = await routeOf(orderId, null, o, "door", { lat: spot.lat, lng: spot.lng });
  // a pessoa pode ter desligado, ou entregue, enquanto a rota era feita
  if (answer.route) return (await getTrackedOrder(orderId, token, viewerId))?.track?.spot ? answer : no("off");
  // sem rota, o mapa ainda mostra a casa, se ela foi achada quando a loja escolheu quem entrega
  const { lat, lng } = o.offer ?? {};
  return lat != null && lng != null ? { ...answer, to: { lat, lng } } : answer;
}
