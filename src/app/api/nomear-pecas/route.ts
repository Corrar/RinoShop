import { NextResponse } from "next/server";
import { storeCanUseAi } from "@/lib/ai-budget-server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { askNames } from "@/lib/piece-names/agent";
import { backNames, takeNames } from "@/lib/piece-names/budget";
import { handleNames } from "@/lib/piece-names/handle";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { sameOrigin } from "@/lib/small-post";
import { isFashion } from "@/lib/variants";

/**
 * O que dá para ler nas fotos das peças novas. É rota e não ação de servidor: as ações andam em fila no navegador, e uma leitura lenta
 * seguraria o "Publicar". Sem `maxDuration`, para dividir a função das outras rotas (limite da Vercel).
 */
export async function POST(request: Request) {
  // outro site não gasta as sugestões da loja
  if (!sameOrigin(request)) return NextResponse.json({ error: "Pedido inválido." }, { status: 403 });
  const r = await handleNames(
    await getCurrentUser(),
    { length: Number(request.headers.get("content-length") ?? NaN), read: () => request.json(), signal: request.signal },
    {
      enabled: () => productPhotoEnabled(),
      // a mesma loja do painel (requireMerchant)
      allowed: async (userId) => {
        const store = await db.store.findFirst({ where: { ownerId: userId, deletedAt: null }, orderBy: { createdAt: "asc" }, select: { status: true, offersServices: true, category: { select: { slug: true } } } });
        return store != null && storeCanUseAi(store.status) && isFashion(store);
      },
      limit: takeNames,
      back: backNames,
      ask: (photos, sections, signal) => askNames(photos, sections, undefined, signal),
    },
  );
  return NextResponse.json(r.json, { status: r.status, headers: { "Cache-Control": "no-store" } });
}
