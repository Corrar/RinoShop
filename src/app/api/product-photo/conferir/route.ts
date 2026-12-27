import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ownerStoreKind, ownerStoreStatus, storeCanUseAi } from "@/lib/ai-budget-server";
import { importSection } from "@/lib/product-import";
import { checkMenu } from "@/lib/product-photo/check";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { handleCheckRequest } from "@/lib/product-photo/handle-check";
import { photoTries } from "@/lib/product-photo/tries";
import { rateLimit } from "@/lib/rate-limit";

// igual nas três rotas de IA com cancelamento (vercel.json): assim elas dividem uma função só na Vercel, que limita o total
// (a conferência tem prazo próprio de 100 s)
export const maxDuration = 120;

/** Etapa 2 do agente do cardápio: confere todas as fotos juntas com o que a leitura trouxe */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  const kind = user ? await ownerStoreKind(user.id) : "food";
  const noSection = importSection(kind);
  const r = await handleCheckRequest(
    user,
    { length: Number(request.headers.get("content-length") ?? NaN), read: () => request.json(), signal: request.signal },
    {
      enabled: () => productPhotoEnabled(),
      active: async (userId) => storeCanUseAi(await ownerStoreStatus(userId)),
      tries: photoTries,
      // o bilhete vale 1 hora; a marca de usado dura mais que ele
      once: async (ticket) => (await rateLimit(`product-photo-check:${ticket}`, 1, 2 * 60 * 60)).ok,
      ask: (sources, draft, kept, signal) => checkMenu(sources, draft, { signal, kept, noSection, kind }),
    },
    noSection,
  );
  return NextResponse.json(r.json, { status: r.status });
}
