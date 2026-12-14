import { NextResponse, type NextRequest } from "next/server";
import { reverseGeocode } from "@/lib/geo";
import { clientIp, rateLimit } from "@/lib/rate-limit";

/**
 * "Usar minha localização": coordenadas do GPS → rua, número e bairro.
 * GET /api/geo/reverse?lat=-21.72&lng=-50.72 → { address: {...} | null }
 */
export async function GET(req: NextRequest) {
  const rawLat = req.nextUrl.searchParams.get("lat");
  const rawLng = req.nextUrl.searchParams.get("lng");
  // Number(null) e Number("") dão 0: sem coordenada não é (0, 0)
  const lat = rawLat?.trim() ? Number(rawLat) : Number.NaN;
  const lng = rawLng?.trim() ? Number(rawLng) : Number.NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "Coordenadas inválidas." }, { status: 400 });
  }
  // serviço gratuito e compartilhado: poucos pedidos por pessoa
  const ip = await clientIp(req.headers);
  const rl = await rateLimit(`geo-reverse:${ip}`, 12, 60);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Muitas tentativas. Espere um pouco ou digite o endereço." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }
  const address = await reverseGeocode(lat, lng);
  if (address === "error") {
    return NextResponse.json({ error: "Não deu para achar o endereço agora." }, { status: 503 });
  }
  return NextResponse.json({ address }, { headers: { "Cache-Control": "no-store" } });
}
