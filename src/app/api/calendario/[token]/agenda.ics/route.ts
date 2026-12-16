import { db } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { buildCalendar } from "@/lib/calendar-feed";
import { calendarOrders, isCalendarToken } from "@/lib/calendar-feed-server";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

/**
 * Agenda da loja (iCalendar) para assinar no Google Agenda, no iPhone ou no Outlook.
 * O token no endereço é o segredo: link errado, antigo ou desativado responde 404,
 * sem dizer se a loja existe. Só atendimentos aceitos com dia e período.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/calendario/[token]/agenda.ics">) {
  const { token } = await ctx.params;
  if (!(await rateLimit(`calendario:${await clientIp()}`, 60, 60)).ok)
    return new Response("Too many requests", { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
  if (!isCalendarToken(token)) return notFound();
  const store = await db.store.findFirst({ where: { calendarToken: token, deletedAt: null }, select: { id: true, name: true } });
  if (!store) return notFound();
  const body = buildCalendar(store.name, await calendarOrders(store.id), `${siteUrl()}/painel/pedidos`);
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="vitraa-agenda.ics"',
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
