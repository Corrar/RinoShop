import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sendEmail } from "@/lib/email";
import { buildDigest, summarizeThemes, type DigestPeriod } from "@/lib/support-inbox/digest";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Cron da Vercel (vercel.json): resumo do atendimento por e-mail para o responsável
 * (SUPPORT_OWNER_EMAIL). `?periodo=semana` (segunda de manhã) ou `?periodo=mes` (dia 1).
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`)))
    return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const owner = process.env.SUPPORT_OWNER_EMAIL?.trim();
  if (!owner) return NextResponse.json({ ok: false, reason: "SUPPORT_OWNER_EMAIL ausente" }, { headers: { "Cache-Control": "no-store" } });
  const period: DigestPeriod = new URL(req.url).searchParams.get("periodo") === "mes" ? "mes" : "semana";
  const d = await buildDigest(period, { themes: (s) => summarizeThemes(s) });
  const sent = await sendEmail(owner, d.subject, d.html, d.text);
  return NextResponse.json({ ok: sent, period, total: d.total }, { headers: { "Cache-Control": "no-store" } });
}
