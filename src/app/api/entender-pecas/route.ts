import { NextResponse } from "next/server";
import { pieceRow } from "@/components/painel/pieces/list";
import { storeCanUseAi } from "@/lib/ai-budget-server";
import { getCurrentUser } from "@/lib/auth";
import { saleRowSelect } from "@/lib/combo";
import { db } from "@/lib/db";
import { askSay } from "@/lib/piece-agent/say-agent";
import { backSay, takeSay } from "@/lib/piece-agent/say-budget";
import { handleSay, SAY_PIECES } from "@/lib/piece-agent/say-handle";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { sameOrigin } from "@/lib/small-post";
import { isFashion } from "@/lib/variants";
import { loadVariants } from "@/lib/variants-server";

/** A loja do painel (a mesma de requireMerchant), se é de roupa e pode usar; com as peças mais novas */
async function rowsOf(userId: string) {
  const store = await db.store.findFirst({ where: { ownerId: userId, deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, status: true, offersServices: true, category: { select: { slug: true } } } });
  if (!store || !storeCanUseAi(store.status) || !isFashion(store)) return null;
  const products = await db.product.findMany({ where: { storeId: store.id }, orderBy: [{ createdAt: "desc" }, { sortOrder: "asc" }], take: SAY_PIECES, select: { ...saleRowSelect, section: true, tags: true, imageUrl: true } });
  const variants = await loadVariants(products.map((p) => p.id));
  return products.map((p) => pieceRow(p, variants.get(p.id), store, ""));
}

/**
 * A frase da busca de "Peças" que as regras não fecharam. É rota e não ação de servidor: as ações andam em fila no navegador,
 * e uma leitura lenta seguraria o "Vendi". Sem `maxDuration`, para dividir a função das outras rotas (limite da Vercel).
 */
export async function POST(request: Request) {
  // outro site não gasta a cota da loja
  if (!sameOrigin(request)) return NextResponse.json({ error: "Pedido inválido." }, { status: 403 });
  const r = await handleSay(
    await getCurrentUser(),
    { length: Number(request.headers.get("content-length") ?? NaN), read: () => request.json(), signal: request.signal },
    { enabled: () => productPhotoEnabled(), rows: rowsOf, limit: takeSay, back: backSay, ask: (text, rows, signal) => askSay(text, rows, undefined, signal) },
  );
  return NextResponse.json(r.json, { status: r.status, headers: { "Cache-Control": "no-store" } });
}
