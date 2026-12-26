import type { ScheduleDay } from "@/lib/scheduled-order";

/**
 * Pedido agendado: o dia que a sacola mostra e se a hora escolhida vale nele. A hora é do dia em que foi
 * escolhida: quando o último horário de hoje passa com a sacola aberta, "18:30" não vira amanhã calado.
 */
export function schedulePick(choices: readonly ScheduleDay[], day: string | null, time: string | null): { shown: ScheduleDay | undefined; ok: boolean } {
  const shown = choices.find((d) => d.day === day) ?? choices[0];
  return { shown, ok: Boolean(time && shown && shown.day === day && shown.times.includes(time)) };
}

/**
 * Dia e período preferidos (loja de serviço sem horário marcado): por que a escolha não vale mais. Só conta com o
 * bloco na tela: o dia de um pedido agendado que passou não pode travar quem tocou em "pedir para agora".
 */
export const periodIssue = (o: { onScreen: boolean; day: string | null; today: string; free: boolean }): "gone" | "taken" | null =>
  !o.onScreen || o.day === null ? null : o.day < o.today ? "gone" : o.free ? null : "taken";
