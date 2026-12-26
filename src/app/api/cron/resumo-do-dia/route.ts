import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sendDailySummaries } from "@/lib/queries/daily-summary";
import { remindUnansweredQuotes } from "@/lib/quote-notify";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Cron da Vercel (vercel.json, todo dia às 8h37 de Brasília): resumo de ontem por push para o
 * lojista que teve pedido, com quantos pedidos, quanto vendeu e o item mais pedido
 * (lib/queries/daily-summary.ts). O lojista desliga em Pedidos › Relatório.
 * Antes dele, lembra a loja (uma vez) do pedido de orçamento que ficou sem resposta.
 * A Vercel manda `Authorization: Bearer <CRON_SECRET>`; sem o segredo configurado, recusa tudo.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`)))
    return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const started = Date.now();
  const quotes = await remindUnansweredQuotes().catch((e) => {
    console.error("cron: orçamentos sem resposta", e);
    return 0;
  });
  // folga para o banco e a resposta; o tempo dos orçamentos sai da conta
  const result = await sendDailySummaries({ budgetMs: (maxDuration - 20) * 1000 - (Date.now() - started) });
  return NextResponse.json({ ok: true, ...result, quotes }, { headers: { "Cache-Control": "no-store" } });
}
