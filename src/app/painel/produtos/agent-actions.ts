"use server";

import { requireMerchant } from "@/lib/auth";
import { applyMovesTo, cutPricesTo, undoMovesOf } from "@/lib/piece-agent/moves-server";
import type { Cut, Move, MovesDone } from "@/lib/piece-agent/types";

/* Ajudante das peças: o que muda depois que a pessoa confirma. As regras e as travas ficam em lib/piece-agent/moves-server.ts */

/** `key` = um uuid por cartão: confirmar de novo com o mesmo, quando a resposta não chegou, não faz duas vezes */
export async function applyMoves(moves: Move[], key?: string): Promise<MovesDone> {
  const { store } = await requireMerchant();
  return applyMovesTo(store, moves, key);
}

export async function undoMoves(undo: string): Promise<MovesDone> {
  const { store } = await requireMerchant();
  return undoMovesOf(store, undo);
}

/** "Baixar o preço": o desconto vira promoção em cada peça escolhida. `skipped` = as desmarcadas, que o automático também deixa em paz */
export async function cutPrices(ids: string[], pct: Cut, skipped?: string[]): Promise<MovesDone> {
  const { store } = await requireMerchant();
  return cutPricesTo(store, ids, pct, skipped);
}
