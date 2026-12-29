import { NextResponse } from "next/server";
import { ownerStoreStatus, storeCanUseAi } from "@/lib/ai-budget-server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getDealItems } from "@/lib/deal-items";
import { askDeal } from "@/lib/deal-read/agent";
import { dealReadEnabled } from "@/lib/deal-read/enabled";
import { handleDealRead } from "@/lib/deal-read/handle";
import { backDealRead, dealTries, takeDealRead } from "@/lib/deal-read/tries";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { storeKindOf } from "@/lib/verticals";

// igual nas rotas de IA com cancelamento (vercel.json): assim elas dividem uma função só na Vercel, que limita o total
// (a leitura tem prazo próprio de 50 s)
export const maxDuration = 120;

export async function POST(request: Request) {
  const r = await handleDealRead(
    await getCurrentUser(),
    {
      // sem o cabeçalho vira NaN e o pedido é recusado antes de ler
      length: Number(request.headers.get("content-length") ?? NaN),
      read: () => request.json(),
      // a loja cancelou ou o navegador desistiu: a chamada ao Claude para junto
      signal: request.signal,
    },
    {
      enabled: () => dealReadEnabled(),
      active: async (userId) => storeCanUseAi(await ownerStoreStatus(userId)),
      tries: dealTries,
      // a mesma loja do painel (requireMerchant)
      shop: async (userId) => {
        const store = await db.store.findFirst({ where: { ownerId: userId, deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, state: true, offersServices: true, category: { select: { slug: true } } } });
        return store && { items: await getDealItems(store.id), today: slotDay(new Date(), 0, storeZone(store.state)), kind: storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices }) };
      },
      limit: takeDealRead,
      back: backDealRead,
      ask: (input, signal) => askDeal(input, undefined, signal),
    },
  );
  return NextResponse.json(r.json, { status: r.status });
}
