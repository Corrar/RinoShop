import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ownerStoreStatus, storeCanUseAi, takeAiBudget } from "@/lib/ai-budget-server";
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
      // uma unidade por foto: cada foto vira uma chamada ao modelo
      limit: (userId, photos) => takeAiBudget("product-photo", userId, { perHour: 10, perDay: dailyLimit() }, photos),
      // mesma regra do envio de fotos: loja recusada, suspensa ou excluída não usa
      active: async (userId) => storeCanUseAi(await ownerStoreStatus(userId)),
      ask: (images, signal) => readProducts(images, undefined, signal),
    },
  );
  return NextResponse.json(r.json, { status: r.status });
}
