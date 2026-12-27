import type { DayView, DealView } from "@/lib/courier/deal-view";
import { dayText, dayTotal, reais } from "@/lib/courier/rules";
import type { DealTerms } from "@/lib/courier/types";
import { localDayKey } from "@/lib/dates";
import type { StoreZone } from "@/lib/store-zone";
import type { Tone } from "./ui";

/** Frases das telas do motoboy montadas de datas e valores. Sem React: testadas em tests/unit/courier-d1-text.test.ts */

/** "18h" ou "18h30", no relógio da loja */
export function hourText(iso: string, tz: StoreZone): string {
  const [h, m] = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)).split(":");
  return `${Number(h) % 24}h${m === "00" ? "" : m}`;
}
/** "Até as 4h", no relógio da loja */
export const untilHour = (iso: string, tz: StoreZone) => at(hourText(iso, tz)).replace(/^à(s?) /, "Até a$1 ");
const at = (hour: string) => (/^1h/.test(hour) ? `à ${hour}` : `às ${hour}`);

/** "hoje às 18h", "amanhã à 1h30", "09/01 às 18h", no relógio da loja */
export function momentText(iso: string, now: string, tz: StoreZone): string {
  const day = localDayKey(new Date(iso), tz);
  const today = localDayKey(new Date(now), tz);
  const ahead = (Date.parse(day) - Date.parse(today)) / 86_400_000;
  const word = ahead === 0 ? "hoje" : ahead === 1 ? "amanhã" : ahead === -1 ? "ontem" : dayText(day).slice(0, 5);
  return `${word} ${at(hourText(iso, tz))}`;
}

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** A conta do dia por extenso: de onde veio o número de entregas, e a soma. `sum` vazio = uma parcela só */
export function accountText(t: DealTerms, c: { app: number; deliveries: number; far: number; extraCents: number }): { count: string; sum: string; total: number } {
  const total = dayTotal(t, c);
  const extra = c.deliveries - c.app;
  const count =
    extra > 0
      ? c.app
        ? `Pelo app ${c.app === 1 ? "foi 1" : `foram ${c.app}`}. Com ${extra} por fora, são ${c.deliveries}.`
        : `${many(c.deliveries, "entrega", "entregas")} por fora do app.`
      : extra < 0
        ? `${many(c.deliveries, "entrega", "entregas")}. Pelo app ${c.app === 1 ? "foi 1" : `foram ${c.app}`}.`
        : c.app === 0
          ? "Nenhuma entrega pelo app."
          : `${many(c.app, "entrega", "entregas")}, todas pelo app.`;
  const daily = t.pay === "DELIVERY" ? 0 : (t.dailyCents ?? 0);
  const per = t.pay === "DAILY" ? 0 : (t.perCents ?? 0);
  // sem preço de fora da cidade, todas são iguais
  const far = t.farCents === null ? 0 : c.far;
  const near = c.deliveries - far;
  const away = t.pay === "DAILY" ? 0 : far * (t.farCents ?? 0);
  const fuel = t.bike === "COURIER" && t.fuel === "STORE" ? (t.fuelCents ?? 0) : 0;
  // o que falta para fechar com o total do servidor é o que a loja completa até o mínimo do dia
  const toMin = total - daily - near * per - away - fuel - c.extraCents;
  const parts = [
    daily && `Diária ${reais(daily)}`,
    near * per && `${many(near, "entrega", "entregas")} ${reais(near * per)}`,
    away && `${far} fora da cidade ${reais(away)}`,
    toMin > 0 && `até o mínimo do dia ${reais(toMin)}`,
    fuel && `gasolina ${reais(fuel)}`,
    c.extraCents && `extras ${reais(c.extraCents)}`,
  ].filter(Boolean);
  return { count, sum: parts.length > 1 ? parts.join(" + ") : "", total };
}

