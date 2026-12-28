"use server";

import { after } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { orderIdSchema } from "@/lib/order-id";
import { notifyArriving } from "@/lib/push";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { TrackError, arriving, startShare, stopShare } from "@/lib/track";

/* "Estou chegando" e ligar ou desligar a posição. A permissão sai do pedido no banco: só quem está com ele agora. */

type Result = { ok: boolean; message: string };
const schema = z.object({ orderId: orderIdSchema });

async function run(raw: unknown, work: (userId: string, orderId: string) => Promise<string>, limited = true): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  const p = schema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Pedido inválido." };
  if (limited) {
    const limit = await rateLimit(`courier-track:${user.id}`, 60, 10 * 60);
    if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  }
  try {
    return { ok: true, message: await work(user.id, p.data.orderId) };
  } catch (e) {
    if (e instanceof TrackError) return { ok: false, message: e.message };
    throw e;
  }
}

export async function arrivingAction(raw: unknown): Promise<Result> {
  return run(raw, async (userId, orderId) => {
    const { first } = await arriving(userId, orderId);
    if (first) after(() => notifyArriving(orderId));
    return "Pronto: o cliente vê que você está chegando.";
  });
}

export async function startShareAction(raw: unknown): Promise<Result> {
  return run(raw, async (userId, orderId) => {
    await startShare(userId, orderId);
    return "O cliente e a loja veem onde você está.";
  });
}

/** Sem limite de vezes: parar de mostrar a posição nunca pode ser recusado */
export async function stopShareAction(raw: unknown): Promise<Result> {
  return run(
    raw,
    async (userId, orderId) => {
      await stopShare(userId, orderId);
      return "Você parou de mostrar onde está.";
    },
    false,
  );
}
