"use server";

import { LEAD_DAYS_MAX } from "@/lib/made-to-order";
import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { checked, formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { imageUrl, moneyField, requiredMoney } from "@/components/painel/schemas";
import { parseProductSheet } from "@/lib/product-import";
import { normalize } from "@/lib/utils";
import { parseOptionGroups } from "@/lib/cart";
import { cleanPriceType } from "@/lib/price-type";
import { pickSuggestions, readServiceFields } from "@/lib/service-product";
import { cleanServiceKind, defaultServiceKind } from "@/lib/service-kinds";
import { storeKindOf } from "@/lib/verticals";
import { saveMenuOrderFor } from "@/lib/menu-order-server";
import { sectionOf } from "@/lib/menu-order";
import type { Prisma } from "@prisma/client";

/** Trava a linha da loja até o fim da transação (serializa cadastros da mesma loja) */
async function lockStore(tx: Prisma.TransactionClient, storeId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
}

const schema = z
  .object({
    name: z.string().trim().min(2, "Informe o nome do produto.").max(80, "Use no máximo 80 caracteres."),
    description: z.string().trim().max(400, "Use no máximo 400 caracteres."),
    price: requiredMoney({ label: "o preço" }),
    promoPrice: moneyField({ min: 1, label: "o preço promocional" }),
    imageUrl,
    section: z.string().trim().max(40, "Use no máximo 40 caracteres.").transform((v) => v || "Destaques"),
    tags: z.string().max(400),
    sortOrder: z.coerce.number().int().min(0).max(9999).catch(0),
    // em branco = sem controle de estoque
    stock: z.preprocess(
      (v) => (v == null || (typeof v === "string" && v.trim() === "") ? null : v),
      z.coerce.number({ error: "Use um número inteiro." }).int("Use um número inteiro.").min(0, "Não pode ser negativo.").max(99_999, "Número muito alto.").nullable(),
    ),
    // sob encomenda: prazo em dias; ausente = pronta entrega
    leadTimeDays: z.preprocess(
      (v) => (v == null || (typeof v === "string" && v.trim() === "") ? null : v),
      z.coerce
        .number({ error: "Escolha o prazo." })
        .int("Escolha o prazo.")
        .min(1, "Escolha o prazo.")
        .max(LEAD_DAYS_MAX, `Prazo máximo de ${LEAD_DAYS_MAX} dias.`)
        .nullable(),
    ),
  })
  .superRefine((v, ctx) => {
    if (v.promoPrice != null && v.promoPrice >= v.price)
      ctx.addIssue({ code: "custom", path: ["promoPrice"], message: "O preço promocional precisa ser menor que o preço normal." });
  });

/** Grupos de opções (JSON do editor). O servidor limpa e limita tudo de novo. */
function readOptions(v: FormDataEntryValue | null) {
  if (typeof v !== "string" || !v || v.length > 20_000) return [];
  try {
    return parseOptionGroups(JSON.parse(v));
  } catch {
    return [];
  }
}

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
  // sob orçamento não tem preço: grava 0 e sem promoção (a loja manda o valor depois)
  const priceType = cleanPriceType(fd.get("priceType"));
  const raw = formToObject(fd);
  const parsed = schema.safeParse(priceType === "QUOTE" ? { ...raw, price: "0", promoPrice: "" } : raw);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  // serviço não tem estoque nem encomenda; duração e perguntas vêm limpas do servidor
  const svc = readServiceFields(fd, storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices }) === "service");
  if (svc.clearStock) {
    v.stock = null;
    v.leadTimeDays = null;
  }
  // "a partir de R$ 0,00" não diz nada ao cliente
  if (priceType === "FROM" && v.price <= 0) {
    const message = "Informe o valor mínimo. Sem valor nenhum, escolha Sob orçamento.";
    return { ok: false, message, errors: { price: [message] } };
  }

  const data = {
    name: v.name,
    description: v.description,
    price: v.price,
    priceType,
    // remédio de receita não pode ter promoção (Anvisa)
    promoPrice: checked(fd, "requiresPrescription") || priceType === "QUOTE" ? null : v.promoPrice,
    imageUrl: v.imageUrl,
    section: v.section,
    tags: v.tags
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 10)
      .join(","),
    sortOrder: v.sortOrder,
    options: readOptions(fd.get("options")),
    // sob encomenda não tem estoque: a loja pede ao fornecedor quando o pedido chega
    leadTimeDays: v.leadTimeDays,
    stock: v.leadTimeDays ? null : v.stock,
    // estoque zerado não vende, mesmo com "À venda" marcado
    available: checked(fd, "available") && (v.leadTimeDays != null || v.stock !== 0),
    requiresPrescription: checked(fd, "requiresPrescription"),
    // remédio de receita nunca vira destaque (Anvisa)
    featured: checked(fd, "featured") && !checked(fd, "requiresPrescription"),
    ...(svc.durationMin !== undefined ? { durationMin: svc.durationMin } : {}),
    ...(svc.questions !== undefined ? { questions: svc.questions } : {}),
  };

  if (id) {
    const { product } = await ownedProduct(id);
    if (!product) return { ok: false, message: "Produto não encontrado." };
    // estoque igual ao de quando abriu o formulário: não regrava (pedidos que baixaram o
    // estoque nesse meio-tempo não voltam). Só o número digitado de novo substitui.
    const untouched = !svc.clearStock && !v.leadTimeDays && String(fd.get("stockBefore") ?? "") === String(v.stock ?? "");
    // a ordem é arrumada em "Organizar cardápio": editar o produto não mexe nela. Só quando ele
    // troca de seção vai para o fim (senão cairia num ponto qualquer da seção nova)
    if (sectionOf(product) === sectionOf(data)) data.sortOrder = product.sortOrder;
    else {
      const max = await db.product.aggregate({ where: { storeId: store.id }, _max: { sortOrder: true } });
      data.sortOrder = (max._max.sortOrder ?? -1) + 1;
    }
    if (untouched) {
      const { stock: _stock, ...rest } = data;
      void _stock;
      await db.product.update({
        where: { id: product.id },
        data: { ...rest, available: checked(fd, "available") && product.stock !== 0 },
      });
    } else await db.product.update({ where: { id: product.id }, data });
  } else {
    const limits = await getStoreLimits(store.id);
    // contagem e criação na mesma transação, com a loja travada: dois envios ao mesmo
    // tempo (ou duas abas) não passam do limite do plano
    const created = await db.$transaction(async (tx) => {
      await lockStore(tx, store.id);
      if (limits.maxProducts != null && (await tx.product.count({ where: { storeId: store.id } })) >= limits.maxProducts)
        return false;
      // produto novo entra no fim do cardápio (a loja está travada: dois cadastros não pegam o mesmo número)
      const max = await tx.product.aggregate({ where: { storeId: store.id }, _max: { sortOrder: true } });
      await tx.product.create({ data: { ...data, sortOrder: (max._max.sortOrder ?? -1) + 1, storeId: store.id } });
      return true;
    });
    if (!created)
      return {
        ok: false,
        message: `Seu plano permite até ${limits.maxProducts} produtos. Faça um upgrade em Plano para cadastrar mais.`,
      };
  }
  revalidate(store.slug);
  redirect(`/painel/produtos?salvo=${id ? "editado" : "novo"}`);
}

