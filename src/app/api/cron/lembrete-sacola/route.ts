import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sendCartReminders } from "@/lib/cart-reminder";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Cron da Vercel (vercel.json, todo dia às 10h41 de Brasília): lembra por push quem deixou a
 * sacola parada desde o dia anterior (lib/cart-reminder.ts).
 * A Vercel manda `Authorization: Bearer <CRON_SECRET>`; sem o segredo configurado, recusa tudo.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`)))
    return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  // folga para o banco e a resposta
  const result = await sendCartReminders({ budgetMs: (maxDuration - 20) * 1000 });
  return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
}
