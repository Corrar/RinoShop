import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { orderIdSchema } from "@/lib/order-id";
import { riderRoute } from "@/lib/order-route";
import { rateLimit } from "@/lib/rate-limit";
import type { RouteAnswer } from "@/lib/route-text";
import { sameOrigin, smallJson } from "@/lib/small-post";

const PER_MINUTE = 20;
const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const schema = z.object({ orderId: orderIdSchema, leg: z.enum(["store", "door"]), from: point.optional() }).refine((b) => b.leg === "door" || b.from);

const answer = (body: RouteAnswer | { error: string }, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Rota de quem entrega. É POST para a posição não ir no endereço, que fica no registro de acesso */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return answer({ error: "origin" }, 403);
  const user = await getCurrentUser();
  if (!user) return answer({ error: "unauthorized" }, 401);
  if (!(await rateLimit(`courier-route:${user.id}`, PER_MINUTE, 60)).ok) return answer({ error: "rate" }, 429);
  const body = await smallJson(request);
  if (typeof body === "number") return answer({ error: body === 413 ? "size" : "invalid" }, body);
  const p = schema.safeParse(body.value);
  if (!p.success) return answer({ error: "invalid" }, 400);
  try {
    const r = await riderRoute(user.id, p.data.orderId, p.data.leg, p.data.from ?? null);
    return r ? answer(r) : answer({ error: "not_found" }, 404);
  } catch (e) {
    console.error("rota do motoboy", e instanceof Error ? e.name : "erro");
    return answer({ route: null, why: "error" });
  }
}
