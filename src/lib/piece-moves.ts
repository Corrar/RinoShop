import "server-only";
import type { Prisma } from "@prisma/client";
import type { MoveKind } from "./piece-agent/types";
import { qtyOf, sameVariant, type Variant } from "./variants";
import { loadVariants } from "./variants-server";

/* O que fica guardado (PieceMove) quando a pessoa muda a quantidade ou põe a peça de volta à venda, pela ficha ou pelo
   Repor: a peça em que alguém mexeu hoje não está parada. Só em loja de roupa; quem chama confere e trava a loja e a peça. */

type Tx = Prisma.TransactionClient;
/** A peça como está no banco */
export type Held = { stock: number | null; available: boolean; variants: readonly Variant[] };
export type Noted = Variant & { kind: MoveKind };

/** O que mudou entre duas fotos da peça. A que ainda não tinha quantidade está sendo contada: não chegou nada */
export function movesBetween(was: Held, now: Held): Noted[] {
  const kept = was.variants.length > 0 && now.variants.length > 0;
  const keys = kept ? [...now.variants, ...was.variants.filter((v) => !now.variants.some((x) => sameVariant(x, v)))] : [{ s: "", c: "" }];
  const out = keys.flatMap(({ s, c }): Noted[] => {
    // passou a contar por tamanho, ou deixou: só dá para comparar a soma
    const diff = kept ? qtyOf(now.variants, { s, c }) - qtyOf(was.variants, { s, c }) : was.stock === null || now.stock === null ? 0 : now.stock - was.stock;
    return diff ? [{ s, c, q: Math.abs(diff), kind: diff > 0 ? "RESTOCK" : "ADJUST" }] : [];
  });
  // a que chegou já tem a data de hoje: não precisa de outra linha para dizer que voltou
  if (!was.available && now.available && !out.some((m) => m.kind === "RESTOCK")) out.push({ s: "", c: "", q: 1, kind: "BACK" });
  return out;
}

export async function heldOf(tx: Tx, productId: string): Promise<Held> {
  const p = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { stock: true, available: true } });
  return { ...p, variants: (await loadVariants([productId], tx)).get(productId) ?? [] };
}

/** Chame depois de gravar, com o que heldOf leu antes. Devolve a peça como ficou */
export async function noteChange(tx: Tx, storeId: string, productId: string, was: Held): Promise<Held> {
  const now = await heldOf(tx, productId);
  const data = movesBetween(was, now).map(({ s, c, q, kind }) => ({ storeId, productId, sizeId: s, colorId: c, qty: q, kind }));
  if (data.length) await tx.pieceMove.createMany({ data });
  return now;
}
