/**
 * Início personalizado: regras puras (sem banco, valem no servidor e no navegador).
 * Desenho em docs/superpowers/specs/2026-12-18-inicio-personalizado-design.md.
 */
import { OPEN_ORDER_STATUS } from "@/lib/constants";

/** Pedido em andamento só ocupa o topo nas primeiras 24 h (encomenda ou pedido esquecido não) */
export const LIVE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MAX_LIVE = 2;
export const MAX_REORDERS = 8;
/** Sem login: quantos pedidos recentes do aparelho consultar */
const MAX_DEVICE_LOOKUPS = 5;

const open = new Set<string>(OPEN_ORDER_STATUS);

/** Pedidos pelo app, ainda abertos, das últimas 24 h (a lista já vem do mais recente) */
export function liveOrders<T extends { channel: string; status: string; createdAt: Date }>(orders: readonly T[], now: Date): T[] {
  const since = now.getTime() - LIVE_WINDOW_MS;
  return orders.filter((o) => o.channel === "APP" && open.has(o.status) && o.createdAt.getTime() >= since).slice(0, MAX_LIVE);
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

/** Sem login: pedidos deste aparelho das últimas 24 h, para consultar o status */
export function recentDeviceOrders<T extends { createdAt: number }>(list: readonly T[], now: number): T[] {
  return list.filter((o) => o.createdAt >= now - LIVE_WINDOW_MS).slice(0, MAX_DEVICE_LOOKUPS);
}

/** Etapa da barra: Enviado (0), Em preparo (1), A caminho/Pronto (2) */
export function orderStepIndex(status: string): number {
  return status === "NEW" ? 0 : status === "ACCEPTED" ? 1 : 2;
}

export function orderStepLabels(mode: string | null): string[] {
  const delivery = mode === "DELIVERY";
  return ["Enviado", "Em preparo", delivery ? "A caminho" : "Pronto", delivery ? "Entregue" : "Retirado"];
}

/** "2× X-Burguer, 1× Coca" */
export function itemsSummary(items: readonly { qty: number; name: string }[]): string {
  return items.map((it) => `${it.qty}× ${it.name}`).join(", ");
}
