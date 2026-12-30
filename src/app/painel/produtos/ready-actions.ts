"use server";

import { requireMerchant } from "@/lib/auth";
import { isAndroidApp } from "@/lib/app-mode-server";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { MAX_MONEY_CENTS, money } from "@/lib/format";
import { productLimitMessage } from "@/lib/plan-rules";
import { importSection } from "@/lib/product-import";
import { lockStore } from "@/lib/product-import-save";
import { revalidatePath } from "@/lib/public-cache";
import { isServiceStore, readyKind, readyProduct, type ReadyProduct } from "@/lib/ready-items";
import { sameSection } from "@/lib/trade-fill";
import { normalize } from "@/lib/utils";
import { storeKindOf } from "@/lib/verticals";
import { READY_EXTRA_MAX, READY_ITEMS_MAX, type ReadyInput } from "./ready-input";

/** Item que a pessoa escreveu ("Outro serviço que não está na lista"): nome e preço fechado */
function readExtra(raw: unknown, section: string): ReadyProduct | string {
  const o = (raw ?? {}) as Record<string, unknown>;
  const name = typeof o.name === "string" ? o.name.replace(/\s+/g, " ").trim() : "";
  if (name.length < 2) return "Escreva o nome do item que você acrescentou.";
  if (name.length > 80) return "Use no máximo 80 letras no nome.";
  const { price } = o;
  if (typeof price !== "number" || !Number.isInteger(price) || price <= 0) return `Coloque o preço de ${name}.`;
  if (price > MAX_MONEY_CENTS) return `O preço de ${name} passa de ${money(MAX_MONEY_CENTS)}.`;
  return { name, section, durationMin: null, price, priceType: "FIXED", measure: null, options: [] };
}

/**
 * Coloca na loja os itens marcados na lista pronta, com os preços que a pessoa conferiu na tela. O que já
 * existe com o mesmo nome fica como está: tocar duas vezes (ou em duas abas) não repete item.
 * `turnOnServices`: a pessoa escolheu ligar "presta serviços" na própria tela; sem isso a chave não muda.
 */
export async function addReadyItems(input: ReadyInput): Promise<{ ok: boolean; message: string; added?: number }> {
  const { store } = await requireMerchant();
  const items = Array.isArray(input?.items) ? input.items : [];
  const extra = Array.isArray(input?.extra) ? input.extra : [];
  if (items.length + extra.length === 0) return { ok: false, message: "Marque pelo menos um item." };
  if (items.length > READY_ITEMS_MAX || extra.length > READY_EXTRA_MAX) return { ok: false, message: "São itens demais de uma vez. Coloque em partes." };

  const about = { ...store, categorySlug: store.category.slug };
  const service = (it: { menu?: unknown } | null) => it?.menu === "services";
  const turnOn = input.turnOnServices === true && !isServiceStore(about) && (items.some(service) || extra.some(service));
  const wanted: ReadyProduct[] = [];
  for (const it of items) {
    const p = readyProduct(about, service(it) ? "services" : "items", typeof it?.id === "string" ? it.id : "", it?.prices);
    if (p === "unknown") return { ok: false, message: "A lista mudou. Atualize a página e marque de novo." };
    if (p === "price") return { ok: false, message: "Falta o preço de um dos itens marcados." };
    wanted.push(p);
  }
  for (const it of extra) {
    const p = readExtra(it, service(it) ? "Serviços" : importSection(storeKindOf(about)));
    if (typeof p === "string") return { ok: false, message: p };
    wanted.push(p);
  }

  const limits = await getStoreLimits(store.id);
  const inApp = await isAndroidApp();
  // leitura dos nomes, limite e gravação com a loja travada: o segundo toque já encontra os itens
  const result = await db.$transaction(async (tx) => {
    await lockStore(tx, store.id);
    const existing = await tx.product.findMany({ where: { storeId: store.id }, select: { name: true, section: true, sortOrder: true } });
    const sections = existing.map((p) => p.section);
    const key = (name: string) => normalize(name) || name;
    const have = new Set(existing.map((p) => key(p.name)));
    const fresh = wanted.filter((p) => !have.has(key(p.name)) && have.add(key(p.name)));
    const room = limits.maxProducts == null ? Infinity : Math.max(0, limits.maxProducts - existing.length);
    if (fresh.length > room)
      return room === 0
        ? productLimitMessage(limits.maxProducts, inApp)
        : `Cabem só mais ${room} no seu plano. Desmarque ${fresh.length - room} para continuar.`;
    const last = existing.reduce((m, p) => Math.max(m, p.sortOrder), -1);
    if (fresh.length)
      await tx.product.createMany({
        data: fresh.map(({ measure, ...p }, i) => ({ ...p, section: sameSection(p.section, sections) ?? p.section, storeId: store.id, sortOrder: last + 1 + i, ...(measure ? { measure } : {}) })),
      });
    if (turnOn) await tx.store.update({ where: { id: store.id }, data: { offersServices: true, ...(store.serviceKind ? {} : { serviceKind: readyKind(about) }) } });
    return fresh.length;
  });
  if (typeof result === "string") return { ok: false, message: result };

  // a chave muda o menu do painel inteiro
  if (turnOn) revalidatePath("/painel", "layout");
  revalidatePath("/painel/produtos");
  revalidatePath("/painel");
  revalidatePath(`/loja/${store.slug}`);
  return {
    ok: true,
    added: result,
    message: result === 0 ? "Esses itens já estão na loja." : result === 1 ? "1 item colocado na loja." : `${result} itens colocados na loja.`,
  };
}
