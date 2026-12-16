import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { visibleStoreWhere } from "@/lib/billing";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { storeKindOf } from "@/lib/verticals";
import { availability, hasAgenda, parseAgenda } from "@/lib/service-agenda";
import { countSlots } from "@/lib/service-agenda-server";

const noStore = { headers: { "Cache-Control": "no-store" } };

/**
 * Vagas da agenda do prestador nos próximos dias, para o seletor da sacola.
 * Sem agenda (ou loja que não presta serviço): { agenda: false, days: [] } e o
 * cliente escolhe qualquer dia. O envio do pedido confere tudo de novo no servidor.
 * Resposta: { agenda: boolean, days: [{ day, label, periods: { MORNING, AFTERNOON, EVENING, ANY } }] }
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/loja/[slug]/agenda">) {
  const { slug } = await ctx.params;
  if (!(await rateLimit(`agenda:${await clientIp()}`, 60, 60)).ok) return NextResponse.json({ agenda: false, days: [] }, { status: 429, ...noStore });
  const store = await db.store.findFirst({
    where: { AND: [await visibleStoreWhere(), { slug }] },
    select: { id: true, offersServices: true, serviceAgenda: true, category: { select: { slug: true } } },
  });
  if (!store) return NextResponse.json({ agenda: false, days: [] }, { status: 404, ...noStore });
  const agenda = storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices }) === "service" ? parseAgenda(store.serviceAgenda) : {};
  if (!hasAgenda(agenda)) return NextResponse.json({ agenda: false, days: [] }, noStore);
  return NextResponse.json({ agenda: true, days: availability(agenda, await countSlots(db, store.id)) }, noStore);
}
