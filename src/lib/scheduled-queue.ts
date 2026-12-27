import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Queue } from "@vercel/queue";
import { db } from "./db";
import { remindScheduledDue } from "./push";
import { reminderDelay } from "./scheduled-order";
import { storeZone } from "./store-zone";

/**
 * Lembrete de pedido agendado com o painel da loja fechado. Quando a loja aceita, vai uma mensagem
 * para a fila da Vercel com entrega marcada para 45 min antes; na hora, a Vercel chama
 * /api/queues/pedido-agendado. Nada fica consultando o banco no meio-tempo.
 *
 * O painel aberto continua lembrando também (remindDueScheduled): a marca no pedido garante um aviso só.
 */

/** o mesmo assunto está em vercel.json */
export const REMINDER_TOPIC = "pedido-agendado";
/** a fila guarda no máximo 7 dias (espera incluída); sobra um dia para tentar de novo */
export const MAX_DELAY_S = 6 * 86_400;
const DAY_S = 86_400;
/** a passada diária marca o que vence até a próxima (com folga: o horário do cron varia até uma hora) */
const SWEEP_S = 27 * 3600;

export type ReminderMessage = { orderId: string; sig: string };

/** Assinatura da mensagem: só o próprio site consegue montar um lembrete que a rota da fila aceita */
export const signReminder = (orderId: string) => {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET não definido");
  return createHmac("sha256", secret).update(`fila:${REMINDER_TOPIC}:${orderId}`).digest("base64url");
};

/** Id do pedido de uma mensagem assinada por nós; null = qualquer outra */
export function readReminder(message: unknown): string | null {
  const m = message as Partial<ReminderMessage> | null;
  if (typeof m?.orderId !== "string" || typeof m.sig !== "string" || m.orderId.length > 40) return null;
  const want = Buffer.from(signReminder(m.orderId));
  const got = Buffer.from(m.sig);
  return want.length === got.length && timingSafeEqual(want, got) ? m.orderId : null;
}

/**
 * "pin": quem recebe é a versão do site que enviou, mesmo depois de outra publicação ("follow", que segue a
 * versão no ar, não está liberado neste projeto: a fila responde 403). A passada diária remarca pela versão nova.
 */
export const reminderQueue = new Queue({ region: "iad1", routing: "pin" });

type Send = (orderId: string, delaySeconds: number) => Promise<unknown>;

const sendToQueue: Send = (orderId, delaySeconds) =>
  reminderQueue.send<ReminderMessage>(REMINDER_TOPIC, { orderId, sig: signReminder(orderId) }, { delaySeconds, retentionSeconds: delaySeconds + DAY_S });

async function schedule(orderId: string, now: Date, send: Send, within = Infinity): Promise<boolean> {
  const o = await db.order.findUnique({
    where: { id: orderId },
    select: { status: true, preferredSlot: true, slotMinutes: true, store: { select: { state: true } } },
  });
  if (o?.status !== "ACCEPTED") return false;
  const wait = reminderDelay({ ...o, tz: storeZone(o.store.state) }, now);
  if (wait === null || wait > within) return false;
  await send(orderId, Math.min(wait, MAX_DELAY_S));
  return true;
}

/** Loja aceitou o pedido: marca o lembrete, se for agendado. Nunca lança (o painel aberto ainda lembra). */
export async function queueReminder(orderId: string, now = new Date(), send: Send = sendToQueue): Promise<boolean> {
  // fora da Vercel (computador, testes, Render) não há fila
  if (send === sendToQueue && !process.env.VERCEL_DEPLOYMENT_ID) return false;
  for (let attempt = 1; ; attempt++) {
    try {
      return await schedule(orderId, now, send);
    } catch (e) {
      if (attempt < 3) continue;
      console.error("fila: marcar lembrete de pedido agendado", e);
      return false;
    }
  }
}

/** A fila entregou: lembra a loja, ou espera mais se ainda falta. Erro sobe, para a fila tentar de novo. */
export async function handleReminder(orderId: string, now = new Date(), send: Send = sendToQueue): Promise<"sent" | "requeued" | "skipped"> {
  if (await schedule(orderId, now, send)) return "requeued";
  return (await remindScheduledDue(orderId, now, { retry: true })) ? "sent" : "skipped";
}

/**
 * Passada diária: marca de novo os agendados das próximas horas, pela versão do site que está no ar. Cobre o
 * pedido aceito com a fila fora do ar e a mensagem presa a uma versão antiga ou já apagada.
 * Marcar duas vezes não duplica o aviso (a marca no pedido garante um só).
 */
export async function queueDueReminders(now = new Date(), send: Send = sendToQueue): Promise<{ queued: number; failed: number }> {
  if (send === sendToQueue && !process.env.VERCEL_DEPLOYMENT_ID) return { queued: 0, failed: 0 };
  const day = (ms: number) => new Date(now.getTime() + ms).toISOString().slice(0, 10);
  const rows = await db.order.findMany({
    where: { channel: "APP", status: "ACCEPTED", slotMinutes: null, OR: [-1, 0, 1, 2].map((d) => ({ preferredSlot: { startsWith: `${day(d * DAY_S * 1000)}|` } })) },
    select: { id: true },
    take: 1000,
  });
  const out = { queued: 0, failed: 0 };
  for (const o of rows) {
    try {
      if (await schedule(o.id, now, send, SWEEP_S)) out.queued++;
    } catch (e) {
      out.failed++;
      console.error("fila: passada diária dos agendados", e);
    }
  }
  return out;
}
