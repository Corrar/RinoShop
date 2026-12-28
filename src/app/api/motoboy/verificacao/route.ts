import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import type { CheckProgress } from "@/lib/courier/check-view";
import { checkProgress } from "@/lib/courier/profile";

const answer = (body: CheckProgress | { error: string } | null, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Em que pé está a conferência de quem está logado. A tela pergunta a cada poucos segundos: só lê, nunca começa uma leitura */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return answer({ error: "unauthorized" }, 401);
  return answer(await checkProgress(user.id, new Date()));
}
