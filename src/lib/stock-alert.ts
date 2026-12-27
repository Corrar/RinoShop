import "server-only";
import { after } from "next/server";
import { db } from "./db";
import { shortGroups } from "./addons";
import { parseOptionGroups } from "./cart";
import { deliverPush } from "./push";
import { isDiscreetStore } from "./cart-reminder-rules";
import { STOCK_ALERT_MAX_AGE_MS, STOCK_ALERTS_PER_DEVICE, stockAlertPush } from "./stock-alert-rules";

/** aviso de rotina: vale até o fim do dia, sem acordar ninguém */
const DELIVERY = { ttl: 12 * 3600, urgency: "normal" as const };
const activeStore = { status: "ACTIVE" as const, deletedAt: null };

/** escolha obrigatória em que tudo acabou: o item aparece esgotado mesmo com "À venda" ligado */
const lacksChoice = (p: { options: unknown }) => shortGroups(parseOptionGroups(p.options)).length > 0;

type Sub = { endpoint: string; p256dh: string; auth: string };
export type WatchResult = "watching" | "available" | "missing";

/**
 * Este aparelho quer saber quando o produto voltar. Só vale para produto esgotado de loja
 * ativa; o mesmo aparelho espera no máximo STOCK_ALERTS_PER_DEVICE produtos (o mais antigo sai).
 */
export async function watchProduct(sub: Sub, productId: string): Promise<WatchResult> {
  const product = await db.product.findFirst({
    where: { id: productId, store: activeStore },
    select: { id: true, available: true, options: true },
  });
  if (!product) return "missing";
  if (product.available && !lacksChoice(product)) return "available";
  await db.stockAlert.upsert({
    where: { productId_endpoint: { productId, endpoint: sub.endpoint } },
    update: { p256dh: sub.p256dh, auth: sub.auth },
    create: { productId, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
  });
  const extra = await db.stockAlert.findMany({
    where: { endpoint: sub.endpoint },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: STOCK_ALERTS_PER_DEVICE,
    select: { id: true },
  });
  if (extra.length) await db.stockAlert.deleteMany({ where: { id: { in: extra.map((e) => e.id) } } });
  return "watching";
}

export async function unwatchProduct(endpoint: string, productId: string) {
  await db.stockAlert.deleteMany({ where: { endpoint, productId } });
}

export async function isWatchingProduct(endpoint: string, productId: string): Promise<boolean> {
  return (await db.stockAlert.count({ where: { endpoint, productId } })) > 0;
}

/**
 * Avisa os aparelhos que esperavam produtos que voltaram à venda. Cada espera é apagada antes
 * do envio (só quem conseguiu apagar envia: duas rodadas juntas não avisam duas vezes) e
 * recriada se o serviço de push falhou por outro motivo que não o aparelho ter cancelado.
 * `productIds` limita aos produtos dados (o lojista acabou de reabrir); sem ele, varre tudo
 * (rotina diária: pega o que voltou por cancelamento de pedido). `endpoints` serve aos testes.
 */
export async function sendBackInStockAlerts({
  productIds,
  now = new Date(),
  budgetMs = Number.POSITIVE_INFINITY,
  endpoints,
}: { productIds?: string[]; now?: Date; budgetMs?: number; endpoints?: string[] } = {}) {
  const started = Date.now();
  const scope = {
    ...(endpoints ? { endpoint: { in: endpoints } } : {}),
    ...(productIds ? { productId: { in: productIds } } : {}),
  };
  const result = { sent: 0, failed: 0, removed: 0, pruned: 0, remaining: 0 };

  const pruned = await db.stockAlert.deleteMany({ where: { ...scope, createdAt: { lt: new Date(now.getTime() - STOCK_ALERT_MAX_AGE_MS) } } });
  result.pruned = pruned.count;

  const rows = await db.stockAlert.findMany({
    where: { ...scope, product: { available: true, store: activeStore } },
    select: {
      id: true,
      productId: true,
      endpoint: true,
      p256dh: true,
      auth: true,
      createdAt: true,
      product: {
        select: {
          name: true,
          options: true,
          store: {
            select: {
              name: true,
              slug: true,
              serviceKind: true,
              category: { select: { slug: true } },
              extraCategory: { select: { slug: true } },
            },
          },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  for (const [i, r] of rows.entries()) {
    if (Date.now() - started > budgetMs) {
      result.remaining = rows.length - i;
      break;
    }
    if (lacksChoice(r.product)) continue;
    const claimed = await db.stockAlert.deleteMany({ where: { id: r.id } });
    if (!claimed.count) continue;
    const store = r.product.store;
    const payload = stockAlertPush({
      productId: r.productId,
      productName: r.product.name,
      storeName: store.name,
      storeSlug: store.slug,
      discreet: isDiscreetStore({
        categorySlug: store.category.slug,
        extraCategorySlug: store.extraCategory?.slug ?? null,
        serviceKind: store.serviceKind,
      }),
    });
    const restore = () =>
      db.stockAlert
        .create({ data: { id: r.id, productId: r.productId, endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth, createdAt: r.createdAt } })
        .catch(() => {});
    try {
      const { sent, dead } = await deliverPush([r], payload, DELIVERY);
      if (sent) result.sent++;
      else if (dead.length) {
        result.removed++;
        // o aparelho cancelou: as outras esperas dele também não chegam mais
        await db.stockAlert.deleteMany({ where: { endpoint: r.endpoint } });
      } else {
        result.failed++;
        await restore();
      }
    } catch (e) {
      console.error("[volta] aviso", e);
      result.failed++;
      await restore();
    }
  }
  return result;
}

/**
 * Depois da resposta: avisa quem esperava estes produtos, se algum voltou à venda. Fora de um
 * pedido do Next (teste, script) roda na hora. Nunca derruba quem chamou.
 */
export function alertBackInStockLater(productIds: string[]) {
  const ids = [...new Set(productIds)].filter(Boolean);
  if (!ids.length) return;
  const task = () =>
    sendBackInStockAlerts({ productIds: ids, budgetMs: 20_000 }).then(
      () => {},
      (e) => console.error("[volta] aviso", e),
    );
  try {
    after(task);
  } catch {
    void task();
  }
}
