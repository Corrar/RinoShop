import { db } from "@/lib/db";
import { OTHER_CATEGORY_SLUG } from "@/lib/constants";
import { askNiche, handleNicheRequest, type NicheVerdict } from "@/lib/niche-check";
import { clientIp, memoryRateLimit } from "@/lib/rate-limit";

/** respostas já conferidas (por termo): o mesmo ramo não paga o agente de novo */
const cache = new Map<string, NicheVerdict>();

/** Pesquisa de ramo do cadastro: confere com o agente um ramo que a lista do app não conhece */
export async function POST(request: Request) {
  const ip = await clientIp();
  const body = await request.json().catch(() => null);
  const out = await handleNicheRequest(body, {
    enabled: () => Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    // por aparelho (20 a cada 10 min) e um teto do servidor por dia
    limit: () => memoryRateLimit(`niche:${ip}`, 20, 10 * 60).ok && memoryRateLimit("niche:all", 400, 24 * 60 * 60).ok,
    categories: () =>
      db.category.findMany({
        where: { active: true, slug: { not: OTHER_CATEGORY_SLUG } },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { slug: true, name: true },
      }),
    ask: (term, cats) => askNiche(term, cats, undefined, request.signal),
    cache,
  });
  return Response.json(out.json, { status: out.status, headers: { "Cache-Control": "no-store" } });
}
