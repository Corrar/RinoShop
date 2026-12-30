"use server";

import { Prisma } from "@prisma/client";
import { STORE_BUSY, STORE_TX } from "@/lib/addons-server";
import { isAndroidApp } from "@/lib/app-mode-server";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { chargeTrade } from "@/lib/charge-mode";
import { db } from "@/lib/db";
import { itemDigest } from "@/lib/item-check/digest";
import { OK, draftOf } from "@/lib/item-check/types";
import { isTooBusy } from "@/lib/lock-retry";
import { productLimitMessage } from "@/lib/plan-rules";
import { importSection } from "@/lib/product-import";
import { lockStore } from "@/lib/product-import-save";
import { revalidatePath } from "@/lib/public-cache";
import { isServiceStore } from "@/lib/ready-items";
import { cleanServiceKind, type ServiceKind } from "@/lib/service-kinds";
import { MAX_GUIDE_ITEMS } from "@/lib/store-guide/limits";
import { pickProduct, readPick } from "@/lib/store-guide/pick";
import { pieceGrid } from "@/lib/store-guide/pieces";
import type { GuideSave, GuideSaved } from "@/lib/store-guide/types";
import { isPharmacy } from "@/lib/store-guide/words";
import { normalize } from "@/lib/utils";
import { totalOf } from "@/lib/variants";
import { storeKindOf } from "@/lib/verticals";

const UNREADABLE = "Não deu para ler este item. Volte e peça a sugestão de novo.";
const NEEDS_SERVICE = "Para cobrar por hora ou diária, marque “Ligar atendimento de serviço”.";
const key = (name: string) => normalize(name) || name;

/**
 * "Colocar na loja" do Assistente: grava os itens marcados, com o que a pessoa completou na tela. Do navegador só valem
 * o conserto e as respostas, refeitos aqui com as regras do cadastro. O que já existe com o mesmo nome fica como está e
 * volta em `skipped`: tocar duas vezes (ou em duas abas) não repete item.
 * `asService`: a pessoa marcou "ligar atendimento de serviço" na própria tela; sem isso a loja não muda.
 */
