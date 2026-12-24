/**
 * Início personalizado: regras puras (sem banco, valem no servidor e no navegador).
 * Desenho em docs/superpowers/specs/2026-12-18-inicio-personalizado-design.md.
 */
import { OPEN_ORDER_STATUS } from "@/lib/constants";
import { isScheduled, slotInstant } from "@/lib/scheduled-order";
import type { StoreZone } from "@/lib/store-zone";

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

/** De quando contar as 24 h: do pedido, ou da hora combinada no agendado */
function startOf(o: { createdAt: Date; preferredSlot?: string | null; slotMinutes?: number | null; tz?: StoreZone }): number {
  const slot = { preferredSlot: o.preferredSlot ?? null, slotMinutes: o.slotMinutes };
  const when = isScheduled(slot) ? slotInstant(slot.preferredSlot, o.tz) : null;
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
 * login (account) fica fora: num celular dividido, quem entra depois não vê o pedido de quem saiu.
 */
export function recentDeviceOrders<T extends { createdAt: number; account?: string; scheduledFor?: number }>(list: readonly T[], now: number): T[] {
  return list.filter((o) => !o.account && Math.max(o.createdAt, o.scheduledFor ?? 0) >= now - LIVE_WINDOW_MS).slice(0, MAX_DEVICE_LOOKUPS);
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

/** Etapa da barra: Enviado (0), Em preparo (1), A caminho/Pronto (2) */
export function orderStepIndex(status: string): number {
  return status === "NEW" ? 0 : status === "ACCEPTED" ? 1 : 2;
}

export function orderStepLabels(mode: string | null, service = false): string[] {
  const delivery = mode === "DELIVERY";
  // serviço não tem preparo, entrega nem retirada
  if (service) return ["Enviado", "Confirmado", delivery ? "A caminho" : "Pronto", "Concluído"];
  return ["Enviado", "Em preparo", delivery ? "A caminho" : "Pronto", delivery ? "Entregue" : "Retirado"];
}

/** "2× X-Burguer, 1× Coca" */
export function itemsSummary(items: readonly { qty: number; name: string }[]): string {
  return items.map((it) => `${it.qty}× ${it.name}`).join(", ");
}
