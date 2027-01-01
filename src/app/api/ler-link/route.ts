import { NextResponse } from "next/server";
import { ownerStoreStatus, storeCanUseAi } from "@/lib/ai-budget-server";
import { getCurrentUser } from "@/lib/auth";
import { handleLinkRequest } from "@/lib/link-read/handle";
import { openPage } from "@/lib/link-read/page";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { rateLimit } from "@/lib/rate-limit";

// igual nas rotas de IA com cancelamento (vercel.json): assim elas dividem uma função só na Vercel, que limita o total
// (abrir o link tem prazo próprio de 50 s)
export const maxDuration = 120;

/** links abertos por hora de cada pessoa */
const PER_HOUR = 20;

/** Abre o link do cardápio ou site da loja e devolve o texto, os arquivos e as fotos que achou */
export async function POST(request: Request) {
  const r = await handleLinkRequest(
    await getCurrentUser(),
    { length: Number(request.headers.get("content-length") ?? NaN), read: () => request.json(), signal: request.signal },
    {
      enabled: () => productPhotoEnabled(),
      active: async (userId) => storeCanUseAi(await ownerStoreStatus(userId)),
      tries: async (userId) => (await rateLimit(`ler-link:${userId}`, PER_HOUR, 60 * 60)).ok,
      open: (url, signal) => openPage(url, { signal }),
    },
  );
  return NextResponse.json(r.json, { status: r.status });
}
