import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ownerStoreKind, ownerStoreStatus, storeCanUseAi } from "@/lib/ai-budget-server";
import { importSection } from "@/lib/product-import";
import { readProducts } from "@/lib/product-photo/agent";
import { handlePhotoRequest } from "@/lib/product-photo/handle";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { backPhotoReads, photoTries, takePhotoReads } from "@/lib/product-photo/tries";
import { makeTicket } from "@/lib/product-photo/ticket";

// igual nas três rotas de IA com cancelamento (vercel.json): assim elas dividem uma função só na Vercel, que limita o total
// (a leitura tem prazo próprio de 75 s)
export const maxDuration = 120;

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
      enabled: () => productPhotoEnabled(),
      // uma unidade por chamada ao modelo: cada foto, ou cada 2 páginas do PDF. A conferência não gasta outra (bilhete)
      limit: takePhotoReads,
      back: backPhotoReads,
      tries: photoTries,
      // mesma regra do envio de fotos: loja recusada, suspensa ou excluída não usa
      active: async (userId) => storeCanUseAi(await ownerStoreStatus(userId)),
      // sem seção na foto, vale o mesmo nome da planilha e do formulário
      ask: async (sources, signal) => readProducts(sources, undefined, signal, importSection(await ownerStoreKind(user!.id))),
      ticket: (userId, sources) => makeTicket(userId, sources),
    },
  );
  return NextResponse.json(r.json, { status: r.status });
}
