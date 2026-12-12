import "server-only";
import webpush, { WebPushError } from "web-push";
import { db } from "./db";
import { orderNumber } from "./constants";
import { money } from "./format";
import { siteUrl } from "./site";

/**
 * Notificação push (Web Push) para o celular do lojista, mesmo com a tela bloqueada.
 * As chaves VAPID vêm de VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY ou, sem elas, são geradas
 * uma única vez e guardadas no banco: nada para configurar no deploy.
 */

type Keys = { publicKey: string; privateKey: string };
let cached: Keys | null = null;

async function vapidKeys(): Promise<Keys> {
  if (cached) return cached;
  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPub && envPriv) return (cached = { publicKey: envPub, privateKey: envPriv });

  const found = await db.appSecret.findUnique({ where: { id: "vapid" } });
  if (found) return (cached = JSON.parse(found.value) as Keys);
  const fresh = webpush.generateVAPIDKeys();
  // corrida entre duas instâncias: quem gravar primeiro vence, a outra lê a gravada
  const saved = await db.appSecret.upsert({
    where: { id: "vapid" },
    update: {},
    create: { id: "vapid", value: JSON.stringify(fresh) },
  });
  return (cached = JSON.parse(saved.value) as Keys);
}

/** Chave pública que o navegador usa para se inscrever */
export async function pushPublicKey(): Promise<string | null> {
  try {
    return (await vapidKeys()).publicKey;
  } catch (e) {
    console.error("push: chaves", e);
    return null;
  }
}

/** O serviço de push exige um contato https: ou mailto: (localhost em http não serve) */
function vapidSubject() {
  const explicit = process.env.VAPID_SUBJECT?.trim();
  if (explicit) return explicit;
  const site = siteUrl();
  if (site.startsWith("https://")) return site;
  const render = process.env.RENDER_EXTERNAL_URL?.trim();
  return render?.startsWith("https://") ? render : "https://pederino.onrender.com";
}

export type PushPayload = { title: string; body: string; url?: string; tag?: string };

/** Envia para todos os aparelhos do usuário; remove inscrições que expiraram */
export async function sendPushToUser(userId: string, payload: PushPayload) {
  const subs = await db.pushSubscription.findMany({ where: { userId } });
  if (!subs.length) return { sent: 0, removed: 0 };
  const keys = await vapidKeys();
  const subject = vapidSubject();
  const body = JSON.stringify(payload);
  let sent = 0;
  const dead: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
          TTL: 60 * 30,
          urgency: "high",
          topic: payload.tag?.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined,
        });
        sent++;
      } catch (e) {
        // 404/410: o aparelho cancelou ou a inscrição venceu
        if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) dead.push(s.id);
        else console.error("push: envio", e instanceof WebPushError ? `${e.statusCode} ${e.body}` : e);
      }
    }),
  );
  if (dead.length) await db.pushSubscription.deleteMany({ where: { id: { in: dead } } });
  if (sent) await db.pushSubscription.updateMany({ where: { userId, id: { notIn: dead } }, data: { lastUsedAt: new Date() } });
  return { sent, removed: dead.length };
}

/** Pedido novo: avisa o dono da loja (não deixa erro de push afetar o pedido) */
export async function notifyNewOrder(orderId: string) {
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: {
        number: true,
        total: true,
        mode: true,
        customerName: true,
        store: { select: { ownerId: true, name: true } },
      },
    });
    if (!o) return;
    const mode = o.mode === "DELIVERY" ? "Entrega" : o.mode === "PICKUP" ? "Retirada" : "Pedido";
    await sendPushToUser(o.store.ownerId, {
      title: `Pedido novo ${orderNumber(o.number)} · ${o.store.name}`,
      body: `${o.customerName} · ${mode} · ${money(o.total)}. Toque para aceitar.`,
      url: "/painel/pedidos",
      tag: "rinoshop-order",
    });
  } catch (e) {
    console.error("push: pedido novo", e);
  }
}
