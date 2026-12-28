import "server-only";
import { z } from "zod";
import type { Point } from "./distance";
import { rateLimit } from "./rate-limit";
import { decodePath, encodePath, lineOf, type RouteStep, type Turn } from "./route-text";

/**
 * Rota pelas ruas e ponto de um endereço, pela Geoapify. Só o nosso servidor fala com ela, e vai o mínimo: dois pontos,
 * ou rua, número e cidade; nada que diga de quem é. Para log, só o código da falha: a chave vai no endereço do pedido.
 */
export type Address = { street: string; number: string | null; city: string; state: string; /** a loja, ou o centro da cidade dela */ near: Point };
/** exact false = achou só a rua, sem o número */
export type Found = { at: Point; exact: boolean };
type Reply<T> = T | null | "error";

export const geoapifyKey = () => process.env.GEOAPIFY_KEY?.trim() || null;

/** o endereço europeu: a Geoapify processa os pedidos dele na União Europeia */
const REAL = "https://api-eu.geoapify.com/v1";
const TIMEOUT_MS = 8_000;
/** Serviço falso da demonstração: só fora de produção e neste computador, para a chave não ir a outro lugar */
function base(): string {
  const fake = process.env.GEOAPIFY_ENDPOINT?.trim();
  return process.env.NODE_ENV !== "production" && fake && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(fake) ? fake.replace(/\/$/, "") : REAL;
}

/** O plano aceita 5 por segundo. São 2 por janela de 1 s: nem na virada entre duas janelas passa de 4 */
async function myTurn(): Promise<boolean> {
  for (let i = 0; i < 20; i++) {
    if (i) await new Promise((r) => setTimeout(r, 250 + Math.random() * 150));
    if ((await rateLimit("geoapify", 2, 1)).ok) return true;
  }
  return false;
}

