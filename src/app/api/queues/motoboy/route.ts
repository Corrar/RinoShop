import { dayQueue, handleDay, type DayMessage } from "@/lib/courier/queue";

export const maxDuration = 60;

/**
 * Lembretes do dia do motoboy. Chamada só pela fila da Vercel (gatilho em vercel.json; a Vercel não abre esta
 * rota para a internet). A mensagem leva só o id do dia: tudo o mais é conferido no banco na hora.
 */
export const POST = dayQueue.handleCallback<DayMessage>(
  async (message, { deliveryCount }) => {
    const dayId = typeof message?.dayId === "string" ? message.dayId.slice(0, 40) : "";
    const result = dayId ? await handleDay(dayId) : "skipped";
    console.info(JSON.stringify({ level: "info", event: "courier_reminder", dayId, result, deliveryCount }));
  },
  // banco fora do ar: 30 s, 1 min, 2 min, 4 min, 8 min… e desiste na sétima
  {
    retry: (e, { deliveryCount }) => {
      // com `retry`, a biblioteca responde 200 e não registra o erro: sem isto a falha some
      console.error(`fila: lembrete do motoboy falhou (tentativa ${deliveryCount})`, e);
      return deliveryCount >= 7 ? { acknowledge: true } : { afterSeconds: 30 * 2 ** (deliveryCount - 1) };
    },
  },
);
