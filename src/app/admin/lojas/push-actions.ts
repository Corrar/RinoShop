"use server";

import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { pushSubscriptionSchema } from "@/lib/push-endpoint";
import { rememberPushDevice } from "@/lib/push-device";
import { sendPushToUser } from "@/lib/push";
import { rateLimit, waitText } from "@/lib/rate-limit";

type Result = { ok: boolean; message: string };

/** Avisos de loja nova no celular do administrador */
export async function saveAdminPushSubscription(raw: unknown, userAgent = ""): Promise<Result> {
  const user = await requireAdmin();
  const p = pushSubscriptionSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Não deu para ativar os avisos neste aparelho." };
  const { endpoint, keys } = p.data;
  const ua = String(userAgent).slice(0, 300);
  await db.pushSubscription.upsert({
    where: { endpoint },
    update: { userId: user.id, p256dh: keys.p256dh, auth: keys.auth, userAgent: ua, lastUsedAt: new Date() },
    create: { userId: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth, userAgent: ua },
  });
  // sair da conta neste aparelho apaga esta inscrição
  await rememberPushDevice(endpoint);
  return { ok: true, message: "Pronto! Loja nova avisa neste aparelho." };
}

export async function sendAdminTestPush(): Promise<Result> {
  const user = await requireAdmin();
  const limit = await rateLimit(`push-test:${user.id}`, 5, 10 * 60);
  if (!limit.ok) return { ok: false, message: `Espere um pouco para testar de novo (${waitText(limit.retryAfterSec)}).` };
  const r = await sendPushToUser(user.id, {
    title: "Teste · Lojas novas",
    body: "É assim que chega o aviso quando uma loja se cadastra.",
    url: "/admin/lojas",
    tag: "vitraa-admin-test",
  });
  return r.sent > 0 ? { ok: true, message: "Aviso de teste enviado." } : { ok: false, message: "Nenhum aparelho com avisos ativos." };
}
