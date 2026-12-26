"use server";

import { LEAD_DAYS_MAX } from "@/lib/made-to-order";
import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { checked, formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { imageUrl, moneyField, multilineText, requiredMoney } from "@/components/painel/schemas";
import { importSection, parseProductSheet } from "@/lib/product-import";
import { parseOptionGroups, type OptionGroup } from "@/lib/cart";
import { optionPriceError } from "@/lib/option-check";
import { cleanPriceType, requiredExtra } from "@/lib/price-type";
import { Prisma } from "@prisma/client";
import { comboEligible, comboUnits, parseComboItems, saleRowSelect, type ComboItem } from "@/lib/combo";
import { parseSaleHours, saleHoursError, type SaleWindow } from "@/lib/sale-hours";
import { pickSuggestions, readServiceFields } from "@/lib/service-product";
import { cleanServiceKind, defaultServiceKind } from "@/lib/service-kinds";
import { storeKindOf } from "@/lib/verticals";
import { saveMenuOrderFor, type MenuEdits } from "@/lib/menu-order-server";
import { sectionOf } from "@/lib/menu-order";
import { lockStore, saveImportRows } from "@/lib/product-import-save";
import { validatePhotoRows } from "@/lib/product-photo/rows";
import { isAndroidApp } from "@/lib/app-mode-server";
import { productLimitMessage } from "@/lib/plan-rules";
import { setProductAvailable } from "@/lib/product-availability";
import { nextWithoutPhoto } from "@/lib/photo-queue";
import { alertBackInStockLater } from "@/lib/stock-alert";
import { availableNow } from "@/lib/stock-return";
import { PRODUCT_DESCRIPTION_MAX } from "@/lib/multiline";


const schema = z
  .object({
    name: z.string().trim().min(2, "Informe o nome do produto.").max(80, "Use no máximo 80 caracteres."),
    description: multilineText(PRODUCT_DESCRIPTION_MAX),
    price: requiredMoney({ label: "o preço" }),
    promoPrice: moneyField({ min: 1, label: "o preço promocional" }),
    imageUrl,
    section: z.string().trim().max(40, "Use no máximo 40 caracteres."),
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

/** Grupos de opções (JSON do editor). O servidor limpa e limita tudo de novo; o que não dá para salvar vira erro. */
function readOptions(v: FormDataEntryValue | null): { options: OptionGroup[]; error: string | null } {
  if (typeof v !== "string" || !v) return { options: [], error: null };
  // a lista mais cheia que a tela monta passa um pouco de 20 mil letras
  const sent = readJson(v, 40_000);
  if (!Array.isArray(sent)) return { options: [], error: "Não deu para ler as opções. Recarregue a página e tente de novo." };
  return { options: parseOptionGroups(sent), error: optionPriceError(sent) };
}

function readJson(v: FormDataEntryValue | null, max = 5_000): unknown {
  if (typeof v !== "string" || !v || v.length > max) return null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

/** Este produto vem dentro de algum combo da loja? */
async function inOtherCombo(storeId: string, productId: string) {
  const combos = await db.product.findMany({ where: { storeId, NOT: { comboItems: { equals: [] } } }, select: { comboItems: true } });
  return combos.some((c) => parseComboItems(c.comboItems).some((i) => i.productId === productId));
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
  const kind = storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices });
  // serviço não tem estoque nem encomenda; duração e perguntas vêm limpas do servidor
  const svc = readServiceFields(fd, kind === "service");
  if (svc.clearStock) {
    v.stock = null;
    v.leadTimeDays = null;
  }
  // "a partir de R$ 0,00" não diz nada ao cliente
  if (priceType === "FROM" && v.price <= 0) {
    const message = "Informe o valor mínimo. Sem valor nenhum, escolha Sob orçamento.";
    return { ok: false, message, errors: { price: [message] } };
  }
  const { options, error } = readOptions(fd.get("options"));
  if (error) return { ok: false, message: error, errors: { options: [error] } };
  const { product: before } = id ? await ownedProduct(id) : { product: null };
  if (id && !before) return { ok: false, message: "Produto não encontrado." };
  // zero com o valor nas opções: a vitrine e a busca não teriam um preço para mostrar. O que já estava
  // gravado assim passa, senão trocar só a foto obrigaria a refazer os preços
  const wasZero = before?.priceType === "FIXED" && before.price === 0 && requiredExtra(parseOptionGroups(before.options)) > 0;
  if (priceType === "FIXED" && v.price === 0 && requiredExtra(options) > 0 && !wasZero) {
    const message = "Ponha aqui o valor da opção mais barata e, nas opções, só a diferença.";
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
    section: v.section || importSection(kind),
    tags: v.tags
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 10)
      .join(","),
    sortOrder: v.sortOrder,
    options,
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

  // combo e horário de venda: só quando a tela mostrou os campos (aba antiga aberta não apaga nada)
  const extra: { comboItems?: ComboItem[]; saleHours?: SaleWindow | typeof Prisma.DbNull } = {};
  if (fd.has("saleHoursShown")) {
    const when = checked(fd, "saleHoursOn") ? readJson(fd.get("saleHours")) : null;
    const message = saleHoursError(when);
    if (message) return { ok: false, message, errors: { saleHours: [message] } };
    extra.saleHours = parseSaleHours(when) ?? Prisma.DbNull;
  }
  if (fd.has("comboShown")) {
    const items = checked(fd, "comboOn") && !svc.clearStock ? parseComboItems(readJson(fd.get("comboItems"))).filter((i) => i.productId !== id) : [];
    if (checked(fd, "comboOn")) {
      if (comboUnits(items) < 2) return { ok: false, message: "Escolha pelo menos 2 itens para o combo." };
      const parts = await db.product.findMany({ where: { storeId: store.id, id: { in: items.map((i) => i.productId) } }, select: saleRowSelect });
      if (parts.length !== items.length || !parts.every(comboEligible))
        return { ok: false, message: "Um dos itens do combo não pode mais entrar nele. Tire da lista e salve de novo." };
      // um produto que já vem em outro combo não vira combo (combo dentro de combo)
      if (id && (await inOtherCombo(store.id, id)))
        return { ok: false, message: "Este produto já faz parte de outro combo. Cadastre o combo novo como outro produto." };
      // encomenda, "a partir de" e receita não combinam com itens de pronta entrega a preço fechado
      if (v.leadTimeDays || priceType !== "FIXED" || data.requiresPrescription)
        return { ok: false, message: "Combo precisa ter preço fixo e pronta entrega." };
    }
    extra.comboItems = items;
  }
  Object.assign(data, extra);

  if (before) {
    // de novo: entre a primeira leitura e aqui um pedido pode ter baixado o estoque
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
    const choice = { chosen: checked(fd, "available"), opened: fd.has("availableBefore") ? checked(fd, "availableBefore") : null };
    if (untouched) {
      const { stock: _stock, ...rest } = data;
      void _stock;
      await db.product.update({ where: { id: product.id }, data: { ...rest, available: availableNow(choice, product) } });
    } else await db.product.update({ where: { id: product.id }, data: { ...data, available: availableNow(choice, product, data) } });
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
      return { ok: false, message: productLimitMessage(limits.maxProducts, await isAndroidApp()) };
  }
  revalidate(store.slug);
  // voltou à venda (estoque novo ou "À venda" marcado): avisa quem pediu "Avise-me"
  if (id) alertBackInStockLater([id]);
  // "colocando fotos": segue para o próximo produto sem foto, na ordem do cardápio
  if (id && fd.get("proximo") === "semfoto") {
    const list = await db.product.findMany({
      where: { storeId: store.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, imageUrl: true },
    });
    const next = nextWithoutPhoto(list, id);
    // "Foto salva" só quando salvou com foto (pular um produto também segue para o próximo)
    const saved = v.imageUrl ? "&salvo=foto" : "";
    redirect(next ? `/painel/produtos/${next}?proximo=semfoto${saved}` : `/painel/produtos?salvo=${v.imageUrl ? "fotos" : "editado"}`);
  }
  redirect(`/painel/produtos?salvo=${id ? "editado" : "novo"}`);
}

/** `next` = estado desejado (vindo do botão); sem ele, inverte */
export async function toggleProductAvailable(id: string, next?: boolean) {
  const { store } = await requireMerchant();
  return setProductAvailable(store, id, next);
}

/** Grava a ordem arrumada em "Organizar cardápio": ids dos produtos na sequência escolhida */
export async function saveMenuOrder(ids: string[], edits?: MenuEdits) {
  const { store } = await requireMerchant();
  try {
    await saveMenuOrderFor(store.id, ids, edits);
  } catch {
    return { ok: false, message: "Não foi possível salvar a ordem. Atualize a página e tente de novo." };
  }
  revalidate(store.slug);
  // o aviso de "salvo" aparece na lista de produtos, para onde a tela volta
  return { ok: true };
}

export async function deleteProduct(id: string): Promise<{ ok: false; message: string } | undefined> {
  const { store, product } = await ownedProduct(id);
  if (!product) return;
  // sem o prêmio, quem está juntando selos completaria o cartão e não ganharia nada
  if (store.loyaltyEnabled && store.loyaltyRewardType === "PRODUCT" && store.loyaltyRewardProductId === product.id)
    return { ok: false, message: "Este produto é o prêmio do cartão fidelidade. Escolha outro prêmio antes." };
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
  const section = (typeof defaultSection === "string" ? defaultSection.trim().slice(0, 40) : "") || importSection(storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices }));
  const { rows } = parseProductSheet(text, section);
  if (!rows.length) return { ok: false, message: "Nenhum produto válido encontrado. Confira o nome e o preço de cada linha." };

  const limits = await getStoreLimits(store.id);
  const { created, updated, cut } = await saveImportRows(store.id, rows, limits.maxProducts);
  revalidate(store.slug);
  return importMessage(created, updated, cut, limits.maxProducts);
}

function importMessage(created: number, updated: number, cut: number, max: number | null): ImportState {
  const parts = [created && `${created} produto(s) novo(s)`, updated && `${updated} atualizado(s)`].filter(Boolean);
  return {
    ok: true,
    created,
    updated,
    message: `Pronto: ${parts.join(" e ") || "nada mudou"}.` + (cut ? ` ${cut} ficaram de fora pelo limite do seu plano (${max} produtos).` : ""),
  };
}

/** Salva a lista que o lojista conferiu no cadastro por foto (o servidor confere tudo de novo). */
export async function importPhotoProducts(rows: unknown): Promise<ImportState> {
  const { store } = await requireMerchant();
  const checked = validatePhotoRows(rows, importSection(storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices })));
  if (!checked.ok) return { ok: false, message: checked.message };
  const limits = await getStoreLimits(store.id);
  const { created, updated, cut } = await saveImportRows(store.id, checked.rows, limits.maxProducts, { bySection: true });
  revalidate(store.slug);
  return importMessage(created, updated, cut, limits.maxProducts);
}