/** Situação do combinado em poucas palavras, do lado do motoboy */
export const DEAL_TAG: Record<DealView["state"], { label: string; tone: Tone }> = {
  ANSWER: { label: "Responda", tone: "wait" },
  WAITING: { label: "Esperando a loja", tone: "plain" },
  EXPIRED: { label: "Venceu", tone: "plain" },
  CLOSED: { label: "Fechado", tone: "good" },
  DECLINED: { label: "Não aceito", tone: "plain" },
  WITHDRAWN: { label: "Retirado", tone: "plain" },
  BUSY: { label: "Horário ocupado", tone: "plain" },
  NOT_CHOSEN: { label: "Não foi desta vez", tone: "plain" },
  CANCELLED: { label: "Desmarcado", tone: "plain" },
  DONE: { label: "Concluído", tone: "plain" },
};

/** Uma frase para o combinado que não vai adiante */
export const DEAL_OVER: Partial<Record<DealView["state"], string>> = {
  EXPIRED: "O prazo para responder passou.",
  DECLINED: "A proposta não foi aceita. Isso não conta contra ninguém.",
  WITHDRAWN: "Quem propôs retirou a proposta.",
  BUSY: "Você já fechou outro trabalho nesse horário.",
  NOT_CHOSEN: "A loja fechou com outra pessoa desta vez.",
  CANCELLED: "Este combinado foi desmarcado. Nada mais precisa ser feito.",
};

type OverDay = Pick<DayView, "pay" | "cancelled">;
/** A frase do combinado que acabou. null = ainda está em pé. Com dinheiro a receber ou "não era ele", não diz que acabou tudo */
export function dealOver(d: Pick<DealView, "state" | "endedBy" | "kind">, days: OverDay[]): string | null {
  if (d.state === "WITHDRAWN") return d.endedBy === "STORE" ? `A loja retirou ${d.kind === "INVITE" ? "o convite" : "a proposta"}.` : "Você retirou a proposta.";
  if (d.state === "NOT_CHOSEN" && d.endedBy === "STORE") return "Esta loja saiu do Vitraa. A proposta não vale mais.";
  if (d.state === "CANCELLED" && notHim(days)) return "A loja disse que quem chegou não era você, e o dia acabou ali. Conte o que houve.";
  if (d.state === "CANCELLED" && days.some((x) => x.pay && !x.pay.receivedAt)) return "Este combinado foi desmarcado. Ainda falta receber.";
  return DEAL_OVER[d.state] ?? null;
}
export const notHim = (days: Pick<DayView, "cancelled">[]) => days.some((x) => x.cancelled?.kind === "NOT_SAME_PERSON");

/** Por que não dá para aceitar a vaga: nenhum dia sobrou para ele. null = tem dia livre */
export function noDayText(days: { free: boolean; busy: boolean }[]): string | null {
  if (days.some((d) => d.free && !d.busy)) return null;
  if (days.every((d) => d.busy)) return "Você já tem trabalho nesse horário.";
  return days.some((d) => d.busy) ? "Nenhum destes dias está livre para você." : "Esta vaga já foi preenchida.";
}

/** Antes de encerrar e no acerto, dos dois lados. null = nenhuma entrega aberta */
export const openOrdersText = (n: number) =>
  n === 0 ? null : n === 1 ? "Ainda tem 1 entrega aberta. Ela só entra na conta depois de entregue." : `Ainda tem ${n} entregas abertas. Elas só entram na conta depois de entregues.`;