/** `next` = estado desejado (vindo do botão); sem ele, inverte. Dois cliques rápidos não se anulam. */
export async function toggleProductAvailable(id: string, next?: boolean) {
  const { store, product } = await ownedProduct(id);
  if (!product) return { ok: false, message: "Produto não encontrado. Atualize a página." };
  const available = typeof next === "boolean" ? next : !product.available;
  if (available === product.available) return { ok: true };
  if (available && product.stock === 0)
    return { ok: false, message: "O estoque está zerado. Abra o produto e informe a quantidade para voltar à venda." };
  await db.product.update({ where: { id: product.id }, data: { available } });
  revalidate(store.slug);
  return { ok: true };
}

/** Grava a ordem arrumada em "Organizar cardápio": ids dos produtos na sequência escolhida */
export async function saveMenuOrder(ids: string[]) {
  const { store } = await requireMerchant();
  try {
    await saveMenuOrderFor(store.id, ids);
  } catch {
    return { ok: false, message: "Não foi possível salvar a ordem. Atualize a página e tente de novo." };
  }
  revalidate(store.slug);
  // o aviso de "salvo" aparece na lista de produtos, para onde a tela volta
  return { ok: true };
}

export async function deleteProduct(id: string) {
  const { store, product } = await ownedProduct(id);
  if (!product) return;
  await db.product.delete({ where: { id: product.id } });
  revalidate(store.slug);
  redirect("/painel/produtos?salvo=removido");
}

/**
 * Cria os serviços sugeridos do ramo que a loja escolheu (só nomes da lista do ramo,
 * sem repetir e dentro do limite do plano). A loja ajusta preço e detalhes depois.
 */
