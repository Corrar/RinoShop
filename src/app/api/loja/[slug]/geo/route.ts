import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { visibleStoreWhere } from "@/lib/billing";
import { ensureStoreGeo } from "@/lib/geo";

/**
 * Pino da loja para o mapa da ficha "Informações da loja". Se a loja ainda não tem
 * coordenadas, procura o endereço na hora (até alguns segundos) e já guarda.
 * Resposta: { geo: { lat, lng } | null }
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/loja/[slug]/geo">) {
  const { slug } = await ctx.params;
  const store = await db.store.findFirst({
    where: { AND: [await visibleStoreWhere(), { slug }] },
    select: {
      id: true,
      address: true,
      neighborhood: true,
      city: true,
      state: true,
      latitude: true,
      longitude: true,
      geocodedAt: true,
    },
  });
  if (!store) return NextResponse.json({ geo: null }, { status: 404 });
  const geo = await ensureStoreGeo(store);
  return NextResponse.json({ geo }, { headers: { "Cache-Control": "no-store" } });
}
