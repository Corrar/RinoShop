import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { purgeCourier } from "@/lib/courier/purge";
import { queueDueDays } from "@/lib/courier/queue";
import { purgeMarks } from "@/lib/erased-marks";
import { queueDueVisits } from "@/lib/pack-reminder";
import { queueDueReminders } from "@/lib/scheduled-queue";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Uma parte que falha não segura as outras: null = deu erro */
const part = <T,>(name: string, job: Promise<T>): Promise<T | null> =>
  job.catch((e) => {
    console.error("madrugada:", name, e instanceof Error ? e.name : "erro");
    return null;
  });

/**
 * Cron da Vercel (vercel.json, todo dia de madrugada). Primeiro apaga os documentos de motoboy que passaram do
 * prazo (lib/courier/purge.ts) e as marcas de conta apagada que passaram dos 12 meses (lib/erased-marks.ts): a faxina
 * geral roda depois da verificação das lojas e pode ficar sem tempo. Depois marca de novo na fila os lembretes do dia, caso ela estivesse fora do ar: pedidos agendados
 * (lib/scheduled-queue.ts) e dias de motoboy (lib/courier/queue.ts). Nada aqui avisa alguém na hora: são 3h.
 * A Vercel manda `Authorization: Bearer <CRON_SECRET>`; sem o segredo configurado, recusa tudo.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`)))
    return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const purged = await part("documentos de motoboy", purgeCourier(new Date()));
  const marks = await part("marcas de conta apagada", purgeMarks());
  const orders = await part("pedidos agendados", queueDueReminders());
  const visits = await part("horários do pacote", queueDueVisits());
  const courierDays = await part("dias de motoboy", queueDueDays());
  const ok = Boolean(purged && !purged.failed && orders && visits && courierDays && marks !== null);
  return NextResponse.json({ ok, purged, orders, visits, courierDays, marks }, { status: ok ? 200 : 500, headers: { "Cache-Control": "no-store" } });
}
