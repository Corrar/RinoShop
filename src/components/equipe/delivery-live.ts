import type { Delivery, DoneDelivery } from "@/lib/staff";

export type Deliveries = { open: Delivery[]; done: DoneDelivery[] };

/**
 * Entregas de agora. "out" = a sessão acabou ou a pessoa saiu da equipe; null = sem sinal ou servidor
 * fora: a tela fica com a última lista, que é quando o entregador mais precisa dela.
 */
export async function readDeliveries(slug: string): Promise<Deliveries | "out" | null> {
  try {
    const r = await fetch(`/equipe/${encodeURIComponent(slug)}/entregas`, { cache: "no-store", signal: AbortSignal.timeout?.(10_000) });
    const data = (await r.json()) as Partial<Deliveries> & { error?: string };
    if (r.ok) return Array.isArray(data.open) && Array.isArray(data.done) ? { open: data.open, done: data.done } : null;
    // só a recusa da nossa rota: a de uma rede de hotel não tira ninguém da equipe
    if ((r.status === 401 && data.error === "unauthorized") || (r.status === 404 && data.error === "no_access")) return "out";
  } catch {
    /* sem rede */
  }
  return null;
}
