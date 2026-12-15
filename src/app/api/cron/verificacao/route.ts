import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { resumePendingVerifications } from "@/lib/store-verification/run";

export const dynamic = "force-dynamic";
// roda até 2 verificações, uma depois da outra (cada uma leva até ~3 min)
export const maxDuration = 300;

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Cron da Vercel (vercel.json): retoma verificações de lojas que se perderam ou falharam.
 * A Vercel manda `Authorization: Bearer <CRON_SECRET>`; sem o segredo configurado, recusa tudo.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`)))
    return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const result = await resumePendingVerifications({ limit: 2 });
  return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
}
