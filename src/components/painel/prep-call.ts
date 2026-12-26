import { createLocalStore, type LocalStore } from "@/components/site/cart/local-store";
import { prepCallOpen } from "@/lib/scheduled-order";
import type { StoreZone } from "@/lib/store-zone";

/* Pedido agendado que chegou na hora de preparar: o quadro toca uma vez por pedido neste aparelho */

type Order = { id: string; status: string; preferredSlot: string | null; slotMinutes?: number | null; tz?: StoreZone; acceptedAt: string | null };

const KEEP = 200;
const stores = new Map<string, LocalStore<string[]>>();

/** Pedidos que já tocaram. Fica no aparelho: sair do quadro, voltar ou recarregar a página não toca de novo */
export function calledStore(slug: string): LocalStore<string[]> {
  let s = stores.get(slug);
  if (!s) {
    s = createLocalStore<string[]>(`vitraa:preparo:avisados:${slug}`, [], (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : null));
    stores.set(slug, s);
  }
  return s;
}

/** `ring`: os que tocam agora. `called`: a lista para guardar, já com eles */
export function dueToCall<T extends Order>(orders: readonly T[], called: string[], now: number): { ring: T[]; called: string[] } {
  const due = orders.filter((o) => o.status === "ACCEPTED" && !called.includes(o.id) && prepCallOpen(o, new Date(now)));
  if (!due.length) return { ring: due, called };
  return {
    // aceito já em cima da hora: a loja acabou de ver, então só entra na lista
    ring: due.filter((o) => now - new Date(o.acceptedAt ?? now).getTime() >= 2 * 60_000),
    called: [...called, ...due.map((o) => o.id)].slice(-KEEP),
  };
}
