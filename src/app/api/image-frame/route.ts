import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { askFrame } from "@/lib/image-frame/agent";
import { handleFrameRequest } from "@/lib/image-frame/handle";

export const maxDuration = 30;

/** liga com a chave da Anthropic; IMAGE_FRAME_AI=0 desliga só o enquadramento */
const enabled = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim()) && process.env.IMAGE_FRAME_AI !== "0";
/** teto de gasto: pedidos por dia no total (IMAGE_FRAME_DAILY_LIMIT; padrão 300) */
const dailyLimit = () => {
  const n = Number(process.env.IMAGE_FRAME_DAILY_LIMIT);
  return Number.isFinite(n) && n >= 0 ? n : 300;
};

export async function POST(request: Request) {
  const user = await getCurrentUser();
  const body = await request.json().catch(() => null);
  const r = await handleFrameRequest(user, body, {
    enabled,
    limit: async (userId) =>
      (await rateLimit(`image-frame:${userId}`, 30, 60 * 60)).ok && (await rateLimit("image-frame:day", dailyLimit(), 24 * 60 * 60)).ok,
    ask: (input) => askFrame(input),
  });
  return NextResponse.json(r.json, { status: r.status });
}
