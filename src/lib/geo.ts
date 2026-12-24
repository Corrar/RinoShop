import "server-only";
import { db } from "@/lib/db";
import { DEFAULT_CITY, SERVED_CITIES, servedCityByName } from "@/lib/served-cities";

export type LatLng = { lat: number; lng: number };

/** Centro da primeira cidade do app (Rinópolis), segundo o OpenStreetMap */
export const CITY_CENTER: LatLng = DEFAULT_CITY.center;
/** Centro da cidade da loja (pino aproximado enquanto o endereço não foi achado no mapa) */
export const cityCenterOf = (city: string, state: string): LatLng => (servedCityByName(city, state) ?? DEFAULT_CITY).center;
/** Resultado mais longe que isso do centro não é da cidade (homônimo em outro lugar) */
const MAX_KM = 12;
const RETRY_AFTER_MS = 7 * 86_400_000;

function km(a: LatLng, b: LatLng) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

/** Nominatim aceita no máximo ~1 pedido por segundo: espaça as tentativas */
const GAP_MS = 1100;
/** Se o serviço falhou (limite, fora do ar), tenta de novo em pouco tempo, não em uma semana */
const RETRY_ON_ERROR_MS = 15 * 60_000;

/** "error" = o serviço não respondeu direito (não quer dizer que o endereço não existe) */
async function nominatim(params: Record<string, string>, center: LatLng | null): Promise<LatLng | null | "error"> {
  const qs = new URLSearchParams({ format: "json", limit: "1", countrycodes: "br", ...params });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${qs}`, {
      headers: { "User-Agent": "Vitraa/1.0 (marketplace local)", "Accept-Language": "pt-BR" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) return "error";
    const list = (await res.json().catch(() => null)) as { lat: string; lon: string }[] | null;
    if (!Array.isArray(list)) return "error";
    const [hit] = list;
    if (!hit) return null;
    const p = { lat: Number(hit.lat), lng: Number(hit.lon) };
    return Number.isFinite(p.lat) && Number.isFinite(p.lng) && (!center || km(p, center) <= MAX_KM) ? p : null;
  } catch {
    return "error";
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Endereço da loja → coordenadas. Tenta, nesta ordem: rua com número; rua sem número;
 * texto livre com bairro. "error" quando nada achou e alguma tentativa falhou no serviço.
 */
export async function geocodeAddress(
  address: string,
  neighborhood: string,
  city = "Rinópolis",
  state = "SP",
): Promise<LatLng | null | "error"> {
  // cidade atendida: o resultado tem de cair perto do centro dela (homônimo em outro estado não vale)
  const center = servedCityByName(city, state)?.center ?? null;
  const street = address.replace(/\s*[-–—]\s*.*$/, "").trim();
  if (!street) return null;
  const noNumber = street.replace(/[,\s]+(n[º°o.]?\s*)?\d+[a-z]?$/i, "").trim();
  const tries: Record<string, string>[] = [{ street, city, state, country: "Brasil" }];
  if (noNumber && noNumber !== street) tries.push({ street: noNumber, city, state, country: "Brasil" });
  tries.push({ q: [street, neighborhood, city, state].filter(Boolean).join(", ") });

  let failed = false;
  for (const [i, params] of tries.entries()) {
    if (i > 0) await wait(GAP_MS);
    const r = await nominatim(params, center);
    if (r === "error") failed = true;
    else if (r) return r;
  }
  return failed ? "error" : null;
}

type GeoStore = {
  id: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  latitude: number | null;
  longitude?: number | null;
  geocodedAt: Date | null;
};

/* mesma loja pedida duas vezes ao mesmo tempo nesta instância: uma busca só */
const inFlight = new Map<string, Promise<LatLng | null>>();

/**
 * Garante as coordenadas da loja e devolve o pino (ou null). Geocodifica se ainda não
 * tem: endereço não encontrado só tenta de novo depois de uma semana; falha do serviço,
 * depois de 15 minutos. Pode levar alguns segundos (até 3 consultas espaçadas).
 */
export function ensureStoreGeo(store: GeoStore): Promise<LatLng | null> {
  if (store.latitude != null && store.longitude != null) return Promise.resolve({ lat: store.latitude, lng: store.longitude });
  if (!store.address.trim()) return Promise.resolve(null);
  if (store.geocodedAt && Date.now() - store.geocodedAt.getTime() < RETRY_AFTER_MS) return Promise.resolve(null);
  const running = inFlight.get(store.id);
  if (running) return running;
  const job = (async () => {
    const p = await geocodeAddress(store.address, store.neighborhood, store.city, store.state);
    const point = p === "error" ? null : p;
    // falha do serviço: marca a tentativa no passado, para a próxima chance vir em 15 min
    const at = p === "error" ? new Date(Date.now() - RETRY_AFTER_MS + RETRY_ON_ERROR_MS) : new Date();
    await db.store
      .updateMany({
        // só grava se ninguém mudou o endereço nesse meio-tempo
        where: { id: store.id, address: store.address, neighborhood: store.neighborhood, city: store.city, state: store.state, latitude: null },
        data: { latitude: point?.lat ?? null, longitude: point?.lng ?? null, geocodedAt: at },
      })
      .catch(() => {});
    return point;
  })().finally(() => inFlight.delete(store.id));
  inFlight.set(store.id, job);
  return job;
}

/* ---------------- endereço a partir do GPS ("usar minha localização") ---------------- */

export type ReverseAddress = {
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
  /** dentro da área atendida (perto de uma das cidades do app) */
  inArea: boolean;
};

const reverseCache = new Map<string, { at: number; value: ReverseAddress | null }>();
let lastReverse = 0;

const UF: Record<string, string> = { "São Paulo": "SP", "Mato Grosso do Sul": "MS", Paraná: "PR", "Minas Gerais": "MG" };

/**
 * Coordenadas → rua, número e bairro (Nominatim). Guarda em memória por ~11 m de
 * precisão e espaça as consultas (limite de ~1 por segundo do serviço).
 */
export async function reverseGeocode(lat: number, lng: number): Promise<ReverseAddress | null | "error"> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = reverseCache.get(key);
  if (hit && Date.now() - hit.at < 86_400_000) return hit.value;

  const gap = lastReverse + GAP_MS - Date.now();
  lastReverse = Math.max(Date.now(), lastReverse + GAP_MS);
  if (gap > 0) await wait(gap);

  const qs = new URLSearchParams({ format: "jsonv2", lat: String(lat), lon: String(lng), zoom: "18", addressdetails: "1" });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${qs}`, {
      headers: { "User-Agent": "Vitraa/1.0 (marketplace local)", "Accept-Language": "pt-BR" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) return "error";
    const data = (await res.json().catch(() => null)) as { address?: Record<string, string> } | null;
    const a = data?.address;
    if (!a) {
      reverseCache.set(key, { at: Date.now(), value: null });
      return null;
    }
    const value: ReverseAddress = {
      street: a.road ?? a.pedestrian ?? a.footway ?? a.residential ?? "",
      number: a.house_number ?? "",
      neighborhood: a.suburb ?? a.neighbourhood ?? a.quarter ?? a.city_district ?? a.hamlet ?? "",
      city: a.city ?? a.town ?? a.village ?? a.municipality ?? "",
      state: UF[a.state ?? ""] ?? a.state ?? "",
      inArea: SERVED_CITIES.some((c) => km({ lat, lng }, c.center) <= MAX_KM),
    };
    if (reverseCache.size > 2000) reverseCache.clear();
    reverseCache.set(key, { at: Date.now(), value });
    return value;
  } catch {
    return "error";
  }
}
