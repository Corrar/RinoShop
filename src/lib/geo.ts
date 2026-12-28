import "server-only";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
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

/** Nominatim aceita no máximo 1 pedido por segundo, somando tudo: a vez é contada no banco, que vale entre servidores */
const GAP_SEC = 1.2;
/** Pontos de entrega usam só uma parte das vezes: quem toca em "usar minha localização" está esperando na tela */
const DOOR_GAP_SEC = 4;
async function myTurn(tries: number, queue = "nominatim", gapSec = GAP_SEC, everyMs = 350): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    if (i) await wait(everyMs * (1 + Math.random() / 2));
    if ((await rateLimit(queue, 1, gapSec)).ok) return true;
  }
  return false;
}
/** Se o serviço falhou (limite, fora do ar), tenta de novo em pouco tempo, não em uma semana */
const RETRY_ON_ERROR_MS = 15 * 60_000;

/** "error" = o serviço não respondeu direito (não quer dizer que o endereço não existe) */
async function nominatim(params: Record<string, string>, center: LatLng | null, maxKm = MAX_KM): Promise<LatLng | null | "error"> {
  const qs = new URLSearchParams({ format: "json", limit: "1", countrycodes: "br", ...params });
  try {
    if (!(await myTurn(30))) return "error";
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
    return Number.isFinite(p.lat) && Number.isFinite(p.lng) && (!center || km(p, center) <= maxKm) ? p : null;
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
  for (const params of tries) {
    const r = await nominatim(params, center);
    if (r === "error") failed = true;
    else if (r) return r;
  }
  return failed ? "error" : null;
}

/** O ponto da entrega fica perto da loja: mais longe que isso é homônimo */
const DOOR_MAX_KM = 60;
const PHONE = /\d[\d\s().-]{6,}\d/;
const NUMBER = /^(?:n[º°o.]*)?(\d{1,5}[a-z]?)$/i;
/** daqui em diante é complemento ou recado, não o nome da rua */
const NOTE = /^(senha|interfone|port[ãa]o|c[óo]digo|vizinh\p{L}*|don[ao]|seu|sr\.?|sra\.?|casa|apto?\.?|apartamento|bloco|fundos|quadra|lote|sala|perto|pr[óo]xim[oa]|frente|esquina|atr[áa]s|ao|em|falar|chamar|tel\.?|fone|telefone|whats\w*|celular)$/iu;
/** só o que começa como rua: o primeiro trecho pode ser o nome de alguém */
const WAY = /^(r|rua|av|avn|avenida|tv|trav|travessa|al|alameda|est|estr|estrada|rod|rodovia|p[çc]a|pra[çc]a|largo|beco|viela|via|vicinal|marginal|passagem|ladeira|calçad[ãa]o)$/iu;

/**
 * Do endereço que o cliente digitou, só a rua e o número ("Rua B, 20"). O resto (complemento, recado, nome de alguém)
 * não sai daqui. null = não dá para separar com segurança.
 */
export function doorQuery(address: string): string | null {
  const [first = "", ...rest] = address.replace(/\([^)]*\)|\bs\/n[º°o.]*/gi, " ").split(/\s+[—–-]\s+|,/).map((s) => s.replace(/\s+/g, " ").trim());
  if (PHONE.test(first) || /[@/]/.test(first)) return null;
  const words = first.split(" ");
  if (!WAY.test(words[0].replace(/\.$/, ""))) return null;
  // a partir da terceira palavra: "Rua 5" e "Rua 7 de Setembro" têm número no nome
  const at = words.findIndex((x, i) => i >= 2 && ((NUMBER.test(x) && !/^de$/i.test(words[i + 1] ?? "")) || NOTE.test(x)));
  const street = (at < 0 ? words : words.slice(0, at)).join(" ").replace(/\s+n[º°o.]*$/i, "").slice(0, 100);
  if (!/\p{L}{2}/u.test(street)) return null;
  // número depois de um recado pode ser a senha da portaria, não o da casa
  const inFirst = at >= 0 && NUMBER.test(words[at]) ? words[at] : undefined;
  const inRest = rest.filter((s) => !PHONE.test(s)).map((s) => s.replace(/^n[º°o.]*\s+/i, "").split(" ")[0]).find((x) => NUMBER.test(x));
  const number = (inFirst ?? inRest)?.match(NUMBER)?.[1];
  return number ? `${street}, ${number}` : street;
}

/**
 * Endereço da entrega → ponto aproximado, ou null. `store`: o ponto da loja, se houver. Só vão rua, número, cidade e UF
 * (o bairro também é texto livre). No máximo duas consultas, e para na primeira falha. "busy" = não houve vez, e nada
 * foi consultado.
 */
export async function geocodeDoor(address: string, place: { city: string; state: string }, store: LatLng | null): Promise<LatLng | null | "busy"> {
  const { city, state } = place;
  const near = store ?? servedCityByName(city, state)?.center;
  const street = doorQuery(address);
  if (!street || !near) return null;
  const noNumber = street.split(",")[0];
  for (const [i, s] of [...new Set([street, noNumber])].entries()) {
    // cerca de dois minutos na fila; depois da resposta à loja, ninguém espera por isto
    if (!(await myTurn(80, "nominatim-entrega", DOOR_GAP_SEC, 1_200))) return i ? null : "busy";
    const p = await nominatim({ street: s, city, state, country: "Brasil" }, near, DOOR_MAX_KM);
    if (p === "error") return null;
    if (p) return p;
  }
  return null;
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

const UF: Record<string, string> = { "São Paulo": "SP", "Mato Grosso do Sul": "MS", Paraná: "PR", "Minas Gerais": "MG" };

/**
 * Coordenadas → rua, número e bairro (Nominatim). Guarda em memória por ~11 m de
 * precisão e espaça as consultas (limite de ~1 por segundo do serviço).
 */
export async function reverseGeocode(lat: number, lng: number): Promise<ReverseAddress | null | "error"> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = reverseCache.get(key);
  if (hit && Date.now() - hit.at < 86_400_000) return hit.value;

  if (!(await myTurn(20))) return "error";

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
