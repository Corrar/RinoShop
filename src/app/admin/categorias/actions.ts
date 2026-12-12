"use server";

import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { CATEGORY_ICON_NAMES } from "@/components/brand/category-icon";
import { slugify, splitTags } from "@/lib/utils";
import type { ActionState } from "@/components/admin/action-state";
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
    redirect("/admin/categorias");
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
  await db.category.updateMany({ where: { id: p.data.id }, data: { active: p.data.active === "true" } });
  revalidateCategories();
  return ok(p.data.active === "true" ? "Categoria ativada." : "Categoria oculta do app.");
}

/** Exclui a categoria. Se houver lojas, exige `moveTo` e move todas antes. */
export async function deleteCategory(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const raw = formObject(fd);
  const p = idSchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  const cat = await db.category.findUnique({ where: { id: p.data.id }, include: { _count: { select: { stores: true } } } });
  if (!cat) return fail("Categoria não encontrada.");
  if (cat._count.stores > 0) {
    if (!raw.moveTo || raw.moveTo === cat.id) {
      return fail(`${cat._count.stores} loja(s) usam esta categoria. Escolha para onde movê-las.`);
    }
    const target = await db.category.findUnique({ where: { id: raw.moveTo }, select: { id: true, name: true } });
    if (!target) return fail("Categoria de destino inválida.");
    await db.$transaction([
      db.store.updateMany({ where: { categoryId: cat.id }, data: { categoryId: target.id } }),
      db.category.delete({ where: { id: cat.id } }),
    ]);
    revalidateCategories();
    revalidatePath("/admin/lojas");
    return ok(`${cat._count.stores} loja(s) movidas para ${target.name} e categoria excluída.`);
  }
  await db.category.delete({ where: { id: cat.id } });
  revalidateCategories();
  return ok("Categoria excluída.");
}
