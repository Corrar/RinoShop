import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { joining } from "@/components/painel/deal-utils";
import { dealNames, parseDeal } from "@/lib/deal";
import { getDealItems } from "@/lib/deal-items";
import { dealItemNames } from "@/lib/deal-share";
import { isKitPiece, kitFilename } from "@/lib/promo-kit";
import { isListOnly } from "@/lib/queries/app-orders";
import { getKitCard } from "@/lib/queries/kit-card";
import { dealArt, dealImage, kitImage } from "@/lib/promo-kit-image";
import { loyaltyStoreSelect } from "@/lib/loyalty-server";
import { ensureReviewCode } from "@/lib/visit-review";
import { rateLimit } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { storeKindOf } from "@/lib/verticals";
import { isGarageOnly } from "@/lib/queries/vehicles";
import { recordKitShare } from "@/lib/queries/readiness";

/**
 * Peças do kit de divulgação da loja de quem está logado: /api/painel/kit/cartaz, status, avaliacao e
 * fidelidade (PNG; a última só com o cartão ligado). `?baixar=1` devolve como arquivo para salvar.
 * promocao?d=<id da promoção>: a arte dela ou, sem arte, uma imagem de status feita aqui (JPEG).
 */
export async function GET(request: Request, ctx: RouteContext<"/api/painel/kit/[piece]">) {
  const { piece } = await ctx.params;
  const deal = piece === "promocao";
  if (!deal && !isKitPiece(piece)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const user = await getCurrentUser();
  if (!user || (user.role !== "MERCHANT" && user.role !== "ADMIN")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const store = await db.store.findFirst({
    where: { ownerId: user.id, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, slug: true, brandColor: true, logoUrl: true, offersServices: true, sellsVehicles: true, catalogOnRequest: true, loyaltyCardColor: true, ...loyaltyStoreSelect, category: { select: { slug: true } } },
  });
  if (!store) return NextResponse.json({ error: "no_store" }, { status: 404 });
  // gerar imagem custa processamento: um limite folgado por loja evita abuso
  if (!(await rateLimit(`kit:${store.id}`, 60, 10 * 60)).ok) return NextResponse.json({ error: "too_many" }, { status: 429 });

  const kind = storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices });
  if (deal) {
    const id = new URL(request.url).searchParams.get("d") ?? "";
    const row = /^[\w-]{8,40}$/.test(id) ? await db.storeDeal.findFirst({ where: { id, storeId: store.id } }) : null;
    if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const d = parseDeal(row);
    const art = d.imageUrl ? await dealArt(store.slug, d.imageUrl) : null;
    if (art) return art;
    const items = await getDealItems(store.id);
    return dealImage({ name: store.name, slug: store.slug, brandColor: store.brandColor, logoUrl: store.logoUrl, kind }, d, { photo: joining(d, items).find((i) => i.imageUrl)?.imageUrl ?? null, items: dealItemNames(d, items), names: dealNames(items) }, siteUrl());
  }
  if (!isKitPiece(piece)) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const card = piece === "fidelidade" ? await getKitCard(store) : null;
  if (piece === "fidelidade" && !card) return NextResponse.json({ error: "loyalty_off" }, { status: 409 });

  const res = await kitImage(
    piece,
    { name: store.name, slug: store.slug, brandColor: store.brandColor, logoUrl: store.logoUrl, kind, garage: await isGarageOnly(store), onRequest: await isListOnly(store), ...(card ? { card } : {}), ...(piece === "avaliacao" ? { reviewCode: await ensureReviewCode(store.id) } : {}) },
    siteUrl(),
  );
  if (new URL(request.url).searchParams.get("baixar") === "1") {
    // baixou a peça: conta como "Divulgue sua loja" no checklist do painel
    await recordKitShare(store.id, piece);
    const headers = new Headers(res.headers);
    headers.set("Content-Disposition", `attachment; filename="${kitFilename(store.slug, piece)}"`);
    return new Response(res.body, { status: res.status, headers });
  }
  return res;
}