export async function addGuideItems(input: GuideSave): Promise<GuideSaved> {
  const { store } = await requireMerchant();
  const picks: unknown[] = Array.isArray(input?.picks) ? input.picks : [];
  if (!picks.length) return { ok: false, message: "Marque pelo menos um item." };
  if (picks.length > MAX_GUIDE_ITEMS) return { ok: false, message: "São itens demais de uma vez. Coloque em partes." };

  const about = { ...store, categorySlug: store.category.slug };
  const turnOn = isServiceStore(about) ? null : cleanServiceKind(input.asService);
  // ligando agora, vale o ramo que a pessoa viu na tela: os itens foram montados nele
  const next = turnOn ? { ...about, offersServices: true, serviceKind: turnOn } : about;
  const trade = chargeTrade(next);
  const service = isServiceStore(next);
  const pharmacy = isPharmacy(store.category.slug);

  const errors: Record<number, Record<string, string>> = {};
  const wanted = picks.flatMap((raw, i) => {
    const pick = readPick(raw, trade);
    const made = pick ? pickProduct(pick, trade, { pharmacy }) : { ok: false as const, errors: { name: !service && readPick(raw, "other") ? NEEDS_SERVICE : UNREADABLE } };
    if (made.ok) return [made.data];
    errors[i] = made.errors;
    return [];
  });
  const wrong = Object.values(errors);
  if (wrong.length) {
    const first = Object.values(wrong[0])[0] ?? UNREADABLE;
    return { ok: false, message: wrong.length > 1 ? `${first} Confira também os outros itens destacados.` : first, errors };
  }

  const limits = await getStoreLimits(store.id);
  const inApp = await isAndroidApp();
  let result: { added: number; skipped: string[] } | string;
  try {
    // leitura dos nomes, limite e gravação com a loja travada: o segundo toque já encontra os itens
    result = await db.$transaction(async (tx) => {
      await lockStore(tx, store.id);
      const existing = await tx.product.findMany({ where: { storeId: store.id }, select: { name: true, section: true, sortOrder: true } });
      const have = new Set(existing.map((p) => key(p.name)));
      const skipped: string[] = [];
      const fresh = wanted.filter((p) => {
        if (!have.has(key(p.name))) return have.add(key(p.name));
        skipped.push(p.name);
        return false;
      });
      const room = limits.maxProducts == null ? Infinity : Math.max(0, limits.maxProducts - existing.length);
      if (fresh.length > room)
        return room === 0
          ? productLimitMessage(limits.maxProducts, inApp)
          : `${room === 1 ? "Cabe só mais 1" : `Cabem só mais ${room}`} no seu plano. Desmarque ${fresh.length - room} para continuar.`;
      // "bolos" entra na seção "Bolos" que a loja já tem, em vez de abrir outra
      const sections = new Map(existing.map((p) => [key(p.section), p.section]));
      const last = existing.reduce((m, p) => Math.max(m, p.sortOrder), -1);
      // roupa com tamanho: 1 unidade de cada, com a soma gravada junto (a peça acabou de nascer, ninguém mais mexe nela)
      const grids = fresh.map((p) => pieceGrid(next, { ...p, leadTimeDays: service ? null : p.leadTimeDays }));
      if (fresh.length) {
        const made = await tx.product.createManyAndReturn({
          data: fresh.map((p, i) => {
            const section = p.section || importSection(storeKindOf(next));
            return {
              storeId: store.id,
              name: p.name,
              description: p.description,
              section: sections.get(key(section)) ?? section,
              price: p.price,
              priceType: p.priceType,
              measure: p.measure ?? Prisma.DbNull,
              options: grids[i]?.options ?? p.options,
              ...(grids[i] ? { stock: totalOf(grids[i].variants) } : {}),
              // vem mais de um e o cliente monta cada um
              build: p.build ?? Prisma.DbNull,
              monthly: p.monthly ?? Prisma.DbNull,
              questions: p.questions,
              durationMin: p.durationMin,
              returnDays: service ? p.returnDays : null,
              // serviço não tem prazo de encomenda, como no cadastro
              leadTimeDays: service ? null : p.leadTimeDays,
              sortOrder: last + 1 + i,
            };
          }),
        });
        const byOrder = new Map(made.map((p) => [p.sortOrder, p.id]));
        const pieces = grids.flatMap((g, i) => (g?.variants ?? []).map((v) => ({ productId: byOrder.get(last + 1 + i)!, sizeId: v.s, colorId: v.c, qty: v.q })));
        if (pieces.length) await tx.productVariant.createMany({ data: pieces });
        // a loja acabou de montar com o Assistente: a IA do conferente não precisa olhar de novo este conteúdo
        await tx.itemCheck.createMany({ data: made.map((p) => ({ productId: p.id, digest: itemDigest(draftOf(p, trade)), verdict: OK })) });
      }
      if (turnOn) await tx.store.update({ where: { id: store.id }, data: { offersServices: true, serviceKind: turnOn } });
      return { added: fresh.length, skipped };
    }, STORE_TX);
  } catch (e) {
    if (isTooBusy(e)) return { ok: false, message: STORE_BUSY };
    throw e;
  }
  if (typeof result === "string") return { ok: false, message: result };

  // a chave muda o menu do painel inteiro
  if (turnOn) revalidatePath("/painel", "layout");
  revalidatePath("/painel/produtos");
  revalidatePath("/painel/produtos/adicionais");
  revalidatePath("/painel");
  revalidatePath(`/loja/${store.slug}`);
  return { ok: true, ...result };
}

/**
 * "Ligar atendimento de serviço" sem item para gravar: curso e agenda só abrem depois disso. Só com o toque da pessoa,
 * no ramo que ela viu na tela; loja que já atende assim fica como está.
 */
export async function turnOnGuideService(kind: ServiceKind): Promise<{ ok: true } | { ok: false; message: string }> {
  const { store } = await requireMerchant();
  if (isServiceStore({ ...store, categorySlug: store.category.slug })) return { ok: true };
  const serviceKind = cleanServiceKind(kind);
  if (!serviceKind) return { ok: false, message: "Não deu para ligar agora. Volte e peça a sugestão de novo." };
  await db.store.update({ where: { id: store.id }, data: { offersServices: true, serviceKind } });
  // muda o menu do painel inteiro
  revalidatePath("/painel", "layout");
  revalidatePath(`/loja/${store.slug}`);
  return { ok: true };
}
