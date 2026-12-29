import { NextResponse } from "next/server";
import { ownerStoreStatus, storeCanUseAi } from "@/lib/ai-budget-server";
import { getCurrentUser } from "@/lib/auth";
import { askGuide } from "@/lib/store-guide/agent";
import { backGuide, guideTries, takeGuide } from "@/lib/store-guide/budget";
import { cleanPlan } from "@/lib/store-guide/clean";
import { guideAiEnabled } from "@/lib/store-guide/enabled";
import { handleGuide } from "@/lib/store-guide/handle";
import { localReply } from "@/lib/store-guide/local";
import { guideStoreOf } from "@/lib/store-guide/store";

// igual nas rotas de IA com cancelamento (vercel.json): assim elas dividem uma função só na Vercel, que limita o total
// (a sugestão tem prazo próprio de 45 s)
export const maxDuration = 120;

const statusOf = async (userId: string) => (await ownerStoreStatus(userId)) ?? "PENDING";

export async function POST(request: Request) {
  const r = await handleGuide(
    await getCurrentUser(),
    {
      // sem o cabeçalho vira NaN e o pedido é recusado antes de ler
      length: Number(request.headers.get("content-length") ?? NaN),
      read: () => request.json(),
      // a pessoa cancelou ou o navegador desistiu: a chamada ao Claude para junto
      signal: request.signal,
    },
    {
      enabled: () => guideAiEnabled(),
      active: async (userId) => storeCanUseAi(await ownerStoreStatus(userId)),
      tries: guideTries,
      shop: guideStoreOf,
      limit: async (userId) => takeGuide(userId, await statusOf(userId)),
      back: async (userId) => backGuide(userId, await statusOf(userId)),
      ask: (talk, store, signal) => askGuide(talk, store, { signal }),
      clean: cleanPlan,
      local: localReply,
    },
  );
  return NextResponse.json(r.json, { status: r.status, headers: { "Cache-Control": "no-store" } });
}
