import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { distanceKm, type Point } from "./distance";
import { doorQuery } from "./geo";
import { googleKeys } from "./google-keys";
import { computePath, type Place } from "./google-routes";
import { reserveRoute } from "./map-use";
import { getTrackedOrder } from "./orders";
import type { RouteAnswer, RouteLeg, RouteMiss } from "./route-text";
import { servedCityByName } from "./served-cities";
import { workingStaff } from "./store-team";

/** Rota do pedido pelas ruas: quem pode ver, de onde até onde, e os limites. O trajeto só passa por aqui, não fica */

/** mais longe que isso da loja é outro lugar com o mesmo nome */
const MAX_KM = 60;
const no = (why: RouteMiss): RouteAnswer => ({ route: null, why });

const placeSelect = { address: true, store: { select: { id: true, address: true, city: true, state: true, latitude: true, longitude: true } } } satisfies Prisma.OrderSelect;
type Row = Prisma.OrderGetPayload<{ select: typeof placeSelect }>;

/** Só rua e número, com a cidade: complemento e recado não saem daqui */
function addressOf(address: string, { city, state }: Row["store"]): Place | null {
  const street = doorQuery(address);
  return street ? { address: `${street}, ${city} - ${state}, Brasil` } : null;
}

/** `userId`: quem entrega; null = quem pediu foi o cliente */
async function routeOf(orderId: string, userId: string | null, o: Row, leg: RouteLeg, from: Point | null): Promise<RouteAnswer> {
  const keys = googleKeys();
  if (!keys) return no("off");
  const { store } = o;
  const point = store.latitude !== null && store.longitude !== null ? { lat: store.latitude, lng: store.longitude } : null;
  const near = point ?? servedCityByName(store.city, store.state)?.center;
  const shop = point ?? addressOf(store.address, store);
  const [a, b] = [from ?? shop, leg === "store" ? shop : addressOf(o.address, store)];
  if (!near || !a || !b || (from && distanceKm(near, from) > MAX_KM)) return no("unfound");
  const full = await reserveRoute({ orderId, side: userId ? "RIDER" : "CUSTOMER", storeId: store.id, userId });
  if (full) return no(full);
  const r = await computePath(keys.routes, a, b);
  if (r === "error") return no("error");
  if (!r || r.from === "none" || r.to === "none" || [r.start, r.end].some((p) => distanceKm(near, p) > MAX_KM)) return no("unfound");
  return { route: { path: r.path, meters: r.meters, to: r.end, exact: r.to === "exact" } };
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
  const o = spot && (await db.order.findUnique({ where: { id: orderId }, select: placeSelect }));
  if (!o) return no("off");
  const answer = await routeOf(orderId, null, o, "door", { lat: spot.lat, lng: spot.lng });
  // a pessoa pode ter desligado, ou entregue, enquanto o Google respondia
  return answer.route && !(await getTrackedOrder(orderId, token, viewerId))?.track?.spot ? no("off") : answer;
}
