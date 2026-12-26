/**
 * "1,2 km" nos cartões das lojas: distância em linha reta entre o aparelho e a loja.
 * A posição do cliente nunca sai do aparelho; a loja manda o ponto arredondado (~100 m)
 * e só quando o endereço dela já é público na página.
 */
export type Point = { lat: number; lng: number };

/** além disso é outra região: a distância não ajuda a escolher */
const MAX_SHOWN_KM = 60;
/** posição guardada no aparelho vale por meia hora */
export const POSITION_TTL_MS = 30 * 60_000;

export function distanceKm(a: Point, b: Point): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function distanceText(km: number): string | null {
  if (!Number.isFinite(km) || km < 0 || km > MAX_SHOWN_KM) return null;
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  const rounded = km < 10 ? Math.round(km * 10) / 10 : Math.round(km);
  if (rounded >= 10) return `${Math.round(rounded)} km`;
  return `${rounded.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;
}

export function publicStoreGeo(s: { latitude: number | null; longitude: number | null; address: string }): Point | null {
  if (s.latitude == null || s.longitude == null || !s.address.trim()) return null;
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return { lat: round(s.latitude), lng: round(s.longitude) };
}

/** Posição guardada que já passou da validade (ou veio com o relógio adiantado): é para apagar do aparelho */
export const positionExpired = (v: { at: number } | null, now = Date.now()): boolean => v != null && (now - v.at > POSITION_TTL_MS || v.at > now + 60_000);

export function freshPosition(v: { lat: number; lng: number; at: number } | null, now = Date.now()): Point | null {
  if (!v || typeof v.lat !== "number" || typeof v.lng !== "number" || typeof v.at !== "number") return null;
  if (!Number.isFinite(v.lat) || !Number.isFinite(v.lng) || now - v.at > POSITION_TTL_MS) return null;
  return { lat: v.lat, lng: v.lng };
}
