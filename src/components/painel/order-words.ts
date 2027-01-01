/** O quadro de Pedidos nas palavras e no uso de cada loja: colunas, vazios, primeira aba e o passo de agora. Puro, sem servidor */

import { MINUTES_PER_DAY, etaText, isDaysEta } from "@/lib/made-to-order";
import { orderNextLabel, orderStatusLabel } from "@/lib/constants";
import { number } from "@/lib/format";
import { needsWeighing } from "@/lib/measure";
import type { BoardOrder } from "@/lib/orders";
import { PERIOD_HOURS, parseSlot, slotDay } from "@/lib/preferred-slot";
import { isScheduled, orderLate, scheduleDue, slotInstant, takesEta } from "@/lib/scheduled-order";
import { bookedNote } from "./order-board-text";
import { ago, hhmm } from "./order-format";

export type Column = "NEW" | "ACCEPTED" | "READY";
export type BoardWords = {
  one: string;
  female: boolean;
  /** presta serviço: confirma e conclui, sem preparo */
  service: boolean;
  /** vive de encomenda: todo pedido é uma, e o dia importa mais que a fila */
  preorder: boolean;
  /** usa papel: a impressora aparece mesmo antes de configurada */
  paper: boolean;
};

/** `agenda`: o dia dela é de atender (salão, clínica, hora marcada) */
export function boardWords({ service = false, health = false, teaches = false, agenda = false, preorder = false }: { service?: boolean; health?: boolean; teaches?: boolean; agenda?: boolean; preorder?: boolean }): BoardWords {
  const [one, female] = !service
    ? preorder ? (["encomenda", true] as const) : (["pedido", false] as const)
    : health ? (["consulta", true] as const)
    : teaches ? (["aula", true] as const)
    : agenda ? (["agendamento", false] as const)
    : (["serviço", false] as const);
  return { one, female, service, preorder: preorder && !service, paper: !(service && (health || agenda || teaches)) };
}

/** "1 pedido", "3 encomendas" */
export const countOf = (w: Pick<BoardWords, "one">, n: number) => `${number(n)} ${w.one}${n === 1 ? "" : "s"}`;
/** "Nenhum pedido", "Nenhuma encomenda" */
export const noneOf = (w: Pick<BoardWords, "one" | "female">) => `${w.female ? "Nenhuma" : "Nenhum"} ${w.one}`;
/** "Pedidos", "Encomendas": no começo da frase */
export const titleOf = (w: Pick<BoardWords, "one">) => `${w.one.charAt(0).toUpperCase()}${w.one.slice(1)}s`;

export type BoardColumn = { key: Column; title: string; empty: string; tone: string };
export function boardColumns({ one, female, service, preorder }: BoardWords): BoardColumn[] {
  const end = female ? "a" : "o";
  const none = female ? "Nenhuma" : "Nenhum";
  return [
    { key: "NEW", title: `Nov${end}s`, empty: `${none} ${one} nov${end}`, tone: "bg-coral" },
    service
      ? { key: "ACCEPTED", title: `Confirmad${end}s`, empty: `${none} ${one} confirmad${end}`, tone: "bg-amber" }
      : { key: "ACCEPTED", title: preorder ? "Para fazer" : "Em preparo", empty: preorder ? "Nada para fazer" : "Nada em preparo", tone: "bg-amber" },
    service ? { key: "READY", title: "Atendendo", empty: "Ninguém em atendimento", tone: "bg-mint" } : { key: "READY", title: `Pront${end}s`, empty: "Nada pronto ou em entrega", tone: "bg-mint" },
  ];
}

type Counts = Record<Column, number>;
/** Serviço quase sempre conclui direto: a terceira coluna só aparece com alguém nela */
export const shownColumns = (w: BoardWords, n: Counts) => boardColumns(w).filter((c) => c.key !== "READY" || !w.service || n.READY > 0);
/** Ao abrir, a aba em que há algo a fazer. Depois, só a loja troca */
export const firstTab = (n: Counts, asked?: Column): Column => asked ?? (["NEW", "ACCEPTED", "READY"] as const).find((k) => n[k] > 0) ?? "NEW";

/** Em que pé está o atendimento marcado, pela hora ou pelo dia combinado. null = sem dia */
function slotPhase(o: Pick<BoardOrder, "preferredSlot" | "tz">, now: number): "other-day" | "later" | "today" | "past" | null {
  const s = parseSlot(o.preferredSlot);
  if (!s) return null;
  const today = slotDay(new Date(now), 0, o.tz);
  if (s.day !== today) return s.day > today ? "other-day" : "past";
  const at = slotInstant(s.time ? o.preferredSlot : `${s.day}|${String(PERIOD_HOURS[s.period!][0]).padStart(2, "0")}:00`, o.tz);
  if (at && at.getTime() > now) return "later";
  return s.time ? "past" : "today";
}

