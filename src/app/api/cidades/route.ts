import { NextResponse } from "next/server";
import { allCities } from "@/lib/cities";

/** Lista de cidades do IBGE para o campo "Cidade" do cadastro (muda quase nunca: cache longo) */
export function GET() {
  return NextResponse.json(allCities(), {
    headers: { "Cache-Control": "public, max-age=86400, s-maxage=2592000, stale-while-revalidate=2592000" },
  });
}
