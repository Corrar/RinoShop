"use server";

import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { CATEGORY_ICON_NAMES } from "@/components/brand/category-icon";
import { slugify, splitTags } from "@/lib/utils";
import { visibleStoresByCategory } from "@/lib/queries/admin-categories";
import type { ActionState } from "@/components/admin/action-state";
import { plural } from "@/components/admin/texts";
import { checkbox, fail, formObject, idSchema, invalid, ok } from "../_lib/action-utils";

function revalidateCategories() {
  revalidatePath("/", "layout"); // menu de categorias e busca do app público
  revalidatePath("/admin/categorias");
}

const categorySchema = z.object({
  name: z.string().trim().min(2, "Nome muito curto").max(40),
  slug: z.string().trim().max(50).optional(),
  icon: z.string().refine((v) => CATEGORY_ICON_NAMES.includes(v), "Escolha um ícone"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida (use #RRGGBB)"),
  keywords: z.string().max(1000).default(""),
  active: checkbox,
});

export async function saveCategory(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const raw = formObject(fd);
  const p = categorySchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  const slug = slugify(p.data.slug || p.data.name);
  const clash = await db.category.findFirst({ where: { slug, ...(raw.id ? { id: { not: raw.id } } : {}) }, select: { id: true } });
  if (clash) return fail("Já existe uma categoria com esse endereço (slug).", { slug: ["Em uso"] });
  // normaliza sinônimos: minúsculas, sem repetição
  const keywords = [...new Set(splitTags(p.data.keywords.replace(/\n/g, ",")).map((k) => k.toLowerCase()))].join(",");
  const data = { ...p.data, slug, keywords };
  if (raw.id) {
    const exists = await db.category.findUnique({ where: { id: raw.id }, select: { id: true } });
    if (!exists) return fail("Categoria não encontrada.");
    await db.category.update({ where: { id: raw.id }, data });
    revalidateCategories();
    return ok(`Categoria ${data.name} salva.`);
  }
  const last = await db.category.aggregate({ _max: { sortOrder: true } });
  await db.category.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
  revalidateCategories();
  return ok(`Categoria ${data.name} criada.`);
}

const moveSchema = z.object({ id: z.string().min(1), dir: z.enum(["up", "down"]) });

/** Sobe/desce a categoria na ordem de exibição (renumera 0..n para evitar empates) */
export async function moveCategory(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = moveSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const all = await db.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true } });
  const i = all.findIndex((c) => c.id === p.data.id);
  const j = p.data.dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= all.length) return ok("Já está na ponta.");
  [all[i], all[j]] = [all[j], all[i]];
  await db.$transaction(all.map((c, idx) => db.category.update({ where: { id: c.id }, data: { sortOrder: idx } })));
  revalidateCategories();
  return ok("Ordem atualizada.");
}

const activeSchema = z.object({ id: z.string().min(1), active: z.enum(["true", "false"]) });

export async function setCategoryActive(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = activeSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const active = p.data.active === "true";
  // contadas antes de ocultar: depois disso nenhuma loja da categoria aparece mais
  const leaving = active ? 0 : ((await visibleStoresByCategory()).get(p.data.id) ?? 0);
  await db.category.updateMany({ where: { id: p.data.id }, data: { active } });
  revalidateCategories();
  if (active) return ok("Categoria ativada.");
  return ok(leaving > 0 ? `Categoria oculta: ${plural(leaving, "loja saiu", "lojas saíram")} do app.` : "Categoria oculta do app.");
}

/** Exclui a categoria. Se houver lojas, exige `moveTo` e move todas antes. */
export async function deleteCategory(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const raw = formObject(fd);
  const p = idSchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  const cat = await db.category.findUnique({ where: { id: p.data.id }, include: { _count: { select: { stores: true } } } });
  if (!cat) return fail("Categoria não encontrada.");
  // para o admin, "loja" é a que não foi excluída; a excluída só precisa de outra categoria no banco
  const [moving, second] = await Promise.all([
    db.store.count({ where: { categoryId: cat.id, deletedAt: null } }),
    db.store.count({ where: { extraCategoryId: cat.id, categoryId: { not: cat.id }, deletedAt: null } }),
  ]);
  const lost = second > 0 ? ` ${plural(second, "loja perdeu", "lojas perderam")} a segunda categoria.` : "";
  if (cat._count.stores > 0) {
    if (!raw.moveTo || raw.moveTo === cat.id) {
      return fail(
        moving > 0
          ? `${plural(moving, "loja usa", "lojas usam")} esta categoria. Escolha para onde mover.`
          : "Lojas já excluídas ainda usam esta categoria. Escolha outra para elas.",
      );
    }
    const target = await db.category.findUnique({ where: { id: raw.moveTo }, select: { id: true, name: true, active: true } });
    if (!target) return fail("Categoria de destino inválida.");
    // categoria oculta tira do app todas as lojas dela
    if (!target.active) return fail(`A categoria ${target.name} está oculta no app. Escolha outra, ou mostre essa antes.`);
    await db.$transaction([
      // quem já tinha o destino como segunda categoria não fica com a mesma duas vezes
      db.store.updateMany({ where: { categoryId: cat.id, extraCategoryId: target.id }, data: { extraCategoryId: null } }),
      db.store.updateMany({ where: { categoryId: cat.id }, data: { categoryId: target.id } }),
      db.category.delete({ where: { id: cat.id } }),
    ]);
    revalidateCategories();
    revalidatePath("/admin/lojas");
    if (moving > 0) return ok(`${plural(moving, "loja movida", "lojas movidas")} para ${target.name} e categoria excluída.${lost}`);
    return ok(`Categoria excluída.${lost}`);
  }
  await db.category.delete({ where: { id: cat.id } });
  revalidateCategories();
  return ok(`Categoria excluída.${lost}`);
}
