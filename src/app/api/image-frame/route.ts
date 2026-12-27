import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ownerStoreStatus, storeCanUseAi, takeAiBudget } from "@/lib/ai-budget-server";
import { askFrame } from "@/lib/image-frame/agent";
import { handleFrameRequest } from "@/lib/image-frame/handle";

// igual nas três rotas de IA com cancelamento (vercel.json): assim elas dividem uma função só na Vercel, que limita o total
// (o pedido ao modelo tem prazo próprio de 11 s)
export const maxDuration = 120;

/** liga com a chave da Anthropic; IMAGE_FRAME_AI=0 desliga só o enquadramento */
const enabled = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim()) && process.env.IMAGE_FRAME_AI !== "0";
/** teto de gasto: pedidos por dia no total (IMAGE_FRAME_DAILY_LIMIT; padrão 300) */
const dailyLimit = () => {
  const n = Number(process.env.IMAGE_FRAME_DAILY_LIMIT);
  return Number.isFinite(n) && n >= 0 ? n : 300;
};

export async function POST(request: Request) {
  const user = await getCurrentUser();
  const req = {
    // sem o cabeçalho vira NaN e o pedido é recusado antes de ler
    length: Number(request.headers.get("content-length") ?? NaN),
    read: () => request.json(),
    // o navegador desiste em 12 s: a chamada ao Claude para junto
    signal: request.signal,
  };
  const r = await handleFrameRequest(user, req, {
    enabled,
    limit: (userId) => takeAiBudget("image-frame", userId, { perHour: 30, perDay: dailyLimit() }),
    // mesma regra do envio de fotos: loja recusada, suspensa ou excluída não usa
    active: async (userId) => storeCanUseAi(await ownerStoreStatus(userId)),
    ask: (input, signal) => askFrame(input, undefined, signal),
  });
  return NextResponse.json(r.json, { status: r.status });
}
