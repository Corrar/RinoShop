import type { RiderBoard } from "@/lib/courier/app-deliveries";

/** Entregas de agora. "out" = a sessão acabou; null = sem sinal ou servidor fora: a tela fica com a última lista */
export async function readBoard(): Promise<RiderBoard | "out" | null> {
  try {
    const r = await fetch("/motoboy/entregas/lista", { cache: "no-store", signal: AbortSignal.timeout?.(10_000) });
    const data = (await r.json()) as Partial<RiderBoard> & { error?: string };
    if (r.ok) return Array.isArray(data.stores) && Array.isArray(data.days) && data.now ? (data as RiderBoard) : null;
    // só a recusa da nossa rota: a de uma rede de hotel não tira ninguém da conta
    if (r.status === 401 && data.error === "unauthorized") return "out";
  } catch {
    /* sem rede */
  }
  return null;
}
