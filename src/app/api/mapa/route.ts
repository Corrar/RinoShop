import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { googleKeys } from "@/lib/google-keys";
import { mapsLeft, openMap, type MapAsk } from "@/lib/map-use";
import { orderIdSchema } from "@/lib/order-id";
import { getTrackedOrder } from "@/lib/orders";
import { sameOrigin, smallJson } from "@/lib/small-post";
import { workingStaff } from "@/lib/store-team";

/** `ready`: a política da página aberta deixa o Google rodar (mapsReady) */
const schema = z.discriminatedUnion("for", [
  z.object({ for: z.literal("rider"), ready: z.boolean() }),
  z.object({ for: z.literal("order"), orderId: orderIdSchema, token: z.string().max(200).nullish(), ready: z.boolean() }),
]);

type Answer = { key: string | null; reload?: true } | { error: string };
const answer = (body: Answer, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Chave do mapa no navegador, uma abertura por vez. key null = a tela usa o mapa de sempre */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return answer({ error: "origin" }, 403);
  const body = await smallJson(request);
  if (typeof body === "number") return answer({ error: body === 413 ? "size" : "invalid" }, body);
  const p = schema.safeParse(body.value);
  if (!p.success) return answer({ error: "invalid" }, 400);
  const ask = p.data;
  const user = await getCurrentUser();
  const now = new Date();
  let who: MapAsk;
  if (ask.for === "rider") {
    if (!user) return answer({ error: "unauthorized" }, 401);
    const courier = { userId: user.id, role: "COURIER", ...workingStaff(now) } as const;
    if (!(await db.storeStaff.count({ where: courier }))) return answer({ error: "forbidden" }, 403);
    const order = await db.order.findFirst({ where: { channel: "APP", mode: "DELIVERY", status: { in: ["ACCEPTED", "READY"] }, courier }, orderBy: { updatedAt: "desc" }, select: { storeId: true } });
    who = { userId: user.id, storeId: order?.storeId };
  } else {
    const order = await getTrackedOrder(ask.orderId, ask.token, user?.id ?? null);
    if (!order) return answer({ error: "not_found" }, 404);
    // sem a moto no mapa, não há o que abrir
    if (!order.track?.spot) return answer({ key: null });
    who = { userId: user?.id, orderId: ask.orderId, storeId: order.store.id };
  }
  const keys = googleKeys();
  if (!keys) return answer({ key: null });
  try {
    if (!ask.ready) return answer((await mapsLeft(who, now)) ? { key: null, reload: true } : { key: null });
    return answer({ key: (await openMap(who, now)) ? keys.browser : null });
  } catch (e) {
    console.error("mapa: abertura", e instanceof Error ? e.name : "erro");
    return answer({ key: null });
  }
}
