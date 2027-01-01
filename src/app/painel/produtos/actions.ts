"use server";

import { LEAD_DAYS_MAX } from "@/lib/made-to-order";
import { STOCK_MAX } from "@/lib/catalog-list";
import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { parseBuild } from "@/lib/build";
import { db } from "@/lib/db";
import { checked, formToObject, invalid, zodErrors, type ActionState } from "@/components/painel/action-state";
import { whyNoBuild } from "@/components/painel/charge/build";
import { imageUrl, moneyField, multilineText, requiredMoney } from "@/components/painel/schemas";
import { importSection, importText, parseProductSheet } from "@/lib/product-import";
import { parseOptionGroups } from "@/lib/cart";
import { AddonError, STORE_BUSY, STORE_TX, finalItemOptions, readItemOptions } from "@/lib/addons-server";
import { isTooBusy } from "@/lib/lock-retry";
import { cleanPriceType, requiredExtra } from "@/lib/price-type";
import { Prisma } from "@prisma/client";
import { comboEligible, comboUnits, parseComboItems, saleRowSelect, soldByAmount, type ComboItem } from "@/lib/combo";
import { SERVES_MAX, parseMeasure } from "@/lib/measure";
import { centsToInput } from "@/lib/format";
import { noStock, resolveCharge } from "@/components/painel/charge/form";
import { readWire } from "@/components/painel/charge/wire-schema";
import { publicStoreHref } from "@/lib/store-live";
import { parseSaleHours, saleHoursError, type SaleWindow } from "@/lib/sale-hours";
import { readServiceFields } from "@/lib/service-product";
import { servesPeople, storeKindOf } from "@/lib/verticals";
import { saveMenuOrderFor, type MenuEdits } from "@/lib/menu-order-server";
import { sectionOf } from "@/lib/menu-order";
import { lockStore, saveImportRows } from "@/lib/product-import-save";
import { AskGroups, photoNotes, savePhotoImport, type GroupQuestion } from "@/lib/addon-import-server";
import { addonsChanged } from "@/lib/addons-refresh";
import { validatePhotoAddons, type PhotoAddons } from "@/lib/product-photo/groups";
import { validatePhotoRows, type PhotoRow } from "@/lib/product-photo/rows";
import { isAndroidApp } from "@/lib/app-mode-server";
import { productLimitMessage } from "@/lib/plan-rules";
import { afterItemSaved } from "@/lib/item-check/server";
import { IN_COMBO, comboRefusal, gridPlan, readGrid, plainAxes, saveGrid, withSentAxes } from "@/lib/piece-save";
import { heldOf, noteChange } from "@/lib/piece-moves";
import { hasExtraPhotos, savedPhotos } from "@/lib/piece-photos";
import { inOtherCombo, isReward } from "@/lib/product-guards";
import { elsewhereText } from "@/lib/opened-mark";
import { setProductAvailable } from "@/lib/product-availability";
import { nextWithoutPhoto } from "@/lib/photo-queue";
import { alertBackInStockLater } from "@/lib/stock-alert";
import { availableNow } from "@/lib/stock-return";
import { canUseVariants } from "@/lib/variants";
import { lockPieces, setVariants } from "@/lib/variants-server";
import { parseCourse, type Course } from "@/lib/course";
import { liveEnrollments } from "@/lib/courses-server";
import { parseMonthly, readMonthly, type Monthly } from "@/lib/monthly";
import { MONTH_VISITS, visitsError } from "@/components/painel/charge/monthly";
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
      z.coerce.number({ error: "Use um número inteiro." }).int("Use um número inteiro.").min(0, "Não pode ser negativo.").max(STOCK_MAX, "Número muito alto.").nullable(),
    ),
    // "Serve quantas pessoas?"; em branco = não diz
    serves: z.preprocess(
      (v) => (v == null || (typeof v === "string" && v.trim() === "") ? null : v),
      z.coerce.number({ error: "Use um número inteiro." }).int("Use um número inteiro.").min(1, `Use um número de 1 a ${SERVES_MAX}.`).max(SERVES_MAX, `Use um número de 1 a ${SERVES_MAX}.`).nullable(),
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

const wrongOptions = (message: string): ActionState => ({ ok: false, message, errors: { options: [message] } });

/** Grupos de opções (JSON do editor). O servidor limpa e limita tudo de novo; grupo da loja (lib) vem sempre da tabela */
async function readOptions(v: FormDataEntryValue | null, storeId: string, current: unknown): ReturnType<typeof readItemOptions> {
  // a lista mais cheia que a tela monta passa um pouco de 20 mil letras
  const sent = typeof v === "string" && v ? readJson(v, 40_000) : [];
  if (!Array.isArray(sent)) return { options: [], share: [], any: [], error: "Não deu para ler as opções. Recarregue a página e tente de novo." };
  return readItemOptions(db, storeId, sent, current);
}

function readJson(v: FormDataEntryValue | null, max = 5_000): unknown {
  if (typeof v !== "string" || !v || v.length > max) return null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

/** O curso do formulário: o que passa do limite é erro na tela, em vez de sumir calado em parseCourse. null = não é curso */
function readCourseField(v: FormDataEntryValue | null): { course: Course | null } | { error: ActionState } {
  if (v === "") return { course: null };
  const sent = readJson(v) as Record<string, unknown> | null;
  const course = parseCourse(sent);
  if (!sent || !course) return { error: { ok: false, message: "Não deu para ler o curso. Recarregue a página e tente de novo." } };
  const wrong: Record<string, string[]> = {};
  if (sent.enrollFee != null && course.enrollFee === null) wrong["course:matricula"] = ["Confira o valor da matrícula."];
  if (sent.material != null && course.material === null) wrong["course:material"] = ["Confira o valor do material."];
  if (course.format === "FLEX" && course.lessonsMonth !== sent.lessonsMonth) wrong["course:aulas"] = ["Diga quantas aulas o aluno tem por mês."];
  return Object.keys(wrong).length ? { error: wrongFields(wrong) } : { course };
}

/** "Por mês" que veio da tela: vazio = não é; as durações e os preços vêm no campo de sempre */
function readMonthField(v: FormDataEntryValue | null): { monthly: Monthly | null } | { error: ActionState } {
  if (v === "") return { monthly: null };
  const sent = readJson(v) as { visits?: unknown } | null;
  const wrong = typeof sent?.visits === "number" ? visitsError(sent.visits) : null;
  if (wrong) return { error: wrongFields({ [MONTH_VISITS]: [wrong] }) };
  const monthly = parseMonthly(sent);
  return monthly ? { monthly } : { error: MONTH_UNREAD };
}
const MONTH_UNREAD: ActionState = { ok: false, message: "Não deu para ler o preço por mês. Recarregue a página e tente de novo." };

/** Recusa decidida com a loja travada: a mensagem vai para a tela */
class Refused extends Error {}
const enrolledText = (n: number, what: string) => `Este curso tem ${n === 1 ? "uma matrícula" : `${n} matrículas`} em andamento. Encerre em Pedidos antes de ${what}.`;

/** Vários campos com erro: a mensagem diz o primeiro e avisa que há outros */
function wrongFields(errors: Record<string, string[]>): ActionState {
  const all = [...new Set(Object.values(errors).flat())];
  return { ok: false, message: all.length > 1 ? `${all[0]} Confira também os outros campos destacados.` : all[0], errors };
}

/** Garante que o produto pertence à loja do usuário logado */
async function ownedProduct(id: string) {
  const { store } = await requireMerchant();
  const product = await db.product.findFirst({ where: { id, storeId: store.id } });
  return { store, product };
}

function revalidate(slug: string) {
  revalidatePath("/painel/produtos");
  // "Em 12 itens" e as listas dela contam os produtos
  revalidatePath("/painel/produtos/adicionais");
  revalidatePath("/painel");
  revalidatePath(`/loja/${slug}`);
}

export async function saveProduct(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  const id = String(fd.get("id") ?? "");
  const { product: before } = id ? await ownedProduct(id) : { product: null };
  if (id && !before) return { ok: false, message: "Produto não encontrado." };
  // curso (mensalidade): sem o campo na tela, continua como está
  const courseField = fd.has("course") ? readCourseField(fd.get("course")) : null;
  if (courseField && "error" in courseField) return courseField.error;
  const isCourse = courseField ? courseField.course !== null : before?.course != null;
  const kind = storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices });
  if (isCourse && before?.course == null && kind !== "service") return { ok: false, message: "Curso é para loja que presta serviço. Ligue essa opção em Minha loja e tente de novo." };
  if (isCourse && before && before.course == null) {
    if (isReward(store, id)) return { ok: false, message: "Este produto é o prêmio do cartão fidelidade. Escolha outro prêmio antes de cobrar por mês." };
    if (await inOtherCombo(store.id, id)) return { ok: false, message: "Este produto faz parte de um combo. Tire ele do combo antes de cobrar por mês." };
  }
  const monthField = !isCourse && fd.has("monthly") ? readMonthField(fd.get("monthly")) : null;
  if (monthField && "error" in monthField) return monthField.error;
  const isMonthly = Boolean(monthField?.monthly);
  if (isMonthly && before?.monthly == null) {
    if (kind !== "service") return { ok: false, message: "Cobrar por mês é para loja que presta serviço. Ligue essa opção em Minha loja e tente de novo." };
    if (before && isReward(store, id)) return { ok: false, message: "Este serviço é o prêmio do cartão fidelidade. Escolha outro prêmio antes de cobrar por mês." };
    if (before && (await inOtherCombo(store.id, id))) return { ok: false, message: "Este serviço faz parte de um combo. Tire ele do combo antes de cobrar por mês." };
  }
  // curso não tem opções: o que a tela ainda mandar não vale
  const { options: sentOptions, share, any, error: optionsError } = await readOptions(isCourse ? null : withSentAxes(fd), store.id, before?.options);
  // "Como você cobra?": o servidor refaz a conta com o que foi digitado. Sem o campo é uma aba antiga (ou outro
  // envio), que só conhece preço, tipo e opções
  const wire = fd.has("charge") ? readWire(fd.get("charge")) : null;
  if (fd.has("charge") && !wire) return { ok: false, message: "Não deu para ler os preços. Recarregue a página e tente de novo." };
  const charge = wire && resolveCharge(wire, sentOptions);
  // sob orçamento não tem promoção, e o preço é 0 ou o valor de referência (a loja manda o valor depois)
  const priceType = charge ? (charge.ok ? charge.priceType : "FIXED") : cleanPriceType(fd.get("priceType"));
  // quantidade tem um preço em cada uma: não há "o preço normal" para riscar
  const noPromo = isCourse || priceType === "QUOTE" || wire?.mode === "qty";
  const raw = {
    ...formToObject(fd),
    ...(charge ? { price: charge.ok ? centsToInput(charge.price) : "0" } : priceType === "QUOTE" ? { price: "0" } : {}),
    // com o preço errado não dá para conferir a promoção: ela é vista no próximo envio
    ...(noPromo || (charge && !charge.ok) ? { promoPrice: "" } : {}),
  };
  const parsed = schema.safeParse(raw);
  if (charge && !charge.ok) {
    const wrong = Object.fromEntries(Object.entries(charge.errors).map(([k, m]) => [k, [m]]));
    return wrongFields({ ...(parsed.success ? {} : zodErrors(parsed.error)), ...wrong });
  }
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  if (isCourse && (priceType !== "FIXED" || charge?.measure)) return { ok: false, message: "Não deu para ler o valor por mês. Recarregue a página e tente de novo." };
  if (isCourse && v.price <= 0) {
    const message = "O valor por mês precisa ser maior que zero.";
    return { ok: false, message, errors: { price: [message] } };
  }
  // serviço não tem estoque nem encomenda; duração e perguntas vêm limpas do servidor
  const svc = readServiceFields(fd, kind === "service");
  if (svc.clearStock || isCourse) {
    v.stock = null;
    v.leadTimeDays = null;
  }
  // por kg, medida ou quantidade não há controle de estoque
  const byAmount = wire != null && noStock(wire.mode);
  if (byAmount) v.stock = null;
  // "a partir de R$ 0,00" não diz nada ao cliente
  if (priceType === "FROM" && v.price <= 0) {
    const message = "Informe o valor mínimo. Sem valor nenhum, escolha Sob orçamento.";
    return { ok: false, message, errors: { price: [message] } };
  }
  if (optionsError) return wrongOptions(optionsError);
  const options = charge?.options ?? sentOptions;
  if (isMonthly && !(charge && readMonthly({ price: v.price, options, monthly: monthField!.monthly }))) return MONTH_UNREAD;
  // aba aberta antes de o item virar "por kg" ou "por sabor": salvar por ela apagaria os preços novos
  if (before && !charge && (parseMeasure(before.measure) || parseOptionGroups(before.options).some((g) => g.role)))
    return { ok: false, message: "Este item mudou de jeito de cobrar. Recarregue a página e tente de novo." };
  // "1 Bolo" de graça não diz quanto: o prêmio pararia de valer sem a loja perceber
  if (before && byAmount && !soldByAmount(before) && isReward(store, id))
    return { ok: false, message: "Este produto é o prêmio do cartão fidelidade. Escolha outro prêmio antes de vender por kg ou por quantidade." };
  if (before && byAmount && !soldByAmount(before) && (await inOtherCombo(store.id, id)))
    return { ok: false, message: "Este produto faz parte de um combo. Tire ele do combo antes de vender por kg ou por quantidade." };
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
    promoPrice: checked(fd, "requiresPrescription") || noPromo ? null : v.promoPrice,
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
    ...(charge ? { measure: charge.measure ?? Prisma.DbNull } : {}),
    // sob encomenda não tem estoque: a loja faz (ou vai buscar) quando o pedido chega
    leadTimeDays: v.leadTimeDays,
    stock: v.leadTimeDays ? null : v.stock,
    // estoque zerado não vende, mesmo com "À venda" marcado
    available: checked(fd, "available") && (v.leadTimeDays != null || v.stock !== 0),
    requiresPrescription: checked(fd, "requiresPrescription"),
    // remédio de receita nunca vira destaque (Anvisa)
    featured: checked(fd, "featured") && !checked(fd, "requiresPrescription"),
    // por medida, quantidade ou orçamento depende do que o cliente pede. Sem o campo na tela, não mexe
    ...(byAmount || priceType === "QUOTE" ? { serves: null } : fd.has("serves") ? { serves: v.serves } : {}),
    ...(svc.durationMin !== undefined ? { durationMin: svc.durationMin } : {}),
    ...(svc.returnDays !== undefined ? { returnDays: svc.returnDays } : {}),
    ...(svc.questions !== undefined ? { questions: svc.questions } : {}),
  };

  // loja de roupa: quantidade por tamanho e cor
  const grid = readGrid(fd);
  // combo e horário de venda: só quando a tela mostrou os campos (aba antiga aberta não apaga nada)
  const extra: { comboItems?: ComboItem[]; saleHours?: SaleWindow | typeof Prisma.DbNull; course?: Course | typeof Prisma.DbNull; monthly?: Monthly | typeof Prisma.DbNull } = {};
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
      const refused = await comboRefusal(id, grid, parts.map((p) => p.id));
      if (refused) return { ok: false, message: refused };
      if (parts.length !== items.length || !parts.every(comboEligible))
        return { ok: false, message: "Um dos itens do combo não pode mais entrar nele. Tire da lista e salve de novo." };
      // um produto que já vem em outro combo não vira combo (combo dentro de combo)
      if (id && (await inOtherCombo(store.id, id)))
        return { ok: false, message: "Este produto já faz parte de outro combo. Cadastre o combo novo como outro produto." };
      // encomenda, "a partir de" e receita não combinam com itens de pronta entrega a preço fechado
      if (v.leadTimeDays || priceType !== "FIXED" || byAmount || data.requiresPrescription)
        return { ok: false, message: "Combo precisa ter preço fixo e pronta entrega." };
    }
    extra.comboItems = items;
  }
  if (courseField) extra.course = courseField.course ?? Prisma.DbNull;
  // por mês só vale com as durações: tela sem o campo que mudou o jeito de cobrar também o tira
  if (monthField) extra.monthly = monthField.monthly ?? Prisma.DbNull;
  else if (before?.monthly != null && (isCourse || !readMonthly({ price: v.price, options, monthly: before.monthly }))) extra.monthly = Prisma.DbNull;
  Object.assign(data, extra, isCourse ? { measure: Prisma.DbNull, comboItems: [], saleHours: Prisma.DbNull, questions: [], durationMin: null, serves: null, requiresPrescription: false } : {});

  const canGrid = (current: { measure?: unknown; comboItems?: unknown } | null) =>
    canUseVariants(store, { options: data.options, priceType, leadTimeDays: v.leadTimeDays, course: isCourse || null, measure: charge ? charge.measure : current?.measure, comboItems: extra.comboItems ?? current?.comboItems });
  // "Vem mais de um?": sem o campo na tela (aba antiga, ou o item virou curso) fica o gravado, enquanto valer
  const sentBuild = !isCourse && fd.has("build") && kind !== "service" ? readJson(fd.get("build")) : undefined;
  if (fd.get("build") && sentBuild !== undefined && !parseBuild(sentBuild)) return { ok: false, message: "Não deu para ler quantos vêm no item. Recarregue a página e tente de novo." };
  /** com as opções finais: vale a mesma regra da venda. O que a loja mandou e não vale é recusado; o antigo sai calado */
  const setBuild = (now: { build: unknown; measure: unknown; comboItems: unknown } | null) => {
    const wanted = sentBuild === undefined ? parseBuild(now?.build) : parseBuild(sentBuild);
    const item = { ...data, measure: null, comboItems: null, ...(now ? { measure: now.measure, comboItems: now.comboItems } : {}), ...(charge ? { measure: charge.measure ?? null } : {}), ...(extra.comboItems ? { comboItems: extra.comboItems } : {}), course: isCourse ? {} : null };
    const why = wanted && whyNoBuild(item, kind);
    if (why && sentBuild !== undefined) throw new Refused(`O cliente não pode montar cada um neste item. ${why}`);
    if (sentBuild !== undefined || (now?.build != null && why)) Object.assign(data, { build: wanted && !why ? wanted : Prisma.DbNull });
  };

  // roupa e serviço: as outras fotos. Sem o campo na tela (aba antiga) ficam as gravadas
  const setPhotos = (now: unknown) => {
    if (!hasExtraPhotos(kind)) return;
    const r = savedPhotos({ sent: readJson(fd.get("photos")) ?? undefined, opened: readJson(fd.get("photosBefore")) ?? undefined, now, main: v.imageUrl });
    if (!r) throw new Refused("Este item mudou em outro aparelho ou aba depois que você abriu esta tela: fotos. Nada foi salvo. Recarregue a página e troque as fotos de novo.");
    Object.assign(data, { imageUrl: r.main, photos: r.photos });
  };

  let saved = id;
  // o grupo da loja pode mudar enquanto este item é salvo: a loja fica travada e o conteúdo dele é lido de novo aqui
  const opened = readJson(fd.get("linksBefore"));
  const readAgain = async (tx: Prisma.TransactionClient, current: unknown) => {
    if (isCourse) return;
    // ligado em outro aparelho com esta tela aberta: ela não mostrava o grupo, então ninguém pediu para tirar
    const now = parseOptionGroups(current);
    const later = Array.isArray(opened) ? now.filter((g) => g.lib && !opened.includes(g.lib) && !options.some((o) => o.lib === g.lib || o.id === g.id)) : [];
    // e o contrário: tirado deste item em outro aparelho, a tela ainda manda o que tinha quando abriu
    const kept = Array.isArray(opened) ? options.filter((o) => !o.lib || !opened.includes(o.lib) || now.some((g) => g.lib === o.lib || g.id === o.lib)) : options;
    const read = await finalItemOptions(tx, store.id, [...kept, ...later], share, current, any);
    if (read.error) throw new AddonError(read.error);
    data.options = read.options;
  };
  try {
    if (before) {
      const found = await db.$transaction(async (tx) => {
        await lockStore(tx, store.id);
        // roupa: o que chegou é a diferença para o que há agora, e um pedido no meio entraria na conta
        const was = kind === "fashion" && (await lockPieces(tx, [id], store.id)).length ? await heldOf(tx, id) : null;
        // de novo: entre a primeira leitura e aqui um pedido pode ter baixado o estoque
        const product = await tx.product.findFirst({ where: { id, storeId: store.id } });
        if (!product) return false;
        // virou outra coisa: quem está matriculado ficaria sem o curso
        if (courseField && !isCourse && product.course != null) {
          const n = await liveEnrollments(tx, store.id, id);
          if (n) throw new Refused(enrolledText(n, "mudar o jeito de cobrar"));
        }
        // de turmas para horário livre: as turmas e a fila sumiriam do painel com gente dentro
        if (courseField?.course?.format === "FLEX" && parseCourse(product.course)?.format === "CLASS") {
          const n = await liveEnrollments(tx, store.id, id);
          if (n) throw new Refused(enrolledText(n, "trocar turmas por horário livre"));
        }
        await readAgain(tx, product.options);
        setBuild(product);
        // mudou em outro aparelho com esta tela aberta: salvar devolveria o preço antigo
        const elsewhere = elsewhereText("product", fd.get("opened"), product, data);
        if (elsewhere) throw new Refused(elsewhere);
        setPhotos(product.photos);
        // estoque igual ao de quando abriu o formulário: não regrava (pedidos que baixaram o
        // estoque nesse meio-tempo não voltam). Só o número digitado de novo substitui.
        const untouched = !svc.clearStock && !isCourse && !byAmount && !v.leadTimeDays && String(fd.get("stockBefore") ?? "") === String(v.stock ?? "");
        // a ordem é arrumada em "Organizar cardápio": editar o produto não mexe nela. Só quando ele
        // troca de seção vai para o fim (senão cairia num ponto qualquer da seção nova)
        if (sectionOf(product) === sectionOf(data)) data.sortOrder = product.sortOrder;
        else {
          const max = await tx.product.aggregate({ where: { storeId: store.id }, _max: { sortOrder: true } });
          data.sortOrder = (max._max.sortOrder ?? -1) + 1;
        }
        const choice = { chosen: checked(fd, "available"), opened: fd.has("availableBefore") ? checked(fd, "availableBefore") : null };
        const plan = await gridPlan(tx, id, grid, canGrid(product), data.options, product.options);
        if (plan.marks && (await inOtherCombo(store.id, id, tx))) {
          if (plan.counts) throw new Refused(IN_COMBO);
          // só abriu e salvou: marcar o tamanho tiraria de venda o combo que leva esta peça
          data.options = plainAxes(data.options);
        }
        if (plan.counts) {
          const { stock: _stock, available: _available, ...rest } = data;
          void _stock;
          void _available;
          await tx.product.update({ where: { id: product.id }, data: rest });
          await saveGrid(tx, id, plan.variants!, grid, choice, product);
          if (was) await noteChange(tx, store.id, id, was);
          return true;
        }
        if (plan.had) await setVariants(tx, id, null);
        if (untouched) {
          const { stock: _stock, ...rest } = data;
          void _stock;
          await tx.product.update({ where: { id: product.id }, data: { ...rest, available: availableNow(choice, product) } });
        } else await tx.product.update({ where: { id: product.id }, data: { ...data, available: availableNow(choice, product, data) } });
        if (was) await noteChange(tx, store.id, id, was);
        return true;
      }, STORE_TX);
      if (!found) return { ok: false, message: "Produto não encontrado." };
    } else {
      const limits = await getStoreLimits(store.id);
      // contagem e criação na mesma transação, com a loja travada: dois envios ao mesmo
      // tempo (ou duas abas) não passam do limite do plano
      const created = await db.$transaction(async (tx) => {
        await lockStore(tx, store.id);
        if (limits.maxProducts != null && (await tx.product.count({ where: { storeId: store.id } })) >= limits.maxProducts)
          return null;
        await readAgain(tx, null);
        setBuild(null);
        setPhotos([]);
        // produto novo entra no fim do cardápio (a loja está travada: dois cadastros não pegam o mesmo número)
        const max = await tx.product.aggregate({ where: { storeId: store.id }, _max: { sortOrder: true } });
        const plan = await gridPlan(tx, "", grid, canGrid(null), data.options);
        const made = await tx.product.create({ data: { ...data, ...(plan.counts ? { stock: null } : {}), sortOrder: (max._max.sortOrder ?? -1) + 1, storeId: store.id }, select: { id: true } });
        if (plan.counts) await saveGrid(tx, made.id, plan.variants!, grid, { chosen: checked(fd, "available"), opened: null }, null);
        return made;
      }, STORE_TX);
      if (!created)
        return { ok: false, message: productLimitMessage(limits.maxProducts, await isAndroidApp()) };
      saved = created.id;
    }
  } catch (e) {
    if (e instanceof AddonError) return wrongOptions(e.message);
    if (e instanceof Refused) return { ok: false, message: e.message };
    if (isTooBusy(e)) return { ok: false, message: STORE_BUSY };
    throw e;
  }
  revalidate(store.slug);
  // voltou à venda (estoque novo ou "À venda" marcado): avisa quem pediu "Avise-me"
  if (id) alertBackInStockLater([id]);
  // conferente: "salvar assim mesmo" não avisa de novo; o que deixou dúvida é avaliado depois da resposta
  if (saved && !isCourse && !isMonthly) await afterItemSaved(store, saved, fd.get("itemCheck") === "keep");
  // "colocando fotos": segue para o próximo produto sem foto, na ordem do cardápio
  if (id && fd.get("proximo") === "semfoto") {
    const list = await db.product.findMany({
      where: { storeId: store.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: { id: true, imageUrl: true },
    });
    const next = nextWithoutPhoto(list, id);
    // "Foto salva" só quando salvou com foto (pular um produto também segue para o próximo)
    const note = v.imageUrl ? "&salvo=foto" : "";
    redirect(next ? `/painel/produtos/${next}?proximo=semfoto${note}` : `/painel/produtos?salvo=${v.imageUrl ? "fotos" : "editado"}`);
  }
  // curso sem turma não recebe matrícula: salvar leva para criar a primeira
  if (saved && courseField?.course?.format === "CLASS" && !(await db.courseClass.count({ where: { productId: saved } }))) redirect(`/painel/produtos/${saved}?turmas=nova&salvo=curso`);
  // "Salvar e ver na loja": abre o item como o cliente vê (loja fora do ar não tem página)
  const shop = fd.get("ver") === "loja" && saved ? publicStoreHref(store) : null;
  redirect(shop ? `${shop}?produto=${saved}` : `/painel/produtos?salvo=${id ? "editado" : "novo"}`);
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
    await saveMenuOrderFor(store.id, ids, edits, storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "fashion");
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
  if (isReward(store, product.id))
    return { ok: false, message: "Este produto é o prêmio do cartão fidelidade. Escolha outro prêmio antes." };
  try {
    await db.$transaction(async (tx) => {
      // travada: uma matrícula não entra entre a conta e a exclusão
      await lockStore(tx, store.id);
      const n = await liveEnrollments(tx, store.id, product.id);
      if (n) throw new Refused(enrolledText(n, "excluir"));
      // sem ele o combo sairia de venda calado. Loja de serviço não vende combo: uma lista antiga não prende o item
      const kind = storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices });
      if (kind !== "service" && (await inOtherCombo(store.id, product.id, tx))) throw new Refused("Este produto faz parte de um combo. Tire ele do combo antes de excluir.");
      await tx.product.deleteMany({ where: { id: product.id, storeId: store.id } });
    }, STORE_TX);
  } catch (e) {
    if (e instanceof Refused) return { ok: false, message: e.message };
    if (isTooBusy(e)) return { ok: false, message: STORE_BUSY };
    throw e;
  }
  revalidate(store.slug);
  redirect("/painel/produtos?salvo=removido");
}

