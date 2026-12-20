import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { maintainInstagram } from "@/lib/instagram/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Cron da Vercel (vercel.json, uma vez por dia): renova os tokens do Instagram antes dos
 * 60 dias e atualiza os posts das lojas conectadas (lib/instagram/sync.ts).
 * Sem INSTAGRAM_APP_ID/SECRET no servidor, não faz nada.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`)))
    return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const result = await maintainInstagram({ budgetMs: (maxDuration - 20) * 1000 });
  return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
}
