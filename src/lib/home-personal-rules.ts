/**
 * Início personalizado: regras puras (sem banco, valem no servidor e no navegador).
 * Desenho em docs/superpowers/specs/2026-12-18-inicio-personalizado-design.md.
 */
import { OPEN_ORDER_STATUS } from "@/lib/constants";
import { isScheduled, scheduleDue, slotInstant } from "@/lib/scheduled-order";
import type { StoreZone } from "@/lib/store-zone";
import type { ItemMeasure } from "@/lib/measure";
import { nameWithAmount } from "@/lib/weigh-order";

/** Pedido em andamento só ocupa o topo nas primeiras 24 h (encomenda ou pedido esquecido não) */
export const LIVE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MAX_LIVE = 2;
export const MAX_REORDERS = 8;
/** Sem login: quantos pedidos recentes do aparelho consultar */
const MAX_DEVICE_LOOKUPS = 5;

const open = new Set<string>(OPEN_ORDER_STATUS);

/** Pedidos pelo app, ainda abertos, das últimas 24 h (a lista já vem do mais recente). Agendado conta da hora combinada */
export function liveOrders<T extends { channel: string; status: string; createdAt: Date; preferredSlot?: string | null; slotMinutes?: number | null; tz?: StoreZone }>(orders: readonly T[], now: Date): T[] {
  const since = now.getTime() - LIVE_WINDOW_MS;
  return orders.filter((o) => o.channel === "APP" && open.has(o.status) && startOf(o) >= since).slice(0, MAX_LIVE);
}

/** De quando contar as 24 h: do pedido, ou da hora combinada (agendado e hora marcada) */
function startOf(o: { createdAt: Date; preferredSlot?: string | null; tz?: StoreZone }): number {
  const when = slotInstant(o.preferredSlot, o.tz);
  return Math.max(o.createdAt.getTime(), when?.getTime() ?? 0);
}

/** "Peça de novo": o pedido mais recente de cada loja da vitrine, sem cancelados nem pedidos sem itens */
export function pickReorders<T extends { storeId: string; status: string; items: readonly unknown[] }>(
  orders: readonly T[],
  visibleStoreIds: ReadonlySet<string>,
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const o of orders) {
    if (out.length >= MAX_REORDERS) break;
    if (seen.has(o.storeId) || o.status === "CANCELLED" || !o.items.length || !visibleStoreIds.has(o.storeId)) continue;
    seen.add(o.storeId);
    out.push(o);
  }
  return out;
}

/**
 * Sem login: pedidos deste aparelho das últimas 24 h, para consultar o status. Pedido feito com
 * login (account), ou por quem entrou depois dele (owner), fica fora: num celular dividido, quem usa depois não
 * vê o pedido de quem saiu.
 */
export function recentDeviceOrders<T extends { createdAt: number; account?: string; owner?: string; scheduledFor?: number }>(list: readonly T[], now: number): T[] {
  return list.filter((o) => !o.account && !o.owner && Math.max(o.createdAt, o.scheduledFor ?? 0) >= now - LIVE_WINDOW_MS).slice(0, MAX_DEVICE_LOOKUPS);
}

/** O início não cai se a parte pessoal falhar: os blocos somem e o resto da página segue */
export async function personalOrEmpty<T extends { live: unknown[]; reorders: unknown[] }>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    console.error("[inicio] parte pessoal falhou", e);
    return { live: [], reorders: [] } as unknown as T;
  }
}

/** Agendado que ainda espera a hora combinada: a loja só prepara perto dela (a mesma conta da tela do pedido) */
export const scheduledAhead = (o: { preferredSlot: string | null; slotMinutes?: number | null; tz?: StoreZone }, now = new Date()): boolean =>
  isScheduled(o) && !scheduleDue(o, now);

/** Etapa da barra: Enviado (0), Em preparo (1), A caminho/Pronto (2) */
export function orderStepIndex(status: string): number {
  return status === "NEW" ? 0 : status === "ACCEPTED" ? 1 : 2;
}

/** `waiting`: encomenda, ou agendado antes da hora — a loja confirmou e ainda não está preparando */
export function orderStepLabels(mode: string | null, service = false, waiting = false): string[] {
  const delivery = mode === "DELIVERY";
  // serviço não tem preparo, entrega nem retirada
  if (service) return ["Enviado", "Confirmado", delivery ? "A caminho" : "Pronto", "Concluído"];
  return ["Enviado", waiting ? "Confirmado" : "Em preparo", delivery ? "A caminho" : "Pronto", delivery ? "Entregue" : "Retirado"];
}

/** "2× X-Burguer, 1× Coca", "1× Bolo (2 kg)" */
export function itemsSummary(items: readonly { qty: number; name: string; measure?: ItemMeasure }[]): string {
  return items.map((it) => `${it.qty}× ${nameWithAmount(it)}`).join(", ");
}
