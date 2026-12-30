import "server-only";
import { getStoreLimits } from "@/lib/billing";
import { sold } from "@/lib/fashion-list";
import { parseAgent } from "@/lib/piece-agent/auto";
import { factsInTime } from "@/lib/piece-agent/facts-in-time";
import { STALE_HREF, restockHref } from "@/lib/piece-agent/links";
import { nextSteps, salesKnown, stalePieces } from "@/lib/piece-agent/next";
import type { NextStep } from "@/lib/piece-agent/types";
import { NO_LEAD, type HomeCtx, type Lead } from "./types";

/** Um cartão do ajudante das peças que se resolve com um toque */
export type PieceTile = Pick<NextStep, "mark" | "title" | "text" | "button" | "images"> & { href: string };
/** Peças: o que está acabando e o que está parado (grupo fashion) */
export type PiecesLeadData = { tiles: PieceTile[] };

const MAX_RESTOCK = 4;

/** Os mesmos cartões de Painel › Peças (piece-agent/next.ts). Contar e o aviso do automático ficam só lá */
export function pieceTiles(steps: readonly NextStep[]): PieceTile[] {
  let restock = 0;
  return steps.flatMap(({ key, go, mark, title, text, button, images }) => {
    const href = "href" in go ? go.href : go.open === "restock" ? restockHref(go.id) : go.open === "stale" ? STALE_HREF : null;
    if (!href || (key !== "stale" && key !== "news" && ++restock > MAX_RESTOCK)) return [];
    return [{ mark, title, text, button, images, href }];
  });
}

/** Números: low, stale (a página põe orders). Os itens que não podem ser pedidos continuam em "Para resolver" */
export async function loadPiecesLead(ctx: HomeCtx): Promise<Lead<PiecesLeadData>> {
  const [facts, limits] = await Promise.all([factsInTime(ctx.store, ctx.now), getStoreLimits(ctx.store.id)]);
  if (!facts.length) return NO_LEAD;
  const agent = parseAgent(ctx.store.pieceAgent);
  const full = limits.maxProducts != null && facts.length >= limits.maxProducts;
  const tiles = pieceTiles(nextSteps({ facts, uncounted: 0, agent, full, now: ctx.now }));
  const stale = stalePieces(facts, agent.kept).length;
  return {
    ...NO_LEAD,
    data: tiles.length ? { tiles } : null,
    cells: {
      // a mesma conta da aba "Acabando"
      low: facts.filter((p) => !sold(p) && p.stock === 1).length,
      // sem um tempo de vendas marcadas não dá para dizer que a peça está parada
      ...(salesKnown(facts) && { stale: { value: stale, href: stale ? STALE_HREF : "/painel/produtos" } }),
    },
  };
}
