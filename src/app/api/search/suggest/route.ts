import { NextResponse, type NextRequest } from "next/server";
import { suggest } from "@/lib/search";

/** Autocomplete do cabeçalho: lojas, categorias, produtos e buscas populares */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? "";
  try {
    const data = await suggest(q);
    return NextResponse.json(data, { headers: { "Cache-Control": "private, max-age=15" } });
  } catch (e) {
    console.error("suggest", e);
    return NextResponse.json({ query: q, queries: [], categories: [], stores: [], products: [] });
  }
}
