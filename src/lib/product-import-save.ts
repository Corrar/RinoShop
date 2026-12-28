import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { keepsOwnPrice } from "@/lib/list-price";
import type { ImportRow } from "@/lib/product-import";
import { keepsFrom, nameIndex, placeKey, withSection, type Spot } from "@/lib/product-photo/names";
import { normalize } from "@/lib/utils";

/** Trava a linha da loja até o fim da transação (serializa cadastros da mesma loja) */
export async function lockStore(tx: Prisma.TransactionClient, storeId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
}

/**
 * Trava os produtos da loja na ordem do id, igual ao pedido e ao cancelamento (lib/orders.ts): um não trava o outro. Chame
 * depois de lockStore e antes de ler: quem mudar estoque ou "esgotado" espera, e a gravação parte do que ficou no banco.
 */
export async function lockProducts(tx: Prisma.TransactionClient, storeId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Product" WHERE "storeId" = ${storeId} ORDER BY "id" COLLATE "C" FOR UPDATE`;
}

/** Meio emoji (texto cortado no limite de letras) derruba a gravação inteira no banco */
const whole = (s: string) => s.replace(/\p{Surrogate}|\0/gu, "");

/**
 * Onde cada linha da foto vai parar (regra em product-photo/names.ts), sem que duas linhas da mesma lista caiam no mesmo
 * produto: a segunda leva a seção no nome. `repeat` = é a mesma de novo (vale a primeira).
 */
export function placeRows<P extends { id: string; name: string; section: string }>(products: readonly P[], rows: readonly Pick<ImportRow, "name" | "section">[]): { spot: Spot<P>; repeat: boolean }[] {
  const index = nameIndex(products);
  const seen = new Set<string>();
  const place = (row: { name: string; section: string }) => {
    const spot = index.place(row);
    return { ...spot, name: whole(spot.name) };
  };
  return rows.map((row) => {
    let spot = place(row);
    if (seen.has(placeKey(spot))) {
      const apart = place({ ...row, name: withSection(row.name, row.section) });
      if (!row.name.endsWith(`(${row.section})`) && !seen.has(placeKey(apart))) spot = apart;
    }
    const repeat = seen.has(placeKey(spot));
    seen.add(placeKey(spot));
    return { spot, repeat };
  });
}

/**
 * Grava linhas importadas (planilha ou foto). Nome igual a um produto existente atualiza
 * preço, promoção e descrição; os novos entram até o limite do plano. Leitura, limite e
 * gravação na mesma transação com a loja travada (sem passar do plano se rodar duas vezes
 * ao mesmo tempo).
 *
 * Item com preço por kg, quantidade, sabor ou mês fica com o preço dele (keepsOwnPrice) e conta em `kept`, não em `updated`.
 *
 * `bySection` (foto): mesmo nome em outra seção é outro produto (regra em product-photo/names.ts).
 */
export async function saveImportRows(
  storeId: string,
  rows: ImportRow[],
  maxProducts: number | null,
  { bySection = false }: { bySection?: boolean } = {},
): Promise<ImportSaved> {
  return db.$transaction(
    async (tx) => {
      await lockStore(tx, storeId);
      await lockProducts(tx, storeId);
      const { ids: _ids, clash: _clash, ...saved } = await writeImportRows(tx, storeId, rows, maxProducts, { bySection });
      void [_ids, _clash];
      return saved;
    },
    { timeout: 30_000 },
  );
}

export type ImportSaved = { created: number; updated: number; cut: number; kept?: number };

