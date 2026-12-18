import "server-only";
import { db } from "./db";
import { deliverPush } from "./push";
import {
  CART_COOLDOWN_MS,
  CART_MAX_IDLE_MS,
  CART_MIN_IDLE_MS,
  CART_PRUNE_MS,
  cartReminderPush,
  isDiscreetStore,
  reminderDue,
} from "./cart-reminder-rules";

/** aviso de rotina: o celular pode estar desligado de manhã; vale até o fim do dia */
const DELIVERY = { ttl: 12 * 3600, urgency: "normal" as const };
const activeStore = { status: "ACTIVE" as const, deletedAt: null };

type Sub = { endpoint: string; p256dh: string; auth: string };

/**
 * O aparelho contou como está a sacola. Com itens: grava (ou troca) o resumo deste aparelho,
 * só para loja ativa. Sem itens (esvaziou ou virou pedido): zera, sem criar registro novo.
 * Devolve false quando a loja não serve.
 */
export async function saveCartReminder(sub: Sub, storeId: string | null, items: number, now = new Date()): Promise<boolean> {
  if (!storeId || items <= 0) {
    await db.cartReminder.updateMany({ where: { endpoint: sub.endpoint }, data: { items: 0, cartAt: now } });
    return true;
  }
  const store = await db.store.findFirst({ where: { id: storeId, ...activeStore }, select: { id: true } });
  if (!store) return false;
  const data = { p256dh: sub.p256dh, auth: sub.auth, storeId, items, cartAt: now };
  await db.cartReminder.upsert({ where: { endpoint: sub.endpoint }, update: data, create: { endpoint: sub.endpoint, ...data } });
  return true;
}

/**
 * Rotina diária: lembra quem deixou a sacola parada de 12 a 72 horas, no máximo uma vez por
 * semana por aparelho. A marca `remindedAt` é gravada antes do envio, só se ninguém a mudou
 * (uma segunda rodada ao mesmo tempo não manda de novo), e desfeita se o serviço falhou.
 * Passado `budgetMs`, o resto fica para a próxima rodada (`remaining`).
 * `endpoints` restringe a consulta e a faxina aos aparelhos dados (testes).
 */
export async function sendCartReminders({
  now = new Date(),
  budgetMs = Number.POSITIVE_INFINITY,
  endpoints,
}: { now?: Date; budgetMs?: number; endpoints?: string[] } = {}) {
  const started = Date.now();
  const scope = endpoints ? { endpoint: { in: endpoints } } : {};
  const result = { sent: 0, failed: 0, removed: 0, pruned: 0, remaining: 0 };

  const pruned = await db.cartReminder.deleteMany({ where: { ...scope, cartAt: { lt: new Date(now.getTime() - CART_PRUNE_MS) } } });
  result.pruned = pruned.count;

  const rows = await db.cartReminder.findMany({
    where: {
      ...scope,
      items: { gt: 0 },
      cartAt: { gte: new Date(now.getTime() - CART_MAX_IDLE_MS), lte: new Date(now.getTime() - CART_MIN_IDLE_MS) },
      OR: [{ remindedAt: null }, { remindedAt: { lte: new Date(now.getTime() - CART_COOLDOWN_MS) } }],
      store: activeStore,
    },
    select: {
      id: true,
      endpoint: true,
      p256dh: true,
      auth: true,
      items: true,
      cartAt: true,
      remindedAt: true,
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
    orderBy: { cartAt: "asc" },
  });

  for (const [i, r] of rows.entries()) {
    if (Date.now() - started > budgetMs) {
      result.remaining = rows.length - i;
      break;
    }
    if (!reminderDue(r, now)) continue;
    // pega este aparelho para si: outra rodada que já marcou faz o count dar 0
    const claimed = await db.cartReminder.updateMany({ where: { id: r.id, remindedAt: r.remindedAt }, data: { remindedAt: now } });
    if (!claimed.count) continue;
    const payload = cartReminderPush({
      items: r.items,
      storeName: r.store.name,
      storeSlug: r.store.slug,
      discreet: isDiscreetStore({
        categorySlug: r.store.category.slug,
        extraCategorySlug: r.store.extraCategory?.slug ?? null,
        serviceKind: r.store.serviceKind,
      }),
    });
    try {
      const { sent, dead } = await deliverPush([r], payload, DELIVERY);
      if (sent) result.sent++;
      else if (dead.length) {
        result.removed++;
        await db.cartReminder.deleteMany({ where: { id: r.id } });
      } else {
        result.failed++;
        await db.cartReminder.updateMany({ where: { id: r.id, remindedAt: now }, data: { remindedAt: r.remindedAt } });
      }
    } catch (e) {
      console.error("[sacola] lembrete", e);
      result.failed++;
      await db.cartReminder.updateMany({ where: { id: r.id, remindedAt: now }, data: { remindedAt: r.remindedAt } }).catch(() => {});
    }
  }
  return result;
}
