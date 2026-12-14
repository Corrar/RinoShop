import { NextResponse, type NextRequest } from "next/server";
import { search } from "@/lib/search";
import { clientIp, memoryRateLimit } from "@/lib/rate-limit";

const SORTS = ["relevancia", "avaliacao", "nome"] as const;

/** Busca completa em JSON: /api/search?q=pizza&aberto=1&entrega=1&cupom=1&categoria=lanches&ordem=avaliacao */
export async function GET(request: NextRequest) {
  // 60 buscas por minuto por IP: sobra para uma pessoa, segura robô raspando o catálogo
  const limit = memoryRateLimit(`api-search:${await clientIp(request.headers)}`, 60, 60);
  if (!limit.ok)
    return NextResponse.json(
      { error: "Muitas buscas seguidas. Tente de novo em instantes." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  const sp = request.nextUrl.searchParams;
  const q = sp.get("q") ?? "";
  const ordem = sp.get("ordem");
  const result = await search(q, {
    category: sp.get("categoria") || null,
    open: sp.get("aberto") === "1",
    delivery: sp.get("entrega") === "1",
    coupon: sp.get("cupom") === "1",
    sort: SORTS.find((s) => s === ordem) ?? "relevancia",
    limit: Math.max(1, Math.min(Math.trunc(Number(sp.get("limite"))) || 40, 100)),
  });
  // o registro de buscas (e as "populares") vem só da página /buscar, que tem limite por visitante
  return NextResponse.json(result);
}
