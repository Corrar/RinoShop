import type { ChargeTrade } from "./charge-mode";
import { cleanServiceKind, questionPresets } from "./service-kinds";
import { MAX_QUESTIONS, type ServiceQuestion } from "./service-questions";

/* Perguntas do item sob orçamento: as mesmas no cadastro e na lista pronta. */

const text = (label: string): Omit<ServiceQuestion, "id"> => ({ label, kind: "text", required: false });

/** Perguntas prontas do orçamento: serviço usa as do ramo dele */
export function quotePresets(trade: ChargeTrade): Omit<ServiceQuestion, "id">[] {
  const service = cleanServiceKind(trade);
  if (service) return questionPresets(service);
  return [text(trade === "fashion" ? "Quais tamanhos?" : trade === "food" ? "Quantas pessoas?" : "Qual é o tema?"), text("Quantas unidades?"), text("Para que dia?")];
}

/** Ids fixos: o mesmo item montado de novo não troca as perguntas */
export const withIds = (list: readonly Omit<ServiceQuestion, "id">[]): ServiceQuestion[] => list.slice(0, MAX_QUESTIONS).map((q, i) => ({ ...q, id: `cb_p${i + 1}` }));

/** Item novo sob orçamento já nasce perguntando o básico (ids fixos: ver emptyCharge) */
export const startQuestions = (trade: ChargeTrade): ServiceQuestion[] => withIds(quotePresets(trade));
