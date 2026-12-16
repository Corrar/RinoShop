import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { readProducts } from "@/lib/product-photo/agent";
import { handlePhotoRequest } from "@/lib/product-photo/handle";

export const maxDuration = 90;

/** liga com a chave da Anthropic; PRODUCT_PHOTO_AI=0 desliga só o cadastro por foto */
const enabled = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim()) && process.env.PRODUCT_PHOTO_AI !== "0";
/** teto de gasto: leituras por dia no total (PRODUCT_PHOTO_DAILY_LIMIT; padrão 100) */
const dailyLimit = () => {
  const n = Number(process.env.PRODUCT_PHOTO_DAILY_LIMIT);
  return Number.isFinite(n) && n >= 0 ? n : 100;
};

export async function POST(request: Request) {
  const user = await getCurrentUser();
  const r = await handlePhotoRequest(
    user,
    {
      // sem o cabeçalho vira NaN e o pedido é recusado antes de ler
      length: Number(request.headers.get("content-length") ?? NaN),
      read: () => request.json(),
      // o lojista cancelou ou o navegador desistiu: a chamada ao Claude para junto
      signal: request.signal,
    },
    {
      enabled,
      limit: async (userId) =>
        (await rateLimit(`product-photo:${userId}`, 10, 60 * 60)).ok && (await rateLimit("product-photo:day", dailyLimit(), 24 * 60 * 60)).ok,
      // mesma regra do envio de fotos: loja recusada, suspensa ou excluída não usa
      active: async (userId) => {
        const store = await db.store.findFirst({
          where: { ownerId: userId, deletedAt: null },
          orderBy: { createdAt: "asc" },
          select: { status: true },
        });
        return Boolean(store) && store?.status !== "REJECTED" && store?.status !== "SUSPENDED" && store?.status !== "DELETED";
      },
      ask: (images, signal) => readProducts(images, undefined, signal),
    },
  );
  return NextResponse.json(r.json, { status: r.status });
}
