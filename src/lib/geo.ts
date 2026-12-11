import "server-only";
import { db } from "@/lib/db";

export type LatLng = { lat: number; lng: number };

/** Centro de Rinópolis (SP), segundo o OpenStreetMap */
export const CITY_CENTER: LatLng = { lat: -21.728308, lng: -50.7226134 };
/** Resultado mais longe que isso do centro não é da cidade (homônimo em outro lugar) */
const MAX_KM = 12;
const RETRY_AFTER_MS = 7 * 86_400_000;

function km(a: LatLng, b: LatLng) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

async function nominatim(params: Record<string, string>): Promise<LatLng | null> {
  const qs = new URLSearchParams({ format: "json", limit: "1", countrycodes: "br", ...params });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${qs}`, {
      headers: { "User-Agent": "PedeRino/1.0 (marketplace local)", "Accept-Language": "pt-BR" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const [hit] = (await res.json()) as { lat: string; lon: string }[];
    if (!hit) return null;
    const p = { lat: Number(hit.lat), lng: Number(hit.lon) };
    return Number.isFinite(p.lat) && Number.isFinite(p.lng) && km(p, CITY_CENTER) <= MAX_KM ? p : null;
  } catch {
    return null;
  }
}

/** Endereço da loja → coordenadas (rua com número; se não achar, a rua; depois rua + bairro) */
export async function geocodeAddress(address: string, neighborhood: string, city = "Rinópolis", state = "SP") {
  const street = address.replace(/\s*[-–—]\s*.*$/, "").trim();
  if (!street) return null;
  const noNumber = street.replace(/[,\s]+(n[º°o.]?\s*)?\d+[a-z]?$/i, "").trim();
  return (
    (await nominatim({ street, city, state, country: "Brasil" })) ??
    (noNumber && noNumber !== street ? await nominatim({ street: noNumber, city, state, country: "Brasil" }) : null) ??
    (await nominatim({ q: `${street}, ${neighborhood}, ${city}, ${state}` }))
  );
}

/**
 * Garante as coordenadas da loja: geocodifica se ainda não tem (no máximo uma
 * tentativa por semana quando o endereço não é encontrado). Rode fora da
 * resposta (after) — a chamada externa leva até alguns segundos.
 */
export async function ensureStoreGeo(store: {
  id: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  latitude: number | null;
  geocodedAt: Date | null;
}) {
  if (store.latitude != null || !store.address.trim()) return;
  if (store.geocodedAt && Date.now() - store.geocodedAt.getTime() < RETRY_AFTER_MS) return;
  const p = await geocodeAddress(store.address, store.neighborhood, store.city, store.state);
  await db.store
    .updateMany({
      // só grava se ninguém mudou o endereço nesse meio-tempo
      where: { id: store.id, address: store.address, neighborhood: store.neighborhood, latitude: null },
      data: { latitude: p?.lat ?? null, longitude: p?.lng ?? null, geocodedAt: new Date() },
    })
    .catch(() => {});
}
