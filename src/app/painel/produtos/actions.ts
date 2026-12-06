"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { parseMoney } from "@/lib/format";
import { checked, formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { imageUrl } from "@/components/painel/schemas";

const schema = z
  .object({
    name: z.string().trim().min(2, "Informe o nome do produto.").max(80, "Use no máximo 80 caracteres."),
    description: z.string().trim().max(400, "Use no máximo 400 caracteres."),
    price: z
      .string()
      .min(1, "Informe o preço.")
      .transform((v) => parseMoney(v))
      .refine((v) => v >= 0 && v <= 10_000_000, "Preço inválido."),
    promoPrice: z
      .string()
      .optional()
      .transform((v) => (v?.trim() ? parseMoney(v) : null)),
    imageUrl,
    section: z.string().trim().max(40, "Use no máximo 40 caracteres.").transform((v) => v || "Destaques"),
    tags: z.string().max(400),
    sortOrder: z.coerce.number().int().min(0).max(9999).catch(0),
  })
  .superRefine((v, ctx) => {
    if (v.promoPrice != null && v.promoPrice >= v.price)
      ctx.addIssue({ code: "custom", path: ["promoPrice"], message: "O preço promocional precisa ser menor que o preço normal." });
  });

/** Garante que o produto pertence à loja do usuário logado */
async function ownedProduct(id: string) {
  const { store } = await requireMerchant();
  const product = await db.product.findFirst({ where: { id, storeId: store.id } });
  return { store, product };
}

function revalidate(slug: string) {
  revalidatePath("/painel/produtos");
  revalidatePath("/painel");
  revalidatePath(`/loja/${slug}`);
}

export async function saveProduct(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  const id = String(fd.get("id") ?? "");
  const parsed = schema.safeParse(formToObject(fd));
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;

  const data = {
    name: v.name,
    description: v.description,
    price: v.price,
    promoPrice: v.promoPrice,
    imageUrl: v.imageUrl,
    section: v.section,
    tags: v.tags
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 10)
      .join(","),
    sortOrder: v.sortOrder,
    available: checked(fd, "available"),
    featured: checked(fd, "featured"),
  };

  if (id) {
    const { product } = await ownedProduct(id);
    if (!product) return { ok: false, message: "Produto não encontrado." };
    await db.product.update({ where: { id: product.id }, data });
  } else {
    const limits = await getStoreLimits(store.id);
    if (limits.maxProducts != null) {
      const count = await db.product.count({ where: { storeId: store.id } });
      if (count >= limits.maxProducts)
        return {
          ok: false,
          message: `Seu plano permite até ${limits.maxProducts} produtos. Faça um upgrade em Plano para cadastrar mais.`,
        };
    }
    await db.product.create({ data: { ...data, storeId: store.id } });
  }
  revalidate(store.slug);
  redirect(`/painel/produtos?salvo=${id ? "editado" : "novo"}`);
}

export async function toggleProductAvailable(id: string) {
  const { store, product } = await ownedProduct(id);
  if (!product) return;
  await db.product.update({ where: { id: product.id }, data: { available: !product.available } });
  revalidate(store.slug);
}

export async function deleteProduct(id: string) {
  const { store, product } = await ownedProduct(id);
  if (!product) return;
  await db.product.delete({ where: { id: product.id } });
  revalidate(store.slug);
  redirect("/painel/produtos?salvo=removido");
}
