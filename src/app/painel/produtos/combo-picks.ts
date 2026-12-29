import "server-only";
import type { ComboChoice } from "@/components/painel/product-combo";
import { buildFits } from "@/lib/build";
import { db } from "@/lib/db";
import type { StoreKind } from "@/lib/verticals";

/** Marca os produtos em que o cliente escolhe algo (sabor, adicionais): no combo, ele monta cada um */
export async function withPicks(storeId: string, kind: StoreKind, choices: ComboChoice[]): Promise<ComboChoice[]> {
  if (!choices.length || kind === "service") return choices;
  const rows = await db.product.findMany({ where: { storeId, id: { in: choices.map((c) => c.id) } }, select: { id: true, name: true, description: true, options: true } });
  const picks = new Set(rows.filter((p) => buildFits(p, kind)).map((p) => p.id));
  return choices.map((c) => (picks.has(c.id) ? { ...c, picks: true } : c));
}
