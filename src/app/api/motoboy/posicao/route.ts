import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { orderIdSchema } from "@/lib/order-id";
import { memoryRateLimit } from "@/lib/rate-limit";
import { saveSpot, type SpotResult } from "@/lib/track";

/** envios por minuto, por conta: andando, a tela manda um a cada 5 s, e mais um ao voltar. Conta na memória, para cada envio ser uma escrita só no banco; quem segura o ritmo da gravação é o saveSpot */
const PER_MINUTE = 24;
const schema = z.object({ orderId: orderIdSchema, lat: z.number(), lng: z.number(), accuracy: z.number(), /** há quantos ms o GPS leu */ age: z.number().min(0).max(60_000).default(0) });

const answer = (body: { ok: true } | { error: string }, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const STATUS: Partial<Record<SpotResult, number>> = { invalid: 400, imprecise: 422, stopped: 409 };

/** Só a tela do próprio site. O navegador sempre manda Origin num POST */
function sameOrigin(request: Request) {
  try {
    return new URL(request.headers.get("origin") ?? "").host === request.headers.get("host");
  } catch {
    return false;
  }
}

/** Posição de quem está entregando, enquanto a tela está aberta. É rota e não ação: a ação refaz a página a cada envio */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return answer({ error: "origin" }, 403);
  const user = await getCurrentUser();
  if (!user) return answer({ error: "unauthorized" }, 401);
  if (!memoryRateLimit(`courier-spot:${user.id}`, PER_MINUTE, 60).ok) return answer({ error: "rate" }, 429);
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 1_000) return answer({ error: "size" }, 413);
    body = JSON.parse(text);
  } catch {
    return answer({ error: "invalid" }, 400);
  }
  const p = schema.safeParse(body);
  if (!p.success) return answer({ error: "invalid" }, 400);
  const { orderId, age, ...spot } = p.data;
  const now = Date.now();
  const result = await saveSpot(user.id, orderId, spot, new Date(now), new Date(now - age));
  const status = STATUS[result];
  return status ? answer({ error: result }, status) : answer({ ok: true });
}
