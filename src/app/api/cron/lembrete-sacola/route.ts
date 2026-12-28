import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sendCartReminders } from "@/lib/cart-reminder";
import { sendReturnReminders } from "@/lib/return-reminder";
import { sendBackInStockAlerts } from "@/lib/stock-alert";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Cron da Vercel (vercel.json, todo dia às 10h41 de Brasília): lembra por push quem deixou a
 * sacola parada desde o dia anterior (lib/cart-reminder.ts) e avisa quem esperava um produto
 * esgotado que voltou à venda (lib/stock-alert.ts) e quem já está na hora de voltar ao serviço (lib/return-reminder.ts).
 * A Vercel manda `Authorization: Bearer <CRON_SECRET>`; sem o segredo configurado, recusa tudo.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`)))
    return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  // folga para o banco e a resposta
  const started = Date.now();
  const result = await sendCartReminders({ budgetMs: (maxDuration - 40) * 1000 });
  // carona: "Avise-me quando voltar" de produtos que voltaram por um caminho sem aviso na hora
  // (planilha, estoque mexido fora do painel) e a faxina das esperas antigas
  const stock = await sendBackInStockAlerts({ budgetMs: Math.max(5_000, (maxDuration - 20) * 1000 - (Date.now() - started)) }).catch((e) => {
    console.error("[volta] rotina", e);
    return null;
  });
  const returns = await sendReturnReminders({ budgetMs: Math.max(5_000, (maxDuration - 15) * 1000 - (Date.now() - started)) }).catch((e) => {
    console.error("[hora de voltar] rotina", e);
    return null;
  });
  return NextResponse.json({ ok: true, ...result, stock, returns }, { headers: { "Cache-Control": "no-store" } });
}
