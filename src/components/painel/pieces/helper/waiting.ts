"use client";

import { createLocalStore, useLocalStore, type LocalStore } from "@/components/site/cart/local-store";
import { piecesWaiting, storeOf } from "../../pecas/saved";
import { cleanHidden, type Hidden } from "./view";

/* O que fica só neste aparelho: as peças pela metade e os cartões que a pessoa dispensou */

export const waitingPieces = (n: number) => (n === 1 ? "1 peça esperando você" : `${n} peças esperando você`);
/** peças escolhidas em "Novas peças" que ainda não foram para a loja */
export const useWaiting = (storeSlug: string) => (useLocalStore(storeOf(storeSlug)) ? piecesWaiting(storeSlug) : 0);

const stores = new Map<string, LocalStore<Hidden>>();
const NONE: Hidden = {};
/** Os cartões em "Agora não", por loja */
export function hiddenStore(slug: string): LocalStore<Hidden> {
  const made = stores.get(slug) ?? createLocalStore<Hidden>(`vitraa:ajudante:agora-nao:${slug}`, NONE, (v) => cleanHidden(v, Date.now()));
  stores.set(slug, made);
  return made;
}
