import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { keepsOwnPrice } from "@/lib/list-price";
import type { ImportRow } from "@/lib/product-import";
import { keepsFrom, nameIndex, placeKey } from "@/lib/product-photo/names";
import { normalize } from "@/lib/utils";

/** Trava a linha da loja até o fim da transação (serializa cadastros da mesma loja) */
export async function lockStore(tx: Prisma.TransactionClient, storeId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
}

/**
 * Grava linhas importadas (planilha ou foto). Nome igual a um produto existente atualiza
 * preço, promoção e descrição; os novos entram até o limite do plano. Leitura, limite e
 * gravação na mesma transação com a loja travada (sem passar do plano se rodar duas vezes
 * ao mesmo tempo).
 *
 * Item com preço por kg, quantidade ou sabor fica com o preço dele (keepsOwnPrice) e conta em `kept`, não em `updated`.
 *
 * `bySection` (foto): mesmo nome em outra seção é outro produto (regra em product-photo/names.ts).
 */
export async function saveImportRows(
  storeId: string,
  rows: ImportRow[],
  maxProducts: number | null,
  { bySection = false }: { bySection?: boolean } = {},
): Promise<{ created: number; updated: number; cut: number; kept?: number }> {
  return db.$transaction(
    async (tx) => {
      await lockStore(tx, storeId);
      const existing = await tx.product.findMany({
        where: { storeId },
        // a mesma ordem da tela: com dois de nome igual, muda o que ela avisou
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: { id: true, name: true, section: true, sortOrder: true, requiresPrescription: true, promoPrice: true, priceType: true, options: true, measure: true },
      });
      const byName = new Map(existing.map((p) => [normalize(p.name), p]));
      const index = nameIndex(existing);
      const toUpdate: { r: ImportRow; cur: (typeof existing)[number] }[] = [];
      let toCreate: ImportRow[] = [];
      const seen = new Set<string>();
      for (const row of rows) {
        let r = row;
        let cur = byName.get(normalize(row.name)) ?? null;
        if (bySection) {
          const spot = index.place(row);
          // duas linhas que dão no mesmo produto: vale a primeira
          if (seen.has(placeKey(spot))) continue;
          seen.add(placeKey(spot));
          r = { ...row, name: spot.name };
          cur = spot.match;
        }
        if (cur) toUpdate.push({ r, cur });
        else toCreate.push(r);
      }
      let cut = 0;
      if (maxProducts != null) {
        const room = Math.max(0, maxProducts - existing.length);
        cut = Math.max(0, toCreate.length - room);
        toCreate = toCreate.slice(0, room);
      }
      const base = existing.reduce((m, p) => Math.max(m, p.sortOrder), 0);
      const kept = toUpdate.filter(({ cur }) => keepsOwnPrice(cur)).length;
      for (const { r, cur } of toUpdate) {
        if (keepsOwnPrice(cur)) {
          if (r.description) await tx.product.update({ where: { id: cur.id }, data: { description: r.description } });
          continue;
        }
        // sem coluna de promoção na planilha: mantém a promoção atual (se ainda for menor que o preço novo)
        const promo = r.promoGiven ? r.promoPrice : cur.promoPrice != null && cur.promoPrice < r.price ? cur.promoPrice : null;
        await tx.product.update({
          where: { id: cur.id },
          data: {
            price: r.price,
            // remédio de receita não pode ter promoção (Anvisa)
            promoPrice: cur.requiresPrescription ? null : promo,
            ...(r.description ? { description: r.description } : {}),
            priceType: keepsFrom(r.priceType, cur.priceType) ? "FROM" : "FIXED",
          },
        });
      }
      await tx.product.createMany({
        data: toCreate.map((r, i) => ({
          storeId,
          name: r.name,
          price: r.price,
          promoPrice: r.promoPrice,
          description: r.description,
          section: r.section,
          priceType: r.priceType ?? "FIXED",
          sortOrder: Math.min(9999, base + (i + 1) * 10),
        })),
      });
      return { created: toCreate.length, updated: toUpdate.length - kept, cut, ...(kept ? { kept } : {}) };
    },
    { timeout: 30_000 },
  );
}