/** Etapa do dia: rótulo curto e cor, com as palavras da loja. Amarelo = falta alguém fazer algo; vermelho = problema sem resposta */
export function stageTag(d: Pick<DayView, "stage" | "goingAt" | "pay" | "unpaid" | "settle" | "noShow" | "can">): { label: string; tone: Tone } {
  switch (d.stage) {
    case "BOOKED":
      return d.goingAt ? { label: "Você confirmou", tone: "good" } : { label: "Marcado", tone: "plain" };
    case "ARRIVED":
      return { label: "Chegou", tone: "wait" };
    case "WORKING":
      return { label: "Trabalhando", tone: "good" };
    case "SETTLE":
      if (!d.settle?.version) return { label: "Falta o acerto", tone: "wait" };
      if (d.settle.grew) return { label: "Corrija o acerto", tone: "wait" };
      return d.can.agree ? { label: "Confira o acerto", tone: "wait" } : { label: "Acerto enviado", tone: "plain" };
    case "PAY":
      return d.unpaid ? { label: "Não recebeu", tone: d.unpaid.reply ? "wait" : "bad" } : { label: "Falta receber", tone: "wait" };
    case "DONE":
      return { label: "Pago", tone: "good" };
    case "MISSED":
      return { label: "Sem registro", tone: "plain" };
    case "NO_SHOW":
      return { label: "Falta marcada", tone: d.can.answerNoShow ? "wait" : "plain" };
    case "CANCELLED":
      if (d.pay && !d.pay.receivedAt) return d.unpaid ? { label: "Não recebeu", tone: d.unpaid.reply ? "wait" : "bad" } : { label: "Falta receber", tone: "wait" };
      return { label: "Desmarcado", tone: "plain" };
  }
}

/** Um combinado na lista: a etapa do dia de agora ou, no que já passou sem concluir, a do último dia ("Falta marcada", nunca "Fechado") */
export function dealTag(d: Pick<DealView, "state"> & { next: DayView | null; last: DayView | null }): { label: string; tone: Tone } {
  const day = d.next ?? (d.state === "CLOSED" ? d.last : null);
  return day && (d.state === "CLOSED" || d.state === "DONE" || day.pay) ? stageTag(day) : DEAL_TAG[d.state];
}

/** Precisa de um toque dele agora: conta na aba Combinados */
export const asksHim = (d: DayView | null): boolean => d !== null && (d.can.agree || Boolean(d.settle?.grew) || d.can.answerNoShow || Boolean(d.pay?.paidAt && d.can.received));

/** "Você vai?" só na véspera e no dia: perguntar logo depois de fechar, para a semana que vem, não diz nada à loja */
export const dayIsNear = (d: Pick<DayView, "start">, now: string): boolean => Date.parse(d.start) - Date.parse(now) < 24 * 3_600_000;
export const asksGoing = (d: Pick<DayView, "start" | "can">, now: string): boolean => d.can.going && dayIsNear(d, now);

/** O que cada lado fez naquele dia, em ordem */
export function trailOf(d: DayView, storeName: string, now: string, tz: StoreZone): { text: string; at: string }[] {
  const rows: [string | null | undefined, string][] = [
    [d.goingAt, "Você disse que vai"],
    [d.replaceAsked, "Você pediu para mandar outro"],
    [d.arrivedAt, "Você avisou que chegou"],
    [d.doorOkAt, `${storeName} conferiu na porta`],
    [d.noShow?.at, `${storeName} marcou que você não apareceu`],
    [d.endedAt, "Dia encerrado"],
    [d.settle?.sentAt, `${d.settle?.by === "COURIER" ? "Você" : storeName} mandou o acerto`],
    [d.pay?.paidAt, `${storeName} marcou que pagou`],
    [d.unpaid?.at, "Você avisou que não recebeu"],
    [d.pay?.receivedAt, "Você confirmou que recebeu"],
    [d.cancelled?.at, `${d.cancelled?.by === "COURIER" ? "Você desmarcou" : d.cancelled?.by === "STORE" ? `${storeName} desmarcou` : "Desmarcado"}${d.cancelled?.reason ? `: ${d.cancelled.reason.toLowerCase()}` : ""}`],
  ];
  return rows
    .filter((r): r is [string, string] => Boolean(r[0]))
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([iso, text]) => ({ text, at: momentText(iso, now, tz) }));
}

/** A conta de exemplo é a mesma da loja; aqui ela fala com o motoboy */
export const exampleToHim = (example: string) => keepMoney(example.replace(/o motoboy recebe/, "você recebe").replace(/O motoboy recebe/, "Você recebe"));
/** "R$ 10" nunca quebra no meio da linha */
export const keepMoney = (s: string) => s.replace(/R\$ /g, "R$\u00a0");
