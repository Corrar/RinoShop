import { NextResponse, type NextRequest } from "next/server";
import { suggest } from "@/lib/search";
import { clientIp, memoryRateLimit } from "@/lib/rate-limit";

/** Autocomplete do cabeçalho: lojas, categorias, produtos e buscas populares */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? "";
  // o autocompletar chama a cada tecla: 120 por minuto por IP
  const limit = memoryRateLimit(`api-suggest:${await clientIp(request.headers)}`, 120, 60);
  if (!limit.ok)
    return NextResponse.json(
      { query: q, queries: [], categories: [], stores: [], products: [] },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  try {
    const data = await suggest(q);
    // a resposta depende da cidade do cookie
    return NextResponse.json(data, { headers: { "Cache-Control": "private, max-age=15", Vary: "Cookie" } });
  } catch (e) {
    console.error("suggest", e);
    // 503: a caixa de busca não guarda esta lista vazia como se fosse o resultado
    return NextResponse.json({ query: q, queries: [], categories: [], stores: [], products: [] }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
