import "server-only";
import { db } from "@/lib/db";
import { helloName } from "@/lib/first-name";
import { readOrderItems } from "@/lib/orders";
import { isTimedSlot, minutesNow, slotText } from "@/lib/preferred-slot";
import { whatsappLink } from "@/lib/utils";
import { needsCheck, rowTap, slotBegan, type DoneWord, type RowAct } from "./row-act";
import type { HomeCtx } from "./types";

type Ctx = Pick<HomeCtx, "store" | "now" | "today" | "tz"> & { kit?: HomeCtx["kit"] };

/** Conversa com o nome da loja e sem o serviço: a tela bloqueada do cliente mostra o texto */
export const hello = (store: { name: string }, name: string) => `${helloName(name)} Aqui é ${store.name}.`;

/**
 * O que cada linha resolve sem sair do Início. `days`: o dia de cada encomenda, que vem do prazo e não do horário.
 * Quem pede conferência (Pix avisado, peso) fica de fora do resultado: o toque nela abre a tela completa.
 */
export async function rowActs(ctx: Ctx, ids: readonly string[], word: DoneWord, days?: ReadonlyMap<string, string>): Promise<Map<string, RowAct>> {
  const { store, now, today, tz } = ctx;
  if (!ids.length) return new Map();
  const orders = await db.order.findMany({
    where: { storeId: store.id, channel: "APP", id: { in: [...ids] } },
    select: { id: true, status: true, mode: true, customerName: true, customerPhone: true, preferredSlot: true, professionalName: true, clientId: true, items: true, pixClaimedAt: true, paidAt: true, courierId: true },
  });
  const at = minutesNow(now, tz);
  const made = word === "Entreguei";
  return new Map(
    orders.flatMap((o): [string, RowAct][] => {
      const due = days?.get(o.id);
      const began = due ? due <= today : slotBegan(o.preferredSlot, today, at);
      const source = { status: o.status, mode: o.mode, check: needsCheck({ ...o, items: readOrderItems(o.items) }), courier: o.courierId !== null };
      if (source.check) return [];
      const tap = rowTap(source, word, began);
      const to = (text: string) => (store.status === "ACTIVE" ? whatsappLink(o.customerPhone, text) : null);
      const hi = hello(store, o.customerName);
      const when = slotText(o.preferredSlot, now, { tz });
      const move = made || !when ? null : to(`${hi} ${began ? "Não conseguimos nos ver. Quer marcar outro dia?" : `Preciso mudar o seu horário de ${when}. Qual outro dia fica bom para você?`}`);
      // entregou sem marcar pronta, ou ficou pronta antes do dia
      const extra = !made || source.courier || o.status === "READY" ? null : o.status === "ACCEPTED" && began ? ({ to: "COMPLETED", label: "Já entreguei" } as const) : o.status === "ACCEPTED" ? rowTap(source, word, true) : null;
      const open = o.status === "ACCEPTED" || o.status === "READY";
      return [[o.id, {
        id: o.id,
        kind: "order",
        from: o.status,
        seen: { slot: o.preferredSlot, pro: o.professionalName },
        tap,
        extra,
        chat: to(hi),
        move: move ? { href: move, out: true } : null,
        // já pago: cancelar pede conversa sobre a devolução, na tela completa
        missed: !made && open && !o.paidAt && o.preferredSlot && began ? (ctx.kit?.people && o.clientId && isTimedSlot(o.preferredSlot) ? "file" : "order") : null,
        gone: to(`${hi} Não conseguimos nos ver, e o seu horário foi cancelado. Quer marcar outro dia?`),
      }]];
    }),
  );
}
