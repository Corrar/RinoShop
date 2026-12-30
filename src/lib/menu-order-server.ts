import "server-only";
import { db } from "@/lib/db";
import { keepAuto } from "@/lib/fashion-list";
import { cleanSectionName, followRenamedSections, renumber } from "@/lib/menu-order";

/** bem acima de qualquer cardápio real; só barra requisição abusiva */
export const MAX_ORDER_IDS = 5000;

export type MenuEdits = {
  /** produtos que trocaram de seção (seção renomeada ou juntada): { id: seção nova } */
  sections?: Record<string, string>;
  /** ids marcados como destaque da loja; os outros deixam de ser (ausente = não mexe) */
  featured?: string[];
};

const validIds = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= MAX_ORDER_IDS && v.every((id) => typeof id === "string" && id.length <= 64);

/**
 * Grava a ordem do cardápio de uma loja: `ids` são os produtos na sequência escolhida na tela.
 * Junto, pode renomear seções e trocar os destaques (`edits`). Só mexe em produtos da própria
 * loja (id de outra loja é ignorado); remédio com receita nunca vira destaque. Devolve quantos
 * produtos a loja tem depois de numerar.
 * `newest`: loja de roupa, que mostra a mais nova primeiro (ver keepAuto).
 */
export async function saveMenuOrderFor(storeId: string, ids: string[], edits: MenuEdits = {}, newest = false): Promise<number> {
  if (!validIds(ids)) throw new Error("Ordem inválida.");
  const sectionEntries = Object.entries(edits.sections ?? {});
  if (sectionEntries.length > MAX_ORDER_IDS || !validIds(sectionEntries.map(([id]) => id))) throw new Error("Seções inválidas.");
  const renames = sectionEntries.map(([id, name]) => [id, cleanSectionName(name)] as const);
  if (renames.some(([, name]) => !name)) throw new Error("Seção sem nome.");
  if (edits.featured !== undefined && !validIds(edits.featured)) throw new Error("Destaques inválidos.");
  return db.$transaction(async (tx) => {
    // trava a loja: cadastro de produto e outra gravação de ordem ao mesmo tempo esperam a vez
    await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
    // promoção do dia que vale para uma seção: precisa saber onde cada produto estava
    const deals = renames.length ? (await tx.storeDeal.findMany({ where: { storeId }, select: { id: true, sections: true, getSections: true } })).filter((d) => [d.sections, d.getSections].some((s) => Array.isArray(s) && s.length)) : [];
    const was = deals.length ? await tx.product.findMany({ where: { storeId }, select: { id: true, section: true } }) : [];
    if (renames.length)
      await tx.$executeRaw`
        UPDATE "Product" AS p SET "section" = v.section
        FROM unnest(${renames.map(([id]) => id)}::text[], ${renames.map(([, name]) => name as string)}::text[]) AS v(id, section)
        WHERE p."id" = v.id AND p."storeId" = ${storeId} AND p."section" <> v.section`;
    if (edits.featured !== undefined)
      await tx.$executeRaw`
        UPDATE "Product" SET "featured" = ("id" = ANY(${edits.featured}::text[]) AND NOT "requiresPrescription")
        WHERE "storeId" = ${storeId} AND "featured" <> ("id" = ANY(${edits.featured}::text[]) AND NOT "requiresPrescription")`;
    const current = await tx.product.findMany({
      where: { storeId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, section: true, sortOrder: true, createdAt: true },
    });
    if (deals.length) {
      const now = new Map(current.map((p) => [p.id, p.section]));
      const moves = was.map((p) => ({ before: p.section, after: now.get(p.id) ?? p.section }));
      for (const d of deals) {
        const follow = (s: unknown) => (Array.isArray(s) && s.length ? followRenamedSections(s as string[], moves) : null) ?? undefined;
        const data = { sections: follow(d.sections), getSections: follow(d.getSections) };
        if (data.sections || data.getSections) await tx.storeDeal.update({ where: { id: d.id }, data });
      }
    }
    let next = renumber(current, ids);
    if (newest) {
      const byId = new Map(current.map((p) => [p.id, p]));
      next = keepAuto(next.map((n) => byId.get(n.id)!)).map((id, sortOrder) => ({ id, sortOrder }));
    }
    if (next.length)
      await tx.$executeRaw`
        UPDATE "Product" AS p SET "sortOrder" = v.ord
        FROM unnest(${next.map((n) => n.id)}::text[], ${next.map((n) => n.sortOrder)}::int[]) AS v(id, ord)
        WHERE p."id" = v.id AND p."storeId" = ${storeId} AND p."sortOrder" <> v.ord`;
    return next.length;
  });
}
