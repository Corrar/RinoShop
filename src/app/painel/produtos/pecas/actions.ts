"use server";

import { createHash } from "node:crypto";
import { STORE_BUSY, STORE_TX } from "@/lib/addons-server";
import { isAndroidApp } from "@/lib/app-mode-server";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { parseOptionGroups, type OptionGroup } from "@/lib/cart";
import { db } from "@/lib/db";
import { MAX_MONEY_CENTS, money } from "@/lib/format";
import { isOwnImage } from "@/lib/images";
import { isTooBusy } from "@/lib/lock-retry";
import { cleanPhotos, type PiecePhoto } from "@/lib/piece-photos";
import { productLimitMessage } from "@/lib/plan-rules";
import { refreshProductPages } from "@/lib/product-availability";
import { importSection } from "@/lib/product-import";
import { lockStore } from "@/lib/product-import-save";
import { normalize } from "@/lib/utils";
import { axisGroup, cleanVariants, isFashion, MAX_VARIANT_QTY, qtyOf, totalOf, variantAxes, type Variant } from "@/lib/variants";
import { loadVariants, setVariants } from "@/lib/variants-server";
import { MAX_PIECES, type PieceInput, type PublishResult } from "./input";

const KEY = /^[a-z0-9]{20,40}$/;
/** até quando uma peça que já entrou aceita a correção de um envio repetido (a resposta do primeiro se perdeu) */
const FIX_MS = 60 * 60 * 1000;

/** A mesma chave na mesma loja dá sempre o mesmo produto: é isso que impede a peça repetida */
const productId = (storeId: string, key: string) => `c${createHash("sha256").update(`${storeId}:${key}`).digest("hex").slice(0, 24)}`;
const line = (v: unknown) => (typeof v === "string" ? v.replace(/\p{Surrogate}|\0/gu, "").replace(/\s+/g, " ").trim() : "");

type Ready = { id: string; key: string; name: string; section: string; price: number; promoPrice: number | null; imageUrl: string; photos: PiecePhoto[]; options: OptionGroup[]; variants: Variant[]; stock: number | null };

/** Cor que a peça não tem sai da foto; a foto fica */
function photosOf(raw: unknown, main: string | null, options: unknown): PiecePhoto[] {
  const colors = new Set(variantAxes(options).color?.choices.map((c) => c.id));
  return cleanPhotos(raw, main).map(({ url, c }) => (c && colors.has(c) ? { url, c } : { url }));
}
const samePhotos = (a: readonly PiecePhoto[], b: readonly PiecePhoto[]) => a.length === b.length && a.every((p, i) => p.url === b[i].url && p.c === b[i].c);

/** A peça conferida, ou o que falta nela */
function readPiece(storeId: string, o: PieceInput): Ready | string {
  const name = line(o.name);
  if (name.length < 2) return "Escreva o nome da peça.";
  if (name.length > 80) return "Use no máximo 80 letras no nome.";
  const { price, promo } = o;
  if (!Number.isInteger(price) || price <= 0) return "Coloque o preço.";
  if (price > MAX_MONEY_CENTS) return `O preço passa de ${money(MAX_MONEY_CENTS)}.`;
  if (promo != null && !(Number.isInteger(promo) && promo > 0 && promo < price)) return "A promoção precisa ser menor que o preço.";
  if (typeof o.imageUrl !== "string" || !isOwnImage(o.imageUrl)) return "Envie a foto de novo.";
  const groups = [axisGroup("size", Array.isArray(o.sizes) ? o.sizes.flatMap((s) => s ?? []) : []), axisGroup("color", Array.isArray(o.colors) ? o.colors.flatMap((s) => s ?? []) : [])];
  const options = parseOptionGroups(groups.filter((g) => g.choices.length));
  const variants = cleanVariants(o.variants, options);
  const base = { id: productId(storeId, o.key), key: o.key, name, section: line(o.section).slice(0, 40), price, promoPrice: promo ?? null, imageUrl: o.imageUrl, photos: photosOf(o.photos, o.imageUrl, options), options };
  if (options.length) return totalOf(variants) > 0 ? { ...base, variants, stock: null } : "Coloque a quantidade de pelo menos um tamanho.";
  if (!Number.isInteger(o.stock) || o.stock! < 1 || o.stock! > MAX_VARIANT_QTY) return "Escolha o tamanho.";
  return { ...base, variants, stock: o.stock };
}

/** Tem as mesmas unidades de cada tamanho e cor? */
const sameUnits = (p: Ready, stock: number | null, now: readonly Variant[]) =>
  p.stock !== null ? stock === p.stock && !now.length : totalOf(p.variants) === totalOf(now) && p.variants.every((v) => qtyOf(now, v) === v.q);

