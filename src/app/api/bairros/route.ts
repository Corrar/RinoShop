import { NextResponse, type NextRequest } from "next/server";
import { findCity } from "@/lib/cities";
import { neighborhoodsFor } from "@/lib/neighborhoods";
import { clientIp, memoryRateLimit } from "@/lib/rate-limit";

/** Bairros de uma cidade: /api/bairros?cidade=3543808 (código do IBGE) */
export async function GET(request: NextRequest) {
  const limit = memoryRateLimit(`api-bairros:${await clientIp(request.headers)}`, 30, 60);
  if (!limit.ok)
    return NextResponse.json(
      { error: "Muitas buscas seguidas. Tente de novo em instantes." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  const city = findCity(request.nextUrl.searchParams.get("cidade"));
  if (!city) return NextResponse.json({ error: "Cidade não encontrada." }, { status: 404 });
  const { neighborhoods, complete } = await neighborhoodsFor(city);
  return NextResponse.json(
    { city, neighborhoods },
    {
      headers: {
        // Com o ViaCEP fora do ar a lista pode vir faltando: não guarda, a próxima busca tenta de novo
        "Cache-Control": complete
          ? "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400"
          : "no-store",
      },
    },
  );
}
