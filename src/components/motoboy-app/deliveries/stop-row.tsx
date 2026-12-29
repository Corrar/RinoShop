import { ChevronDown } from "lucide-react";
import { orderNumber } from "@/lib/constants";
import type { Delivery } from "@/lib/staff";
import { cn } from "@/lib/utils";
import { placeOf } from "./board";

/** O que a pessoa precisa saber sem abrir a parada */
export const stopNote = (d: Delivery): { text: string; tone?: "good" | "wait" } =>
  d.fail?.state === "RETURN" ? { text: "Voltar para a loja", tone: "wait" }
  : d.fail?.state === "WAITING" ? { text: "Esperando a loja", tone: "wait" }
  : d.status === "READY" ? { text: "A caminho" }
  : d.ask?.packed ? { text: "Pronto para buscar", tone: "good" }
  : { text: "Buscar na loja" };

/** Parada recolhida: número, endereço e situação. Tocar abre */
export function StopRow({ d, store, n, onOpen }: { d: Delivery; store: Parameters<typeof placeOf>[0]["store"]; n?: number; onOpen: () => void }) {
  const note = stopNote(d);
  return (
    <button type="button" onClick={onOpen} aria-expanded={false} aria-label={`Abrir a parada ${n ?? ""}, entrega ${orderNumber(d.number)}: ${d.address}. ${note.text}`} className="press flex min-h-16 w-full items-center gap-3 rounded-[24px] bg-card px-4 py-2.5 text-left shadow-float">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-[14px] font-bold tabular-nums text-ink">{n}</span>
      <span className="min-w-0 flex-1 leading-snug">
        <b className="block truncate text-[15px] font-semibold text-ink">{d.address}</b>
        <span className="block truncate text-[13px] text-fg-2">
          <span className={cn("font-medium", note.tone === "good" && "text-mint-deep", note.tone === "wait" && "text-amber-deep")}>{note.text}</span> · {orderNumber(d.number)} · {store.name}
        </span>
      </span>
      <ChevronDown className="size-[18px] shrink-0 text-fg-3" aria-hidden />
    </button>
  );
}
