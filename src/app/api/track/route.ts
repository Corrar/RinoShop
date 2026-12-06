import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { trackEvent } from "@/lib/analytics";
import { EVENT_SOURCES, EVENT_TYPES, type EventType } from "@/lib/constants";

// VIEW é registrado no servidor pela própria página da loja
const CLIENT_EVENTS = EVENT_TYPES.filter((t) => t !== "VIEW") as Exclude<EventType, "VIEW">[];

const schema = z.object({
  storeId: z.string().min(8).max(40),
  type: z.enum(CLIENT_EVENTS as [Exclude<EventType, "VIEW">, ...Exclude<EventType, "VIEW">[]]),
  source: z.enum(EVENT_SOURCES).default("DIRECT"),
  refId: z.string().min(1).max(40).nullish(),
});

/* Limite leve em memória: ignora rajadas abusivas e repetições imediatas. */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 90;
const g = globalThis as unknown as {
  __rsTrackRate?: Map<string, { start: number; count: number }>;
  __rsTrackSeen?: Map<string, number>;
};
const rate = (g.__rsTrackRate ??= new Map());
const seen = (g.__rsTrackSeen ??= new Map());

/** Janela de deduplicação por tipo (impressão conta no máx. 1x a cada 30 min por visitante) */
const DEDUPE_MS: Partial<Record<EventType, number>> = {
  AD_IMPRESSION: 30 * 60_000,
  COUPON_COPY: 60_000,
  FAVORITE: 60_000,
};

function clientKey(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  return `${ip}|${(req.headers.get("user-agent") ?? "").slice(0, 80)}`;
}

function sweep(now: number) {
  if (rate.size > 5_000) for (const [k, v] of rate) if (now - v.start > WINDOW_MS) rate.delete(k);
  if (seen.size > 20_000) for (const [k, t] of seen) if (now - t > 30 * 60_000) seen.delete(k);
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = JSON.parse(await request.text());
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido" }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Dados inválidos" }, { status: 400 });
  const { storeId, type, source, refId } = parsed.data;

  const now = Date.now();
  const who = clientKey(request);
  const bucket = rate.get(who);
  if (!bucket || now - bucket.start > WINDOW_MS) rate.set(who, { start: now, count: 1 });
  else if (++bucket.count > MAX_PER_WINDOW) return NextResponse.json({ ok: false, ignored: "rate" }, { status: 429 });

  const dedupeKey = `${who}|${type}|${storeId}|${refId ?? ""}`;
  const last = seen.get(dedupeKey);
  if (last && now - last < (DEDUPE_MS[type] ?? 1_500)) return NextResponse.json({ ok: true, ignored: "duplicate" });
  seen.set(dedupeKey, now);
  sweep(now);

  const store = await db.store.findUnique({ where: { id: storeId }, select: { status: true } });
  if (!store || store.status !== "ACTIVE") {
    return NextResponse.json({ ok: false, error: "Loja não encontrada" }, { status: 404 });
  }

  if (type === "AD_IMPRESSION" || type === "AD_CLICK") {
    if (!refId) return NextResponse.json({ ok: false, error: "refId obrigatório" }, { status: 400 });
    const res = await db.promotion.updateMany({
      where: { id: refId, storeId, status: "ACTIVE" },
      data: type === "AD_CLICK" ? { clicks: { increment: 1 } } : { impressions: { increment: 1 } },
    });
    if (res.count === 0) return NextResponse.json({ ok: false, error: "Destaque não encontrado" }, { status: 404 });
  }

  await trackEvent(storeId, type, source, refId);
  return NextResponse.json({ ok: true });
}
