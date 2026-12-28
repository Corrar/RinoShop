import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { deviceAgenda, deviceLessons, MAX_DEVICE_ORDERS } from "@/lib/my-agenda-server";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const headers = { "Cache-Control": "private, no-store" };
const keys = z.array(z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/), token: z.string().min(1).max(200) })).max(MAX_DEVICE_ORDERS);
const body = z.object({ orders: keys, enrollments: keys.default([]) });

/**
 * Minha agenda de quem pediu sem conta: { orders: [{ id, token }], enrollments: [{ id, token }] }, os pedidos e as
 * matrículas guardados neste aparelho → { items }.
 * É POST para as chaves não irem no endereço. Chave errada não diz se o pedido existe: ele só não vem.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!(await rateLimit(`minha-agenda:${user?.id ?? (await clientIp())}`, 60, 60)).ok) return NextResponse.json({ error: "too_many" }, { status: 429, headers });
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "invalid" }, { status: 400, headers });
  const viewer = user?.id ?? null;
  const items = await Promise.all([deviceAgenda(input.data.orders, viewer), deviceLessons(input.data.enrollments, viewer)]);
  return NextResponse.json({ items: items.flat() }, { headers });
}