/** `ask`: confirma antes, porque a hora combinada ainda não chegou */
export type Step = { label: string; to: "ACCEPTED" | "READY" | "COMPLETED"; strong: boolean; ask?: true };

/** O passo de agora, um só. null = nada a fazer agora. `full`: no pedido aberto, também o que ainda é cedo para fazer */
export function nextStep(o: BoardOrder, w: BoardWords, now: number, full = false): Step | null {
  if (o.status === "NEW") return { label: `Aceitar ${o.leadTimeDays ? "encomenda" : !w.service && isScheduled(o) ? "agendamento" : w.one}`, to: "ACCEPTED", strong: true };
  if (o.status === "READY") return w.service ? { label: "Concluir", to: "COMPLETED", strong: true } : { label: orderNextLabel("READY", o.mode)!, to: "COMPLETED", strong: false };
  if (o.status !== "ACCEPTED") return null;
  // sem pesar, o valor não fecha: "pronto" é o passo que abre a balança
  if (!w.service || needsWeighing(o.items)) return { label: o.mode || w.service ? orderNextLabel("ACCEPTED", o.mode, w.service)! : "Está pronto", to: "READY", strong: false };
  const phase = slotPhase(o, now);
  if (phase === "other-day") return full ? { label: "Concluir", to: "COMPLETED", strong: false, ask: true } : null;
  if (o.mode === "DELIVERY" && phase !== "past") return { label: "Estou a caminho", to: "READY", strong: false };
  return { label: "Concluir", to: "COMPLETED", strong: phase === "past", ...(phase === "later" ? { ask: true as const } : {}) };
}

/** Situação no alto do pedido aberto. Em serviço, sem "pronto": quem está pronto é o cliente */
export function stageTitle(o: BoardOrder, w: BoardWords): string {
  if (w.service && o.status === "READY") return o.mode === "DELIVERY" ? "A caminho" : "Atendendo";
  const text = orderStatusLabel(o.status, o.mode, w.service, Boolean(o.leadTimeDays), isScheduled(o));
  // consulta, aula e encomenda: "Confirmada", "Cancelada", "Pronta para retirar" ("Aguardando" não muda)
  return w.female ? text.replace(/^(\S*[^n]d|Pront)o\b/, "$1a") : text;
}

/** O tempo que importa em cada etapa. null = tudo em ordem, e a hora marcada já está no cartão */
export function whenText(o: BoardOrder, w: Pick<BoardWords, "service" | "preorder">, nowMs: number): { text: string; late: boolean } | null {
  const now = new Date(nowMs);
  // voltou para a loja: a previsão e a hora de preparar eram da primeira saída
  const back = o.status === "ACCEPTED" && o.fail?.state === "BACK";
  const late = !back && orderLate(o, now);
  const since = (iso: string) => ({ text: ago(iso, nowMs, o.tz), late });
  if (o.status !== "ACCEPTED") return since(o.status === "READY" ? (o.readyAt ?? o.createdAt) : (o.movedAt ?? o.createdAt));
  if (back) return since(o.createdAt);
  const booked = bookedNote(o, now);
  if (booked) return booked.text.startsWith("Confirmado") ? null : booked;
  if (isScheduled(o)) return !scheduleDue(o, now) ? null : { text: late ? "Passou da hora combinada" : "Hora de preparar", late: true };
  if (o.preferredSlot && (w.service || w.preorder)) return slotPhase(o, nowMs) === "past" ? { text: w.service ? "Falta concluir" : "Passou do dia combinado", late: true } : null;
  if (o.etaMinutes && takesEta(o, now)) {
    if (isDaysEta(o.etaMinutes)) return { text: `${etaText(o.acceptedAt, o.etaMinutes, o.tz)}${late ? ", passou do prazo" : ""}`, late };
    const at = hhmm(new Date(new Date(o.acceptedAt ?? o.createdAt).getTime() + o.etaMinutes * 60_000).toISOString(), o.tz);
    return { text: late ? `passou das ${at}` : `até ${at}`, late };
  }
  return since(o.acceptedAt ?? o.createdAt);
}

export const leadEta = (o: Pick<BoardOrder, "leadTimeDays">) => (o.leadTimeDays ? o.leadTimeDays * MINUTES_PER_DAY : null);
