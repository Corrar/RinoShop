import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { resumePendingVerifications } from "@/lib/store-verification/run";
import { purgeOldData } from "@/lib/retention";

export const dynamic = "force-dynamic";
// roda até 2 verificações, uma depois da outra, só se a segunda ainda couber no tempo
export const maxDuration = 300;

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Cron diário da Vercel (vercel.json): faxina de dados antigos (lib/retention.ts) e retomada
 * das verificações de lojas que se perderam ou falharam.
 * A Vercel manda `Authorization: Bearer <CRON_SECRET>`; sem o segredo configurado, recusa tudo.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`)))
    return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  // folga para a faxina, o banco e a resposta
  const result = await resumePendingVerifications({ limit: 2, budgetMs: (maxDuration - 20) * 1000 });
  // faxina diária de dados antigos (buscas e limite de tentativas), depois das verificações
  // para não comer o tempo delas; falhar aqui não derruba a resposta
  const purged = await purgeOldData().catch((e) => {
    console.error("faxina diária", e);
    return null;
  });
  return NextResponse.json({ ok: true, ...result, purged }, { headers: { "Cache-Control": "no-store" } });
}
