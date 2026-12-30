import { handleSchoolMessage, isSchoolMessage } from "@/lib/lesson-pilot";
import { handleVisitMessage, isVisitMessage } from "@/lib/pack-reminder";
import { handleReminder, readReminder, reminderQueue, type ReminderMessage } from "@/lib/scheduled-queue";

export const maxDuration = 60;

/**
 * Chamada só pela fila da Vercel (gatilho em vercel.json; a Vercel não abre esta rota para a internet).
 * A mensagem leva só o número interno do pedido (ou da aula, da turma ou da consulta do pacote), assinado por nós: tudo o mais é conferido
 * no banco na hora.
 */
export const POST = reminderQueue.handleCallback<ReminderMessage>(
  async (message, { deliveryCount }) => {
    const orderId = readReminder(message) ?? "";
    const result = !orderId ? "skipped" : isSchoolMessage(orderId) ? await handleSchoolMessage(orderId) : isVisitMessage(orderId) ? await handleVisitMessage(orderId) : await handleReminder(orderId);
    console.info(JSON.stringify({ level: "info", event: "scheduled_reminder", orderId, result, deliveryCount }));
  },
  // banco fora do ar: 30 s, 1 min, 2 min, 4 min, 8 min… e desiste na sétima
  {
    retry: (e, { deliveryCount }) => {
      // com `retry`, a biblioteca responde 200 e não registra o erro: sem isto a falha some
      console.error(`fila: lembrete de pedido agendado falhou (tentativa ${deliveryCount})`, e);
      return deliveryCount >= 7 ? { acknowledge: true } : { afterSeconds: 30 * 2 ** (deliveryCount - 1) };
    },
  },
);
