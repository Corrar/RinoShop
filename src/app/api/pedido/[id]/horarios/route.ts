import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { OrderError } from "@/lib/orders";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { moveOptions, ORDER_GONE } from "@/lib/slot-move";

const noStore = { headers: { "Cache-Control": "private, no-store" } };
const none = { pros: [], days: [] };

/**
 * Horários livres dos próximos 60 dias para remarcar este pedido (?t=<link do pedido>&pro=<profissional>), sem contar o horário dele:
 *   { pros: [{ id, name }], days: [{ day, label, times: ["09:00", ...] }], auto, dealOnly? }
 * `auto`: a troca já entra confirmada; sem ele, a loja confirma o novo horário.
 * `dealOnly`: ficaram de fora horários livres em que a promoção do pedido não vale.
 * Não dá para remarcar: 409 com `error` já escrito para a tela. O envio confere tudo de novo.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/pedido/[id]/horarios">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!(await rateLimit(`horarios:${user?.id ?? (await clientIp())}`, 60, 60)).ok)
    return NextResponse.json({ ...none, error: "Muitas tentativas. Tente daqui a pouco." }, { status: 429, ...noStore });
  const query = request.nextUrl.searchParams;
  try {
    const o = await moveOptions({ orderId: id.slice(0, 40), token: query.get("t"), viewerId: user?.id ?? null });
    const pro = query.get("pro")?.slice(0, 40) || null;
    return NextResponse.json({ pros: o.pros, days: o.days(pro), auto: o.auto, ...(o.dealOnly(pro) ? { dealOnly: true } : {}) }, noStore);
  } catch (e) {
    if (e instanceof OrderError) return NextResponse.json({ ...none, error: e.message }, { status: e.message === ORDER_GONE ? 404 : 409, ...noStore });
    throw e;
  }
}
