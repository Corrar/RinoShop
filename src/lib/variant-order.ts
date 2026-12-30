import "server-only";
import { db } from "./db";
import { soldNotice } from "./variant-bag";
import { variantKeyOf, type Variant, type VariantKey } from "./variants";
import { giveBackVariants, loadVariants, lockPieces, type VariantLine } from "./variants-server";
import { parseOptionGroups } from "./cart";

/* Quantidade por tamanho e cor no pedido e na página da loja: o que lib/orders.ts chama. A baixa é de lib/variants-server.ts */

type Tx = NonNullable<Parameters<typeof loadVariants>[1]>;
const hasAxis = (options: unknown) => Array.isArray(options) && options.some((g) => g?.axis);

/** Cada produto com as suas quantidades. Só consulta quando algum tem tamanho ou cor marcados */
export async function withVariants<T extends { id: string; options: unknown }>(rows: readonly T[], client?: Tx): Promise<(T & { variants: Variant[] })[]> {
  const grids = await loadVariants(rows.filter((p) => hasAxis(p.options)).map((p) => p.id), client);
  return rows.map((p) => ({ ...p, variants: grids.get(p.id) ?? [] }));
}

/** A variação do item, pelas escolhas conferidas no servidor (vai gravada no pedido para o cancelamento devolver a mesma) */
export function orderVariant(options: unknown, chosen: readonly { id: string }[]): { variant?: VariantKey } {
  const key = hasAxis(options) ? variantKeyOf(options, chosen.map((c) => c.id)) : null;
  return key ? { variant: key } : {};
}

/**
 * A baixa recusou: alguém levou a unidade entre a sacola e o envio. Lê de novo, já fora da transação desfeita, e diz o
 * tamanho que acabou; sobrou alguma, vale o texto de quem recusou.
 */
export async function soldOutText(lines: readonly VariantLine[], fallback: string): Promise<string> {
  const rows = await db.product.findMany({ where: { id: { in: [...new Set(lines.map((l) => l.productId))] } }, select: { id: true, name: true, options: true } });
  const pieces = new Map((await withVariants(rows)).map((p) => [p.id, { ...p, options: parseOptionGroups(p.options) }]));
  for (const l of lines) {
    const p = pieces.get(l.productId);
    const said = p && l.key && soldNotice(p, [l.key.s, l.key.c]);
    if (said) return said;
  }
  return fallback;
}

export type BackLine = { productId: string; qty: number; variant?: unknown };
const readKey = (v: unknown): VariantKey | null => {
  const { s, c } = (v ?? {}) as { s?: unknown; c?: unknown };
  return typeof s === "string" && typeof c === "string" && (s || c) ? { s, c } : null;
};
/**
 * Cancelamento: devolve as variações e entrega o resto, que volta direto em Product.stock. Trava todas as peças antes,
 * na ordem do pedido. Peça que hoje tem quantidade por tamanho nunca vai no resto (a soma ficaria errada): sem a
 * variação gravada, ou com o tamanho apagado, a loja confere a quantidade dela.
 */
export async function returnVariants<T extends BackLine>(tx: Tx, lines: readonly T[]): Promise<T[]> {
  const ids = [...new Set(lines.map((l) => l.productId))];
  if (!ids.length) return [];
  await lockPieces(tx, ids);
  const grids = await loadVariants(ids, tx);
  if (!grids.size) return [...lines];
  await giveBackVariants(
    tx,
    lines.flatMap((l) => {
      const key = grids.has(l.productId) ? readKey(l.variant) : null;
      return key ? [{ productId: l.productId, qty: l.qty, key }] : [];
    }),
  );
  return lines.filter((l) => !grids.has(l.productId));
}
