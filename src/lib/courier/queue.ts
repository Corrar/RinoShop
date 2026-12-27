import "server-only";
import { Queue } from "@vercel/queue";
import { db } from "@/lib/db";
import { MAX_DELAY_S } from "@/lib/scheduled-queue";
import { remindGoing } from "./notify";

/**
 * Lembretes do dia pela fila da Vercel (molde: lib/scheduled-queue.ts): 3 h antes, "Você vai?"; 1 h antes, para
 * quem não respondeu, de novo, e a loja fica sabendo. A mensagem leva só o id do dia; tudo é conferido no banco
 * na hora. Sem fila, a tela do motoboy mostra a mesma pergunta.
 */

/** o mesmo assunto está em vercel.json */
export const DAY_TOPIC = "motoboy";
const HOUR_MS = 3_600_000;
const DAY_S = 86_400;
/** a passada diária marca o que vence até a próxima (com folga: o horário do cron varia até uma hora) */
const SWEEP_S = 27 * 3600;

export type DayMessage = { dayId: string };

/** "pin" e região: os mesmos motivos de reminderQueue */
export const dayQueue = new Queue({ region: "iad1", routing: "pin" });

type Send = (dayId: string, delaySeconds: number) => Promise<unknown>;

const sendToQueue: Send = (dayId, delaySeconds) => dayQueue.send<DayMessage>(DAY_TOPIC, { dayId }, { delaySeconds, retentionSeconds: delaySeconds + DAY_S });
/** fora da Vercel (computador, testes, Render) não há fila */
const noQueue = (send: Send) => send === sendToQueue && !process.env.VERCEL_DEPLOYMENT_ID;

type Step = { stage: "ask" | "nudge"; at: Date };

/**
 * O próximo lembrete deste dia; null = não falta nenhum. Quem já respondeu ou chegou não é lembrado, e um
 * contrato fechado depois da hora do lembrete também não: a pessoa acabou de dizer que vai.
 */
async function nextStep(dayId: string, now: Date): Promise<Step | null> {
  const d = await db.courierDay.findUnique({
    where: { id: dayId },
    select: { startsAt: true, goingAt: true, arrivedAt: true, doorOkAt: true, cancelledAt: true, remindedAt: true, nudgedAt: true, deal: { select: { status: true, acceptedAt: true } } },
  });
  if (!d || d.cancelledAt || d.goingAt || d.arrivedAt || d.doorOkAt || d.startsAt <= now) return null;
  const { status, acceptedAt } = d.deal;
  if (!acceptedAt || (status !== "ACCEPTED" && status !== "DONE")) return null;
  const ask = new Date(d.startsAt.getTime() - 3 * HOUR_MS);
  const nudge = new Date(d.startsAt.getTime() - HOUR_MS);
  if (!d.remindedAt && acceptedAt < ask && now < nudge) return { stage: "ask", at: ask };
  if (!d.nudgedAt && acceptedAt < nudge) return { stage: "nudge", at: nudge };
  return null;
}

async function schedule(dayId: string, now: Date, send: Send, within = Infinity): Promise<boolean> {
  const step = await nextStep(dayId, now);
  if (!step) return false;
  const wait = Math.max(0, Math.ceil((step.at.getTime() - now.getTime()) / 1000));
  if (wait > within) return false;
  await send(dayId, Math.min(wait, MAX_DELAY_S));
  return true;
}

/** Contrato fechado: marca os lembretes deste dia. Nunca lança; false = sem fila aqui ou nada a lembrar */
export async function queueDay(dayId: string, now = new Date(), send: Send = sendToQueue): Promise<boolean> {
  if (noQueue(send)) return false;
  for (let attempt = 1; ; attempt++) {
    try {
      return await schedule(dayId, now, send);
    } catch (e) {
      if (attempt < 3) continue;
      console.error("fila: marcar lembrete do motoboy", e);
      return false;
    }
  }
}

/** A fila entregou: lembra, ou espera mais se ainda falta. Erro sobe, para a fila tentar de novo */
export async function handleDay(dayId: string, now = new Date(), send: Send = sendToQueue): Promise<"sent" | "requeued" | "skipped"> {
  const step = await nextStep(dayId, now);
  if (!step) return "skipped";
  let sent = false;
  if (step.at <= now) {
    const mark = step.stage === "ask" ? "remindedAt" : "nudgedAt";
    // a marca vem antes do envio: a mesma mensagem entregue duas vezes não lembra duas vezes
    const mine = await db.courierDay.updateMany({ where: { id: dayId, cancelledAt: null, goingAt: null, arrivedAt: null, [mark]: null }, data: { [mark]: now } });
    if (mine.count) {
      const told = await remindGoing(dayId, step.stage, now).catch((e) => {
        console.error("fila: lembrete do motoboy", e);
        return "failed" as const;
      });
      if (told === "failed") {
        await db.courierDay.updateMany({ where: { id: dayId, [mark]: now }, data: { [mark]: null } });
        // a fila pode desistir desta mensagem: a de 1 h antes sai já, por conta própria, e nudgedAt impede a repetida
        if (step.stage === "ask") {
          const left = Math.ceil((step.at.getTime() + 2 * HOUR_MS - now.getTime()) / 1000);
          await send(dayId, Math.max(0, left)).catch((e) => console.error("fila: marcar lembrete do motoboy", e));
        }
        throw new Error("lembrete do motoboy: nenhum aviso saiu");
      }
      sent = told === "sent";
    }
  }
  // o de 3 h já foi (ou ainda não é hora): marca o que falta
  const again = await schedule(dayId, now, send);
  return sent ? "sent" : again ? "requeued" : "skipped";
}

/**
 * Passada diária: marca de novo os dias das próximas horas, pela versão do site que está no ar. Cobre o contrato
 * fechado com a fila fora do ar, a espera de mais de 6 dias e a mensagem presa a uma versão antiga.
 */
export async function queueDueDays(now = new Date(), send: Send = sendToQueue): Promise<{ queued: number; failed: number }> {
  const out = { queued: 0, failed: 0 };
  if (noQueue(send)) return out;
  const rows = await db.courierDay.findMany({
    where: { cancelledAt: null, goingAt: null, startsAt: { gt: now, lt: new Date(now.getTime() + SWEEP_S * 1000 + 3 * HOUR_MS) } },
    orderBy: { startsAt: "asc" },
    select: { id: true },
    take: 1000,
  });
  for (const d of rows) {
    try {
      if (await schedule(d.id, now, send, SWEEP_S)) out.queued++;
    } catch (e) {
      out.failed++;
      console.error("fila: passada diária dos motoboys", e);
    }
  }
  return out;
}
