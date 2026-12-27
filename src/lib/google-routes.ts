import "server-only";
import { z } from "zod";
import type { Point } from "./distance";

/**
 * Trajeto pelas ruas, pela Routes API do Google. Vai só o começo e o fim: ponto, ou rua com número e cidade; nada que
 * diga de quem é. O resultado não é guardado em lugar nenhum (regra do Google), e nada daqui vai para log além do
 * código da falha.
 */
export type Place = Point | { address: string };
/** O que o Google achou de um endereço. Ponto é sempre "exact" */
export type Match = "exact" | "street" | "none";
export type GooglePath = { path: string; meters: number; start: Point; end: Point; from: Match; to: Match };

const REAL = "https://routes.googleapis.com/directions/v2:computeRoutes";
const TIMEOUT_MS = 8_000;
/** só o que a tela usa: campo a mais pode mudar a tarifa */
const FIELDS = ["routes.distanceMeters", "routes.polyline.encodedPolyline", "routes.legs.startLocation", "routes.legs.endLocation", "geocodingResults.origin", "geocodingResults.destination"].join(",");
const HOUSE = ["street_address", "premise", "subpremise"];

/** Serviço falso da demonstração: só fora de produção e neste computador, para a chave não ir a outro lugar */
function endpoint(): string {
  const fake = process.env.GOOGLE_ROUTES_ENDPOINT?.trim();
  return process.env.NODE_ENV !== "production" && fake && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(fake) ? fake : REAL;
}

const at = z.object({ latLng: z.object({ latitude: z.number(), longitude: z.number() }) }).transform((p): Point => ({ lat: p.latLng.latitude, lng: p.latLng.longitude }));
const hit = z.object({ type: z.array(z.string()).default([]), partialMatch: z.boolean().default(false) }).optional();
const reply = z.object({
  // sem caminho, o Google manda {} ou a lista vazia; distância zero não vem
  routes: z.array(z.object({ distanceMeters: z.number().default(0), polyline: z.object({ encodedPolyline: z.string().min(1) }), legs: z.array(z.object({ startLocation: at, endLocation: at })).min(1) })).default([]),
  geocodingResults: z.object({ origin: hit, destination: hit }).optional(),
});

const round = (v: number) => Math.round(v * 1e5) / 1e5;
const waypoint = (p: Place) => ("address" in p ? p : { location: { latLng: { latitude: round(p.lat), longitude: round(p.lng) } } });

function matchOf(p: Place, h: z.infer<typeof hit>): Match {
  if (!("address" in p)) return "exact";
  if (!h || h.partialMatch) return "none";
  if (h.type.some((t) => HOUSE.includes(t))) return "exact";
  return h.type.includes("route") ? "street" : "none";
}

/** null = não há caminho ou o endereço não foi achado; "error" = o serviço falhou */
export async function computePath(key: string, from: Place, to: Place): Promise<GooglePath | null | "error"> {
  try {
    const res = await fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELDS },
      // DRIVE sem trânsito é a tarifa básica. TWO_WHEELER e TRAFFIC_AWARE custam mais e têm menos grátis
      body: JSON.stringify({ origin: waypoint(from), destination: waypoint(to), travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE", polylineQuality: "HIGH_QUALITY", languageCode: "pt-BR", regionCode: "BR" }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
      redirect: "error",
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      console.error("rota: o Google respondeu", res.status);
      return "error";
    }
    const { routes, geocodingResults: geo } = reply.parse(await res.json());
    if (!routes.length) return null;
    const [r] = routes;
    return { path: r.polyline.encodedPolyline, meters: r.distanceMeters, start: r.legs[0].startLocation, end: r.legs.at(-1)!.endLocation, from: matchOf(from, geo?.origin), to: matchOf(to, geo?.destination) };
  } catch (e) {
    // só o nome: a mensagem pode trazer o que foi mandado
    console.error("rota: falhou", e instanceof Error ? e.name : "erro");
    return "error";
  }
}