export type ImportState = {
  ok: boolean;
  message: string;
  created?: number;
  updated?: number;
  /** só do cadastro por foto. ASK: responda cada grupo de `ask` (into) e mande de novo; CONFIRM: a mensagem é uma pergunta, mande de novo com `sure`; CHANGED: recarregue os grupos da loja */
  code?: "ASK" | "CONFIRM" | "CHANGED";
  ask?: GroupQuestion[];
} | null;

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
  const saved = await saveImportRows(store.id, rows, limits.maxProducts);
  revalidate(store.slug);
  return { ok: true, created: saved.created, updated: saved.updated, message: importText(saved, limits.maxProducts) };
}

/**
 * Salva a lista que o lojista conferiu no cadastro por foto: produtos, grupos de adicionais e ligações juntos, ou nada.
 * O servidor confere tudo de novo. `addons` vem de photoAddons (product-photo/client.ts).
 */
export async function importPhotoProducts(rows: PhotoRow[], addons?: PhotoAddons): Promise<ImportState> {
  const { store } = await requireMerchant();
  const groups = validatePhotoAddons(addons);
  if (!groups.ok) return { ok: false, message: groups.message };
  const kind = storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices });
  // foto só com a lista de adicionais: não há produto para salvar, e tudo bem
  const only = groups.value.groups.length > 0 && Array.isArray(rows) && !rows.length;
  const checked = only ? { ok: true as const, rows: [] } : validatePhotoRows(rows, importSection(kind), { serves: servesPeople(store.category?.slug ?? ""), lead: kind !== "service" });
  if (!checked.ok) return { ok: false, message: checked.message };
  const limits = await getStoreLimits(store.id);
  try {
    const saved = await savePhotoImport(store.id, checked.rows, groups.value, limits.maxProducts);
    revalidate(store.slug);
    addonsChanged(store.slug, saved.back);
    const { created, updated } = saved;
    return { ok: true, created, updated, message: [importText({ ...saved, groups: saved.groups.map((g) => g.name) }, limits.maxProducts), photoNotes(saved)].filter(Boolean).join(" ") };
  } catch (e) {
    if (e instanceof AskGroups) return { ok: false, code: "ASK", message: e.message, ask: e.ask };
    if (e instanceof AddonError) return { ok: false, message: e.message, ...(e.extra.code ? { code: e.extra.code } : {}) };
    throw e;
  }
}
