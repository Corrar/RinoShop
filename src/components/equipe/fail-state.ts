import { useEffect, useRef } from "react";
import { toast } from "@/components/ui/toast";
import { orderNumber } from "@/lib/constants";
import type { DeliveryFailView, FailReason } from "@/lib/delivery-fail-text";
import type { Delivery } from "@/lib/staff";

/* "Não consegui entregar", do lado de quem entrega: contas da tela, sem desenho */

/** A loja mandou voltar: o destino é ela, e nada mais se entrega neste pedido */
export const isReturning = (d: { status: string; fail?: Pick<DeliveryFailView, "state"> | null }) => d.status === "READY" && d.fail?.state === "RETURN";

/** `sent`: chegou à loja; o que não chegou fica guardado para tentar de novo */
export type FailDraft = { reason: FailReason | null; note: string; sent: boolean };

/** O que a janela traz ao abrir. Depois de uma resposta da loja, começa do zero */
export function draftFor(last: FailDraft | null, fail: DeliveryFailView | null): FailDraft {
  const waiting = fail?.state === "WAITING";
  if (last && (!last.sent || waiting)) return last;
  return waiting ? { reason: fail.reason, note: fail.note ?? "", sent: false } : { reason: null, note: "", sent: false };
}

/** O mesmo mínimo do servidor (lib/delivery-fail.ts) */
export const noteProblem = (reason: FailReason, note: string): string | null => (reason === "OTHER" && note.replace(/\s+/g, " ").trim().length < 3 ? "Conte o que aconteceu." : null);

type Seen = Map<string, { state: DeliveryFailView["state"] | null; number: number | null }>;

/** O que mudou desde a última lista. `was` null = a primeira: nada é novidade */
export function failNews(was: Seen | null, open: Delivery[], done: string[]): string[] {
  if (!was) return [];
  const here = new Map(open.map((d) => [d.id, d]));
  return [...was].flatMap(([id, { state, number }]) => {
    const d = here.get(id);
    const name = `Pedido ${orderNumber(number)}`;
    if (!d) return state && !done.includes(id) ? [`${name}: agora é com a loja. Ele saiu da sua lista.`] : [];
    const now = d.fail?.state ?? null;
    if (now === state) return [];
    if (now === "RETRY") return [`${name}: a loja pediu para tentar de novo.`];
    return now === "RETURN" ? [`${name}: volte com ele para a loja.`] : [];
  });
}

/** Avisa quando a resposta da loja chega, sem mexer na tela */
export function useFailNews(open: Delivery[], done: { id: string }[]) {
  const seen = useRef<Seen | null>(null);
  useEffect(() => {
    for (const news of failNews(seen.current, open, done.map((d) => d.id))) toast(news, "info");
    seen.current = new Map(open.map((d) => [d.id, { state: d.fail?.state ?? null, number: d.number }]));
  });
}
