import { NextResponse, type NextRequest } from "next/server";
import { search } from "@/lib/search";

const SORTS = ["relevancia", "avaliacao", "nome"] as const;

/** Busca completa em JSON: /api/search?q=pizza&aberto=1&entrega=1&cupom=1&categoria=lanches&ordem=avaliacao */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const q = sp.get("q") ?? "";
  const ordem = sp.get("ordem");
  const result = await search(q, {
    category: sp.get("categoria") || null,
    open: sp.get("aberto") === "1",
    delivery: sp.get("entrega") === "1",
    coupon: sp.get("cupom") === "1",
    sort: SORTS.find((s) => s === ordem) ?? "relevancia",
    limit: Math.min(Number(sp.get("limite")) || 40, 100),
  });
  // o registro de buscas (e as "populares") vem só da página /buscar, que tem limite por visitante
  return NextResponse.json(result);
}