/** Põe na loja as peças completas da tela "Novas peças". Pode ser chamada de novo com as mesmas peças: nenhuma repete */
export async function publishPieces(input: PieceInput[]): Promise<PublishResult> {
  const { store } = await requireMerchant();
  if (!isFashion(store)) return { saved: [], message: "Esta tela é só para lojas de roupa e calçado." };
  const sent = Array.isArray(input) ? input : [];
  if (!sent.length || sent.length > MAX_PIECES || sent.some((p) => !p || typeof p.key !== "string" || !KEY.test(p.key)))
    return { saved: [], message: sent.length > MAX_PIECES ? `Publique até ${MAX_PIECES} peças por vez.` : "Não consegui ler as peças. Atualize a página e tente de novo." };

  const refused: { key: string; message: string }[] = [];
  const wanted = new Map<string, Ready>();
  for (const p of sent) {
    const r = readPiece(store.id, p);
    if (typeof r === "string") refused.push({ key: p.key, message: r });
    else wanted.set(r.key, r);
  }
  const no = refused.length ? { refused } : {};
  if (!wanted.size) return { saved: [], ...no };

  const [{ maxProducts }, inApp] = await Promise.all([getStoreLimits(store.id), isAndroidApp()]);
  let done: { saved: string[]; out: number; check: string[] };
  try {
    // o segundo toque espera aqui e já encontra as peças do primeiro
    done = await db.$transaction(async (tx) => {
      await lockStore(tx, store.id);
      const existing = await tx.product.findMany({ where: { storeId: store.id }, select: { id: true, name: true, section: true, price: true, promoPrice: true, stock: true, sortOrder: true, createdAt: true } });
      const byId = new Map(existing.map((p) => [p.id, p]));
      // seção escrita de outro jeito ("vestidos") cai na que a loja já tem
      const sections = new Map(existing.flatMap((p) => (p.section?.trim() ? [[normalize(p.section), p.section] as const] : [])));
      const place = (s: string) => (s ? (sections.get(normalize(s)) ?? s) : importSection("fashion"));
      const all = [...wanted.values()].map((p) => ({ ...p, section: place(p.section) }));

      const again = all.filter((p) => byId.has(p.id));
      const units = await loadVariants(again.map((p) => p.id), tx);
      const looks = new Map((again.length ? await tx.product.findMany({ where: { id: { in: again.map((p) => p.id) } }, select: { id: true, imageUrl: true, photos: true, options: true } }) : []).map((p) => [p.id, p]));
      const check: string[] = [];
      for (const p of again) {
        const cur = byId.get(p.id)!;
        if (Date.now() - cur.createdAt.getTime() > FIX_MS) continue;
        if (!sameUnits(p, cur.stock, units.get(p.id) ?? [])) check.push(p.name);
        const look = looks.get(p.id)!;
        // as cores não mudam por aqui: a foto só leva a que a peça já tem na loja
        const photos = photosOf(p.photos, p.imageUrl, look.options);
        if (cur.name !== p.name || cur.section !== p.section || cur.price !== p.price || cur.promoPrice !== p.promoPrice || look.imageUrl !== p.imageUrl || !samePhotos(photos, cleanPhotos(look.photos, look.imageUrl)))
          await tx.product.update({ where: { id: p.id }, data: { name: p.name, section: p.section, price: p.price, promoPrice: p.promoPrice, imageUrl: p.imageUrl, photos } });
      }

      const fresh = all.filter((p) => !byId.has(p.id));
      const room = maxProducts == null ? fresh.length : Math.max(0, maxProducts - existing.length);
      const enter = fresh.slice(0, room);
      const last = existing.reduce((m, p) => Math.max(m, p.sortOrder), -1);
      if (enter.length)
        await tx.product.createMany({
          data: enter.map(({ key: _key, variants: _variants, ...p }, i) => (void [_key, _variants], { ...p, storeId: store.id, sortOrder: last + 1 + i })),
        });
      for (const p of enter) if (p.variants.length) await setVariants(tx, p.id, p.variants);
      const inside = new Set([...byId.keys(), ...enter.map((p) => p.id)]);
      return { saved: all.filter((p) => inside.has(p.id)).map((p) => p.key), out: fresh.length - enter.length, check };
    }, STORE_TX);
  } catch (e) {
    if (isTooBusy(e)) return { saved: [], message: STORE_BUSY, ...no };
    throw e;
  }
  if (done.saved.length) refreshProductPages(store.slug);
  const { check } = done;
  const look = check.length ? { check: check.length === 1 ? `“${check[0]}” já estava na loja. Confira as quantidades dela em Peças.` : `${check.length} peças já estavam na loja. Confira as quantidades delas em Peças.` } : {};
  return { saved: done.saved, ...no, ...look, ...(done.out ? { message: `${done.out === 1 ? "1 peça não coube" : `${done.out} peças não couberam`}. ${productLimitMessage(maxProducts, inApp)}` } : {}) };
}
