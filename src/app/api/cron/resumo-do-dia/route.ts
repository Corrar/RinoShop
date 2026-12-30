import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { remindUnansweredEnrollments } from "@/lib/enrollment-notify";
import { runLessonPilot } from "@/lib/lesson-pilot";
import { runPieceAuto } from "@/lib/piece-agent/auto-server";
import { sendDailySummaries } from "@/lib/queries/daily-summary";
import { remindUnansweredQuotes } from "@/lib/quote-notify";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Cron da Vercel (vercel.json, todo dia às 8h37 de Brasília): resumo de ontem por push para o
 * lojista que teve pedido, com quantos pedidos, quanto vendeu e o item mais pedido
 * (lib/queries/daily-summary.ts). Quem tem fichas de pacientes recebe as consultas de hoje e quantos chamar de volta.
 * O lojista desliga em Pedidos › Relatório.
 * Antes dele, lembra a loja (uma vez) do pedido de orçamento ou de matrícula que ficou sem resposta e passa o piloto
 * da escola (lib/lesson-pilot.ts): aulas de ontem, lembretes do dia, convites e filas de espera.
 * Depois dele, no tempo que sobrar, baixa o preço das peças paradas nas lojas de roupa que ligaram (lib/piece-agent/auto-server.ts).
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
  const enrollments = await remindUnansweredEnrollments().catch((e) => {
    console.error("cron: matrículas sem resposta", e);
    return 0;
  });
  const lessons = await runLessonPilot();
  // folga para o banco e a resposta; o tempo dos lembretes sai da conta
  const left = () => (maxDuration - 20) * 1000 - (Date.now() - started);
  const result = await sendDailySummaries({ budgetMs: left() });
  const pieces = await runPieceAuto({ budgetMs: left() }).catch((e) => {
    console.error("cron: preço das peças paradas", e);
    return null;
  });
  return NextResponse.json({ ok: true, ...result, quotes, enrollments, lessons, pieces }, { headers: { "Cache-Control": "no-store" } });
}
