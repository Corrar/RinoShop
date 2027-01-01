import { TriangleAlert } from "lucide-react";
import { troubleLine } from "@/lib/courier/trouble-text";
import type { BoardOrder } from "@/lib/orders";
import { cn } from "@/lib/utils";

/** O aviso que ainda vale neste pedido: "João avisou de um problema: o pneu furou" */
export const troubleText = (o: Pick<BoardOrder, "status" | "courier">): string | null =>
  (o.status === "ACCEPTED" || o.status === "READY") && o.courier?.trouble && o.courier.access !== "gone" ? troubleLine(o.courier.name, o.courier.trouble) : null;

/** Avisos que ainda não tocaram neste quadro: um por pessoa, mesmo com vários pedidos. `rung` sai com os de agora */
export function newTroubles(orders: readonly BoardOrder[], rung: Set<string>): string[] {
  const now = new Map(orders.flatMap((o) => (troubleText(o) ? [[`${o.courierId} ${o.courier!.trouble}`, troubleText(o)!] as const] : [])));
  const fresh = [...now].filter(([key]) => !rung.has(key)).map(([, text]) => text);
  rung.clear();
  for (const key of now.keys()) rung.add(key);
  return fresh;
}

/** No cartão e no pedido aberto: quem leva avisou de um problema. Quem decide o que fazer é a loja */
export function TroubleNote({ o, className }: { o: Pick<BoardOrder, "status" | "courier">; className?: string }) {
  const text = troubleText(o);
  if (!text) return null;
  return (
    <p role="status" className={cn("flex items-start gap-2 rounded-[16px] bg-amber-soft px-3 py-2.5 text-[13.5px] font-medium leading-snug text-amber-deep", className)}>
      <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">{text}. Fale com a pessoa. Se precisar, escolha outra.</span>
    </p>
  );
}
