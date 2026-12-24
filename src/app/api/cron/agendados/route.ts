import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { queueDueReminders } from "@/lib/scheduled-queue";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Cron da Vercel (vercel.json, todo dia de madrugada): marca de novo na fila o lembrete dos pedidos
 * agendados do dia, caso a fila estivesse fora do ar quando a loja aceitou (lib/scheduled-queue.ts).
 * A Vercel manda `Authorization: Bearer <CRON_SECRET>`; sem o segredo configurado, recusa tudo.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`)))
    return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const result = await queueDueReminders();
  return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
}
