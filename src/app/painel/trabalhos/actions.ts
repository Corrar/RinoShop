"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "@/lib/public-cache";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { elsewhereText } from "@/lib/opened-mark";
import { lockStore } from "@/lib/product-import-save";
import { isHealthStore, PORTFOLIO_MAX_ITEMS, portfolioInput } from "@/lib/portfolio";

type MerchantStore = Awaited<ReturnType<typeof requireMerchant>>["store"];

/** Saúde: ramo "health" ou categoria saude (principal ou extra) */
async function healthStore(store: MerchantStore) {
  const extra = store.extraCategoryId
    ? await db.category.findUnique({ where: { id: store.extraCategoryId }, select: { slug: true } })
    : null;
  return isHealthStore({ serviceKind: store.serviceKind, categorySlug: store.category.slug, extraCategorySlug: extra?.slug ?? null });
}

function refresh(slug: string) {
  revalidatePath("/painel/trabalhos");
  revalidatePath(`/loja/${slug}`);
}

/** Cria (sem id) ou edita (com id) um trabalho da própria loja. Sucesso volta para a lista. */
export async function savePortfolioItem(_: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  const raw = formToObject(fd);
  // antes e depois: as duas fotos chegam em campos separados (um ImageInput para cada)
  if (raw.kind === "BEFORE_AFTER" && raw.images == null) raw.images = JSON.stringify([raw.before, raw.after].filter(Boolean));
  const parsed = portfolioInput.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;

  if (v.kind === "BEFORE_AFTER" && (await healthStore(store)))
    return {
      ok: false,
      message: "Lojas de saúde usam só a galeria.",
      errors: { kind: ["Lojas de saúde usam só a galeria: os conselhos profissionais limitam fotos de antes e depois."] },
    };

  if (v.productId) {
    const product = await db.product.findFirst({ where: { id: v.productId, storeId: store.id }, select: { id: true } });
    if (!product) return { ok: false, message: "Escolha um serviço da sua loja.", errors: { productId: ["Escolha um serviço da sua loja."] } };
  }

  const data = { kind: v.kind, title: v.title, details: v.details, description: v.description, images: v.images, productId: v.productId };
  const id = raw.id?.trim();
  if (id) {
    const refused = await db.$transaction(async (tx) => {
      // travada: dois aparelhos salvando juntos, o segundo já vê o que o primeiro gravou
      await lockStore(tx, store.id);
      const now = await tx.portfolioItem.findFirst({ where: { id, storeId: store.id } });
      if (!now) return "Esse trabalho não existe mais. Volte para a lista.";
      const elsewhere = elsewhereText("work", fd.get("opened"), now, data);
      if (!elsewhere) await tx.portfolioItem.updateMany({ where: { id, storeId: store.id }, data });
      return elsewhere;
    });
    if (refused) return { ok: false, message: refused };
  } else {
    const created = await db.$transaction(async (tx) => {
      const total = await tx.portfolioItem.count({ where: { storeId: store.id } });
      if (total >= PORTFOLIO_MAX_ITEMS) return false;
      const last = await tx.portfolioItem.aggregate({ where: { storeId: store.id }, _max: { sortOrder: true } });
      await tx.portfolioItem.create({ data: { ...data, storeId: store.id, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
      return true;
    });
    if (!created) return { ok: false, message: `Você chegou ao limite de ${PORTFOLIO_MAX_ITEMS} trabalhos.` };
  }

  refresh(store.slug);
  redirect("/painel/trabalhos");
}

export async function deletePortfolioItem(id: string): Promise<void> {
  const { store } = await requireMerchant();
  await db.portfolioItem.deleteMany({ where: { id, storeId: store.id } });
  refresh(store.slug);
}

/** Troca de lugar com o vizinho de cima ou de baixo (o primeiro não sobe, o último não desce) */
export async function movePortfolioItem(id: string, dir: "up" | "down"): Promise<void> {
  const { store } = await requireMerchant();
  await db.$transaction(async (tx) => {
    const rows = await tx.portfolioItem.findMany({
      where: { storeId: store.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    const i = rows.findIndex((r) => r.id === id);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= rows.length) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    // renumera tudo (ordens antigas repetidas também ficam certas)
    for (const [n, r] of rows.entries()) await tx.portfolioItem.update({ where: { id: r.id }, data: { sortOrder: n } });
  });
  refresh(store.slug);
}