/** O mesmo, dentro de uma transação que já travou a loja. `ids` = produto de cada linha (null = ficou de fora pelo plano); `clash` = linhas que caem no produto de outra linha com outro preço: não foram gravadas */
export async function writeImportRows(
  tx: Prisma.TransactionClient,
  storeId: string,
  list: readonly ImportRow[],
  maxProducts: number | null,
  { bySection = false }: { bySection?: boolean } = {},
): Promise<ImportSaved & { ids: (string | null)[]; clash: string[] }> {
  const rows = list.map((r) => ({ ...r, name: whole(r.name), section: whole(r.section), description: whole(r.description) }));
  const existing = await tx.product.findMany({
    where: { storeId },
    // a mesma ordem da tela: com dois de nome igual, muda o que ela avisou
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, name: true, section: true, sortOrder: true, requiresPrescription: true, price: true, promoPrice: true, priceType: true, options: true, measure: true, course: true },
  });
  const byName = new Map(existing.map((p) => [normalize(p.name), p]));
  const spots = bySection ? placeRows(existing, rows) : null;
  const toUpdate: { r: ImportRow; cur: (typeof existing)[number] }[] = [];
  let toCreate: ImportRow[] = [];
  /** de cada linha, a chave do produto em que ela deu */
  const at: string[] = [];
  const idAt = new Map<string, string>();
  const priceAt = new Map<string, number>();
  const clash: string[] = [];
  for (const [i, row] of rows.entries()) {
    let r = row;
    let cur = byName.get(normalize(row.name)) ?? null;
    if (spots) {
      const { spot, repeat } = spots[i];
      at.push(placeKey(spot));
      if (repeat) {
        if (priceAt.get(placeKey(spot)) !== row.price) clash.push(row.name);
        continue;
      }
      priceAt.set(placeKey(spot), row.price);
      r = { ...row, name: spot.name };
      cur = spot.match;
    } else at.push(cur ? `id:${cur.id}` : normalize(row.name));
    if (cur) idAt.set(at.at(-1)!, cur.id);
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
  // "o kg" e "sob consulta" lidos num item que já tem preço fechado: trocar o jeito de cobrar é decisão da loja, dentro do item
  const keeps = ({ r, cur }: (typeof toUpdate)[number]) => keepsOwnPrice(cur) || r.measure != null || r.priceType === "QUOTE";
  const kept = toUpdate.filter(keeps).length;
  // tudo de uma vez: uma ida ao banco por item deixaria a loja travada por segundos numa lista grande
  const changes = toUpdate.flatMap(({ r, cur }): object[] => {
    if (keeps({ r, cur })) return r.description ? [{ id: cur.id, own: true, description: r.description }] : [];
    // sem coluna de promoção na planilha: mantém a promoção atual (se ainda for menor que o preço novo)
    const promo = r.promoGiven ? r.promoPrice : cur.promoPrice != null && cur.promoPrice < r.price ? cur.promoPrice : null;
    return [
      {
        id: cur.id,
        own: false,
        price: r.price,
        // remédio de receita não pode ter promoção (Anvisa)
        promo: cur.requiresPrescription ? null : promo,
        type: keepsFrom(r.priceType, cur.priceType) ? "FROM" : "FIXED",
        ...(r.description ? { description: r.description } : {}),
        ...(r.serves ? { serves: r.serves } : {}),
      },
    ];
  });
  if (changes.length)
    await tx.$executeRaw`
      UPDATE "Product" AS p SET
        "price" = CASE WHEN v.own THEN p."price" ELSE v.price END,
        "promoPrice" = CASE WHEN v.own THEN p."promoPrice" ELSE v.promo END,
        "priceType" = CASE WHEN v.own THEN p."priceType" ELSE v.type END,
        "description" = COALESCE(v.description, p."description"),
        "serves" = COALESCE(v.serves, p."serves"),
        "updatedAt" = now()
      FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) AS v(id text, own boolean, price int, promo int, type text, description text, serves int)
      WHERE p."id" = v.id AND p."storeId" = ${storeId}`;
  const made = await tx.product.createManyAndReturn({
    select: { id: true, name: true },
    data: toCreate.map((r, i) => ({
      storeId,
      name: r.name,
      price: r.price,
      promoPrice: r.promoPrice,
      description: r.description,
      section: r.section,
      priceType: r.priceType ?? "FIXED",
      ...(r.measure ? { measure: r.measure } : {}),
      ...(r.serves ? { serves: r.serves } : {}),
      ...(r.leadDays ? { leadTimeDays: r.leadDays } : {}),
      sortOrder: Math.min(9999, base + (i + 1) * 10),
    })),
  });
  for (const p of made) idAt.set(normalize(p.name), p.id);
  return { ids: at.map((k) => idAt.get(k) ?? null), clash, created: toCreate.length, updated: toUpdate.length - kept, cut, ...(kept ? { kept } : {}) };
}
