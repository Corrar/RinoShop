import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readQuotePhoto } from "@/lib/quotes";

/**
 * Foto do pedido de orçamento: só para quem pediu (conta ou link com segredo) e quem atende na loja.
 * Fora disso responde 404, sem dizer que a foto existe. Nunca fica guardada em cache.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/orcamento/[id]/foto/[photoId]">) {
  const { id, photoId } = await ctx.params;
  const user = await getCurrentUser();
  const photo = await readQuotePhoto(id, photoId, request.nextUrl.searchParams.get("t"), user?.id ?? null);
  const common = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
  if (!photo) return new Response("Not found", { status: 404, headers: common });
  return new Response(new Uint8Array(photo.data), {
    headers: { ...common, "Content-Type": photo.type, "Content-Disposition": "inline", "Cross-Origin-Resource-Policy": "same-origin" },
  });
}
