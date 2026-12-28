import { NextResponse } from "next/server";
import { z } from "zod";
import { traceTrial, trialOpen, type TrialAnswer } from "@/lib/map-trial";
import { servedCityBySlug } from "@/lib/served-cities";
import { sameOrigin, smallJson } from "@/lib/small-post";

const end = z.union([z.string().trim().min(1).max(200), z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })]);
const schema = z.object({ city: z.string().transform((s, ctx) => servedCityBySlug(s) ?? (ctx.addIssue("cidade"), z.NEVER)), from: end, to: end });

const answer = (body: TrialAnswer | { error: string }, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Rota da página de teste do mapa. Em produção não existe. É POST para o endereço digitado não ir no registro de acesso */
export async function POST(request: Request) {
  if (!trialOpen()) return answer({ error: "not_found" }, 404);
  if (!sameOrigin(request)) return answer({ error: "origin" }, 403);
  const body = await smallJson(request);
  if (typeof body === "number") return answer({ error: body === 413 ? "size" : "invalid" }, body);
  const p = schema.safeParse(body.value);
  if (!p.success) return answer({ error: "invalid" }, 400);
  try {
    return answer(await traceTrial(p.data.city, p.data.from, p.data.to));
  } catch (e) {
    // só o nome: a mensagem pode trazer o que foi digitado
    console.error("teste do mapa", e instanceof Error ? e.name : "erro");
    return answer({ error: "failed" }, 500);
  }
}
