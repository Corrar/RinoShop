"use client";

import { useSyncExternalStore } from "react";
import type { SendQuoteResult } from "@/app/(site)/loja/[slug]/quote-actions";
import { newKey } from "@/components/site/cart/placed-view";

/* Rascunho e chave de envio do orçamento, por loja, guardados na aba (sessionStorage) */

function read(name: string): string | null {
  try {
    return sessionStorage.getItem(name);
  } catch {
    return null;
  }
}
function write(name: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(name);
    else sessionStorage.setItem(name, value);
  } catch {
    /* aba sem storage: fica só na memória */
  }
}

/* ------------------------------ rascunho ------------------------------ */

/** photosLost: a página recarregou (versão nova) e as fotos escolhidas não voltam sozinhas */
export type QuoteDraft = { text: string; wishDate: string; photosLost: boolean };
const EMPTY: QuoteDraft = { text: "", wishDate: "", photosLost: false };
const drafts = new Map<string, QuoteDraft>();
const listeners = new Set<() => void>();
const draftName = (storeId: string) => `vitraa:quote-draft:${storeId}`;

export function getQuoteDraft(storeId: string): QuoteDraft {
  const known = drafts.get(storeId);
  if (known) return known;
  let draft = EMPTY;
  try {
    const v = JSON.parse(read(draftName(storeId)) ?? "null") as Partial<QuoteDraft> | null;
    if (v && typeof v.text === "string" && typeof v.wishDate === "string") draft = { text: v.text, wishDate: v.wishDate, photosLost: v.photosLost === true };
  } catch {
    /* gravado errado: começa vazio */
  }
  drafts.set(storeId, draft);
  return draft;
}

/** null = apaga (pedido enviado) */
export function setQuoteDraft(storeId: string, patch: Partial<QuoteDraft> | null) {
  const next = patch ? { ...getQuoteDraft(storeId), ...patch } : EMPTY;
  drafts.set(storeId, next);
  write(draftName(storeId), patch ? JSON.stringify(next) : null);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useQuoteDraft = (storeId: string) => useSyncExternalStore(subscribe, () => getQuoteDraft(storeId), () => EMPTY);

/* ------------------------------ envio ------------------------------ */

const keys = new Map<string, string>();
const keyName = (storeId: string) => `vitraa:quote-key:${storeId}`;

function sendKey(storeId: string): string {
  const saved = keys.get(storeId) ?? read(keyName(storeId));
  // gravada errado, o servidor recusaria todos os envios
  const key = saved && /^[\w-]{16,64}$/.test(saved) ? saved : newKey();
  keys.set(storeId, key);
  write(keyName(storeId), key);
  return key;
}
function dropKey(storeId: string) {
  keys.delete(storeId);
  write(keyName(storeId), null);
}

/**
 * Envia com a chave guardada. Ela só é trocada depois de uma resposta: se a resposta se perdeu, não dá para
 * saber se a loja recebeu, e o próximo envio leva a mesma chave mesmo com o texto mudado. O servidor então
 * grava (não tinha chegado) ou devolve o que já tinha, dizendo em `before` que o texto era outro.
 */
export async function deliverQuote(storeId: string, build: (idemKey: string) => FormData, send: (fd: FormData) => Promise<SendQuoteResult>): Promise<SendQuoteResult> {
  let res = await send(build(sendKey(storeId)));
  if (!res.ok && res.newKey) {
    // a chave guardada é de um envio de outra conta neste aparelho: este é outro pedido
    dropKey(storeId);
    res = await send(build(sendKey(storeId)));
  }
  if (res.ok) dropKey(storeId);
  return res;
}
