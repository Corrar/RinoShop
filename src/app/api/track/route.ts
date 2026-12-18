import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { trackEvent } from "@/lib/analytics";
import { EVENT_SOURCES, EVENT_TYPES, type EventType } from "@/lib/constants";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { BLOCK_REASONS } from "@/lib/funnel";

// VIEW é registrado no servidor pela própria página da loja
// VIEW vem da própria página; PRODUCT_ORDER só nasce de pedido gravado (src/lib/orders.ts):
// aceitar do navegador deixaria qualquer um inflar o "mais pedidos"
// KIT_SHARE conta no checklist do lojista: só o servidor registra, para quem é dono da loja
const CLIENT_EVENTS = EVENT_TYPES.filter((t) => t !== "VIEW" && t !== "PRODUCT_ORDER" && t !== "KIT_SHARE") as Exclude<EventType, "VIEW">[];

const schema = z.object({
  storeId: z.string().min(8).max(40),
  type: z.enum(CLIENT_EVENTS as [Exclude<EventType, "VIEW">, ...Exclude<EventType, "VIEW">[]]),
  source: z.enum(EVENT_SOURCES).default("DIRECT"),
  refId: z.string().min(1).max(40).nullish(),
});

/** Cada visitante conta no máximo 1x por janela (em segundos) para o mesmo evento */
const DEDUPE_SEC: Partial<Record<EventType, number>> = {
  AD_IMPRESSION: 30 * 60,
  AD_CLICK: 10 * 60,
  COUPON_COPY: 24 * 60 * 60,
  FAVORITE: 24 * 60 * 60,
  WHATSAPP_CLICK: 10 * 60,
  PHONE_CLICK: 10 * 60,
  PRODUCT_ORDER: 30 * 60,
  SHARE: 10 * 60,
  // funil: 1 por pessoa e loja (e motivo) a cada 30 min
  CART_ADD: 30 * 60,
  CHECKOUT_TRY: 30 * 60,
  CHECKOUT_BLOCK: 30 * 60,
};

const ignored = (why: string, status = 200) => NextResponse.json({ ok: false, ignored: why }, { status });

/** Só aceita chamadas do próprio site (bloqueia formulários/scripts de outros domínios inflando números) */
function sameOrigin(req: NextRequest) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.get("host")) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return ignored("origin", 403);
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return ignored("type", 415);

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 2_000) return ignored("size", 413);
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido" }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Dados inválidos" }, { status: 400 });
  const { storeId, type, source } = parsed.data;
  let refId = parsed.data.refId;
  // funil: só os motivos conhecidos (o admin agrupa por eles); sacola e envio não levam refId
  if (type === "CHECKOUT_BLOCK" && !BLOCK_REASONS.includes(refId as (typeof BLOCK_REASONS)[number]))
    return NextResponse.json({ ok: false, error: "Motivo inválido" }, { status: 400 });
  if (type === "CART_ADD" || type === "CHECKOUT_TRY") refId = null;

  const ip = await clientIp(request.headers);
  const burst = await rateLimit(`track:ip:${ip}`, 120, 60);
  if (!burst.ok) return ignored("rate", 429);
  const dedupe = await rateLimit(`track:${type}:${ip}:${storeId}:${refId ?? ""}`, 1, DEDUPE_SEC[type] ?? 2);
  if (!dedupe.ok) return NextResponse.json({ ok: true, ignored: "duplicate" });

  const store = await db.store.findUnique({ where: { id: storeId }, select: { status: true } });
  if (!store || store.status !== "ACTIVE") {
    return NextResponse.json({ ok: false, error: "Loja não encontrada" }, { status: 404 });
  }

  if (type === "AD_IMPRESSION" || type === "AD_CLICK") {
    if (!refId) return NextResponse.json({ ok: false, error: "refId obrigatório" }, { status: 400 });
    const now = new Date();
    // só conta para destaque realmente no ar agora
    const res = await db.promotion.updateMany({
      where: { id: refId, storeId, status: "ACTIVE", startsAt: { lte: now }, endsAt: { gt: now } },
      data: type === "AD_CLICK" ? { clicks: { increment: 1 } } : { impressions: { increment: 1 } },
    });
    if (res.count === 0) return NextResponse.json({ ok: false, error: "Destaque não encontrado" }, { status: 404 });
  }

  if (type === "PRODUCT_ORDER") {
    // só conta produto que existe e é desta loja (ranking "mais pedidos")
    if (!refId) return NextResponse.json({ ok: false, error: "refId obrigatório" }, { status: 400 });
    const product = await db.product.findFirst({ where: { id: refId, storeId }, select: { id: true } });
    if (!product) return NextResponse.json({ ok: false, error: "Produto não encontrado" }, { status: 404 });
  }

  if (type === "COUPON_COPY" && refId) {
    const coupon = await db.coupon.findFirst({ where: { id: refId, storeId }, select: { id: true } });
    if (!coupon) return NextResponse.json({ ok: false, error: "Cupom não encontrado" }, { status: 404 });
    // só registra o interesse: a unidade do cupom é gasta no pedido (src/lib/orders.ts)
  }

  await trackEvent(storeId, type, source, refId);
  return NextResponse.json({ ok: true });
}
