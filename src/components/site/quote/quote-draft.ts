"use client";

import { useSyncExternalStore } from "react";
import type { SendQuoteResult } from "@/app/(site)/loja/[slug]/quote-actions";
import { storedKeys } from "@/components/site/cart/local-store";
import { newKey } from "@/components/site/cart/order-key";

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
const DRAFT = "vitraa:quote-draft:";
const draftName = (storeId: string) => DRAFT + storeId;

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
const KEY = "vitraa:quote-key:";
const keyName = (storeId: string) => KEY + storeId;
/** fotos de cada envio já feito com a chave guardada */
const sentPhotos = new Map<string, string[]>();
const photosName = (storeId: string) => `vitraa:quote-photos:${storeId}`;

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
  sentPhotos.delete(storeId);
  write(photosName(storeId), null);
}

function readSentPhotos(storeId: string): string[] {
  const known = sentPhotos.get(storeId);
  if (known) return known;
  try {
    const v: unknown = JSON.parse(read(photosName(storeId)) ?? "[]");
    return Array.isArray(v) ? v.filter((p) => typeof p === "string") : [];
  } catch {
    return [];
  }
}

/** A conta saiu desta aba: rascunhos e chaves de envio de todas as lojas saem junto */
export function clearQuoteDrafts() {
  const ids = (prefix: string) => storedKeys(prefix, () => sessionStorage).map((k) => k.slice(prefix.length));
  new Set([...drafts.keys(), ...ids(DRAFT)]).forEach((id) => setQuoteDraft(id, null));
  new Set([...keys.keys(), ...ids(KEY)]).forEach(dropKey);
}

/** Resumo do conteúdo das fotos do envio: a mesma foto escolhida de novo dá o mesmo resumo */
async function photosMark(fd: FormData): Promise<string> {
  const marks = await Promise.all(
    fd.getAll("photo").map(async (p) => {
      if (typeof p === "string") return p;
      let sum = 0;
      for (const byte of new Uint8Array(await p.arrayBuffer())) sum = (Math.imul(sum, 31) + byte) | 0;
      return `${p.size}:${sum}`;
    }),
  );
  return marks.sort().join(",");
}

/** outdated: a loja ficou com um envio anterior, de conteúdo diferente do que está na tela */
export type Delivered = (Extract<SendQuoteResult, { ok: true }> & { outdated: boolean }) | Extract<SendQuoteResult, { ok: false }>;

async function sendOnce(storeId: string, build: (idemKey: string) => FormData, send: (fd: FormData) => Promise<SendQuoteResult>): Promise<Delivered> {
  const fd = build(sendKey(storeId));
  const mark = await photosMark(fd);
  const earlier = readSentPhotos(storeId);
  if (!earlier.includes(mark)) {
    sentPhotos.set(storeId, [...earlier, mark]);
    write(photosName(storeId), JSON.stringify([...earlier, mark]));
  }
  const res = await send(fd);
  // o servidor só compara a quantidade de fotos; se já tinha o pedido, pode ser com as de um envio anterior
  return res.ok ? { ...res, outdated: Boolean(res.before) || (!res.created && earlier.some((p) => p !== mark)) } : res;
}

/**
 * Envia com a chave guardada. Ela só é trocada depois de uma resposta: se a resposta se perdeu, não dá para
 * saber se a loja recebeu, e o próximo envio leva a mesma chave mesmo com o texto mudado. O servidor então
 * grava (não tinha chegado) ou devolve o que já tinha, dizendo em `before` que o texto era outro.
 */
export async function deliverQuote(storeId: string, build: (idemKey: string) => FormData, send: (fd: FormData) => Promise<SendQuoteResult>): Promise<Delivered> {
  let res = await sendOnce(storeId, build, send);
  if (!res.ok && res.newKey) {
    // a chave guardada é de um envio de outra conta neste aparelho: este é outro pedido
    dropKey(storeId);
    res = await sendOnce(storeId, build, send);
  }
  if (res.ok) dropKey(storeId);
  return res;
}
