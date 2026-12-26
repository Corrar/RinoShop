"use client";

import { createLocalStore } from "@/components/site/cart/local-store";
import { STORE_ZONES, type StoreZone } from "@/lib/store-zone";

/* Orçamentos pedidos neste aparelho (quem pediu sem conta acompanha por aqui, em Pedidos) */

export type LocalQuote = {
  id: string;
  token: string;
  storeName: string;
  /** começo do texto, para reconhecer na lista */
  text: string;
  createdAt: number;
  /** ligado a uma conta (vazio = pedido sem login) */
  account?: string;
  /** pedido sem login por quem depois entrou nesta conta: neste aparelho, só ela vê */
  owner?: string;
  /** cor da loja, para o logo sem foto (os antigos não têm) */
  brandColor?: string;
  /** fuso da cidade da loja (os antigos não têm) */
  tz?: StoreZone;
};

const MAX = 20;

export const myQuotesStore = createLocalStore<LocalQuote[]>("vitraa:quotes", [], (v) => {
  if (!Array.isArray(v)) return null;
  return v
    .filter(
      (q): q is LocalQuote =>
        !!q && typeof q === "object" && typeof q.id === "string" && typeof q.token === "string" && typeof q.storeName === "string" && typeof q.text === "string" && typeof q.createdAt === "number",
    )
    .map((q) => (typeof q.brandColor === "string" ? q : { ...q, brandColor: undefined }))
    .map((q) => (q.tz === undefined || STORE_ZONES.includes(q.tz) ? q : { ...q, tz: undefined }))
    .slice(0, MAX);
});

/** linked: o que o servidor gravou. A conta da página não serve: a sessão pode ter vencido, ou o login ter vindo depois do envio */
export function rememberQuote({ linked, accountId, ...input }: Omit<LocalQuote, "createdAt" | "account"> & { linked: boolean; accountId: string | null }) {
  const q: LocalQuote = { ...input, ...(linked ? { account: accountId ?? "conta" } : {}), text: input.text.replace(/\s+/g, " ").slice(0, 80), createdAt: Date.now() };
  myQuotesStore.set((prev) => [q, ...prev.filter((x) => x.id !== q.id)].slice(0, MAX));
}

/** Os orçamentos pedidos sem conta neste aparelho passam a ser de quem entrou nele */
export function ownQuotes(account: string) {
  const loose = (q: LocalQuote) => !q.account && !q.owner;
  if (myQuotesStore.get().some(loose)) myQuotesStore.set((prev) => prev.map((q) => (loose(q) ? { ...q, owner: account } : q)));
}
