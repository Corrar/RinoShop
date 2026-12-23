import { storeZone } from "@/lib/store-zone";
import { db } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { buildCalendar } from "@/lib/calendar-feed";
import { calendarOrders, isCalendarToken } from "@/lib/calendar-feed-server";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

/**
 * Agenda da loja (iCalendar) para assinar no Google Agenda, no iPhone ou no Outlook.
 * Fica fora de /api/ de propósito: o robots.txt proíbe /api/ e o Google Agenda respeita o
 * robots ao buscar uma agenda por URL. O cabeçalho noindex mantém o endereço fora das buscas.
 * O token no endereço é o segredo: link errado, antigo ou desativado responde 404,
 * sem dizer se a loja existe. Só atendimentos aceitos com dia e período.
 */
export async function GET(_req: Request, ctx: RouteContext<"/calendario/[token]/agenda.ics">) {
  const { token } = await ctx.params;
  let body: string;
  // nada aqui pode estourar para fora: o endereço leva o segredo e um erro não tratado
  // iria para o registro de erros com o caminho junto
  try {
    if (!(await rateLimit(`calendario:${await clientIp()}`, 60, 60)).ok)
      return new Response("Too many requests", { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
    if (!isCalendarToken(token)) return notFound();
    // loja apagada ou dono desativado: a agenda para de responder
    const store = await db.store.findFirst({ where: { calendarToken: token, deletedAt: null, owner: { active: true } }, select: { id: true, name: true, state: true } });
    if (!store) return notFound();
    const tz = storeZone(store.state);
    body = buildCalendar(store.name, await calendarOrders(store.id, undefined, tz), `${siteUrl()}/painel/pedidos`, undefined, tz);
  } catch (e) {
    console.error(JSON.stringify({ event: "calendar_feed_failed", error: e instanceof Error ? e.name : "erro" }));
    return new Response("Temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "300", "X-Robots-Tag": "noindex" } });
  }
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="vitraa-agenda.ics"',
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
