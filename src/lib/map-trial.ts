import "server-only";
import { distanceKm, type Point } from "./distance";
import { findPlace, findWay, geoapifyKey, knownPlace, MAX_KM, type Found } from "./geoapify";
import { addressOf } from "./order-route";
import { memoryRateLimit } from "./rate-limit";
import type { RouteMiss, RoutePath } from "./route-text";
import type { ServedCity } from "./served-cities";

/**
 * Página de teste do mapa (/teste-mapa): as mesmas peças da rota do pedido, com um endereço digitado na hora. Não existe
 * em produção e não depende do banco. O que foi digitado não é gravado: como no app, o ponto achado fica por pouco
 * tempo na memória deste servidor, para não gastar outro crédito.
 */

/** Conferido a cada pedido. Na dúvida, fechado */
export function trialOpen(): boolean {
  const on = process.env.VERCEL_ENV;
  return on === "preview" || (process.env.NODE_ENV === "development" && on !== "production");
}

/** number = achou o número; street = só a rua; none = não achou; unread = o texto não começa como rua; point = a tela mandou o ponto; error = o serviço falhou; null = não chegou a procurar */
export type TrialEnd = { how: "number" | "street" | "none" | "unread" | "point" | "error" | null; /** a rua e o número procurados */ asked: string | null; at: Point | null };
/** far = longe da cidade; noway = não há caminho entre os dois; null = falta uma das pontas */
export type TrialMiss = Exclude<RouteMiss, "unfound"> | "far" | "noway" | null;
export type TrialAnswer = { from: TrialEnd; to: TrialEnd } & ({ route: RoutePath } | { route: null; why: TrialMiss });

/** por instância: só para um engano não gastar a cota do app */
const DAY_CREDITS = 200;
const GAP_SEC = 2;

export async function traceTrial(city: ServedCity, from: string | Point, to: string | Point): Promise<TrialAnswer> {
  const near = city.center;
  const asks = [from, to].map((x) => (typeof x === "string" ? addressOf(x, { city: city.name, state: city.uf }, near) : x));
  const ends = asks.map((a): TrialEnd => {
    if (!a) return { how: "unread", asked: null, at: null };
    return "lat" in a ? { how: "point", asked: null, at: a } : { how: null, asked: [a.street, a.number].filter(Boolean).join(", "), at: null };
  });
  const no = (why: TrialMiss): TrialAnswer => ({ from: ends[0], to: ends[1], route: null, why });

  if (!geoapifyKey()) return no("off");
  if (ends.some((e) => e.at && distanceKm(near, e.at) > MAX_KM)) return no("far");
  if (!memoryRateLimit("teste-mapa:vez", 1, GAP_SEC).ok) return no("wait");
  /** o que já se sabe sem perguntar; undefined = falta buscar */
  const known = asks.map((a) => (!a ? null : "lat" in a ? { at: a, exact: true } : knownPlace(a)));
  const credits = known.filter((k) => k === undefined).length + (known.includes(null) ? 0 : 1);
  if (credits && !memoryRateLimit("teste-mapa:dia", DAY_CREDITS, 86_400, credits).ok) return no("limit");

  const found: (Found | null)[] = [];
  for (const [i, a] of asks.entries()) {
    const k = known[i];
    const f = k === undefined && a && !("lat" in a) ? await findPlace(a) : (k ?? null);
    if (f === "error") ends[i].how = "error";
    else if (ends[i].how === null) Object.assign(ends[i], { how: !f ? "none" : f.exact ? "number" : "street", at: f?.at ?? null });
    found.push(f === "error" ? null : f);
  }
  if (ends.some((e) => e.how === "error")) return no("error");
  const [a, b] = found;
  if (!a || !b) return no(null);
  const way = await findWay(a.at, b.at, true);
  if (way === "error") return no("error");
  return way ? { from: ends[0], to: ends[1], route: { ...way, to: b.at, exact: b.exact } } : no("noway");
}
