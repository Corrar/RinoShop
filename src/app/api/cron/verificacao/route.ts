import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { resumeCourierChecks } from "@/lib/courier/auto-check/run";
import { sendDailyNotices } from "@/lib/courier/notify";
import { resumePendingVerifications } from "@/lib/store-verification/run";
import { purgeOldData } from "@/lib/retention";

export const dynamic = "force-dynamic";
// roda até 2 verificações, uma depois da outra, só se a segunda ainda couber no tempo
export const maxDuration = 300;

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Cron diário da Vercel (vercel.json, de manhã): avisos da rede de motoboys que dependem da data
 * (lib/courier/notify.ts), retomada das verificações de lojas e das conferências de motoboys que se
 * perderam ou falharam e faxina de dados antigos (lib/retention.ts).
 * A Vercel manda `Authorization: Bearer <CRON_SECRET>`; sem o segredo configurado, recusa tudo.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`)))
    return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  // antes das verificações, que podem usar quase todo o tempo. Nunca lança, e o que não couber vai amanhã
  const started = Date.now();
  const courier = await sendDailyNotices();
  // folga para a faxina, o banco e a resposta
  const left = () => (maxDuration - 20) * 1000 - (Date.now() - started);
  const result = await resumePendingVerifications({ limit: 2, budgetMs: left() });
  // com o tempo que sobrou: sem tempo para ler, o motoboy fica para a próxima ou aparece na fila do dono
  const checks = await resumeCourierChecks({ budgetMs: left() }).catch((e) => {
    console.error("rede de motoboys: conferências", e instanceof Error ? e.name : "erro");
    return null;
  });
  // faxina diária de dados antigos (buscas e limite de tentativas), depois das verificações
  // para não comer o tempo delas; falhar aqui não derruba a resposta
  const purged = await purgeOldData().catch((e) => {
    console.error("faxina diária", e);
    return null;
  });
  return NextResponse.json({ ok: true, ...result, courier, checks, purged }, { headers: { "Cache-Control": "no-store" } });
}
