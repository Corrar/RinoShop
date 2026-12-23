/**
 * "Usar a localização atual" no endereço da loja (cadastro e "Como aparece"). O lojista que está
 * na loja manda o GPS: o endereço vem preenchido e o ponto vira o pino da loja, mais certo que
 * procurar o endereço digitado no mapa. Usado no navegador e no servidor.
 */
import { SERVED_CITIES, servedCityByName, type ServedCity } from "@/lib/served-cities";

/** mais longe que isso do centro não é a cidade (mesma régua do mapa, lib/geo.ts) */
export const STORE_GPS_MAX_KM = 12;

/** "Estou na loja": com erro maior que isto (metros) o aviso cairia na quadra errada */
export const STORE_SPOT_MAX_M = 60;

export type Pin = { lat: number; lng: number };

function km(a: Pin, b: Pin) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

/** "Rua Sete de Setembro, 101" (sem número: só a rua) */
export function streetLine(street: string, number: string): string {
  return [street.trim(), number.trim()].filter(Boolean).join(", ");
}

/** cidade do app mais perto do ponto, se estiver dentro dela */
export function nearestServedCity(lat: number, lng: number): ServedCity | null {
  let best: ServedCity | null = null;
  let bestKm = STORE_GPS_MAX_KM;
  for (const c of SERVED_CITIES) {
    const d = km({ lat, lng }, c.center);
    if (d <= bestKm) {
      best = c;
      bestKm = d;
    }
  }
  return best;
}

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : Number.NaN);

/**
 * Ponto do GPS que vale como pino da loja: coordenada válida e perto da cidade da loja
 * (o formulário pode mandar qualquer coisa). Arredonda em 6 casas (~10 cm).
 */
export function gpsPinFor(rawLat: unknown, rawLng: unknown, city: string, uf: string): Pin | null {
  const lat = num(rawLat);
  const lng = num(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const served = servedCityByName(city, uf);
  if (!served || km({ lat, lng }, served.center) > STORE_GPS_MAX_KM) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

const streetOf = (address: string) =>
  address
    .split(",")[0]
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
const same = (a: string, b: string) => streetOf(a) === streetOf(b);

/**
 * O ponto do GPS continua valendo depois que a pessoa mexeu nos campos? Corrigir o número
 * (o mapa erra) mantém; trocar a rua ou o bairro quer dizer que não era ali.
 */
export function keepsGps(found: { address: string; neighborhood: string }, now: { address: string; neighborhood: string }): boolean {
  return same(found.address, now.address) && same(found.neighborhood, now.neighborhood);
}