async function get<T>(path: string, params: Record<string, string>, read: (body: unknown) => T): Promise<Reply<T>> {
  const key = geoapifyKey();
  if (!key || !(await myTurn())) return "error";
  try {
    const res = await fetch(`${base()}${path}?${new URLSearchParams({ ...params, apiKey: key })}`, { method: "GET", signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store", redirect: "error" });
    // 400 = não há caminho entre os dois pontos
    if (res.status === 400) return null;
    if (!res.ok) {
      console.error("rota: a Geoapify respondeu", res.status);
      return "error";
    }
    return read(await res.json());
  } catch (e) {
    // só o nome: a mensagem pode trazer o que foi mandado
    console.error("rota: falhou", e instanceof Error ? e.name : "erro");
    return "error";
  }
}

const round = (v: number) => Math.round(v * 1e5) / 1e5;
const latLng = (p: Point) => `${round(p.lat)},${round(p.lng)}`;
const lngLat = (p: Point) => `${round(p.lng)},${round(p.lat)}`;

/* ---------------- caminho ---------------- */

/** Tipos de manobra da Geoapify; o que não está aqui não aparece na tela */
const TURNS: Record<string, Turn> = {
  StartAt: "start", StartAtRight: "start", StartAtLeft: "start", DestinationReached: "arrive", DestinationReachedRight: "arrive", DestinationReachedLeft: "arrive",
  Straight: "straight", Merge: "straight", SlightRight: "slight-right", Right: "right", SharpRight: "sharp-right", TurnAroundRight: "uturn-right", TurnAroundLeft: "uturn-left",
  SharpLeft: "sharp-left", Left: "left", SlightLeft: "slight-left", ExitRight: "slight-right", ExitLeft: "slight-left", StayRight: "slight-right", StayLeft: "slight-left",
  MergeRight: "slight-right", MergeLeft: "slight-left", Roundabout: "roundabout",
};
const MAX_STEPS = 300;
/** campo opcional ruim fica ausente; `type` de fora da lista ainda diz onde há uma manobra */
const stepReply = z.object({
  from_index: z.number().int().nonnegative(),
  instruction: z.object({ type: z.string().catch(""), streets: z.array(z.unknown()).catch([]), roundabout_exit: z.number().int().positive().optional().catch(undefined) }).catch({ type: "", streets: [] }),
});

const pair = z.tuple([z.number(), z.number()]).rest(z.number());
const wayReply = z.object({
  features: z.array(z.object({ properties: z.object({ distance: z.number(), legs: z.unknown().optional() }), geometry: z.discriminatedUnion("type", [z.object({ type: z.literal("LineString"), coordinates: z.array(pair) }), z.object({ type: z.literal("MultiLineString"), coordinates: z.array(z.array(pair)) })]) })),
});

/** null = não há caminho; "error" = o serviço falhou. `turns`: com as manobras, na mesma chamada e pelo mesmo crédito (só route_details e elevation custam a mais) */
export function findWay(from: Point, to: Point, turns = false): Promise<Reply<{ path: string; meters: number; steps?: RouteStep[] }>> {
  return get("/routing", { waypoints: `${latLng(from)}|${latLng(to)}`, mode: "motorcycle", format: "geojson", ...(turns ? { details: "instruction_details", lang: "pt-BR" } : {}) }, (body) => {
    const [way] = wayReply.parse(body).features;
    if (!way) return null;
    const { geometry: g } = way;
    const points = (g.type === "LineString" ? g.coordinates : g.coordinates.flat()).map(([lng, lat]) => ({ lat, lng }));
    if (points.length < 2) return null;
    const path = encodePath(points);
    const steps = turns ? stepsOf(way.properties.legs, points) : [];
    return { path, meters: Math.round(way.properties.distance), ...(steps.length ? { steps } : {}) };
  });
}

const legsReply = z.array(z.object({ steps: z.array(z.unknown()) }));

/**
 * Metros sobre a linha como a tela a lê (5 casas): a manobra cai no lugar certo dela. O que não se entende vira "unknown", e não some:
 * sem ele, o cartão pularia para a curva seguinte. Sem saber onde, o buraco vai do passo anterior ao seguinte.
 */
function stepsOf(legs: unknown, points: Point[]): RouteStep[] {
  const read = legsReply.safeParse(legs);
  if (!read.success) {
    console.warn("rota: manobras fora do formato");
    return [];
  }
  const { at, total } = lineOf(points.map((p) => decodePath(encodePath([p]))[0]));
  const raw = read.data[0]?.steps ?? [];
  const steps: RouteStep[] = [];
  let [bad, lost] = [0, false];
  const hole = (m: number) => steps.push({ at: Math.round(m), turn: "unknown", street: null });
  for (const one of raw.slice(0, MAX_STEPS)) {
    const step = stepReply.safeParse(one).data;
    const before = steps.at(-1)?.at ?? 0;
    const m = step && at[step.from_index] !== undefined ? Math.round(at[step.from_index]) : -1;
    if (!step || m < before) {
      bad++;
      if (!lost) hole(before);
      lost = true;
      continue;
    }
    if (lost) hole(m);
    lost = false;
    const { type, streets, roundabout_exit: exit } = step.instruction;
    const turn = TURNS[type];
    if (!turn) {
      hole(m);
      continue;
    }
    const street = streets.find((x) => typeof x === "string" && x.trim() !== "") as string | undefined;
    steps.push({ at: m, turn, street: street?.replace(/\s+/g, " ").trim().slice(0, 80) ?? null, ...(turn === "roundabout" && exit ? { exit } : {}) });
  }
  if (lost || raw.length > MAX_STEPS) hole(total);
  // só a conta: o conteúdo diria por onde alguém passa
  if (bad) console.warn("rota: manobras fora do formato", bad);
  return steps;
}

/* ---------------- endereço ---------------- */

/** o endereço tem de ficar até aqui da loja */
export const MAX_KM = 60;
/** abaixo disto, a rua ou a cidade achada pode ser outra */
const SURE = 0.7;
const HOUSE_SURE = 0.9;
const KINDS = ["building", "amenity", "street"];
const MATCHES = ["full_match", "inner_part", "match_by_building", "match_by_street"];

const placeReply = z.object({
  results: z.array(
    z.object({
      lat: z.number(), lon: z.number(), result_type: z.string().nullish(), housenumber: z.string().nullish(), city: z.string().nullish(), country_code: z.string().nullish(),
      rank: z.object({ confidence: z.number().default(0), confidence_city_level: z.number().optional(), confidence_street_level: z.number().optional(), confidence_building_level: z.number().optional(), match_type: z.string().optional() }),
    }),
  ),
});
type Hit = z.infer<typeof placeReply>["results"][number];

const plain = (s: string) => s.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/** O que foi achado é mesmo esta rua, nesta cidade? E o número? */
function judge(hit: Hit, a: Address): Found | null {
  const { rank } = hit;
  // sem o nome da cidade não dá para saber: melhor sem linha do que a casa errada
  if (hit.country_code !== "br" || !hit.city || plain(hit.city) !== plain(a.city)) return null;
  if (!KINDS.includes(hit.result_type ?? "") || !MATCHES.includes(rank.match_type ?? "")) return null;
  if ((rank.confidence_street_level ?? rank.confidence) < SURE || (rank.confidence_city_level ?? 1) < SURE) return null;
  const exact = hit.result_type !== "street" && a.number !== null && plain(hit.housenumber ?? "") === plain(a.number) && (rank.confidence_building_level ?? rank.confidence) >= HOUSE_SURE;
  return { at: { lat: hit.lat, lng: hit.lon }, exact };
}

/** O ponto do endereço fica só na memória deste servidor, por pouco tempo e sem dizer de que pedido é: a rota refeita no caminho não gasta outro crédito */
const KEEP_MS = 30 * 60_000;
const KEEP_MAX = 500;
const known = new Map<string, { until: number; found: Found | null }>();
const keyOf = (a: Address) => [a.street, a.number ?? "", a.city, a.state].map(plain).join("|");
export const forgetPlaces = () => known.clear();

/** undefined = ainda não foi buscado; null = foi, e não existe */
export function knownPlace(a: Address): Found | null | undefined {
  const now = Date.now();
  for (const [k, v] of known) if (v.until <= now) known.delete(k);
  return known.get(keyOf(a))?.found;
}

/** null = não achado, ou achado com dúvida; "error" = o serviço falhou */
export async function findPlace(a: Address): Promise<Reply<Found>> {
  const near = lngLat(a.near);
  const found = await get(
    "/geocode/search",
    { ...(a.number ? { housenumber: a.number } : {}), street: a.street, city: a.city, state: a.state, country: "Brasil", lang: "pt", limit: "1", format: "json", filter: `countrycode:br|circle:${near},${MAX_KM * 1000}`, bias: `proximity:${near}` },
    (body) => {
      const [hit] = placeReply.parse(body).results;
      return hit ? judge(hit, a) : null;
    },
  );
  if (found === "error") return found;
  if (known.size >= KEEP_MAX) known.delete(known.keys().next().value!);
  known.set(keyOf(a), { until: Date.now() + KEEP_MS, found });
  return found;
}
