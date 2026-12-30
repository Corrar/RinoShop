import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { customerIcs, eventPage } from "@/lib/customer-calendar";
import { agendaItem } from "@/lib/my-agenda-server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";

const quiet = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
const refuse = (status: number, text: string) => new Response(text, { status, headers: { ...quiet, "Content-Type": "text/plain; charset=utf-8" } });

/** O horário deste pedido para o iPhone, o Outlook e outras agendas: só para o dono dele ou quem tem a chave (?t=). `?horario=`: uma das consultas do pacote */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/pedido/[id]/agenda.ics">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!(await rateLimit(`agenda-ics:${user?.id ?? (await clientIp())}`, 30, 60)).ok) return refuse(429, "Muitas tentativas. Tente daqui a pouco.");
  const found = await agendaItem(id.slice(0, 40), request.nextUrl.searchParams.get("t"), user?.id ?? null, request.nextUrl.searchParams.get("horario") ?? undefined);
  const file = found && customerIcs(found.item, eventPage(siteUrl(), found.item.orderId, found.mine));
  if (!file) return refuse(404, "Horário não encontrado.");
  // inline: no iPhone abre direto a tela de adicionar; os outros baixam com este nome
  return new Response(file, { headers: { ...quiet, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="meu-horario.ics"' } });
}
