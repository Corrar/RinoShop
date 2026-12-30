import { OPEN_ORDER_STATUS, orderStatusLabel } from "@/lib/constants";
import { scheduledAhead } from "@/lib/home-personal-rules";
import { parseSlot, slotPassed } from "@/lib/preferred-slot";
import type { Estimate } from "@/lib/price-type";
import type { StoreZone } from "@/lib/store-zone";
import { startLive } from "./quote/quote-live";

/* Status de agora dos pedidos de uma lista ("Pedidos" e o início), para o cartão não ficar parado */

/** O que as listas usam da resposta de /api/pedido/[id] */
export type OrderNow = {
  status: string;
  mode: string | null;
  leadTimeDays: number | null;
  /** pedido agendado: dia e hora combinados */
  scheduledSlot: string | null;
  /** serviço com hora marcada na agenda */
  bookedSlot?: string | null;
  service: boolean;
  tz: StoreZone;
  updatedAt: string;
  /** valor de agora: pedido por peso muda quando a loja pesa */
  total?: number;
  estimate?: Estimate;
  /** só pedido por medida: "2 kg", depois "pediu 2 kg, pesou 2,15 kg" */
  measured?: string | null;
  /** as consultas do pacote deste pedido */
  pack?: { visits: readonly { id: string; slot: string; done: boolean }[] } | null;
};
export type OrdersNow = Readonly<Record<string, OrderNow | undefined>>;

/** consultas por rodada: as dos pedidos mais recentes da lista */
const MAX_FOLLOWED = 10;
const open = new Set<string>(OPEN_ORDER_STATUS);
export const isOpenStatus = (status: string) => open.has(status);

/** As do pacote que ainda vêm: "id@dia|hora", em ordem. A que passou não conta, para a página não buscar de novo por ela */
const aheadOf = (visits: readonly { id: string; slot: string; done?: boolean }[], tz: StoreZone, at: Date) =>
  visits
    .filter((v) => !v.done && !slotPassed(parseSlot(v.slot)!, at, tz))
    .map((v) => `${v.id}@${v.slot}`)
    .sort();
/** Ainda pode mudar: em andamento ou com consulta do pacote por vir */
const waits = (o: OrderNow) => isOpenStatus(o.status) || aheadOf(o.pack?.visits ?? [], o.tz, new Date()).length > 0;

/** Agendado que ainda espera a hora combinada */
export const aheadNow = (o: OrderNow, now = new Date()) => scheduledAhead({ preferredSlot: o.scheduledSlot, tz: o.tz }, now);

/** A palavra do status, a mesma da tela do pedido */
export const orderNowText = (o: OrderNow, now = new Date()) => orderStatusLabel(o.status, o.mode, o.service, Boolean(o.leadTimeDays), aheadNow(o, now));

/** "gone" = apagado (ou o link não vale mais); null = sem rede ou servidor fora, tentar depois */
export async function readOrder(id: string, token: string | null, signal?: AbortSignal): Promise<OrderNow | "gone" | null> {
  try {
    const r = await fetch(`/api/pedido/${encodeURIComponent(id)}${token ? `?t=${encodeURIComponent(token)}` : ""}`, { cache: "no-store", signal });
    if (r.ok) return (await r.json()) as OrderNow;
    // só o 404 da nossa rota: o de uma rede de hotel não apaga nada
    if (r.status === 404 && ((await r.json()) as { error?: string })?.error === "not_found") return "gone";
  } catch {
    /* sem rede */
  }
  return null;
}

/**
 * Consulta já e, enquanto a tela está à vista, de tempos em tempos e na volta a ela (startLive).
 * Só segue com os que ainda podem mudar; sem nenhum, para. `show` recebe a cada resposta tudo o
 * que já se sabe; `done` = a rodada acabou. Devolve como parar.
 */
export function followOrders(list: readonly { id: string; token: string | null }[], show: (now: OrdersNow, done: boolean) => void, page: Document = document): () => void {
  const ctrl = new AbortController();
  const known: Record<string, OrderNow | undefined> = {};
  let left = list.slice(0, MAX_FOLLOWED);
  const check = async () => {
    await Promise.all(
      left.map(async (o) => {
        const next = await readOrder(o.id, o.token, ctrl.signal);
        if (!next || ctrl.signal.aborted) return;
        if (next === "gone" || !waits(next)) left = left.filter((x) => x !== o);
        const before = known[o.id];
        // uma consulta lenta não desfaz o que a tela já mostra
        if (next === "gone" || (before && next.updatedAt < before.updatedAt)) return;
        known[o.id] = next;
        show({ ...known }, false);
      }),
    );
    if (ctrl.signal.aborted) return;
    show({ ...known }, true);
    if (!left.length) stop();
  };
  const stop = startLive(check, page);
  void check();
  return () => {
    ctrl.abort();
    stop();
  };
}

/** O que um cartão montado no servidor está mostrando */
export type ShownOrder = { id: string; /** sem ela, o cartão não mostra a situação */ status?: string; scheduledAhead: boolean; total?: number; /** hora marcada do serviço (remarcar troca só isto) */ slot?: string | null; /** as consultas do pacote na tela; sem elas, a lista não mostra o pacote */ visits?: readonly { id: string; slot: string }[] };

/** O cartão ficou para trás: o status, a hora marcada ou o total (peso corrigido) mudou, ou chegou a hora de preparar o agendado */
export const cardMoved = (shown: readonly ShownOrder[], now: OrdersNow, at = new Date()) =>
  shown.some((o) => {
    const n = now[o.id];
    return n !== undefined && ((o.status !== undefined && n.status !== o.status) || aheadNow(n, at) !== o.scheduledAhead || Boolean(o.slot && n.bookedSlot && n.bookedSlot !== o.slot) || (o.total !== undefined && n.total !== undefined && n.total !== o.total) || (o.visits !== undefined && String(aheadOf(o.visits, n.tz, at)) !== String(aheadOf(n.pack?.visits ?? [], n.tz, at))));
  });
