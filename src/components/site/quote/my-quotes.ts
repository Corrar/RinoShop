"use client";

import { createLocalStore } from "@/components/site/cart/local-store";

/* Orçamentos pedidos neste aparelho (quem pediu sem conta acompanha por aqui, em Pedidos) */

export type LocalQuote = {
  id: string;
  token: string;
  storeName: string;
  /** começo do texto, para reconhecer na lista */
  text: string;
  createdAt: number;
  /** conta que pediu (vazio = sem login) */
  account?: string;
};

const MAX = 20;

export const myQuotesStore = createLocalStore<LocalQuote[]>("vitraa:quotes", [], (v) => {
  if (!Array.isArray(v)) return null;
  return v
    .filter(
      (q): q is LocalQuote =>
        !!q && typeof q === "object" && typeof q.id === "string" && typeof q.token === "string" && typeof q.storeName === "string" && typeof q.text === "string" && typeof q.createdAt === "number",
    )
    .slice(0, MAX);
});

export function rememberQuote(input: Omit<LocalQuote, "createdAt">) {
  const q: LocalQuote = { ...input, text: input.text.replace(/\s+/g, " ").slice(0, 80), createdAt: Date.now() };
  myQuotesStore.set((prev) => [q, ...prev.filter((x) => x.id !== q.id)].slice(0, MAX));
}
