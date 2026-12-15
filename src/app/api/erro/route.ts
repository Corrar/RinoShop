import { NextResponse } from "next/server";
import { z } from "zod";
import { recordError } from "@/lib/monitoring";
import { clientIp, memoryRateLimit, rateLimit } from "@/lib/rate-limit";

/** Erros que aconteceram no navegador (tela "Ops, algo deu errado") */
const schema = z.object({
  message: z.string().max(1000),
  path: z.string().max(500).optional(),
  stack: z.string().max(4000).optional(),
});

/** host do Origin; "null" (iframe sandbox, privacidade) ou lixo não é o nosso site */
function originHost(origin: string) {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  // só do próprio site
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  // o navegador sempre manda Origin num POST: sem ele é script, não a tela de erro
  if (!origin || !host || originHost(origin) !== host) return new NextResponse(null, { status: 403 });
  const ip = await clientIp();
  if (!memoryRateLimit(`client-error:${ip}`, 20, 10 * 60).ok) return new NextResponse(null, { status: 429 });
  // limite no banco (vale entre servidores): por IP e no total, para a tabela não ser inundada
  const [byIp, all] = await Promise.all([rateLimit(`client-error:${ip}`, 30, 60 * 60), rateLimit("client-error:all", 300, 60 * 60)]);
  if (!byIp.ok || !all.ok) return new NextResponse(null, { status: 429 });
  const text = await req.text();
  if (text.length > 6000) return new NextResponse(null, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const p = schema.safeParse(body);
  if (!p.success) return new NextResponse(null, { status: 400 });
  await recordError({ source: "CLIENT", message: p.data.message, path: p.data.path, stack: p.data.stack, routeType: "browser" });
  return new NextResponse(null, { status: 204 });
}
