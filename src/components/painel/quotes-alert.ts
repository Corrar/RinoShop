"use client";

import { toast } from "@/components/ui/toast";
import { quotePanelUrl } from "@/lib/quote";
import type { QuoteDesk } from "@/lib/queries/quote-desk";
import { raiseSeen, seedSeen, seenNumber } from "./order-seen";
import { notify, playChime } from "./order-sound";

/* Aviso de orçamento novo com o painel aberto: toca uma vez só (o cliente não espera na porta, como num pedido) */

type Dated = { createdAt: string };
const keyOf = (slug: string) => `${slug}:orcamento`;
const at = (q: Dated | null | undefined) => (q ? Date.parse(q.createdAt) || 0 : 0);

/** ponto de partida vindo do servidor: o que já estava esperando não toca */
export const seedQuotes = (slug: string, newest: Dated | null) => seedSeen(keyOf(slug), at(newest));
/** a lista na tela conta como vista */
export const raiseQuotes = (slug: string, quotes: readonly Dated[]) => raiseSeen(keyOf(slug), quotes.map(at));

/** Toca e avisa se este é mais novo que o último visto nesta aba */
export function announceQuote(slug: string, newest: QuoteDesk["newestQuote"], team?: string): boolean {
  if (!newest || at(newest) <= seenNumber(keyOf(slug))) return false;
  raiseQuotes(slug, [newest]);
  playChime();
  const url = team ? quotePanelUrl(newest.id).replace("/painel/pedidos", `/equipe/${team}`) : quotePanelUrl(newest.id);
  toast.success("Pedido de orçamento novo!", { href: url, label: "Responder" });
  if (document.visibilityState !== "visible") {
    // a mesma tag do push (quote-notify.ts): os dois avisos viram um, e nenhum apaga o de pedido
    void notify("Pedido de orçamento novo", "Toque para ver e responder.", url, `orc-${newest.id}`);
  }
  return true;
}