export async function addSuggestedServices(names: string[]): Promise<{ ok: boolean; message: string }> {
  const { store } = await requireMerchant();
  if (storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices }) !== "service")
    return { ok: false, message: "Disponível para lojas que prestam serviços." };
  if (!Array.isArray(names)) return { ok: false, message: "Escolha pelo menos um serviço." };
  const kind = cleanServiceKind(store.serviceKind) ?? defaultServiceKind(store.category?.slug);
  const wanted = names.filter((n): n is string => typeof n === "string").slice(0, 12);
  const limits = await getStoreLimits(store.id);
  const created = await db.$transaction(async (tx) => {
    await lockStore(tx, store.id);
    const existing = await tx.product.findMany({ where: { storeId: store.id }, select: { name: true } });
    const picked = pickSuggestions(kind, wanted, { count: existing.length, max: limits.maxProducts, existing: existing.map((p) => p.name) });
    if (picked.length)
      await tx.product.createMany({
        data: picked.map((s, i) => ({
          storeId: store.id,
          name: s.name,
          section: s.section,
          price: s.price,
          priceType: s.priceType,
          durationMin: s.durationMin,
          sortOrder: i,
        })),
      });
    return picked.length;
  });
  if (!created) return { ok: false, message: "Nenhum serviço novo para adicionar (já existem ou o plano chegou ao limite)." };
  revalidate(store.slug);
  return { ok: true, message: created === 1 ? "1 serviço adicionado. Confira o preço." : `${created} serviços adicionados. Confira os preços.` };
}

export type ImportState = { ok: boolean; message: string; created?: number; updated?: number } | null;

/**
 * Importa produtos de uma planilha colada/CSV. Produtos com o mesmo nome são
 * atualizados (preço, promoção e descrição), os novos são criados respeitando o
 * limite do plano. Reimportar a mesma planilha não duplica nada.
 */
export async function importProducts(text: string, defaultSection: string): Promise<ImportState> {
  const { store } = await requireMerchant();
  if (typeof text !== "string" || text.length > 400_000) return { ok: false, message: "Planilha grande demais. Importe em partes." };
  const section = (typeof defaultSection === "string" ? defaultSection.trim().slice(0, 40) : "") || "Cardápio";
  const { rows } = parseProductSheet(text, section);
  if (!rows.length) return { ok: false, message: "Nenhum produto válido encontrado. Confira o nome e o preço de cada linha." };

  const limits = await getStoreLimits(store.id);
  // leitura, limite e gravação na mesma transação com a loja travada (sem passar do plano
  // se a importação rodar duas vezes ao mesmo tempo)
  const { created, updated, cut } = await db.$transaction(
    async (tx) => {
      await lockStore(tx, store.id);
      const existing = await tx.product.findMany({ where: { storeId: store.id }, select: { id: true, name: true, sortOrder: true, requiresPrescription: true, promoPrice: true } });
      const byName = new Map(existing.map((p) => [normalize(p.name), p]));
      const toUpdate = rows.filter((r) => byName.has(normalize(r.name)));
      let toCreate = rows.filter((r) => !byName.has(normalize(r.name)));
      let cut = 0;
      if (limits.maxProducts != null) {
        const room = Math.max(0, limits.maxProducts - existing.length);
        cut = Math.max(0, toCreate.length - room);
        toCreate = toCreate.slice(0, room);
      }
      const base = existing.reduce((m, p) => Math.max(m, p.sortOrder), 0);
      for (const r of toUpdate) {
        const cur = byName.get(normalize(r.name))!;
        // sem coluna de promoção na planilha: mantém a promoção atual (se ainda for menor que o preço novo)
        const promo = r.promoGiven ? r.promoPrice : cur.promoPrice != null && cur.promoPrice < r.price ? cur.promoPrice : null;
        await tx.product.update({
          where: { id: cur.id },
          // remédio de receita não pode ter promoção (Anvisa)
          data: { price: r.price, promoPrice: cur.requiresPrescription ? null : promo, ...(r.description ? { description: r.description } : {}) },
        });
      }
      await tx.product.createMany({
        data: toCreate.map((r, i) => ({
          storeId: store.id,
          name: r.name,
          price: r.price,
          promoPrice: r.promoPrice,
          description: r.description,
          section: r.section,
          sortOrder: Math.min(9999, base + (i + 1) * 10),
        })),
      });
      return { created: toCreate.length, updated: toUpdate.length, cut };
    },
    { timeout: 30_000 },
  );
  revalidate(store.slug);
  const parts = [
    created && `${created} produto(s) novo(s)`,
    updated && `${updated} atualizado(s)`,
  ].filter(Boolean);
  return {
    ok: true,
    created,
    updated,
    message:
      `Pronto: ${parts.join(" e ") || "nada mudou"}.` +
      (cut ? ` ${cut} ficaram de fora pelo limite do seu plano (${limits.maxProducts} produtos).` : ""),
  };
}
