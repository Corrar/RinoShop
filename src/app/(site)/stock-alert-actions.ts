"use server";

import { z } from "zod";
import { pushSubscriptionSchema } from "@/lib/push-endpoint";
import { pushPublicKey } from "@/lib/push";
import { isWatchingProduct, unwatchProduct, watchProduct } from "@/lib/stock-alert";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const productId = z.string().min(1).max(40);
const endpoint = z.string().min(1).max(1000);

/** Chave pública do push: o aparelho só pede quando a pessoa toca em "Avise-me" */
export async function stockAlertKey(): Promise<string | null> {
  return pushPublicKey();
}

/**
 * "Avise-me quando voltar": guarda só o aparelho e o produto (sem conta, sem nome).
 * O aviso vai uma vez, quando o produto volta à venda, e a espera some.
 */
export async function watchStockAlert(raw: unknown): Promise<{ ok: boolean; message: string }> {
  const p = z.object({ sub: pushSubscriptionSchema, productId }).safeParse(raw);
  if (!p.success) return { ok: false, message: "Não deu para ativar o aviso agora." };
  const limit = await rateLimit(`stock-alert:${await clientIp()}`, 30, 600);
  if (!limit.ok) return { ok: false, message: "Muitas tentativas. Espere alguns minutos e tente de novo." };
  const { sub } = p.data;
  const r = await watchProduct({ endpoint: sub.endpoint, ...sub.keys }, p.data.productId);
  if (r === "available") return { ok: false, message: "Esse produto já voltou! Atualize a página para pedir." };
  if (r === "missing") return { ok: false, message: "Esse produto não está mais na loja." };
  return { ok: true, message: "Pronto! Avisamos neste celular quando ele voltar." };
}

export async function unwatchStockAlert(raw: unknown): Promise<{ ok: boolean }> {
  const p = z.object({ endpoint, productId }).safeParse(raw);
  if (!p.success) return { ok: false };
  const limit = await rateLimit(`stock-alert:${await clientIp()}`, 30, 600);
  if (!limit.ok) return { ok: false };
  await unwatchProduct(p.data.endpoint, p.data.productId);
  return { ok: true };
}

export async function amIWatchingStock(raw: unknown): Promise<boolean> {
  const p = z.object({ endpoint, productId }).safeParse(raw);
  if (!p.success) return false;
  return isWatchingProduct(p.data.endpoint, p.data.productId);
}
