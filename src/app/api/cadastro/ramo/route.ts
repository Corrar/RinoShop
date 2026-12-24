import { db } from "@/lib/db";
import { OTHER_CATEGORY_SLUG } from "@/lib/constants";
import { askNiche, handleNicheRequest, type NicheVerdict } from "@/lib/niche-check";
import { clientIp, memoryRateLimit, rateLimit } from "@/lib/rate-limit";

/** respostas já conferidas (por termo): o mesmo ramo não paga o agente de novo */
const cache = new Map<string, NicheVerdict>();

/** Pesquisa de ramo do cadastro: confere com o agente um ramo que a lista do app não conhece */
export async function POST(request: Request) {
  const ip = await clientIp();
  const body = await request.json().catch(() => null);
  const out = await handleNicheRequest(body, {
    enabled: () => Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    // por aparelho (20 a cada 10 min) e um teto por dia, no banco: cada consulta é paga e a memória é
    // de uma instância só. Aparelho bloqueado não gasta o teto; a memória na frente poupa o banco
    limit: async () =>
      memoryRateLimit(`niche:${ip}`, 20, 10 * 60).ok &&
      (await rateLimit(`niche:${ip}`, 20, 10 * 60)).ok &&
      (await rateLimit("niche:all", 400, 24 * 60 * 60)).ok,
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
